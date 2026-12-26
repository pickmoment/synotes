import { graphOf, type Entry, type Library, type Notebook } from '../data/index.ts';

type Network = Map<string, Map<string, number>>;

export type ConceptGroup = {
  words: string[];
  name: string;
  weight: number;
  candidates: Entry[];
};

type Duplicate = { words: [string, string]; kind: 'spelling' | 'format' };

const normalize = (word: string) => word.trim().normalize('NFC');
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function sumWeights(weights: Iterable<number>) {
  let total = 0;
  for (const weight of weights) total += weight;
  return total;
}

function connectedComponents(words: string[], network: Network) {
  const remaining = new Set(words);
  const components: string[][] = [];
  for (const start of words) {
    if (!remaining.delete(start)) continue;
    const component = [start];
    for (const word of component) {
      for (const neighbor of network.get(word)!.keys()) {
        if (remaining.delete(neighbor)) component.push(neighbor);
      }
    }
    components.push(component.sort(compare));
  }
  return components;
}

function communities(component: string[], network: Network): string[][] {
  const degrees = new Map(component.map((word) => [word, sumWeights(network.get(word)!.values())]));
  const totalDegree = sumWeights(degrees.values());
  const membership = new Map(component.map((word, i) => [word, i]));
  const volume = component.map((word) => degrees.get(word)!);
  let moved = true;
  // Move a word only when the weighted modularity of its connected component improves.
  while (moved) {
    moved = false;
    for (const word of component) {
      const degree = degrees.get(word)!;
      const original = membership.get(word)!;
      const weights = new Map<number, number>();
      for (const [neighbor, weight] of network.get(word)!) {
        const group = membership.get(neighbor)!;
        weights.set(group, (weights.get(group) ?? 0) + weight);
      }

      volume[original] -= degree;
      const score = (group: number) => (weights.get(group) ?? 0) * totalDegree - degree * volume[group];
      let best = original;
      let bestScore = score(original);
      for (const group of weights.keys()) {
        const alternative = score(group);
        if (alternative > bestScore || (alternative === bestScore && best !== original && group < best)) {
          best = group;
          bestScore = alternative;
        }
      }
      membership.set(word, best);
      volume[best] += degree;
      if (best !== original) moved = true;
    }
  }

  const byGroup = new Map<number, string[]>();
  for (const [word, group] of membership) {
    const words = byGroup.get(group) ?? [];
    words.push(word);
    byGroup.set(group, words);
  }
  // Moving a bridge vertex can separate the remaining words in its previous community.
  return [...byGroup.values()].flatMap((words) => connectedComponents(words, network));
}

function duplicateWords(words: string[]): Duplicate[] {
  const variants = new Map<string, string[]>();
  const results: Duplicate[] = [];
  for (const word of words) {
    const key = word.toLowerCase().replace(/\s/gu, '').normalize('NFC');
    const matches = variants.get(key) ?? [];
    for (const match of matches) results.push({ kind: 'format', words: [match, word] });
    matches.push(word);
    variants.set(key, matches);
  }

  const spelling = new Set<string>();
  const substitutions = new Map<string, string[]>();
  function addSpelling(left: string, right: string) {
    const [a, b] = [left, right].sort(compare);
    const pair = JSON.stringify([a, b]);
    if (spelling.has(pair)) return;
    spelling.add(pair);
    for (const first of variants.get(a)!) {
      for (const second of variants.get(b)!) {
        const words: [string, string] = compare(first, second) < 0 ? [first, second] : [second, first];
        results.push({ kind: 'spelling', words });
      }
    }
  }

  // Compare decomposed characters so a mistyped Hangul vowel or consonant counts as one edit.
  const spellingKeys = new Set([...variants.keys()].map((word) => word.normalize('NFD')));
  for (const key of spellingKeys) {
    const letters = Array.from(key);
    if (letters.length < 4) continue;
    for (let index = 0; index < letters.length; index++) {
      const prefix = letters.slice(0, index).join('');
      const removed = prefix + letters.slice(index + 1).join('');
      if (letters.length > 4 && spellingKeys.has(removed)) {
        addSpelling(key.normalize('NFC'), removed.normalize('NFC'));
      }

      const shape = `${index}:${removed}`;
      const matches = substitutions.get(shape) ?? [];
      for (const match of matches) addSpelling(key.normalize('NFC'), match.normalize('NFC'));
      matches.push(key);
      substitutions.set(shape, matches);

      if (index + 1 < letters.length && letters[index] !== letters[index + 1]) {
        const swapped = prefix + letters[index + 1] + letters[index] + letters.slice(index + 2).join('');
        if (spellingKeys.has(swapped)) addSpelling(key.normalize('NFC'), swapped.normalize('NFC'));
      }
    }
  }
  return results.sort(
    (a, b) => compare(a.kind, b.kind) || compare(a.words[0], b.words[0]) || compare(a.words[1], b.words[1]),
  );
}

