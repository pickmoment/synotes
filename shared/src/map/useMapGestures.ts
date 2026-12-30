import { useRef, type Dispatch, type PointerEvent, type SetStateAction, type HTMLAttributes } from 'react';

type Point = { x: number; y: number };
type Camera = Point & { z: number };
type PlotEvent = PointerEvent<HTMLDivElement>;

export function useMapGestures(
  fit: number,
  move: Dispatch<SetStateAction<Camera>>,
  panMode: boolean,
  clearHover: () => void,
  tapBackground: () => void,
) {
  const pointers = useRef(new Map<number, Point>());
  const dragged = useRef(false);
  const onItem = useRef(false);

  // Keep the map point under the old midpoint anchored to the new one, even at the zoom limits.
  function zoom(factor: number, x = 0, y = 0, dx = 0, dy = 0) {
    move((c) => {
      const z = Math.max(Math.min(0.35, fit), Math.min(c.z * factor, 4));
      return { z, x: x + dx + ((c.x - x) * z) / c.z, y: y + dy + ((c.y - y) * z) / c.z };
    });
  }

  function end(e: PlotEvent) {
    if (!pointers.current.delete(e.pointerId)) return;
    if (e.type === 'pointerup' && !dragged.current && !onItem.current && !panMode) tapBackground();
  }

  const handlers: HTMLAttributes<HTMLDivElement> = {
    onWheel(e) {
      clearHover();
      if (e.ctrlKey) return;
      const rect = e.currentTarget.getBoundingClientRect();
      zoom(
        e.deltaY < 0 ? 1.12 : 1 / 1.12,
        e.clientX - rect.left - rect.width / 2,
        e.clientY - rect.top - rect.height / 2,
      );
    },
    onPointerDown(e) {
      if (e.button !== 0) return;
      const points = pointers.current;
      if (!points.size) {
        dragged.current = false;
        onItem.current = !panMode && !!(e.target as Element).closest('button, .link-hit');
        // Leave a single tap on a node or edge to its native click handler.
        if (onItem.current && e.pointerType !== 'touch') return;
      }
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (points.size === 1 && onItem.current) return;
      if (points.size > 1) {
        dragged.current = true;
        clearHover();
      }
      for (const id of points.keys()) e.currentTarget.setPointerCapture(id);
    },
    onPointerMove(e) {
      const points = pointers.current;
      const prev = points.get(e.pointerId);
      if (!prev) return;
      const next = { x: e.clientX, y: e.clientY };
      const dx = next.x - prev.x,
        dy = next.y - prev.y;
      if (points.size === 1) {
        if (!dragged.current && onItem.current) {
          // A second finger may join after the first has already moved over a label.
          points.set(e.pointerId, next);
          return;
        }
        if (!dragged.current && Math.hypot(dx, dy) < 4) return;
        if (!dragged.current) clearHover();
        dragged.current = true;
        move((c) => ({ ...c, x: c.x + dx, y: c.y + dy }));
      } else if (points.size === 2) {
        const [a, b] = points.values();
        const other = a === prev ? b : a;
        const distance = (p: Point) => Math.max(1, Math.hypot(p.x - other.x, p.y - other.y));
        const rect = e.currentTarget.getBoundingClientRect();
        zoom(
          distance(next) / distance(prev),
          (prev.x + other.x - rect.width) / 2 - rect.left,
          (prev.y + other.y - rect.height) / 2 - rect.top,
          dx / 2,
          dy / 2,
        );
      }
      points.set(e.pointerId, next);
    },
    onPointerUp: end,
    onPointerCancel: end,
    onLostPointerCapture(e) {
      // The first touch may transfer capture from a node to the plot when the second arrives.
      if (e.target === e.currentTarget) end(e);
    },
    onClickCapture(e) {
      if (panMode || (dragged.current && e.detail > 0)) e.stopPropagation();
    },
  };
  return { handlers, zoom };
}
