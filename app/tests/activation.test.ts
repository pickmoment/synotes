import test from 'node:test';
import assert from 'node:assert/strict';
import { spread, defaultSpread, parseSpread } from '@synotes/shared/map/activation.ts';
const link = (source: string, target: string, weight = 1) => ({ source, target, weight });
const settings = { ...defaultSpread, enabled: true, depth: 2, decay: 50, weighted: false };
test('activation follows visible undirected links up to the selected depth without cycling or combining duplicate paths', () => {
  const links = [
    link('A', 'B'),
    link('C', 'B'),
    link('C', 'D'),
    link('A', 'E'),
    link('E', 'C'),
    link('X', 'Y'),
  ];
  const result = spread(links, ['A'], settings);
  assert.equal(result.get('A'), 1);
  assert.equal(result.get('B'), 0.5);
  assert.equal(result.get('C'), 0.25);
  assert.equal(result.has('D'), false);
  assert.equal(result.has('Y'), false);
  assert.equal(spread(links, ['A', 'D'], settings).get('C'), 0.5);
  assert.equal(spread(links, ['A'], { ...settings, depth: 3 }).get('D'), 0.125);
  assert.equal(spread(links, ['A'], defaultSpread).size, 0);
  assert.equal(spread(links, [], settings).size, 0);
});
test('frequency weighting can prefer a strong indirect path, and keeps each source at 100%', () => {
  const links = [link('A', 'B', 4), link('B', 'C', 4), link('A', 'C'), link('C', 'D', 1)];
  const result = spread(links, ['A'], { ...settings, weighted: true, depth: 3 });
  assert.equal(result.get('A'), 1);
  assert.equal(result.get('B'), 0.75);
  assert.equal(result.get('C'), 0.5625);
  assert.equal(result.get('D'), 0.28125);
  assert.equal(spread(links, ['A'], { ...settings, weighted: true }).get('D'), 0.25);
});
test('spread preferences are bounded and malformed storage falls back to defaults', () => {
  for (const invalid of [
    null,
    'null',
    '{}',
    '{',
    JSON.stringify({ ...settings, depth: 99 }),
    JSON.stringify({ ...settings, decay: 0 }),
    JSON.stringify({ ...settings, enabled: 'false' }),
  ])
    assert.deepEqual(parseSpread(invalid), defaultSpread);
  assert.deepEqual(parseSpread(JSON.stringify(settings)), settings);
});
