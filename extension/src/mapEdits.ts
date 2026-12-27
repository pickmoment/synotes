import { formatConcepts, normalizeWord, validateEntry } from '@synotes/shared';
import { hasLink, remapLinks } from '@synotes/shared/graph';
import type { Entry } from '@synotes/shared/map/types.ts';
import type { Analysis } from './history.ts';
import { makeRow, toEntry, type Row } from './records.ts';
import { spelling } from '@synotes/shared/analysis/words.ts';

export type Scope = { items: Analysis[]; entries: Pick<Entry, 'id' | 'bookId' | 'words'>[] };
export type Command =
  | { kind: 'rename' | 'merge'; words: string[]; target: string }
  | { kind: 'delete'; words: string[]; whole: boolean }
  | { kind: 'unlink'; words: string[] }
  | { kind: 'link'; words: string[]; destination: string }
  | { kind: 'edit'; id: string; concepts: string; memo: string; polarity?: Row['polarity'] };

export type Patch = {
  before: Analysis[];
  after: Analysis[];
  affected: number;
  excluded: number;
  extraWords: string[];
  changes: { previous?: Row; next: Row }[];
};

function remember(row: Row, next: Row): Row {
  const { concepts, memo, selected, excludedLinks, beforeSelection, beforeSelectionLinks } = row;
  return {
    ...next,
    beforeMap: row.beforeMap ?? {
      polarity: row.polarity,
      beforeSelectionPolarity: row.beforeSelectionPolarity,
      concepts,
      memo,
      selected,
      excludedLinks,
      beforeSelection,
      beforeSelectionLinks,
    },
  };
}

export function restoreMap(row: Row): Row {
  if (!row.beforeMap) return row;
  return {
    ...row,
    ...row.beforeMap,
    selected: row.excluded ? row.beforeMap.selected : row.selected,
    excluded: undefined,
    beforeMap: undefined,
  };
}

function editRow(row: Row, action: Command) {
  if (action.kind === 'link' || (action.kind === 'edit' && action.id !== row.id)) return row;
  const entry = toEntry(row);
  const { words } = entry;
  if (action.kind === 'edit') {
    const next = {
      ...row,
      concepts: action.concepts,
      memo: action.memo,
      polarity: action.polarity ?? row.polarity,
    };
    const changed = toEntry(next);
    const error = validateEntry(changed);
    if (error) throw Error(error);
    if (changed.words.length < 2) throw Error('서로 다른 개념을 2개 이상 입력해 주세요.');
    next.concepts = formatConcepts(changed.words);
    next.excludedLinks = changed.excludedLinks;
    return next.concepts === row.concepts && next.memo === row.memo && next.polarity === row.polarity
      ? row
      : remember(row, next);
  }
  if (action.kind === 'unlink') {
    const [a, b] = action.words;
    if (!hasLink(entry, a, b)) return row;
    return remember(row, { ...row, excludedLinks: [...(entry.excludedLinks ?? []), [a, b]] });
  }
  if (!words.some((w) => action.words.includes(w))) return row;
  if (action.kind === 'delete' && action.whole)
    return remember(row, { ...row, selected: false, excluded: true });
  const target = action.kind === 'delete' ? undefined : normalizeWord(action.target);
  const rename = (w: string) => (action.words.includes(w) ? target : w);
  const remaining = [...new Set(words.flatMap((w) => rename(w) ?? []))];
  if (remaining.length === words.length && remaining.every((w, i) => words[i] === w)) return row;
  const excluded = remaining.length < 2;
  return remember(row, {
    ...row,
    concepts: formatConcepts(remaining),
    polarity: rename(words[0]) ? entry.polarity : undefined,
    excludedLinks: remapLinks(entry, rename),
    selected: !excluded && row.selected,
    excluded,
  });
}

