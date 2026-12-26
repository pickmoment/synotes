import { spelling } from './words.ts';

export const defaultCompounds = [
  '기계 학습',
  '인공 지능',
  '자연어 처리',
  '딥 러닝',
  '강화 학습',
  '간격 반복',
  '장기 기억',
  '단기 기억',
  '작업 기억',
  '인출 연습',
];

export function compoundDictionary(words: readonly string[] = defaultCompounds) {
  const names = new Map<string, string>();
  const prefixes = new Set<string>();
  for (const word of words) {
    const key = spelling(word);
    names.set(key, word);
    for (let i = 1; i < key.length; i++) prefixes.add(key.slice(0, i));
  }
  return { names, prefixes };
}

type Dictionary = ReturnType<typeof compoundDictionary>;
const particles =
  /^(?:은|는|이|가|을|를|의|과|와|도|만|에|에서|에게|한테|부터|까지|으로|로|보다|처럼|이나|나|에는|에도|에서의|에서는|에서도|에서만|으로는|로는|으로도|로도|으로서|로서|이라도|마다|조차|마저|이다|입니다|이며|이고|라는|이라는)$/u;

// Match complete, adjacent words in the source before noun extraction can
// discard modifiers. A particle may follow the final word, never an inner one.
export function* compoundParts(text: string, dictionary: Dictionary) {
  const { names, prefixes } = dictionary;
  let offset = 0;
  if (names.size) {
    const tokens = [...text.matchAll(/[\p{L}\p{M}\p{N}+#]+/gu)];
    for (let i = 0; i < tokens.length; i++) {
      const start = tokens[i].index;
      let best: { word: string; last: number; end: number } | undefined;
      for (let j = i; j < tokens.length; j++) {
        const token = tokens[j];
        if (j > i && token.index !== tokens[j - 1].index + tokens[j - 1][0].length + 1) break;
        if (j > i && text[token.index - 1] !== ' ') break;
        const end = token.index + token[0].length;
        if (end - start > 124) break;
        const raw = text.slice(start, end);
        const key = spelling(raw);
        let name = names.get(key);
        let surface = raw;
        if (!name) {
          for (let length = 1; length <= 3 && length < token[0].length; length++) {
            if (!particles.test(raw.slice(-length))) continue;
            surface = raw.slice(0, -length);
            name = names.get(spelling(surface));
            if (name) break;
          }
        }
        if (name) {
          // Preserve the historical first spelling for the bundled dictionary.
          best = { word: defaultCompounds.includes(name) ? surface : name, last: j, end };
        }
        if (!prefixes.has(key)) break;
      }
      if (!best) continue;
      if (start > offset) yield { text: text.slice(offset, start) };
      yield { text: best.word, compound: true };
      i = best.last;
      offset = best.end;
    }
  }
  if (offset < text.length) yield { text: text.slice(offset) };
}
