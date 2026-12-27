import {
  formatText,
  formatConcepts,
  parseConcepts,
  type Polarity,
  validateEntry,
  memoWithSource,
  type TextEntry,
} from '@synotes/shared';
import type { Source } from './source.ts';

export type Row = {
  polarity?: Polarity;
  id: string;
  selected: boolean;
  extractedConcepts?: string;
  extractedMemo?: string;
  excludedLinks?: [string, string][];
  beforeMap?: Pick<
    Row,
    | 'concepts'
    | 'memo'
    | 'polarity'
    | 'selected'
    | 'excludedLinks'
    | 'beforeSelection'
    | 'beforeSelectionLinks'
    | 'beforeSelectionPolarity'
  >;
  beforeSelection?: string;
  beforeSelectionPolarity?: Polarity;
  beforeSelectionLinks?: [string, string][];
  excluded?: boolean;
  concepts: string;
  memo: string;
  group?: string;
  title?: string;
  source?: string;
  excerpt?: string;
  sentence?: number;
};

export function makeRow(item?: Source, entry?: TextEntry & { excerpt?: string; sentence?: number }): Row {
  let memo = entry?.memo ?? '';
  const available =
    2000 - (item?.source ? memoWithSource({ source: item.source, memo: '' }).length + 1 : 0);
  if (entry?.sentence && available > 0 && memo.length > available)
    memo = memo.slice(0, available - 1).replace(/[\uD800-\uDBFF]$/u, '') + '…';
  return {
    id: crypto.randomUUID(),
    selected: true,
    polarity: entry ? entry.polarity : 'positive',
    concepts: formatConcepts(entry?.words ?? []),
    ...(entry?.excludedLinks?.length && { excludedLinks: entry.excludedLinks }),
    extractedConcepts: entry?.sentence ? formatConcepts(entry.words) : undefined,
    extractedMemo: entry?.sentence ? memo : undefined,
    memo,
    sentence: entry?.sentence,
    title: item?.title,
    source: item?.source,
    group: entry?.group,
    excerpt: entry?.excerpt,
  };
}

export function toEntry(row: Row): TextEntry {
  const words = parseConcepts(row.concepts);
  const pairs = row.excludedLinks?.filter(([a, b]) => words.includes(a) && words.includes(b));
  return {
    words,
    ...(row.polarity && { polarity: row.polarity }),
    ...(pairs?.length && { excludedLinks: pairs }),
    memo: row.memo.trim(),
    title: row.title?.trim() || undefined,
    group: row.group?.trim() || undefined,
    source: row.source?.trim() || undefined,
  };
}

export function preview(rows: Row[]) {
  const selected = rows.filter((row) => row.selected && !row.excluded);
  const entries = selected.map(toEntry);
  const errors = new Map<string, string>();
  entries.forEach((entry, i) => {
    const error = validateEntry(entry);
    if (error) errors.set(selected[i].id, error);
  });
  return {
    errors,
    count: entries.length,
    records: entries.flatMap((entry, i) =>
      errors.has(selected[i].id) ? [] : [{ ...entry, id: selected[i].id }],
    ),
    text: errors.size ? '' : formatText(entries),
  };
}
