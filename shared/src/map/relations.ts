import type { LinkCounts } from '../graph.ts';

type Point = { x: number; y: number };

// Keep a single hit target at the midpoint of a mixed pair.
export function relationStrokes(
  from: Point,
  to: Point,
  { positive, negative, weight }: LinkCounts,
  emphasis = 0,
) {
  const width = (count: number) => Math.min(5, 1.65 + (count - 1) * 0.85) + emphasis;
  const strokes = [];
  if (positive) strokes.push({ kind: 'positive', color: '#07845d', width: width(positive) });
  if (negative) strokes.push({ kind: 'negative', color: '#d23d50', width: width(negative) });
  if (!strokes.length) strokes.push({ kind: 'together', color: '#9096a7', width: width(weight) - 0.45 });
  const dx = to.x - from.x,
    dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  return strokes.map((stroke, i) => {
    const offset = ((i === 0 ? 1 : -1) * (1 + stroke.width / 2)) / length;
    return {
      ...stroke,
      transform: strokes.length === 2 ? 'translate(' + -dy * offset + ' ' + dx * offset + ')' : undefined,
    };
  });
}
