import { parseWords, type Entry, type Library } from '../data/index.ts';
import { cleanupConcepts } from '../concepts/actions.ts';
import { formatConcepts, type Polarity } from '@synotes/shared';

export const toggleBook = (selection: string[], id: string) =>
  selection.includes(id) ? selection.filter((key) => key !== id) : [...selection, id];

export const filterEntries = (entries: Entry[], selected: string[]) =>
  selected.length ? entries.filter((e) => !e.inbox && selected.includes(e.bookId)) : entries;

export function deleteBook(library: Library, id: string, mode: 'inbox' | 'delete'): Library {
  const books = library.books.filter((book) => book.id !== id);
  if (books.length === library.books.length) throw Error('삭제할 노트를 찾을 수 없습니다.');
  if (!books.length) throw Error('노트는 하나 이상 남겨야 합니다.');

  // Inbox entries also need a valid book for when they are marked as organized.
  const entries = library.entries.flatMap((entry) => {
    if (entry.bookId !== id) return [entry];
    if (!entry.inbox && mode === 'delete') return [];
    return [{ ...entry, bookId: books[0].id, inbox: true }];
  });
  const next = { ...library, version: 2 as const, books, entries };
  return mode === 'delete' ? cleanupConcepts(next) : next;
}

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
