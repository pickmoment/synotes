export function uniqueWords(words: string[]): string[] {
  return [...new Set(words.map((word) => word.trim().normalize('NFC')).filter(Boolean))];
}

type GraphEntry = { words: string[]; bookId?: string; excludedLinks?: [string, string][] };

// After a merge, a pair stays disconnected only if every original pair was disconnected.
export function remapLinks(entry: GraphEntry, rename: (word: string) => string | undefined) {
  if (!entry.excludedLinks?.length) return;
  const counts = new Map<string, number>();
  for (const word of entry.words) {
    const next = rename(word);
    if (next) counts.set(next, (counts.get(next) ?? 0) + 1);
  }
  const blocked = new Map<string, { pair: [string, string]; count: number }>();
  for (const [a, b] of entry.excludedLinks) {
    const x = rename(a),
      y = rename(b);
    if (!x || !y || x === y) continue;
    const pair: [string, string] = x < y ? [x, y] : [y, x];
    const key = JSON.stringify(pair);
    blocked.set(key, { pair, count: (blocked.get(key)?.count ?? 0) + 1 });
  }
  const pairs = [...blocked.values()]
    .filter(({ pair: [x, y], count }) => count === counts.get(x)! * counts.get(y)!)
    .map(({ pair }) => pair);
  return pairs.length ? pairs : undefined;
}

export function excluded(entry: GraphEntry, a: string, b: string) {
  return entry.excludedLinks?.some(([x, y]) => (a === x && b === y) || (a === y && b === x));
}

export function hasLink(entry: GraphEntry, a: string, b: string) {
  return entry.words.includes(a) && entry.words.includes(b) && !excluded(entry, a, b);
}

export function graphOf(entries: GraphEntry[]): {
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
      const bookId = entry.bookId ?? '';
      node.books.set(bookId, (node.books.get(bookId) ?? 0) + 1);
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