export function analyzeLibrary(library: Library) {
  const graph = graphOf(library.entries);
  const counts = new Map(graph.nodes.map(({ word, count }) => [word, count]));
  const words = [...counts.keys()].sort(compare);
  const network: Network = new Map(words.map((word) => [word, new Map()]));
  for (const { source, target, weight } of graph.links) {
    network.get(source)!.set(target, weight);
    network.get(target)!.set(source, weight);
  }
  const linked = words.filter((word) => network.get(word)!.size > 0);
  const groups: ConceptGroup[] = connectedComponents(linked, network)
    .flatMap((component) => communities(component, network))
    .filter((group) => group.length > 1)
    .map((group) => {
      const members = new Set(group);
      const strength = new Map(
        group.map((word) => [
          word,
          sumWeights(
            [...network.get(word)!]
              .filter(([neighbor]) => members.has(neighbor))
              .map(([, weight]) => weight),
          ),
        ]),
      );
      const words = group.sort(
        (a, b) => strength.get(b)! - strength.get(a)! || counts.get(b)! - counts.get(a)! || compare(a, b),
      );
      return {
        words,
        name: words
          .slice(0, 2)
          .join(' · ')
          .slice(0, 50)
          .replace(/[\ud800-\udbff]$/u, '')
          .trimEnd(),
        weight: sumWeights(strength.values()) / 2,
        candidates: [],
      };
    })
    .sort((a, b) => b.weight - a.weight || compare(a.name, b.name));

  const groupOf = new Map(groups.flatMap((group) => group.words.map((word) => [word, group] as const)));
  const unfiled = library.entries.filter((entry) => entry.inbox);
  for (const entry of unfiled) {
    const group = groupOf.get(normalize(entry.words[0]));
    if (group && entry.words.every((word) => groupOf.get(normalize(word)) === group)) {
      group.candidates.push(entry);
    }
  }
  return {
    groups,
    unfiled,
    isolated: words.filter((word) => network.get(word)!.size === 0),
    withoutMemo: library.entries.filter((entry) => !entry.memo.trim()),
    duplicates: duplicateWords(words),
  };
}

export function createSuggestedNotebook(library: Library, words: string[], book: Notebook): Library {
  const members = new Set(words);
  const eligible = (entry: Entry) =>
    entry.inbox && entry.words.every((word) => members.has(normalize(word)));
  if (!library.entries.some(eligible)) throw new Error('이동할 미분류 기록이 없어요.');
  if (library.books.some(({ name }) => name.trim().normalize('NFC') === book.name)) {
    throw new Error('이미 사용 중인 노트 이름입니다.');
  }
  return {
    ...library,
    books: [...library.books, book],
    entries: library.entries.map((entry) => {
      if (!eligible(entry)) return entry;
      const moved = { ...entry, bookId: book.id };
      delete moved.inbox;
      return moved;
    }),
  };
}
