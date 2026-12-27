import { remapLinks } from '../graph.ts';
import type { TextEntry } from '../index.ts';

export type Suggestion = {
  id: string;
  core: string[];
  bridge: string[];
  edits: { word: string; into?: string; checked: boolean }[];
};

export function reviseConcepts(entry: TextEntry, proposal?: Suggestion) {
  const edits = proposal?.edits.filter((e) => e.checked);
  if (!edits?.length) return;
  const replacements = new Map(edits.map((e) => [e.word, e.into]));
  const rename = (word: string) => (replacements.has(word) ? replacements.get(word) : word);
  const words = [...new Set(entry.words.flatMap((word) => rename(word) ?? []))];
  const result = { ...entry, words, excludedLinks: remapLinks(entry, rename) };
  if (!rename(entry.words[0])) delete result.polarity;
  return result;
}
