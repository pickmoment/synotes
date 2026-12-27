import test from 'node:test';
import assert from 'node:assert/strict';
import { graphOf, relationSummary } from '../src/graph.ts';
import { relationStrokes } from '../src/map/relations.ts';

test('only pairs including the original first word get signs, regardless of sorting or other keywords', () => {
  const words = ['커피', '불안', '두통'];
  const { nodes, links } = graphOf([
    { words, polarity: 'negative' },
    { words, polarity: 'positive', excludedLinks: [['커피', '두통']] },
    { words: ['불안', '수면'], polarity: 'positive' },
    { words },
  ]);
  assert.equal(nodes.find((n) => n.word === '커피')?.keywordCount, 2);
  assert.equal(nodes.find((n) => n.word === '불안')?.keywordCount, 1);
  assert.equal(links.length, 4);
  const pair = (a: string, b: string) => links.find((l) => l.source === a && l.target === b)!;
  assert.equal(relationSummary(pair('두통', '불안')), '함께 기록 3건');
  assert.equal(relationSummary(pair('두통', '커피')), '부정 1건 · 함께 기록 1건');
  const mixed = pair('불안', '커피');
  assert.equal(relationSummary(mixed), '긍정 1건 · 부정 1건 · 함께 기록 1건');
  const strokes = relationStrokes({ x: 0, y: 0 }, { x: 80, y: 0 }, mixed);
  assert.deepEqual(
    strokes.map((s) => s.kind),
    ['positive', 'negative'],
  );
  assert.notEqual(strokes[0].transform, strokes[1].transform);
});
