import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  decodeBackup,
  emptyLibrary,
  encodeBackup,
  graphOf,
  parseWords,
  suggest,
} from '../src/data/index.ts';
import type { Entry, Library } from '../src/data/index.ts';

function entry(id: string, words: string[], bookId = 'default'): Entry {
  return { id, words, bookId, memo: '', createdAt: '2026-12-26T00:00:00.000Z' };
}

test('an empty library starts with one default notebook and new arrays', () => {
  const library = emptyLibrary();
  assert.deepEqual(library, {
    version: 1,
    books: [{ id: 'default', name: '내 노트', color: '#7663df' }],
    entries: [],
  });
  library.books[0].name = '수정';
  assert.equal(emptyLibrary().books[0].name, '내 노트');
});

test('word parsing trims, NFC normalizes, and keeps the first occurrence', () => {
  assert.deepEqual(parseWords(' 채소, 사과\r\n사과,,배추，느타리 버섯\n '), [
    '채소',
    '사과',
    '배추',
    '느타리 버섯',
  ]);
  assert.deepEqual(parseWords(' ,\n '), []);
});

test('graph counts each word and undirected pair once per entry and uses the dominant notebook', () => {
  const graph = graphOf([
    entry('1', ['사과', '배', '사과']),
    entry('2', ['배', '사과'], 'second'),
    entry('3', ['사과', '포도'], 'second'),
    entry('4', ['바나나']),
  ]);

  assert.deepEqual(Object.fromEntries(graph.nodes.map((node) => [node.word, node.count])), {
    사과: 3,
    배: 2,
    포도: 1,
    바나나: 1,
  });
  assert.equal(graph.nodes.find((node) => node.word === '사과')?.bookId, 'second');
  assert.deepEqual(
    graph.links.map(({ source, target, weight }) => [[source, target].sort().join('/'), weight]).sort(),
    [
      ['배/사과', 2],
      ['사과/포도', 1],
    ],
  );
  assert.deepEqual(graphOf([]), { nodes: [], links: [] });
});

test('suggestions match Hangul initials, text substrings, and filter selected words', () => {
  const entries = [
    entry('1', ['사과', '감자']),
    entry('2', ['사과', '감자']),
    entry('3', ['사과', '감귤']),
    entry('4', ['감귤', '과일', 'Blueberry']),
    entry('5', ['감귤', '김밥']),
  ];

  assert.deepEqual(suggest(entries, ['사과'], 'ㄱㅈ'), ['감자']);
  assert.deepEqual(suggest(entries, ['사과'], 'ㄱ'), ['감자', '감귤', '과일', '김밥']);
  assert.deepEqual(suggest(entries, ['사과'], '과'), ['과일']);
  assert.deepEqual(suggest(entries, [], 'BERRY'), ['Blueberry']);
  assert.deepEqual(suggest(entries, ['사과'], '').slice(0, 2), ['감자', '감귤']);
  assert.deepEqual(suggest(entries, [], 'ㅂㅂ'), []);
});

test('backup round-trips an empty library and an entry containing one word', () => {
  const library = emptyLibrary();
  assert.deepEqual(decodeBackup(encodeBackup(library)), library);
  library.entries.push({ ...entry('single', ['사과']), memo: '첫 줄\n두 번째 줄' });
  assert.deepEqual(decodeBackup(encodeBackup(library)), library);
});

test('backup requires at least one notebook, even with no entries', () => {
  assert.throws(() => decodeBackup('{"version":1,"books":[],"entries":[]}'));
});

test('backup rejects invalid references, duplicate ids, invalid colors, dates and unsafe data', () => {
  const valid: Library = { ...emptyLibrary(), entries: [entry('1', ['사과'])] };
  const invalid = [
    null,
    { ...valid, version: 3 },
    { ...valid, books: [], entries: valid.entries },
    { ...valid, books: [valid.books[0], valid.books[0]] },
    { ...valid, entries: [valid.entries[0], valid.entries[0]] },
    { ...valid, entries: [entry('1', ['사과'], 'missing')] },
    { ...valid, books: [{ ...valid.books[0], color: 'url(https://example.com/)' }] },
    { ...valid, books: [{ ...valid.books[0], color: '#abcdef\n' }] },
    { ...valid, entries: [{ ...valid.entries[0], createdAt: '2026-02-30T00:00:00Z' }] },
    { ...valid, entries: [{ ...valid.entries[0], createdAt: '2026-01-01' }] },
    { ...valid, entries: [entry('1', ['사과\u0000'])] },
    { ...valid, entries: [entry('1', ['사과', '사과'])] },
    { ...valid, entries: [entry('1', [' '])] },
    { ...valid, entries: [entry('1', [])] },
    { ...valid, entries: [{ ...valid.entries[0], extras: true }] },
  ];

  for (const value of invalid) {
    assert.throws(() => decodeBackup(JSON.stringify(value)));
  }
  assert.throws(() => decodeBackup('{"__proto__":{},"version":1,"books":[],"entries":[]}'));
  assert.throws(() => decodeBackup('{'));
  assert.throws(() => encodeBackup({ ...valid, entries: [entry('1', ['사과'], 'missing')] }));
});

test('backup enforces notebook name, word, memo, and words-per-entry limits', () => {
  const valid: Library = {
    version: 1,
    books: [{ id: 'default', name: '노'.repeat(50), color: '#aabbcc' }],
    entries: [
      {
        ...entry(
          '1',
          Array.from({ length: 30 }, (_, i) => `${'가'.repeat(58)}${i}`),
        ),
        memo: '메'.repeat(2000),
      },
    ],
  };

  assert.deepEqual(decodeBackup(encodeBackup(valid)), valid);
  const invalid = [
    { ...valid, books: [{ ...valid.books[0], name: '노'.repeat(51) }] },
    { ...valid, entries: [{ ...valid.entries[0], words: ['가'.repeat(61)] }] },
    { ...valid, entries: [{ ...valid.entries[0], words: [...valid.entries[0].words, '추가'] }] },
    { ...valid, entries: [{ ...valid.entries[0], memo: '메'.repeat(2001) }] },
  ];
  for (const value of invalid) {
    assert.throws(() => decodeBackup(JSON.stringify(value)));
  }
});
