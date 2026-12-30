import {
  useLayoutEffect,
  useRef,
  type Dispatch,
  type PointerEvent,
  type SetStateAction,
  type HTMLAttributes,
} from 'react';

type Point = { x: number; y: number };
type Camera = Point & { z: number };
type PlotEvent = PointerEvent<HTMLDivElement>;
export type MapTool = 'select' | 'pan' | 'lasso';

export function useMapGestures(
  fit: number,
  move: Dispatch<SetStateAction<Camera>>,
  tool: MapTool,
  clearHover: () => void,
  tapBackground: () => void,
  finishLasso: (polygon: SVGPolygonElement) => void,
) {
  const pointers = useRef(new Map<number, Point>());
  const dragged = useRef(false);
  const onItem = useRef(false);
  const polygon = useRef<SVGPolygonElement>(null);

  useLayoutEffect(() => {
    pointers.current.clear();
  }, [tool]);

  // Append directly to the SVG so drawing doesn't re-render the whole graph.
  function trace(e: PlotEvent) {
    const { left, top } = e.currentTarget.getBoundingClientRect();
    const outline = polygon.current!;
    const point = outline.ownerSVGElement!.createSVGPoint();
    point.x = e.clientX - left;
    point.y = e.clientY - top;
    outline.points.appendItem(point);
  }

  // Keep the map point under the old midpoint anchored to the new one, even at the zoom limits.
  function zoom(factor: number, x = 0, y = 0, dx = 0, dy = 0) {
    move((c) => {
      const z = Math.max(Math.min(0.35, fit), Math.min(c.z * factor, 4));
      return { z, x: x + dx + ((c.x - x) * z) / c.z, y: y + dy + ((c.y - y) * z) / c.z };
    });
  }

  function end(e: PlotEvent) {
    if (!pointers.current.delete(e.pointerId)) return;
    const outline = polygon.current;
    if (outline?.points.length) {
      if (e.type === 'pointerup' && dragged.current) {
        trace(e);
        if (outline.points.length >= 3) finishLasso(outline);
      }
      outline.points.clear();
      return;
    }
    if (e.type === 'pointerup' && !dragged.current && !onItem.current && tool === 'select') tapBackground();
  }

  const handlers: HTMLAttributes<HTMLDivElement> = {
    onWheel(e) {
      clearHover();
      if (e.ctrlKey || polygon.current?.points.length) return;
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
        onItem.current = tool === 'select' && !!(e.target as Element).closest('button, .link-hit');
        // Leave a single tap on a node or edge to its native click handler.
        if (onItem.current && e.pointerType !== 'touch') return;
      }
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (points.size === 1 && onItem.current) return;
      if (points.size === 1 && polygon.current) trace(e);
      if (points.size > 1) {
        // A second finger switches to pinch zoom without committing the partial loop.
        polygon.current?.points.clear();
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
        if (polygon.current?.points.length) trace(e);
        else move((c) => ({ ...c, x: c.x + dx, y: c.y + dy }));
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
      if (tool !== 'select' || (dragged.current && e.detail > 0)) e.stopPropagation();
    },
  };
  return { handlers, zoom, polygon };
}
