import test from 'node:test';
import assert from 'node:assert/strict';
import {
  combineWords,
  deleteBook,
  filterEntries,
  toggleBook,
  editEntry,
} from '../src/workspace/actions.ts';
import { validateLibrary, type Library } from '../src/data/library.ts';

const a = {
  id: '1',
  bookId: 'a',
  words: ['독서', '메모'],
  memo: '책',
  createdAt: '2026-12-26T00:00:00.000Z',
};
const b = { ...a, id: '2', bookId: 'b', words: ['연결', '메모'] };
const inbox = { ...a, id: '3', inbox: true, words: ['기존 수집함'] };
const library: Library = {
  version: 2,
  books: [
    { id: 'a', name: '독서', color: '#7663df' },
    { id: 'b', name: '과학', color: '#119944' },
  ],
  entries: [a, b, inbox],
  aliases: [{ alias: '읽기', word: '독서' }],
  clusters: [{ name: '분류', words: ['독서', '메모'] }],
};

test('deleting a notebook can preserve its entries and reassign existing inbox references', () => {
  const before = structuredClone(library);
  const next = deleteBook(library, 'a', 'inbox');
  assert.deepEqual(validateLibrary(next), {
    ...library,
    books: [library.books[1]],
    entries: [{ ...a, bookId: 'b', inbox: true }, b, { ...inbox, bookId: 'b' }],
  });
  assert.deepEqual(library, before);
});

test('deleting contents keeps inbox entries, other notebooks and shared concepts', () => {
  const next = deleteBook(library, 'a', 'delete');
  assert.deepEqual(validateLibrary(next), {
    version: 2,
    books: [library.books[1]],
    entries: [b, { ...inbox, bookId: 'b' }],
    aliases: [],
    clusters: [{ name: '분류', words: ['메모'] }],
  });
  assert.throws(() => deleteBook(next, 'b', 'delete'), /하나 이상/);
  assert.throws(() => deleteBook(next, 'a', 'inbox'), /찾을 수 없습니다/);
});

test('empty selection shows all, multi-select joins entries without duplicating shared concepts', () => {
  assert.deepEqual(filterEntries([a, b], []), [a, b]);
  const one = toggleBook([], 'b');
  assert.deepEqual(filterEntries([a, b], one), [b]);
  assert.deepEqual(filterEntries([a, b], toggleBook(one, 'a')), [a, b]);
  assert.deepEqual(toggleBook(one, 'b'), []);
});
test('composer commits unconfirmed text with chips, handling paste and aliases of whitespace', () => {
  assert.deepEqual(combineWords(['하나'], ' 하나,둘，셋 '), ['하나', '둘', '셋']);
  assert.throws(() => combineWords([], '   '));
  assert.throws(() => combineWords([], '가'.repeat(61)));
  assert.throws(() =>
    combineWords(
      Array.from({ length: 30 }, (_, i) => String(i)),
      'overflow',
    ),
  );
});
test('editing keeps original id, source and date and does not mutate the old snapshot', () => {
  const edited = editEntry([a, b], a.id, '반복, 보상', '새 메모');
  assert.deepEqual(edited, [{ ...a, words: ['반복', '보상'], memo: '새 메모' }, b]);
  assert.equal(a.memo, '책');
  assert.throws(() => editEntry([a, b], a.id, ',', ''));
});
