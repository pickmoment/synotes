import type { Entry, Library } from '../data/library.ts';
import { matchesWord, suggest } from '../data/words.ts';

const clean = (word: string) => word.trim().normalize('NFC');
const unique = (words: string[]) => [...new Set(words.map(clean).filter(Boolean))];
const vocabulary = (library: Library) => new Set(library.entries.flatMap((e) => e.words.map(clean)));

export function resolveAliases(words: string[], library: Library) {
  const aliases = new Map(library.aliases?.map(({ alias, word }) => [clean(alias), clean(word)]));
  return unique(words.map((w) => aliases.get(clean(w)) ?? w));
}

export function suggestWithAliases(library: Library, entries: Entry[], chosen: string[], query: string) {
  const selected = resolveAliases(chosen, library);
  if (!query.trim() || !library.aliases?.length) return suggest(entries, selected, query);
  const hits = new Set(library.aliases.filter((a) => matchesWord(a.alias, query)).map((a) => a.word));
  return suggest(entries, selected, '').filter((w) => hits.has(w) || matchesWord(w, query));
}

type Pair = [string, string];
function withExclusions(entry: Entry, pairs: Pair[]): Entry {
  if (pairs.length) return { ...entry, excludedLinks: pairs };
  const copy = { ...entry };
  delete copy.excludedLinks;
  return copy;
}

export function cleanupConcepts(library: Library): Library {
  const names = vocabulary(library);
  const next = { ...library };
  if (library.aliases)
    next.aliases = library.aliases.filter((a) => names.has(a.word) && !names.has(a.alias));
  if (library.clusters)
    next.clusters = library.clusters
      .map((c) => ({ ...c, words: c.words.filter((w) => names.has(w)) }))
      .filter((c) => c.words.length);
  next.entries = library.entries.map((e) => {
    if (!e.excludedLinks) return e;
    const words = new Set(e.words.map(clean));
    return withExclusions(
      e,
      e.excludedLinks.filter(([a, b]) => a !== b && words.has(a) && words.has(b)),
    );
  });
  return next;
}

const blocked = (e: Entry, a: string, b: string) =>
  e.excludedLinks?.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
const replace = (words: string[], source: string, target: string) =>
  unique(words.map((w) => (clean(w) === source ? target : w)));

export function renameEntry(e: Entry, source: string, target: string): Entry {
  const words = replace(e.words, source, target);
  if (!e.excludedLinks?.length) return { ...e, words };
  const merged = e.words.map(clean).includes(target);
  const exclusions: Pair[] = [];
  // Two original edges collapse to one. Either active edge keeps that connection alive.
  for (const [i, a] of words.entries()) {
    for (const b of words.slice(i + 1)) {
      if (a === target || b === target) {
        const other = a === target ? b : a;
        if (!blocked(e, source, other) || (merged && !blocked(e, target, other))) continue;
      } else if (!blocked(e, a, b)) continue;
      exclusions.push(a < b ? [a, b] : [b, a]);
    }
  }
  return withExclusions({ ...e, words }, exclusions);
}

export type ConceptEdit =
  | { kind: 'rename' | 'merge' | 'alias' | 'unalias' | 'unlink'; target: string }
  | { kind: 'split'; target: string; ids: string[] }
  | { kind: 'link'; target: string; bookId: string; inbox?: boolean };

// Imported records can retain padding or decomposed letters. Persist references
// with the same spelling that graphOf uses for their endpoints.
export function normalizeImportedWords(library: Library): Library {
  if (!library.entries.some((e) => e.words.some((w) => w !== clean(w)))) return library;
  const normalized: Library = {
    ...library,
    entries: library.entries.map((e) => {
      if (e.words.every((w) => w === clean(w))) return e;
      const entry = { ...e, words: e.words.map(clean) };
      if (e.excludedLinks) entry.excludedLinks = e.excludedLinks.map(([a, b]) => [clean(a), clean(b)]);
      return entry;
    }),
  };
  if (library.aliases) normalized.aliases = library.aliases.map((a) => ({ ...a, word: clean(a.word) }));
  if (library.clusters)
    normalized.clusters = library.clusters.map((c) => ({ ...c, words: unique(c.words) }));
  return normalized;
}

