import { compoundParts, compoundDictionary } from './compounds.ts';
import type { Garu, Token } from 'garu-ko';

let korean: Promise<Garu> | undefined;

// Lazy initialization keeps the analyzer out of the map and manual entry path.
function loadKorean() {
  korean ??= import('garu-ko')
    .then(({ Garu }) => Garu.load())
    .catch((error) => {
      korean = undefined;
      throw new Error('한국어 분석기를 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.', {
        cause: error,
      });
    });
  return korean;
}

const nounTags = new Set(['NNG', 'NNP', 'SL', 'SH']);
const suffixes = new Set(['성', '력', '화', '자', '감', '법', '량', '률', '율']);

function koreanNouns(text: string, tokens: Token[]) {
  // Garu offsets are Unicode code points. Morphemes of one whitespace-
  // delimited word share its span, including any trailing punctuation.
  const chars = [...text];
  const words: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const first = tokens[i];
    if (!nounTags.has(first.pos)) continue;
    const surface = chars.slice(first.start, first.end).join('');
    let word = first.text;
    while (i + 1 < tokens.length) {
      const next = tokens[i + 1];
      if (
        next.start !== first.start ||
        !(nounTags.has(next.pos) || next.pos === 'SN' || (next.pos === 'XSN' && suffixes.has(next.text))) ||
        !surface.includes(word + next.text)
      )
        break;
      word += next.text;
      i++;
    }
    // Keep action nouns such as 토론 in 토론했다, skip adjective stems (중요하다).
    if (tokens[i + 1]?.pos === 'XSA' || !surface.includes(word)) continue;
    words.push(word);
  }
  return words;
}

const filler =
  /^(?:것|수|등|때|이것|그것|저것|우리|나|그|이|때문|경우|the|an?|of|and|or|in|on|to|for|with|le|la|les|de|des|du|et|son|sa|un|une|der|die|das|und|el|los|las|y|en|は|を|が|に|の|で|と|する|です|ます)$/iu;

async function extractPart(text: string) {
  if (/\p{Script=Hangul}/u.test(text)) {
    const analyzer = await loadKorean();
    const result = analyzer.analyze(text);
    return koreanNouns(text, (Array.isArray(result) ? result[0] : result).tokens);
  }
  if (!/\p{L}/u.test(text)) return [];
  if (/^[\p{Script=Latin}\p{M}\p{N}\p{P}\p{S}\s]+$/u.test(text)) {
    const { default: nlp } = await import('compromise');
    const terms: string[] = nlp(text).match('#Noun').not('#Pronoun').terms().out('array');
    return terms.map((s) => s.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}+#]+$/gu, ''));
  }
  // Other scripts get editable word candidates, without consulting Chrome AI.
  const segments = new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text);
  return [...segments].filter((s) => s.isWordLike).map((s) => s.segment);
}

export async function extractNouns(
  excerpt: string,
  signal?: AbortSignal,
  dictionary = compoundDictionary(),
) {
  const words: string[] = [];
  const normalized = excerpt.normalize('NFC').replace(/\s+/gu, ' ').trim();
  for (const part of compoundParts(normalized, dictionary)) {
    signal?.throwIfAborted();
    if (part.compound) words.push(part.text);
    else await collectNouns(part.text.trim(), words, signal);
  }
  return words;
}

// Bound work per call even for pasted text without sentence punctuation.
async function collectNouns(text: string, words: string[], signal?: AbortSignal) {
  while (text) {
    signal?.throwIfAborted();
    let cut = text.length;
    if (cut > 2000) {
      const window = text.slice(0, 2000);
      cut = window.lastIndexOf(' ');
      if (cut < 1) {
        // A compact list may contain no spaces at all.
        cut = Math.max(...[',', '·', '、', '，'].map((sep) => window.lastIndexOf(sep))) + 1;
        if (!cut) cut = /[\uD800-\uDBFF]$/u.test(window) ? 1999 : 2000;
      }
    }
    const part = text.slice(0, cut);
    for (const word of await extractPart(part)) {
      if (
        word.length <= 60 &&
        /\p{L}/u.test(word) &&
        !/[,，、|\p{Cc}]/u.test(word) &&
        !filler.test(word) &&
        part.includes(word)
      )
        words.push(word);
    }
    text = text.slice(cut).trimStart();
    if (text) await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
}
