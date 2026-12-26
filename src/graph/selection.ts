import { planConcept } from '../concepts/actions.ts';
import type { Library } from '../data/library.ts';

export type NodeSelection = {
  many: boolean;
  words: string[];
  focus?: string;
  entryId?: string;
  fromEdge?: boolean;
};
export const idle: NodeSelection = { many: false, words: [] };
export function toggleNode(words: string[], word: string) {
  return words.includes(word) ? words.filter((w) => w !== word) : [...words, word];
}

export function affectedRecords(library: Library, words: string[], keep: string) {
  const sources = new Set(words);
  sources.delete(keep);
  return library.entries.filter((entry) => entry.words.some((w) => sources.has(w))).length;
}

export function mergeNodes(library: Library, words: string[], keep: string) {
  const sources = new Set(words);
  if (!sources.delete(keep) || !sources.size || sources.size !== words.length - 1)
    throw Error('서로 다른 개념을 선택하고 남길 이름을 정해 주세요.');
  const affected = affectedRecords(library, words, keep);
  // Compose immutable plans. Only the final snapshot is committed to IndexedDB and undo.
  let next = library;
  for (const source of sources) {
    next = planConcept(next, source, { kind: 'merge', target: keep }).next;
  }
  return { next, affected };
}