export function planConcept(library: Library, source: string, edit: ConceptEdit) {
  library = normalizeImportedWords(library);
  const names = vocabulary(library);
  source = clean(source);
  if (!names.has(source)) throw Error('정리할 개념을 선택해 주세요.');
  const raw = clean(edit.target);
  if (!raw || raw.length > 60 || /[,，、\u0000-\u001f\u007f-\u009f]/u.test(raw))
    throw Error('쉼표 없이 이름 하나를 1~60자로 입력해 주세요.');
  const aliases = library.aliases ?? [];
  const target = edit.kind === 'link' || edit.kind === 'merge' ? resolveAliases([raw], library)[0] : raw;
  if (target === source) throw Error('다른 이름을 입력해 주세요.');
  const next: Library = { ...library, version: 2 };
  const selected = library.entries.filter((e) => e.words.map(clean).includes(source));
  const result = (affected: number, word = source) => ({ next, affected, word, target });
  if (edit.kind === 'unalias') {
    next.aliases = aliases.filter((a) => a.alias !== target || a.word !== source);
    if (next.aliases.length === aliases.length) throw Error('해당 별칭이 없습니다.');
    return result(0);
  }
  if (edit.kind === 'link') {
    if (!library.books.some((b) => b.id === edit.bookId)) throw Error('저장할 노트를 선택해 주세요.');
    const entry: Entry = {
      id: crypto.randomUUID(),
      bookId: edit.bookId,
      words: [source, target],
      memo: '',
      createdAt: new Date().toISOString(),
    };
    if (edit.inbox) entry.inbox = true;
    next.entries = [entry, ...library.entries];
    return result(1);
  }
  if (edit.kind === 'unlink') {
    let count = 0;
    next.entries = library.entries.map((e) => {
      const words = e.words.map(clean);
      if (!words.includes(source) || !words.includes(target) || blocked(e, source, target)) return e;
      count++;
      const pair: Pair = source < target ? [source, target] : [target, source];
      return withExclusions(e, [...(e.excludedLinks ?? []), pair]);
    });
    if (!count) throw Error('이미 해제된 연결입니다.');
    return result(count);
  }
  if (edit.kind === 'merge') {
    if (!names.has(target)) throw Error('병합할 기존 개념을 선택해 주세요.');
  } else if (names.has(target) || aliases.some((a) => a.alias === target)) {
    throw Error('이미 등록된 개념이나 별칭입니다.');
  }
  if (edit.kind === 'alias') {
    next.aliases = [...aliases, { word: source, alias: target }];
    return result(0);
  }
  const ids = new Set(selected.map((e) => e.id));
  if (edit.kind === 'split') {
    const subset = new Set(edit.ids);
    if (!subset.size || subset.size >= ids.size || edit.ids.some((id) => !ids.has(id)))
      throw Error('원래 개념에 기록을 하나 이상 남기고 분리할 기록을 선택해 주세요.');
    next.entries = library.entries.map((e) => (subset.has(e.id) ? renameEntry(e, source, target) : e));
    return result(subset.size, target);
  }
  next.entries = library.entries.map((e) => (ids.has(e.id) ? renameEntry(e, source, target) : e));
  if (library.aliases || edit.kind === 'merge') {
    next.aliases = aliases.map((a) => (a.word === source ? { ...a, word: target } : a));
    if (edit.kind === 'merge') next.aliases.push({ word: target, alias: source });
  }
  if (library.clusters)
    next.clusters = library.clusters.map((c) => ({ ...c, words: replace(c.words, source, target) }));
  return result(ids.size, target);
}
