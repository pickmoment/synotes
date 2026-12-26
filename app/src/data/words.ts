import { excluded, uniqueWords } from '@synotes/shared/graph';
export { graphOf, hasLink } from '@synotes/shared/graph';
import type { Entry } from './library.ts';
import { parseConcepts } from '@synotes/shared';

import { matchesWord } from '@synotes/shared/map/search.ts';
export { matchesWord };

export function parseWords(input: string): string[] {
  return uniqueWords(input.split(/\r\n?|\n/u).flatMap(parseConcepts));
}

export function suggest(entries: Entry[], chosen: string[], query: string): string[] {
  const selected = new Set(uniqueWords(chosen));
  const scores = new Map<string, { frequency: number; cooccurrence: number }>();

  for (const entry of entries) {
    const words = uniqueWords(entry.words);
    const shared = words.filter((word) => selected.has(word));
    for (const word of words) {
      if (selected.has(word)) continue;

      const score = scores.get(word) ?? { frequency: 0, cooccurrence: 0 };
      score.frequency += 1;
      score.cooccurrence += shared.filter((w) => !excluded(entry, w, word)).length;
      scores.set(word, score);
    }
  }

  return [...scores]
    .filter(([word]) => matchesWord(word, query))
    .sort(
      ([wordA, a], [wordB, b]) =>
        b.cooccurrence - a.cooccurrence || b.frequency - a.frequency || wordA.localeCompare(wordB, 'ko'),
    )
    .map(([word]) => word);
}
