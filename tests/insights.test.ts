import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyLibrary, type Entry, type Library } from '../src/data/index.ts';
import { analyzeLibrary, createSuggestedNotebook } from '../src/insights/model.ts';

const createdAt = '2026-12-26T09:00:00.000Z';

function entry(id: string, words: string[], extra: Partial<Entry> = {}): Entry {
  return { id, words, bookId: 'default', memo: '', createdAt, ...extra };
}

function library(entries: Entry[]): Library {
  return { ...emptyLibrary(), version: 2, entries };
}

function groupWords(result: ReturnType<typeof analyzeLibrary>) {
  return result.groups.map((group) => [...group.words].sort()).sort();
}

test('keeps disconnected topics separate, keeps a sparse component, and lists isolated words', () => {
  const result = analyzeLibrary(
    library([
      entry('1', ['독서', '기록', '질문']),
      entry('2', ['성장', '복리']),
      entry('3', ['복리', '투자']),
      entry('4', ['고립']),
      entry('5', ['고립']),
    ]),
  );
  assert.deepEqual(groupWords(result), [
    ['기록', '독서', '질문'],
    ['복리', '성장', '투자'],
  ]);
  assert.deepEqual(result.isolated, ['고립']);
});

test('repeated co-occurrences outweigh a bridge and grouping is independent of input order', () => {
  const entries = [
    entry('a', ['습관', '행동', '반복']),
    entry('b', ['반복', '습관', '행동']),
    entry('c', ['복리', '투자', '누적']),
    entry('d', ['누적', '투자', '복리']),
    entry('bridge', ['반복', '복리']),
  ];
  const result = analyzeLibrary(library(entries));
  assert.deepEqual(groupWords(result), [
    ['누적', '복리', '투자'],
    ['반복', '습관', '행동'],
  ]);
  assert.deepEqual(
    groupWords(
      analyzeLibrary(library(entries.map((e) => ({ ...e, words: [...e.words].reverse() })).reverse())),
    ),
    groupWords(result),
  );
  assert.ok(result.groups.every((group) => group.weight === 6));
});

test('different weights on the same links can produce different communities', () => {
  function cycle(strong: number[]) {
    return analyzeLibrary(
      library(
        [
          ['a', 'b'],
          ['b', 'c'],
          ['c', 'd'],
          ['d', 'a'],
        ].flatMap((words, index) =>
          Array.from({ length: strong.includes(index) ? 4 : 1 }, (_, j) => entry(`${index}-${j}`, words)),
        ),
      ),
    );
  }
  assert.deepEqual(groupWords(cycle([0, 2])), [
    ['a', 'b'],
    ['c', 'd'],
  ]);
  assert.deepEqual(groupWords(cycle([1, 3])), [
    ['a', 'd'],
    ['b', 'c'],
  ]);
});

test('finds spacing, case, and likely spelling variants and gives exact record lists', () => {
  const entries = [
    entry('1', ['지식 지도', 'Knowledge', 'habit', '시냅스'], { inbox: true }),
    entry('2', ['지식지도', 'knowledge', 'habti', '시넵스'], { memo: 'memo' }),
    entry('3', ['지식', 'current']),
  ];
  const result = analyzeLibrary(library(entries));
  assert.deepEqual(
    result.unfiled.map((row) => row.id),
    ['1'],
  );
  assert.deepEqual(
    result.withoutMemo.map((row) => row.id),
    ['1', '3'],
  );
  assert.deepEqual(
    result.duplicates.map(({ words }) => words),
    [
      ['Knowledge', 'knowledge'],
      ['지식 지도', '지식지도'],
      ['habit', 'habti'],
      ['시냅스', '시넵스'],
    ],
  );
});

test('notebook suggestions preview and move only wholly matching Inbox records', () => {
  const entries = [
    entry('reading', ['독서', '기록', '질문'], { inbox: true, memo: '원문' }),
    entry('saved', ['기록', '질문', '독서']),
    entry('finances', ['복리', '투자', '누적'], { inbox: true }),
    entry('more', ['투자', '누적', '복리']),
    entry('bridge', ['기록', '복리'], { inbox: true }),
  ];
  const original = library(entries);
  const group = analyzeLibrary(original).groups.find((candidate) => candidate.words.includes('독서'))!;
  assert.deepEqual(
    group.candidates.map((row) => row.id),
    ['reading'],
  );
  const next = createSuggestedNotebook(original, group.words, {
    id: 'reading-note',
    name: '독서',
    color: '#7663df',
  });
  assert.equal(next.books.at(-1)?.name, '독서');
  assert.equal(next.entries[0].bookId, 'reading-note');
  assert.equal(next.entries[0].inbox, undefined);
  assert.equal(next.entries[0].memo, '원문');
  assert.deepEqual(next.entries.slice(1), original.entries.slice(1));
  assert.equal(original.entries[0].inbox, true);
});
