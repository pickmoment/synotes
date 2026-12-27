import { forcePositions } from '../layout.ts';
import type { graphOf } from '../graph.ts';

type Graph = ReturnType<typeof graphOf>;
export const nodeRadius = (count: number) => Math.min(27, 7 + 3.45 * count);

// Work in map coordinates so zooming, panning and hovering require no new layout measurements.
export function crowdedBadges(nodes: ReturnType<typeof layout>['nodes']) {
  const hidden = new Set<string>();
  const row = nodes
    .map(({ word, x, y, radius, labelWidth }) => {
      const label = labelWidth / 2;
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

type Placed = Graph['nodes'][number] & {
  x: number;
  y: number;
  radius: number;
  degree: number;
  font: number;
  labelWidth: number;
};

function byImportance(a: Placed, b: Placed) {
  return Number(!!b.keywordCount) - Number(!!a.keywordCount) || b.count - a.count || b.degree - a.degree;
}

// Use a wider footprint for long names and reserve the space BELOW the circle
// for the label. The simulation keeps related words close; this pass separates
// their actual display boxes after fitting to the viewport.
function separate(nodes: Placed[], width: number, height: number) {
  const boxes = nodes.map((node) => ({
    node,
    x: node.x,
    y: node.y + 12,
    w: Math.max(24, node.radius + 10, node.labelWidth / 2 + 7),
    h: node.radius + 21,
  }));
  const area = boxes.reduce((sum, b) => sum + 4 * b.w * b.h, 0);
  const scale = Math.max(1, Math.sqrt((area * 1.32) / (width * height)));
  // On a phone or a very large graph, reserve screen-sized labels around the
  // most frequent concepts even when the rest of the overview must shrink.
  if (scale > 1) {
    const priority = Math.max(1, Math.floor((width * height) / 17500));
    boxes.sort((a, b) => byImportance(a.node, b.node));
    for (const box of boxes.slice(0, priority)) {
      const node = box.node;
      node.radius *= Math.min(2, Math.sqrt(scale));
      box.w = Math.max(box.w, node.radius + 10, (node.labelWidth / 2 + 6) * scale);
      box.h = node.radius + 6 + 16 * scale;
    }
  }
  const right = (width * scale) / 2,
    bottom = (height * scale) / 2;
  // Blend the force position with its percentile to use empty margins without
  // losing the relative ordering of clusters or stretching sparse maps.
  for (const axis of ['x', 'y'] as const) {
    boxes.sort((a, b) => a[axis] - b[axis]);
    const mix = Math.min(0.62, area / (width * height));
    const extent = axis === 'x' ? right : bottom;
    boxes.forEach((box, i) => {
      const target = ((2 * i + 1) / boxes.length - 1) * extent;
      box[axis] = (1 - mix) * box[axis] * scale + mix * target;
    });
  }

  const widest = boxes.reduce((w, b) => Math.max(w, b.w), 0);
  // Sweep along x to avoid testing every pair on large maps.
  for (let pass = 0; pass < 48; pass++) {
    let overlap = 0;
    boxes.sort((a, b) => a.x - b.x);
    for (let i = 0; i < boxes.length; i++) {
      const a = boxes[i];
      for (let j = i + 1; j < boxes.length; j++) {
        const b = boxes[j];
        const dx = b.x - a.x,
          dy = b.y - a.y;
        if (dx > a.w + widest) break;
        const ox = a.w + b.w - Math.abs(dx),
          oy = a.h + b.h - Math.abs(dy);
        if (ox <= 0 || oy <= 0) continue;
        overlap = Math.max(overlap, Math.min(ox, oy));
        const horizontal = ox / (a.w + b.w) < oy / (a.h + b.h);
        const axis = horizontal ? 'x' : 'y';
        const step = (horizontal ? ox : oy) * 0.51 * ((horizontal ? dx : dy) < 0 ? -1 : 1);
        a[axis] -= step;
        b[axis] += step;
      }
    }
    // Relax the boundary near the end rather than squashing crowded names.
    if (pass < 12) {
      for (const b of boxes) {
        b.x = Math.max(b.w - right, Math.min(right - b.w, b.x));
        b.y = Math.max(b.h - bottom, Math.min(bottom - b.h, b.y));
      }
    } else if (overlap < 0.1) break;
  }
  let xExtent = right,
    yExtent = bottom;
  for (const { node, x, y, w, h } of boxes) {
    node.x = x;
    node.y = y - h + node.radius + 7;
    xExtent = Math.max(xExtent, Math.abs(x) + w);
    yExtent = Math.max(yExtent, Math.abs(y) + h);
  }
  return Math.min(1, width / (2 * xExtent), height / (2 * yExtent));
}

type Label = { scale: number; x: number; y: number };
type Box = { left: number; right: number; top: number; bottom: number; label?: string };

// Place labels in screen coordinates. Return offsets in map coordinates so
// panning needs neither a layout pass nor DOM measurements.
export function labelVisibility(
  nodes: Placed[],
  zoom: number,
  important: Set<string>,
  options: { all?: boolean; width?: number; height?: number; badges?: boolean } = {},
) {
  const scale = Math.max(0.95, Math.min(zoom, 1.45)) / zoom;
  const halfWidth = (options.width ?? Infinity) / 2;
  const halfHeight = (options.height ?? Infinity) / 2;
  const cells = new Map<string, Box[]>();
  function reserve(box: Box, required = false) {
    if (
      !required &&
      (box.left < -halfWidth || box.right > halfWidth || box.top < -halfHeight || box.bottom > halfHeight)
    )
      return false;
    const keys: string[] = [];
    for (let x = Math.floor(box.left / 64); x <= Math.floor(box.right / 64); x++) {
      for (let y = Math.floor(box.top / 64); y <= Math.floor(box.bottom / 64); y++) {
        const key = x + ':' + y;
        if (
          !required &&
          cells
            .get(key)
            ?.some(
              (b) =>
                (!box.label || b.label !== box.label) &&
                b.left < box.right &&
                b.right > box.left &&
                b.top < box.bottom &&
                b.bottom > box.top,
            )
        )
          return false;
        keys.push(key);
      }
    }
    for (const key of keys) {
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key)!.push(box);
    }
    return true;
  }
  for (const n of nodes) {
    const x = n.x * zoom,
      y = n.y * zoom,
      r = (n.radius + 4) * zoom;
    reserve({ left: x - r, right: x + r, top: y - r, bottom: y + r }, true);
  }
  const hidden = new Set<string>();
  const placements = new Map<string, Label>();
  const ranked = [...nodes].sort(
    (a, b) => Number(important.has(b.word)) - Number(important.has(a.word)) || byImportance(a, b),
  );

  function place(n: Placed, factor: number, required = false) {
    const gap = (n.radius + 6) * zoom;
    const w = (n.labelWidth * factor * zoom) / 2 + 1;
    const h = ((n.font * 1.35 + 4) * factor * zoom) / 2;
    const candidates = [[0, gap + h]];
    if (!required) {
      if (!options.badges) candidates.push([0, -gap - h]);
      candidates.push([gap + w, 0], [-gap - w, 0]);
    }
    for (const [dx, dy] of candidates) {
      const x = n.x * zoom + dx,
        y = n.y * zoom + dy;
      if (reserve({ left: x - w, right: x + w, top: y - h, bottom: y + h, label: n.word }, required)) {
        placements.set(n.word, { scale: factor, x: dx / zoom, y: dy / zoom });
        return true;
      }
    }
    return false;
  }

  // The separation pass leaves a compact slot below every node. Protect
  // mandatory names before allocating the remaining space to larger text.
  for (const n of ranked) {
    if (options.all || n.keywordCount) place(n, Math.min(1, scale), true);
  }
  for (const n of ranked) {
    if (place(n, scale)) continue;
    if (important.has(n.word)) {
      place(n, scale, true);
      continue;
    }
    const smaller = Math.max(10.5 / (n.font * zoom), 0.84 * scale);
    if (smaller < scale && place(n, smaller)) continue;
    const fallback = placements.get(n.word);
    if (!fallback) hidden.add(n.word);
    else {
      // Use as much of the gap as possible before settling for the compact slot.
      const intermediate = 9 / (n.font * zoom);
      if (intermediate > fallback.scale && intermediate < smaller) place(n, intermediate);
    }
  }
  return { placements, hidden };
}

export function layout(
  graph: Graph,
  positions: Record<string, number[]> | false,
  width: number,
  height: number,
) {
  const dense =
    !positions &&
    (graph.nodes.length >= 18 || (graph.nodes.length >= 8 && graph.nodes.length * 7000 > width * height));
  const nodes = graph.nodes.map((n) => {
    const radius = dense ? Math.min(18, 6 + Math.sqrt(n.count) * 2.4) : nodeRadius(n.count);
    const font = dense ? Math.min(15, 12 + n.count * 0.6) : Math.min(18, 12 + n.count * 1.15);
    const em = [...n.word].reduce((sum, c) => sum + (/^[a-z0-9 ]$/u.test(c) ? 0.68 : 1), 0);
    const labelWidth = Math.min(120, Math.ceil(em * font) + 12);
    return { ...n, x: 0, y: 0, radius, degree: 0, font, labelWidth };
  });
  let fit = 1;
  if (!nodes.length) return { nodes, lines: [], fit, dense };
  const map = new Map(nodes.map((n) => [n.word, n]));
  const lines = graph.links.map((l) => ({
    from: map.get(l.source)!,
    to: map.get(l.target)!,
    ...l,
  }));
  if (positions) {
    for (const n of nodes) {
      const [x, y] = positions[n.word];
      n.x = (x - 490) * Math.min((width - 45) / 860, 1.23);
      n.y = (y - 250) * Math.min((height - 48) / 520, 1.2);
    }
  } else {
    // Run a bounded simulation only when records or the available area change.
    const initial = forcePositions(graph);
    const xs = initial.map((n) => n.x),
      ys = initial.map((n) => n.y);
    function axis(values: number[], extent: number) {
      const lo = Math.min(...values),
        hi = Math.max(...values);
      const scale = Math.max(0, Math.min(1.65, (extent - 100) / Math.max(hi - lo, 1)));
      return (v: number) => (v - (lo + hi) / 2) * scale;
    }
    const x = axis(xs, width),
      y = axis(ys, height);
    initial.forEach((n, i) => {
      nodes[i].x = x(n.x);
      nodes[i].y = y(n.y);
      nodes[i].degree = n.degree;
    });
  }
  if (dense) fit = separate(nodes, Math.max(120, width - 30), Math.max(120, height - 30));
  return { nodes, lines, fit, dense };
}
