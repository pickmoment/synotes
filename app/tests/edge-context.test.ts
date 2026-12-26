import test from 'node:test';
import assert from 'node:assert/strict';
import { graphOf, type Entry } from '../src/data/index.ts';
import { edgeContext, edgeKey } from '@synotes/shared/map/edgeContext.ts';

const base = { bookId: 'one', createdAt: '2026-12-12T00:00:00Z', memo: '' };
const entries: Entry[] = [
  { ...base, id: '1', words: ['A', 'B', 'C', 'D'], excludedLinks: [['B', 'C']] },
  { ...base, id: '2', words: ['B', 'A', 'D', 'E'] },
  { ...base, id: '3', words: ['A', 'B', 'X'], excludedLinks: [['B', 'A']] },
  { ...base, id: '4', words: ['A', 'F', 'C', 'E', 'B'], excludedLinks: [['A', 'B']] },
  { ...base, id: '5', words: ['B', 'C'] },
];
const graph = graphOf(entries);
test('an edge highlights only real co-recorded links, even those between two other nodes', () => {
  const result = edgeContext(graph, entries, ['B', 'A'])!;
  assert.deepEqual(
    result.entries.map((e) => e.id),
    ['1', '2'],
  );
  assert.equal(result.related.size, 7);
  for (const pair of ['AC', 'AD', 'BD', 'CD', 'AE', 'BE', 'DE'])
    assert.ok(result.related.has(edgeKey(pair[1], pair[0])));
  for (const pair of ['AB', 'BC', 'CE', 'AX', 'AF'])
    assert.ok(!result.related.has(edgeKey(pair[0], pair[1])));
});
test('edge context scopes to one record and only highlights links visible in the current map', () => {
  const single = edgeContext(graph, entries, ['A', 'B'], '1')!;
  assert.equal(single.entries.length, 2);
  assert.deepEqual(single.shown, [entries[0]]);
  assert.deepEqual(edgeContext(graph, entries, ['A', 'B'], 'stale')?.shown, entries.slice(0, 2));
  assert.equal(single.related.size, 4);
  assert.ok(!single.related.has(edgeKey('A', 'E')));
  const limited = { ...graph, links: graph.links.filter((l) => l.source === 'A') };
  assert.equal(edgeContext(limited, entries, ['A', 'B'])?.related.size, 3);
  assert.equal(edgeContext(limited, entries, ['C', 'D']), null);
  assert.equal(edgeContext(graph, entries, ['A', 'B', 'C']), null);
  assert.equal(edgeContext(graph, entries, ['A', 'X'])?.related.size, 1);
});
