import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyLibrary, decodeBackup, encodeBackup, type Library } from '../src/data/index.ts';
import { planDeletion } from '../src/graph/deletion.ts';

const base = {
  bookId: 'default',
  memo: '중요한 메모',
  createdAt: '2026-12-11T00:00:00Z',
  sessionId: 's',
  group: '한 묶음',
};
const library: Library = {
  ...emptyLibrary(),
  version: 2,
  entries: [
    {
      ...base,
      id: 'a',
      words: ['책', '독서', '집중', '기억'],
      excludedLinks: [
        ['책', '집중'],
        ['집중', '기억'],
      ],
    },
    { ...base, id: 'b', words: ['독서'], inbox: true },
    { ...base, id: 'c', words: ['책', '도서관'], inbox: true },
    { ...base, id: 'd', words: ['집중', '습관'] },
  ],
  aliases: [
    { word: '책', alias: '서적' },
    { word: '기억', alias: '기억력' },
    { word: '집중', alias: '몰입' },
  ],
  clusters: [
    { name: '독서법', words: ['책', '독서', '집중'] },
    { name: '독서 공간', words: ['도서관'] },
  ],
};
test('removing the keyword leaves the surviving pair unsigned without changing unrelated signs', () => {
  const data: Library = {
    ...emptyLibrary(),
    version: 2,
    entries: [
      { ...base, id: '1', words: ['커피', '불안', '두통'], polarity: 'negative' },
      { ...base, id: '2', words: ['휴식', '커피', '산책'], polarity: 'positive' },
    ],
  };
  const next = planDeletion(data, ['커피'], 'nodes').next;
  const [first, second] = decodeBackup(encodeBackup(next)).entries;
  assert.deepEqual(first.words, ['불안', '두통']);
  assert.equal(first.polarity, undefined);
  assert.equal(second.polarity, 'positive');
  assert.equal(data.entries[0].polarity, 'negative');
});

test('node deletion keeps remaining words, memo, unrelated exclusions and metadata and drops empty records', () => {
  const original = structuredClone(library);
  const plan = planDeletion(library, ['책', '독서'], 'nodes');
  assert.deepEqual(library, original);
  assert.deepEqual(
    plan.changes.map((c) => [c.entry.id, c.remaining]),
    [
      ['a', ['집중', '기억']],
      ['b', []],
      ['c', ['도서관']],
    ],
  );
  assert.deepEqual(plan.next.entries, [
    { ...base, id: 'a', words: ['집중', '기억'], excludedLinks: [['집중', '기억']] },
    { ...base, id: 'c', words: ['도서관'], inbox: true },
    library.entries[3],
  ]);
  assert.deepEqual(plan.next.aliases, library.aliases?.slice(1));
  assert.deepEqual(plan.next.clusters?.[0].words, ['집중']);
  assert.deepEqual(plan.extraWords, []);
  assert.deepEqual(decodeBackup(encodeBackup(plan.next)), plan.next);
});
test('deleting whole records matches any selected word once across inbox and notebooks and reports collateral nodes', () => {
  const plan = planDeletion(library, ['책', '독서'], 'entries');
  assert.deepEqual(
    plan.changes.map((c) => c.entry.id),
    ['a', 'b', 'c'],
  );
  assert.ok(plan.changes.every((c) => !c.remaining.length));
  assert.deepEqual(plan.next.entries, [library.entries[3]]);
  assert.deepEqual(plan.extraWords.sort(), ['기억', '도서관']);
  assert.deepEqual(plan.next.aliases, [{ word: '집중', alias: '몰입' }]);
  assert.deepEqual(plan.next.clusters, [{ name: '독서법', words: ['집중'] }]);
  assert.deepEqual(decodeBackup(encodeBackup(plan.next)), plan.next);
});
