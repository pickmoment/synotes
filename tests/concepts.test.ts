import test from 'node:test';
import assert from 'node:assert/strict';
import { validateLibrary, type Library } from '../src/data/library.ts';
import { graphOf } from '../src/data/words.ts';
import {
  cleanupConcepts,
  planConcept,
  resolveAliases,
  suggestWithAliases,
} from '../src/concepts/actions.ts';

const base = {
  id: 'a',
  bookId: 'book',
  createdAt: '2026-12-26T00:00:00.000Z',
  memo: '어제의 기록',
  sessionId: 'study',
  sessionName: '아침',
  group: '낱말',
  words: ['독서', '산책', '운동'],
};
const library: Library = {
  version: 2,
  books: [{ id: 'book', name: '내 노트', color: '#7663df' }],
  entries: [
    { ...base, excludedLinks: [['산책', '운동']] },
    { ...base, id: 'b', inbox: true, words: ['독서', '산책'] },
    { ...base, id: 'c', words: ['운동', '잠'] },
  ],
  aliases: [{ alias: '걷기', word: '산책' }],
  clusters: [{ name: '습관', words: ['산책', '운동', '잠'] }],
};

test('aliases normalize, deduplicate, search initials within scope and respect chosen concepts', () => {
  const { next } = planConcept(library, '산책', { kind: 'alias', target: ' 보행 ' });
  assert.deepEqual(resolveAliases([' 걷기 ', '산책', '보행'.normalize('NFD'), '  ', '운동'], next), [
    '산책',
    '운동',
  ]);
  assert.deepEqual(suggestWithAliases(next, next.entries, [], 'ㅂㅎ'), ['산책']);
  assert.deepEqual(suggestWithAliases(next, next.entries, ['걷기'], '보행'), []);
  assert.deepEqual(suggestWithAliases(next, next.entries.slice(-1), [], '보행'), []);
  assert.deepEqual(planConcept(next, '산책', { kind: 'unalias', target: '보행' }).next, library);
});
test('rename all occurrences and references, preserving metadata and the original snapshot', () => {
  const original = structuredClone(library);
  const { next, affected } = planConcept(library, '산책', {
    kind: 'rename',
    target: ' 나들이 '.normalize('NFD'),
  });
  assert.equal(affected, 2);
  assert.deepEqual(next.entries[0], {
    ...base,
    words: ['독서', '나들이', '운동'],
    excludedLinks: [['나들이', '운동']],
  });
  assert.deepEqual(next.entries[1], { ...library.entries[1], words: ['독서', '나들이'] });
  assert.deepEqual(next.aliases, [{ alias: '걷기', word: '나들이' }]);
  assert.deepEqual(next.clusters?.[0].words, ['나들이', '운동', '잠']);
  assert.deepEqual(library, original);
});
test('merge retains active edges, drops self links, folds duplicates and keeps old spellings', () => {
  const { next } = planConcept(library, '산책', { kind: 'merge', target: '운동' });
  assert.deepEqual(next.entries[0], { ...base, words: ['독서', '운동'] });
  assert.deepEqual(next.clusters, [{ name: '습관', words: ['운동', '잠'] }]);
  assert.deepEqual(resolveAliases(['걷기', '산책', '운동'], next), ['운동']);
  const other = planConcept(library, '산책', { kind: 'merge', target: '독서' });
  assert.deepEqual(other.next.entries[0], { ...base, words: ['독서', '운동'] });
  const blocked = planConcept(library, '운동', { kind: 'unlink', target: '독서' });
  const merged = planConcept(blocked.next, '산책', { kind: 'merge', target: '독서' });
  assert.equal(merged.next.entries[0].excludedLinks?.length, 1);
});
test('split changes only selected original entries and keeps aliases on the original concept', () => {
  const { next, affected } = planConcept(library, '산책', { kind: 'split', target: '소풍', ids: ['b'] });
  assert.equal(affected, 1);
  assert.deepEqual(next.entries[1], { ...library.entries[1], words: ['독서', '소풍'] });
  assert.deepEqual(next.entries[0], library.entries[0]);
  assert.deepEqual(next.aliases, library.aliases);
  for (const ids of [[], ['a', 'b'], ['c'], ['a', 'c']])
    assert.throws(() => planConcept(library, '산책', { kind: 'split', target: '소풍', ids }));
});
test('remove just the requested link in every applicable entry, then add a new pair', () => {
  const { next, affected } = planConcept(library, '산책', { kind: 'unlink', target: '독서' });
  assert.equal(affected, 2);
  assert.deepEqual(
    next.entries.map((e) => e.words),
    library.entries.map((e) => e.words),
  );
  assert.deepEqual(next.entries[0].excludedLinks, [
    ['산책', '운동'],
    ['독서', '산책'],
  ]);
  assert.throws(() => planConcept(next, '독서', { kind: 'unlink', target: '산책' }));
  const linked = planConcept(next, '독서', { kind: 'link', target: '걷기', bookId: 'book', inbox: true });
  assert.deepEqual(linked.next.entries[0].words, ['독서', '산책']);
  assert.ok(linked.next.entries[0].inbox);
  assert.deepEqual(linked.next.entries.slice(1), next.entries);
});
test('reject invalid targets, existing names, aliases and missing concepts', () => {
  for (const target of [' ', 'a,b', 'a，b', 'x'.repeat(61), '운동', '걷기', '산책']) {
    assert.throws(() => planConcept(library, '산책', { kind: 'rename', target }));
    assert.throws(() => planConcept(library, '독서', { kind: 'alias', target }));
  }
  assert.throws(() => planConcept(library, '잠', { kind: 'merge', target: '수면' }));
  assert.throws(() => planConcept(library, '수면', { kind: 'merge', target: '잠' }));
  assert.throws(() => planConcept(library, '산책', { kind: 'link', target: '걷기', bookId: 'book' }));
  assert.throws(() => planConcept(library, '산책', { kind: 'link', target: '가', bookId: 'missing' }));
  assert.throws(() => planConcept(library, '독서', { kind: 'unalias', target: '걷기' }));
});
test('cleanup after editing prunes orphaned exclusions and aliases', () => {
  const next = cleanupConcepts({ ...library, entries: [{ ...library.entries[0], words: ['운동'] }] });
  assert.equal(next.aliases?.length ?? 0, 0);
  assert.equal(next.entries[0].excludedLinks, undefined);
  assert.deepEqual(cleanupConcepts(library), library);
});
test('legacy padded and decomposed words still accept alias and link updates in version 2', () => {
  const old = validateLibrary({
    version: 1,
    books: library.books,
    entries: [
      {
        id: '1',
        bookId: 'book',
        words: [' 산책 '.normalize('NFD'), '독서'],
        memo: '',
        createdAt: base.createdAt,
      },
    ],
  });
  const aliased = planConcept(old, '산책', { kind: 'alias', target: '나들이' }).next;
  assert.deepEqual(validateLibrary(aliased), aliased);
  const unlinked = planConcept(aliased, '독서', { kind: 'unlink', target: '산책' }).next;
  assert.deepEqual(graphOf(validateLibrary(unlinked).entries).links, []);
  assert.deepEqual(old.entries[0].words, [' 산책 '.normalize('NFD'), '독서']);
});
