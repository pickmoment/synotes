import { parseWords, type Entry } from '../data/index.ts';
import { formatConcepts, type Polarity } from '@synotes/shared';

export const toggleBook = (selection: string[], id: string) =>
  selection.includes(id) ? selection.filter((key) => key !== id) : [...selection, id];

export const filterEntries = (entries: Entry[], selected: string[]) =>
  selected.length ? entries.filter((e) => !e.inbox && selected.includes(e.bookId)) : entries;

export function combineWords(chips: string[], text: string) {
  const words = parseWords(formatConcepts(chips) + ',' + text);
  if (!words.length) throw Error('단어를 입력해 주세요.');
  if (words.length > 30 || words.some((word) => word.length > 60))
    throw Error('단어는 각각 60자까지, 한 번에 30개까지 가능해요.');
  return words;
}

export function editEntry(entries: Entry[], id: string, text: string, memo: string, polarity?: Polarity) {
  return entries.map((entry) => {
    if (entry.id !== id) return entry;
    return { ...entry, words: combineWords([], text), memo: memo.trim(), ...(polarity && { polarity }) };
  });
}