// Use the actual map slice for eligibility and the complete archive for storage.
// An unchecked record in a history map must keep its clipboard selection.
export function planMapEdit({ items, entries }: Scope, action: Command): Patch {
  const allowed = new Map(entries.map((e) => [e.id, e.bookId]));
  const vocabulary = new Set(entries.flatMap((e) => e.words));
  if (action.kind !== 'edit' && (!action.words.length || action.words.some((w) => !vocabulary.has(w))))
    throw Error('지도에서 개념을 선택하세요.');
  if (action.kind === 'rename') {
    const target = normalizeWord(action.target);
    if (!target || target.length > 60 || /[,，、\u0000-\u001f\u007f-\u009f]/u.test(target))
      throw Error('쉼표 없이 이름 하나를 1~60자로 입력해 주세요.');
    if (target === action.words[0]) throw Error('다른 이름을 입력해 주세요.');
    if (vocabulary.has(target)) throw Error('이미 있는 이름입니다. 두 개념을 선택하고 병합하세요.');
  }
  if (action.kind === 'merge' && !action.words.includes(action.target))
    throw Error('남길 이름을 선택해 주세요.');
  if (action.kind === 'link' || action.kind === 'unlink') {
    const [a, b] = action.words;
    if (action.words.length !== 2 || a === b) throw Error('두 개념을 선택하세요.');
    if (action.kind === 'link' && entries.some((e) => hasLink(e, a, b)))
      throw Error('이미 연결된 개념입니다.');
  }
  const changes: Patch['changes'] = [];
  const before: Analysis[] = [],
    after: Analysis[] = [];
  for (const item of items) {
    const start = changes.length;
    const rows = item.rows.map((row) => {
      if (row.excluded || allowed.get(row.id) !== item.id) return row;
      const next = editRow(row, action);
      if (next !== row) changes.push({ previous: row, next });
      return next;
    });
    if (
      action.kind === 'link' &&
      item.id === action.destination &&
      entries.some((e) => e.bookId === item.id)
    ) {
      const next = makeRow(undefined, { words: action.words, memo: '' });
      rows.push(next);
      changes.push({ next });
    }
    if (changes.length === start) continue;
    before.push(item);
    after.push({ ...item, rows, revision: crypto.randomUUID() });
  }
  if (!changes.length) throw Error('변경할 내용이 없습니다.');
  let extraWords: string[] = [];
  if (action.kind === 'delete' || action.kind === 'merge') {
    const changed = new Map(changes.map(({ next }) => [next.id, next]));
    const surviving = new Set(
      entries.flatMap((entry) => {
        const next = changed.get(entry.id);
        return !next ? entry.words : next.excluded ? [] : toEntry(next).words;
      }),
    );
    extraWords = [...vocabulary].filter(
      (w) =>
        !surviving.has(w) &&
        (!action.words.includes(w) || (action.kind === 'merge' && w === action.target)),
    );
  }
  return {
    before,
    after,
    affected: changes.length,
    extraWords,
    excluded: changes.filter((c) => c.next.excluded).length,
    changes,
  };
}

export type Undo = Pick<Patch, 'before' | 'after'>;

export function planExclusions(scope: Scope, excluded: readonly string[]) {
  if (!excluded.length) return;
  const blocked = new Set(excluded.map(spelling));
  const words = [...new Set(scope.entries.flatMap((entry) => entry.words))].filter((w) =>
    blocked.has(spelling(w)),
  );
  if (!words.length) return;
  return planMapEdit(scope, { kind: 'delete', words, whole: false });
}
export function currentVersion(items: Analysis[], expected: Analysis[]) {
  return expected.every((old) =>
    items.some((item) => item.id === old.id && item.revision === old.revision),
  );
}

// Rebase only the most recent preceding change for each source. Never reuse
// an old revision, even when the contents match, to protect other open tabs.
export function undoMapEdit(stack: Undo[], items: Analysis[]) {
  const last = stack.at(-1);
  if (!last || !currentVersion(items, last.after))
    throw Error('다른 창에서 편집한 자료는 되돌릴 수 없습니다.');
  const restored = last.before.map((item) => ({ ...item, revision: crypto.randomUUID() }));
  const previous = stack.slice(0, -1).map((step) => ({
    ...step,
    after: step.after.map((item) => {
      const i = last.before.findIndex((old) => old.id === item.id && old.revision === item.revision);
      return i < 0 ? item : restored[i];
    }),
  }));
  return { before: last.after, after: restored, previous };
}
