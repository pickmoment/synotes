import { formatConcepts } from '@synotes/shared';
import { reviseConcepts, type Suggestion } from '@synotes/shared/analysis/suggestions.ts';
import { toEntry, type Row } from './records.ts';

export type { Suggestion };

export type Plan = Map<
  string,
  { concepts: string; excluded: boolean; excludedLinks?: Row['excludedLinks']; polarity?: Row['polarity'] }
>;

export function planSelection(rows: Row[], suggestions: Suggestion[]): Plan {
  const changes: Plan = new Map();
  const byId = new Map(suggestions.map((item) => [item.id, item]));
  for (const row of rows) {
    if (!row.selected || row.excluded) continue;
    const next = reviseConcepts(toEntry(row), byId.get(row.id));
    if (next)
      changes.set(row.id, {
        concepts: formatConcepts(next.words),
        polarity: next.polarity,
        excluded: next.words.length < 2,
        excludedLinks: next.excludedLinks,
      });
  }
  return changes;
}

// The review, comparison map, archive and clipboard all project the same changes.
export function applySelection(rows: Row[], plan: Plan): Row[] {
  return rows.map((row) => {
    const change = plan.get(row.id);
    if (!change || !row.selected || row.excluded) return row;
    return {
      ...row,
      ...change,
      selected: !change.excluded,
      beforeSelection: row.beforeSelection ?? row.concepts,
      beforeSelectionPolarity:
        row.beforeSelection === undefined ? row.polarity : row.beforeSelectionPolarity,
      beforeSelectionLinks:
        row.beforeSelection === undefined ? row.excludedLinks : row.beforeSelectionLinks,
    };
  });
}

export function restoreSelection(row: Row, extracted = false): Row {
  const concepts = extracted ? row.extractedConcepts : row.beforeSelection;
  if (concepts === undefined) return row;
  return {
    ...row,
    concepts,
    memo: extracted ? (row.extractedMemo ?? row.memo) : row.memo,
    selected: row.excluded || row.selected,
    beforeSelection: undefined,
    polarity: extracted ? undefined : row.beforeSelectionPolarity,
    beforeSelectionPolarity: undefined,
    excludedLinks: extracted ? undefined : row.beforeSelectionLinks,
    beforeSelectionLinks: undefined,
    excluded: undefined,
  };
}
