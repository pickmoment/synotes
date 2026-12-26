import type { Row } from './records.ts';
import type { Source } from './source.ts';

export type Analysis = {
  id: string;
  createdAt: number;
  kind: 'local' | 'ai' | 'manual';
  rows: Row[];
  revision: string;
  request?: string;
  url?: string;
};

export function analysis(rows: Row[], kind: Analysis['kind'], item?: Source): Analysis {
  const request =
    item?.title ||
    item?.text
      .trim()
      .split(/[\r\n]/u, 1)[0]
      .slice(0, 80)
      .replace(/[\uD800-\uDBFF]$/u, '');
  return {
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    kind,
    rows,
    revision: crypto.randomUUID(),
    request,
    url: item?.source,
  };
}

export function heading(item: Analysis) {
  const row = item.rows[0];
  return (
    item.request ||
    row.title?.trim() ||
    row.excerpt?.slice(0, 80) ||
    row.concepts.trim() ||
    row.beforeMap?.concepts.trim() ||
    row.memo.trim().slice(0, 60) ||
    '새 기록'
  );
}

export function findAnalyses(items: Analysis[], search: string) {
  const query = search.trim().normalize('NFC').toLowerCase();
  return items
    .filter(
      (item) =>
        !query ||
        item.request?.normalize('NFC').toLowerCase().includes(query) ||
        item.url?.toLowerCase().includes(query) ||
        item.rows.some((row) =>
          [row.title, row.group, row.concepts, row.memo, row.source].some((value) =>
            value?.normalize('NFC').toLowerCase().includes(query),
          ),
        ),
    )
    .sort((a, b) => b.createdAt - a.createdAt);
}

// A review can span several sources. Only write the documents whose rows changed.
export function reviewChanges(open: Analysis[], rows: Row[]) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const changes: Analysis[] = [];
  for (const item of open) {
    if (item.rows.every((row) => byId.get(row.id) === row)) continue;
    const next = item.rows.flatMap((row) => byId.get(row.id) ?? []);
    changes.push({ ...item, rows: next, revision: crypto.randomUUID() });
  }
  return changes;
}
