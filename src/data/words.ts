import type { Entry } from './library.ts';

const hangulInitials = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';

function uniqueWords(words: string[]): string[] {
  return [...new Set(words.map((word) => word.trim().normalize('NFC')).filter(Boolean))];
}

export function parseWords(input: string): string[] {
  return uniqueWords(input.split(/[,，、\r\n]+/u));
}

function excluded(entry: Entry, a: string, b: string) {
  return entry.excludedLinks?.some(([x, y]) => (a === x && b === y) || (a === y && b === x));
}

export function hasLink(entry: Entry, a: string, b: string) {
  return entry.words.includes(a) && entry.words.includes(b) && !excluded(entry, a, b);
}

export function graphOf(entries: Entry[]): {
  nodes: { word: string; count: number; bookId: string }[];
  links: { source: string; target: string; weight: number }[];
} {
  const words = new Map<string, { count: number; books: Map<string, number> }>();
  const pairs = new Map<string, Map<string, number>>();

  for (const entry of entries) {
    const entryWords = uniqueWords(entry.words).sort();
    for (const [index, word] of entryWords.entries()) {
      const node = words.get(word) ?? { count: 0, books: new Map<string, number>() };
      node.count += 1;
      node.books.set(entry.bookId, (node.books.get(entry.bookId) ?? 0) + 1);
      words.set(word, node);

      const targets = pairs.get(word) ?? new Map<string, number>();
      for (let next = index + 1; next < entryWords.length; next += 1) {
        const target = entryWords[next];
        if (excluded(entry, word, target)) continue;
        targets.set(target, (targets.get(target) ?? 0) + 1);
      }
      pairs.set(word, targets);
    }
  }

  const nodes = Array.from(words, ([word, node]) => {
    let bookId = '';
    let highestCount = 0;
    for (const [candidate, count] of node.books) {
      if (count > highestCount) {
        bookId = candidate;
        highestCount = count;
      }
    }
    return { word, count: node.count, bookId };
  });
  const links = Array.from(pairs, ([source, targets]) =>
    Array.from(targets, ([target, weight]) => ({ source, target, weight })),
  ).flat();
  return { nodes, links };
}

export function matchesWord(word: string, query: string) {
  const match = query
    .trim()
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\u1100-\u1112]/gu, (letter) => hangulInitials[letter.charCodeAt(0) - 0x1100]);
  const lower = word.toLowerCase();
  if (lower.includes(match)) return true;
  const initials = lower.replace(
    /[가-힣]/gu,
    (letter) => hangulInitials[Math.floor((letter.charCodeAt(0) - 0xac00) / 588)],
  );
  return initials.includes(match);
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
