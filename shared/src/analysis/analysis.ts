import type { TextEntry } from '../index.ts';
import { harmonize, spelling } from './words.ts';
import { extractNouns } from './morphology.ts';
import { compoundDictionary } from './compounds.ts';

export type AnalysisEntry = TextEntry & { excerpt: string; paragraph: number; sentence: number };

type Options = {
  signal?: AbortSignal;
  onProgress?: (message: string) => void;
  vocabulary?: Map<string, string>;
  excludedWords?: readonly string[];
  compoundWords?: readonly string[];
};
type Sentence = Pick<AnalysisEntry, 'excerpt' | 'paragraph' | 'sentence'>;

export function sentences(text: string): Sentence[] {
  const segmenter = new Intl.Segmenter('ko', { granularity: 'sentence' });
  const result: Sentence[] = [];
  const lines = text
    .split(/[\r\n]+/u)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const [index, line] of lines.entries()) {
    for (const { segment } of segmenter.segment(line)) {
      const excerpt = segment.trim();
      if (excerpt) result.push({ paragraph: index + 1, sentence: result.length + 1, excerpt });
    }
  }
  return result;
}

export async function analyze(text: string, options: Options = {}): Promise<AnalysisEntry[]> {
  const { signal, onProgress, vocabulary = new Map<string, string>() } = options;
  signal?.throwIfAborted();
  if (!text.trim()) throw new Error('분석할 본문을 입력하세요.');
  const input = sentences(text);
  const blocked = new Set(options.excludedWords?.map(spelling));
  const compounds = compoundDictionary(options.compoundWords);
  const results: AnalysisEntry[] = [];
  let lastYield = performance.now();
  for (const [i, sentence] of input.entries()) {
    if (!i || performance.now() - lastYield >= 32) {
      onProgress?.('문장별 명사 추출 중 · ' + (i + 1) + '/' + input.length);
      // Let the panel repaint and handle cancellation during long documents.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      lastYield = performance.now();
    }
    signal?.throwIfAborted();
    const nouns = await extractNouns(sentence.excerpt, signal, compounds);
    signal?.throwIfAborted();
    const names = harmonize(
      blocked.size ? nouns.filter((word) => !blocked.has(spelling(word))) : nouns,
      vocabulary,
      2,
    );
    if (!names) continue;
    for (let offset = 0; offset < names.length;) {
      // Leave a pair for the last record instead of splitting 31 into 30 + 1.
      const size = names.length - offset === 31 ? 29 : 30;
      results.push({ ...sentence, words: names.slice(offset, offset + size), memo: sentence.excerpt });
      offset += size;
    }
  }
  return results;
}
