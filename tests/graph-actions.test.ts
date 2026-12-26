import test from 'node:test';
import assert from 'node:assert/strict';
import { graphOf, emptyLibrary, decodeBackup, encodeBackup, type Library } from '../src/data/index.ts';
import { resolveAliases } from '../src/concepts/actions.ts';
import { mergeNodes, toggleNode } from '../src/graph/selection.ts';

const base = { bookId: 'default', memo: '기록 내용', createdAt: '2026-11-03T04:00:00Z', sessionId: 'one' };
const library: Library = {
  ...emptyLibrary(),
  version: 2,
  entries: [
    {
      ...base,
      id: '1',
      words: ['AI', '인공지능', '인공 지능', '독서'],
      excludedLinks: [
        ['인공지능', '독서'],
        ['AI', '독서'],
      ],
    },
    {
      ...base,
      id: '2',
      words: ['AI', '인공 지능', '일상'],
      inbox: true,
      excludedLinks: [
        ['AI', '일상'],
        ['인공 지능', '일상'],
      ],
    },
    { ...base, id: '3', words: ['인공지능', '기술'] },
  ],
  aliases: [{ alias: '에이아이', word: 'AI' }],
  clusters: [{ name: '묶음', words: ['AI', '인공지능', '독서', '인공 지능'] }],
};

test('multiple nodes merge into a chosen name in one snapshot, preserving aliases, exclusions and metadata', () => {
  const original = structuredClone(library);
  const { next, affected } = mergeNodes(library, ['AI', '인공 지능', '인공지능'], '인공지능');
  assert.deepEqual(library, original);
  assert.equal(affected, 2);
  assert.deepEqual(
    next.entries.map((e) => e.words),
    [
      ['인공지능', '독서'],
      ['인공지능', '일상'],
      ['인공지능', '기술'],
    ],
  );
  assert.deepEqual(next.entries[1], {
    ...base,
    id: '2',
    words: ['인공지능', '일상'],
    inbox: true,
    excludedLinks: [['인공지능', '일상'].sort()],
  });
  assert.equal(graphOf(next.entries).links.length, 2);
  assert.deepEqual(next.clusters, [{ name: '묶음', words: ['인공지능', '독서'] }]);
  assert.deepEqual(resolveAliases(['AI', '인공 지능', '에이아이'], next), ['인공지능']);
  assert.deepEqual(decodeBackup(encodeBackup(next)), next);
});
test('selection is reversible and invalid merges have no effect', () => {
  const names = ['AI', '일상'];
  assert.deepEqual(toggleNode(names, 'AI'), ['일상']);
  assert.deepEqual(toggleNode(names, '독서'), [...names, '독서']);
  for (const list of [['AI'], ['AI', 'AI'], ['일상', '독서'], ['AI', '없는 개념']]) {
    assert.throws(() => mergeNodes(library, list, 'AI'));
  }
  assert.equal(library.entries[0].words.length, 4);
});
