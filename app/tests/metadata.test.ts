import test from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyLibrary,
  encodeBackup,
  decodeBackup,
  graphOf,
  suggest,
  type Entry,
  type Library,
} from '../src/data/index.ts';
import { filterEntries } from '../src/workspace/actions.ts';

const first: Entry = {
  id: '1',
  bookId: 'default',
  words: ['첫째', '둘째', '셋째'],
  createdAt: '2026-03-01T10:00:00Z',
  memo: '원본',
};
const legacy: Library = { ...emptyLibrary(), entries: [first] };
const second: Entry = {
  ...first,
  id: '2',
  inbox: true,
  sessionId: '1',
  sessionName: '세션',
  group: '묶음',
  excludedLinks: [['둘째', '첫째']],
};
const next: Library = {
  ...legacy,
  version: 2,
  entries: [first, second],
  aliases: [{ alias: '처음', word: '첫째' }],
  clusters: [{ name: '수', words: first.words }],
};
test('original and extended backups round-trip without leaking new properties into old formats', () => {
  for (const library of [legacy, next]) assert.deepEqual(decodeBackup(encodeBackup(library)), library);
  assert.throws(() => decodeBackup(JSON.stringify({ ...next, version: 1 })));
});
test('extended backup rejects wrong types, conflicting aliases, unknown or duplicate links and dangling clusters', () => {
  for (const invalid of [
    { ...next, unexpected: true },
    { ...next, version: 3 },
    { ...next, aliases: [{ alias: '첫째', word: '둘째' }] },
    { ...next, aliases: [{ alias: ' 첫째 '.normalize('NFD'), word: '둘째' }] },
    {
      ...next,
      aliases: [
        { alias: '처음', word: '첫째' },
        { alias: '처음'.normalize('NFD'), word: '둘째' },
      ],
    },
    { ...next, aliases: [{ alias: '처음', word: '넷째' }] },
    { ...next, aliases: [...next.aliases!, ...next.aliases!] },
    { ...next, clusters: [{ name: '수', words: ['없음'] }] },
    { ...next, clusters: [...next.clusters!, ...next.clusters!] },
    ...[
      { group: ' ' },
      { inbox: 1 },
      { sessionName: '긴'.repeat(51) },
      { sessionId: '' },
      { unexpected: [] },
      { excludedLinks: [['둘째', '둘째']] },
      { excludedLinks: [['첫째', '여섯째']] },
      {
        excludedLinks: [
          ['첫째', '둘째'],
          ['둘째', '첫째'],
        ],
      },
    ].map((fields) => ({ ...next, entries: [{ ...second, ...fields }] })),
  ])
    assert.throws(() => decodeBackup(JSON.stringify(invalid)));
});
test('excluding one link preserves every word, sibling links and other occurrences', () => {
  assert.equal(graphOf([second]).links.length, 2);
  assert.deepEqual(
    graphOf(next.entries)
      .links.map((l) => l.weight)
      .sort(),
    [1, 2, 2],
  );
  assert.equal(suggest([second], ['첫째'], '')[0], '셋째');
  assert.deepEqual(filterEntries(next.entries, ['default']), [first]);
  assert.deepEqual(filterEntries(next.entries, []), [first, second]);
});
