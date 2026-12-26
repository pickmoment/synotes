import test from 'node:test';
import assert from 'node:assert/strict';
import { crosses, placeTip } from '../src/map/tipPlacement.ts';

test('line collision follows the actual segment, not the enclosing box', () => {
  const box = { left: 20, top: 20, right: 80, bottom: 60 };
  const hit = (x: number, y: number, toX: number, toY: number) =>
    crosses(box, { a: { x, y }, b: { x: toX, y: toY }, selected: true });
  assert.ok(hit(0, 40, 100, 40));
  assert.ok(hit(50, 100, 50, 0));
  assert.ok(hit(100, 0, 0, 100));
  assert.ok(!hit(0, 30, 30, 0));
  assert.ok(!hit(10, 30, 0, 30));
});

test('a popup avoids highlighted edges, labels, and controls after pan or zoom', () => {
  const bounds = { left: 130, top: 80, right: 1030, bottom: 700 };
  const obstacles = [
    { primary: true, box: { left: 300, top: 180, right: 400, bottom: 270 } },
    { primary: true, box: { left: 690, top: 425, right: 810, bottom: 530 } },
    { primary: false, box: { left: 320, top: 390, right: 465, bottom: 500 } },
  ];
  const links = [
    { a: { x: 350, y: 225 }, b: { x: 750, y: 480 }, selected: true },
    { a: { x: 750, y: 480 }, b: { x: 405, y: 440 }, selected: false },
  ];
  const solution = placeTip(bounds, { x: 550, y: 352 }, 300, 150, obstacles, links, [
    { left: 150, top: 90, right: 960, bottom: 140 },
  ]);
  assert.equal(solution.primary, 0);
  assert.equal(solution.other, 0);
  assert.ok(solution.left >= 8 && solution.left + 300 <= 892);
  assert.ok(solution.top >= 8 && solution.top + 150 <= 612);
});

test('the hovered target has priority when the map cannot fit every neighbor', () => {
  const result = placeTip(
    { left: 0, top: 0, right: 360, bottom: 340 },
    { x: 180, y: 87 },
    300,
    160,
    [
      { primary: true, box: { left: 160, top: 66, right: 200, bottom: 135 } },
      { primary: false, box: { left: 30, top: 250, right: 310, bottom: 300 } },
    ],
    [],
    [],
  );
  assert.equal(result.primary, 0);
  assert.ok(result.top >= 143);
});
