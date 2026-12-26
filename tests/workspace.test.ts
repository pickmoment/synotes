import test from 'node:test';
import assert from 'node:assert/strict';
import { combineWords, filterEntries, toggleBook, editEntry } from '../src/workspace/actions.ts';

const a = {
  id: '1',
  bookId: 'a',
  words: ['독서', '메모'],
  memo: '책',
  createdAt: '2026-12-26T00:00:00.000Z',
};
const b = { ...a, id: '2', bookId: 'b', words: ['연결', '메모'] };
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
