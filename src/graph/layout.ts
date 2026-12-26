import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY } from 'd3-force';
import type { graphOf } from '../data/index.ts';
import { positions } from '../workspace/demo.ts';

type Graph = ReturnType<typeof graphOf>;
export const nodeRadius = (count: number) => Math.min(27, 7 + 3.45 * count);

// Work in map coordinates so zooming, panning and hovering require no new layout measurements.
export function crowdedBadges(nodes: ReturnType<typeof layout>['nodes']) {
  const hidden = new Set<string>();
  const row = nodes
    .map(({ word, x, y, count }) => {
      const radius = nodeRadius(count);
      const label = Math.min(60, (word.length * Math.min(18, 12 + count * 1.15)) / 2 + 6);
      return { word, x, y, radius, label, badgeY: y - radius - 17 };
    })
    .sort((a, b) => a.x - b.x);
  let start = 0;
  for (const [index, n] of row.entries()) {
    // Badge half-width is at most 22px, and word labels are capped at 120px.
    while (row[start].x < n.x - 84) start++;
    for (let i = start; i < row.length && row[i].x <= n.x + 84; i++) {
      const other = row[i];
      if (other === n) continue;
      const dx = Math.abs(n.x - other.x);
      const dy = n.badgeY - other.y;
      const nearCircle = dx < other.radius + 26 && Math.abs(dy) < other.radius + 15;
      const nearLabel = dx < other.label + 24 && dy > other.radius - 6 && dy < other.radius + 46;
      const nearBadge =
        i < index && dx < 44 && Math.abs(n.badgeY - other.badgeY) < 21 && !hidden.has(other.word);
      if (nearCircle || nearLabel || nearBadge) {
        hidden.add(n.word);
        break;
      }
    }
  }
  return hidden;
}

export function layout(graph: Graph, demo: boolean, width: number, height: number) {
  const nodes = graph.nodes.map((n) => ({ ...n, x: 0, y: 0 }));
  if (!nodes.length) return { nodes, lines: [] };
  const map = new Map(nodes.map((n) => [n.word, n]));
  const lines = graph.links.map((l) => ({
    from: map.get(l.source)!,
    to: map.get(l.target)!,
    weight: l.weight,
  }));
  if (demo) {
    for (const n of nodes) {
      const [x, y] = positions[n.word];
      n.x = (x - 490) * Math.min((width - 45) / 860, 1.23);
      n.y = (y - 250) * Math.min((height - 48) / 520, 1.2);
    }
  } else {
    // Run a bounded simulation only when records or the available area change.
    const initial = nodes.map(({ word }) => ({ word, x: NaN, y: NaN }));
    const sim = forceSimulation(initial)
      .force(
        'links',
        forceLink<(typeof initial)[number], Graph['links'][number]>(graph.links.map((l) => ({ ...l })))
          .id((n) => n.word)
          .distance(125)
          .strength(0.35),
      )
      .force('space', forceManyBody().strength(-550))
      .force('collision', forceCollide(44))
      .force('x', forceX().strength(0.065))
      .force('y', forceY().strength(0.1))
      .stop();
    sim.tick(110);
    const xs = initial.map((n) => n.x),
      ys = initial.map((n) => n.y);
    function axis(values: number[], extent: number) {
      const lo = Math.min(...values),
        hi = Math.max(...values);
      const scale = Math.max(0.15, Math.min(1.65, (extent - 100) / Math.max(hi - lo, 1)));
      return (v: number) => (v - (lo + hi) / 2) * scale;
    }
    const x = axis(xs, width),
      y = axis(ys, height);
    initial.forEach((n, i) => {
      nodes[i].x = x(n.x);
      nodes[i].y = y(n.y);
    });
  }
  return { nodes, lines };
}
