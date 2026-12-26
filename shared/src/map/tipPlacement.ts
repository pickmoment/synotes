type Rect = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;
type Point = { x: number; y: number };
type Link = { a: Point; b: Point; selected: boolean };
type Obstacle = { box: Rect; primary: boolean };

function overlaps(a: Rect, b: Rect) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

// A diagonal edge only occupies a small part of its bounding box. After testing
// the two screen axes, also test the axis perpendicular to the edge.
export function crosses(box: Rect, { a, b }: Link) {
  if (
    Math.max(a.x, b.x) < box.left ||
    Math.min(a.x, b.x) > box.right ||
    Math.max(a.y, b.y) < box.top ||
    Math.min(a.y, b.y) > box.bottom
  )
    return false;
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const center = dx * (box.top + box.bottom - 2 * a.y) - dy * (box.left + box.right - 2 * a.x);
  return Math.abs(center) <= Math.abs(dx) * (box.bottom - box.top) + Math.abs(dy) * (box.right - box.left);
}

export function placeTip(
  bounds: Rect,
  pointer: Point,
  width: number,
  height: number,
  nodes: Obstacle[],
  links: Link[],
  controls: Rect[],
) {
  const margin = 8;
  function positions(min: number, max: number, anchor: number, size: number, horizontal: boolean) {
    const low = min + margin,
      high = Math.max(low, max - size - margin);
    const values = [anchor + 16, anchor - size - 16, anchor - size / 2];
    // Try placements just outside the hovered node or either endpoint first.
    for (const { primary, box } of nodes) {
      if (!primary) continue;
      values.push(
        (horizontal ? box.left : box.top) - size - 12,
        (horizontal ? box.right : box.bottom) + 12,
      );
    }
    for (let i = 0; i <= 8; i++) values.push(low + ((high - low) * i) / 8);
    return new Set(values.map((v) => Math.min(high, Math.max(low, v))));
  }
  const xs = positions(bounds.left, bounds.right, pointer.x, width, true);
  const ys = positions(bounds.top, bounds.bottom, pointer.y, height, false);
  let best = { left: margin, top: margin, primary: Infinity, other: Infinity, distance: Infinity };
  for (const left of xs)
    for (const top of ys) {
      const box = {
        left: left - margin,
        top: top - margin,
        right: left + width + margin,
        bottom: top + height + margin,
      };
      let primary = 0,
        other = 0;
      if (
        pointer.x >= box.left &&
        pointer.x <= box.right &&
        pointer.y >= box.top &&
        pointer.y <= box.bottom
      )
        primary++;
      for (const node of nodes)
        if (overlaps(box, node.box)) {
          if (node.primary) primary++;
          else other++;
        }
      for (const line of links)
        if (crosses(box, line)) {
          if (line.selected) primary++;
          else other++;
        }
      for (const control of controls) if (overlaps(box, control)) other++;
      const distance = Math.hypot(left + width / 2 - pointer.x, top + height / 2 - pointer.y);
      if (
        primary < best.primary ||
        (primary === best.primary &&
          (other < best.other || (other === best.other && distance < best.distance)))
      ) {
        best = { left: left - bounds.left, top: top - bounds.top, primary, other, distance };
      }
    }
  return best;
}

export function positionTip(tip: HTMLElement, pointer: Point) {
  const container = tip.offsetParent;
  if (!container) return;
  const bounds = container.getBoundingClientRect();
  const obstacles: Obstacle[] = [];
  for (const node of container.querySelectorAll<HTMLElement>('.vertex[data-tip]')) {
    const rects = [node, ...node.children]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width && r.height);
    if (!rects.length) continue;
    const box = {
      left: Math.min(...rects.map((r) => r.left)),
      top: Math.min(...rects.map((r) => r.top)),
      right: Math.max(...rects.map((r) => r.right)),
      bottom: Math.max(...rects.map((r) => r.bottom)),
    };
    if (overlaps(bounds, box)) obstacles.push({ box, primary: node.dataset.tip === 'target' });
  }
  const links: Link[] = [];
  const svg = container.querySelector<SVGSVGElement>('.origin svg');
  const matrix = svg?.getScreenCTM();
  if (svg && matrix) {
    for (const line of svg.querySelectorAll<SVGLineElement>('line[data-tip]')) {
      links.push({
        a: new DOMPoint(line.x1.baseVal.value, line.y1.baseVal.value).matrixTransform(matrix),
        b: new DOMPoint(line.x2.baseVal.value, line.y2.baseVal.value).matrixTransform(matrix),
        selected: line.dataset.tip === 'target',
      });
    }
  }
  const controls = [...container.querySelectorAll('.graph-top > *'), container.nextElementSibling]
    .filter((el) => el?.getClientRects().length)
    .map((el) => el!.getBoundingClientRect());
  function choose() {
    return placeTip(bounds, pointer, tip.offsetWidth, tip.offsetHeight, obstacles, links, controls);
  }
  tip.classList.remove('compact');
  let best = choose();
  if (best.primary > 0 || best.other > 0) {
    tip.classList.add('compact');
    const smaller = choose();
    if (smaller.primary < best.primary || (smaller.primary === best.primary && smaller.other < best.other))
      best = smaller;
    else tip.classList.remove('compact');
  }
  tip.style.left = best.left + 'px';
  tip.style.top = best.top + 'px';
}
