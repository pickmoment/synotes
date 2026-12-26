import test from 'node:test';
import assert from 'node:assert/strict';
import { mapSlice, type MapFilter } from '@synotes/shared/map/filter.ts';
import type { Entry } from '../src/data/index.ts';
const now = new Date(2026, 10, 9, 12);
function row(id: string, days: number, words: string[]): Entry {
  return {
    id,
    sessionId: id,
    bookId: 'default',
    words,
    memo: '',
    createdAt: new Date(2026, 10, 9 - days, 8).toISOString(),
  };
}
const entries = [
  row('today', 0, ['습관', '환경', '산책']),
  row('old', 6, ['습관', '환경', '보상']),
  row('earliest', 7, ['독서', '습관']),
];
const slice = (changes: Partial<MapFilter>) =>
  mapSlice(entries, { period: 'today', mode: 'all', ...changes }, now);
test('map applies local calendar periods and independent session and cluster scopes', () => {
  assert.equal(slice({}).graph.nodes.length, 3);
  assert.equal(slice({ period: 'week' }).entries.length, 2);
  assert.equal(slice({ period: 'latest' }).entries[0].id, 'today');
  assert.equal(
    slice({ period: 'all', scope: { kind: 'entries', label: 'foo', values: ['old'] } }).entries[0].id,
    'old',
  );
  const group = slice({ period: 'all', scope: { kind: 'words', label: 'foo', values: ['환경', '습관'] } });
  assert.equal(group.graph.nodes.length, 2);
  assert.equal(group.graph.links[0].weight, 2);
});
test('map distinguishes new words, new edges and intersections with older knowledge', () => {
  assert.deepEqual(
    slice({ mode: 'newWords' }).graph.nodes.map((n) => n.word),
    ['산책'],
  );
  const fresh = slice({ mode: 'newLinks' }).graph.links;
  assert.equal(fresh.length, 2);
  assert.ok(fresh.every((l) => [l.source, l.target].includes('산책')));
  const shared = slice({ mode: 'bridges' });
  assert.deepEqual([...shared.shared].sort(), ['습관', '환경'].sort());
  assert.ok(shared.graph.nodes.some((n) => n.word === '독서'));
  assert.ok(shared.graph.nodes.some((n) => n.word === '산책'));
  assert.equal(
    slice({
      mode: 'bridges',
      scope: { kind: 'entries', values: ['earliest'], label: '시작' },
      period: 'all',
    }).graph.nodes.length,
    0,
  );
});
