import test from 'node:test';
import assert from 'node:assert/strict';
import { graphOf } from '../src/graph.ts';
import { labelVisibility, layout, nodeRadius } from '../src/map/layout.ts';

test('small maps retain the original scale and example coordinates', () => {
  const graph = graphOf([{ words: ['도시', '정책'] }]);
  const small = layout(graph, false, 905, 568);
  assert.equal(small.dense, false);
  assert.equal(small.fit, 1);
  assert.equal(small.nodes[0].radius, nodeRadius(1));
  const demo = layout(graph, { 도시: [400, 300], 정책: [650, 200] }, 905, 568);
  assert.deepEqual(
    demo.nodes.map((n) => [n.x, n.y]),
    [
      [-90, 50],
      [160, -50],
    ],
  );
});

test('large maps fit without losing links or overlapping circles', () => {
  const graph = graphOf(
    Array.from({ length: 50 }, (_, i) => ({
      words: [
        '지역 정책',
        ...Array.from({ length: 5 }, (_, j) => (j % 2 ? '지방자치단체' : '의회') + (5 * i + j)),
      ],
    })),
  );
  const { nodes, lines, fit, dense } = layout(graph, false, 390, 550);
  assert.ok(dense && fit > 0 && fit < 1);
  assert.equal(nodes.length, graph.nodes.length);
  assert.deepEqual(
    lines.map(({ from, to, weight, positive, negative }) => ({
      source: from.word,
      target: to.word,
      weight,
      positive,
      negative,
    })),
    graph.links,
  );
  for (const [i, a] of nodes.entries()) {
    assert.ok((Math.abs(a.x) + a.radius) * fit <= 195);
    assert.ok((Math.abs(a.y) + a.radius) * fit <= 275);
    for (const b of nodes.slice(i + 1)) {
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > a.radius + b.radius);
    }
  }

  const before = nodes.map((n) => [n.x, n.y]);
  const overview = labelVisibility(nodes, fit, new Set());
  assert.ok(overview.hidden.size > 0);
  assert.ok(!overview.hidden.has('지역 정책'));
  const selected = [...overview.hidden][0];
  assert.ok(!labelVisibility(nodes, fit, new Set([selected])).hidden.has(selected));
  const keywords = nodes.map((n) => (n.word === selected ? { ...n, keywordCount: 1 } : n));
  assert.ok(!labelVisibility(keywords, fit, new Set()).hidden.has(selected));
  const all = labelVisibility(nodes, fit, new Set(), { all: true });
  assert.equal(all.placements.size, nodes.length);
  assert.equal(all.hidden.size, 0);
  assert.ok(labelVisibility(nodes, 1, new Set()).hidden.size < overview.hidden.size);
  assert.deepEqual(
    nodes.map((n) => [n.x, n.y]),
    before,
  );
});

test('labels can use space above and beside a node before being hidden', () => {
  const graph = graphOf([{ words: ['가', '나', '다'] }]);
  const { nodes } = layout(graph, false, 500, 500);
  const [center, lower, upper] = nodes.map((n) => ({ ...n, x: 0, y: 0, radius: 10 }));
  lower.y = 28;
  upper.y = -28;
  const above = labelVisibility([center, lower], 1, new Set()).placements.get(center.word)!;
  assert.ok(above.y < 0);
  const side = labelVisibility([center, lower, upper], 1, new Set()).placements.get(center.word)!;
  assert.ok(side.x !== 0);
});
