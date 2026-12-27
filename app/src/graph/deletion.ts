import { cleanupConcepts } from '../concepts/actions.ts';
import type { Entry, Library } from '../data/index.ts';

export type DeletionMode = 'nodes' | 'entries';

export function planDeletion(library: Library, words: string[], mode: DeletionMode) {
  const selected = new Set(words);
  const changes: { entry: Entry; remaining: string[] }[] = [];
  const entries: Entry[] = [];
  for (const entry of library.entries) {
    if (!entry.words.some((w) => selected.has(w))) {
      entries.push(entry);
      continue;
    }
    const remaining = mode === 'nodes' ? entry.words.filter((w) => !selected.has(w)) : [];
    changes.push({ entry, remaining });
    if (remaining.length) {
      const next = { ...entry, words: remaining };
      if (selected.has(entry.words[0])) delete next.polarity;
      entries.push(next);
    }
  }
  const surviving = new Set(entries.flatMap((e) => e.words));
  const extraWords = [...new Set(changes.flatMap((c) => c.entry.words))].filter(
    (w) => !selected.has(w) && !surviving.has(w),
  );
  return { next: cleanupConcepts({ ...library, entries }), changes, extraWords };
}
