import { useLayoutEffect, useMemo, useState, useRef, useEffect } from 'react';
import { Minus, Plus, Scan, Network, MousePointer2 } from 'lucide-react';
import type { graphOf, Notebook, Entry } from '../data/index.ts';
import { MapFilters } from './MapFilters.tsx';
import type { MapFilter } from './filter.ts';
import { crowdedBadges, layout, nodeRadius } from './layout.ts';
import { idle, toggleNode, type NodeSelection } from './selection.ts';
import { EdgeTip, type HoveredEdge } from './EdgeTip.tsx';
import { EdgeLayer } from './EdgeLayer.tsx';
import { edgeContext, edgeKey, type EdgeContext } from './edgeContext.ts';
import { spread, percentage } from './activation.ts';
import './map.css';
import { SpreadControl, useSpreadSettings } from './SpreadControl.tsx';

type Props = {
  graph: ReturnType<typeof graphOf>;
  entries: Entry[];
  edge: EdgeContext;
  shared: Set<string>;
  books: Notebook[];
  demo: boolean;
  selection: NodeSelection;
  select: (s: NodeSelection) => void;
  pick: (word: string) => void;
  filter: MapFilter;
  change: (v: MapFilter) => void;
};
const home = { x: 0, y: 0, z: 1 };
export default function MapView({
  graph,
  edge,
  entries,
  shared,
  books,
  demo,
  selection,
  select,
  pick,
  filter,
  change,
}: Props) {
  const { words, many } = selection;
  const focused = many ? selection.focus : words[0];
  const current = useRef<HTMLButtonElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const [size, resize] = useState([900, 510]);
  const [camera, move] = useState(home);
  const [hover, highlight] = useState('');
  const [overEdge, hoverEdge] = useState<HoveredEdge | null>(null);
  const prefs = useSpreadSettings();
  const { settings } = prefs;
  const context = useMemo(() => {
    if (!overEdge) return settings.enabled && !selection.fromEdge && !selection.entryId ? null : edge;
    if (edge?.key === edgeKey(overEdge.words[0], overEdge.words[1])) return edge;
    return edgeContext(graph, entries, overEdge.words);
  }, [edge, entries, graph, overEdge, settings.enabled, selection.fromEdge, selection.entryId]);
  const start = useRef<{ x: number; y: number; id: number; dragged: boolean } | null>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect: r }]) => resize([r.width, r.height]));
    observer.observe(area.current!);
    return () => observer.disconnect();
  }, []);
  const { nodes, lines } = useMemo(() => layout(graph, demo, size[0], size[1]), [graph, demo, size]);
  const hiddenBadges = useMemo(
    () => (settings.enabled && settings.percentages ? crowdedBadges(nodes) : undefined),
    [nodes, settings.enabled, settings.percentages],
  );
  const colors = new Map(books.map((b) => [b.id, b.color]));
  const active = many ? '' : words[0] || hover;
  const activation = useMemo(
    () => spread(graph.links, context ? [] : words.length ? words : hover ? [hover] : [], settings),
    [graph, context, words, hover, settings],
  );
  const chosen = new Set(words);
  const near = new Set(
    lines.flatMap((l) =>
      l.from.word === active ? [l.to.word] : l.to.word === active ? [l.from.word] : [],
    ),
  );
  function zoom(factor: number) {
    move((c) => {
      const z = Math.max(0.35, Math.min(c.z * factor, 4));
      return { z, x: (c.x * z) / c.z, y: (c.y * z) / c.z };
    });
  }
  useLayoutEffect(() => {
    highlight('');
    hoverEdge(null);
    move(home);
  }, [graph, many]);
  useLayoutEffect(() => {
    if (many && !focused) return;
    const selected = nodes.find((n) => n.word === focused);
    if (!selected) {
      highlight('');
      move(home);
      return;
    }
    // Frame the direct neighbors while keeping the central label readable.
    let z = 1.1;
    for (const { from, to } of lines) {
      if (from !== selected && to !== selected) continue;
      z = Math.min(
        z,
        (size[0] / 2 - 16) / (Math.abs(from.x - to.x) + 28),
        (size[1] / 2 - 8) / (Math.abs(from.y - to.y) + 45),
      );
    }
    z = Math.max(0.68, z);
    move({ x: -selected.x * z, y: -selected.y * z, z });
  }, [selection, nodes, focused, many, lines, size]);
  useEffect(() => {
    hoverEdge(null);
    current.current?.focus({ preventScroll: true });
  }, [selection]);
  function reset() {
    move(home);
    highlight('');
    select(idle);
  }
  const filtered = !!filter.scope || filter.period !== 'all' || filter.mode !== 'all';
  return (
    <>
      <div className={demo ? 'graph-container' : 'graph-container user-map'}>
        {overEdge && context && (
          <EdgeTip hover={overEdge} entries={context.shown} editable={!demo} canSelect={!many || !!edge} />
        )}
        <div className="graph-top">
          {context && overEdge ? (
            <span className="edge-key">
              <b>{overEdge.words.join(' ↔ ')}</b>
              <span>함께 입력 {context.related.size}개</span>
            </span>
          ) : (
            <span>
              {demo && <b>예시 지도</b>} 개념 {nodes.length}개 <i /> 연결 {lines.length}개
              {!!shared.size && <b>공통 개념 {shared.size}개</b>}
            </span>
          )}
          {!demo && (
            <MapFilters value={filter} change={change}>
              <button
                className="multi-toggle"
                aria-label="다중 선택"
                title="다중 선택 (Shift + 클릭)"
                aria-pressed={many}
                onClick={() => (many ? reset() : select({ many: true, words }))}
              >
                <MousePointer2 size={15} />
                <span>다중 선택</span>
              </button>
            </MapFilters>
          )}
          {demo && (
            <span className="legend">
              {books.map((b) => (
                <span key={b.id}>
                  <i style={{ background: b.color }} />
                  {b.name}
                </span>
              ))}
            </span>
          )}
        </div>
        <div
          className="plot"
          ref={area}
          onWheel={(e) => {
            if (!e.ctrlKey) zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12);
          }}
          onPointerDown={(e) => {
            if ((e.target as Element).closest('button, .link-hit')) return;
            start.current = {
              x: e.clientX - camera.x,
              y: e.clientY - camera.y,
              id: e.pointerId,
              dragged: false,
            };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerUp={(e) => {
            const s = start.current;
            if (s?.id === e.pointerId && !s.dragged && !many && words.length) reset();
            start.current = null;
          }}
          onPointerCancel={() => (start.current = null)}
          onPointerMove={(e) => {
            const s = start.current;
            if (s?.id !== e.pointerId) return;
            const x = e.clientX - s.x,
              y = e.clientY - s.y;
            if (!s.dragged && Math.hypot(x - camera.x, y - camera.y) < 4) return;
            s.dragged = true;
            move({ ...camera, x, y });
          }}
        >
          {!nodes.length && (
            <div className="empty">
              <Network />
              <h2>{filtered ? '해당하는 개념이 없어요' : '첫 연결을 만들어 보세요'}</h2>
              <p>
                {filtered
                  ? '다른 기간이나 비교 방식을 선택하세요.'
                  : '아래에 함께 떠오른 단어를 입력하세요.'}
              </p>
            </div>
          )}
          <div
            className="origin"
            style={{
              transform: 'translate(' + camera.x + 'px,' + camera.y + 'px) scale(' + camera.z + ')',
            }}
          >
            <EdgeLayer
              lines={lines}
              colors={colors}
              activation={activation}
              active={active}
              chosen={chosen}
              context={context}
              hover={hoverEdge}
              choose={
                !many || edge ? (pair) => select({ many: true, words: pair, fromEdge: true }) : undefined
              }
            />
            {nodes.map((n) => {
              const strength = activation.get(n.word);
              const intensity = strength ? percentage(strength) : undefined;
              const r = nodeRadius(n.count);
              return (
                <button
                  className={shared.has(n.word) ? 'vertex shared-word' : 'vertex'}
                  key={n.word}
                  ref={focused === n.word ? current : undefined}
                  aria-label={n.word + ' 개념 보기'}
                  title={
                    n.word +
                    ' · ' +
                    n.count +
                    '회' +
                    (shared.has(n.word) ? ' · 공통 개념' : '') +
                    (intensity ? ' · 활성화 ' + intensity : '')
                  }
                  data-activation={intensity}
                  aria-description={intensity ? '활성화 강도 ' + intensity : undefined}
                  aria-pressed={chosen.has(n.word)}
                  data-edge={
                    context?.members.has(n.word)
                      ? overEdge?.words.includes(n.word)
                        ? 'endpoint'
                        : 'member'
                      : undefined
                  }
                  onClick={(e) => {
                    if (!demo && (many || e.shiftKey || e.ctrlKey || e.metaKey))
                      select({ many: true, words: toggleNode(words, n.word) });
                    else pick(n.word);
                  }}
                  onMouseEnter={() => highlight(n.word)}
                  onMouseLeave={() => highlight('')}
                  onFocus={() => highlight(n.word)}
                  onBlur={() => highlight('')}
                  style={{
                    left: n.x,
                    top: n.y,
                    color: colors.get(n.bookId),
                    opacity: context
                      ? context.members.has(n.word)
                        ? 1
                        : 0.28
                      : activation.size
                        ? strength
                          ? 0.5 + 0.5 * strength
                          : 0.2
                        : active && active !== n.word && !near.has(n.word)
                          ? 0.3
                          : 1,
                  }}
                >
                  {many && chosen.has(n.word) && (
                    <span className="node-check" aria-hidden="true">
                      ✓
                    </span>
                  )}
                  {settings.percentages && intensity && !hiddenBadges?.has(n.word) && (
                    <span
                      className="strength"
                      aria-hidden="true"
                      style={{ bottom: 'calc(50% + ' + (r + 7) + 'px)' }}
                    >
                      {intensity}
                    </span>
                  )}
                  <span className="orb" style={{ width: r * 2, height: r * 2 }} />
                  <span
                    className="node-label"
                    style={{
                      top: 'calc(50% + ' + (r + 6) + 'px)',
                      fontWeight: n.count > 2 ? 700 : 550,
                      fontSize: Math.min(18, 12 + n.count * 1.15),
                    }}
                  >
                    {n.word}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div className="zoom">
        <SpreadControl {...prefs} />
        <button aria-label="확대" onClick={() => zoom(1.25)}>
          <Plus />
        </button>
        <button aria-label="축소" onClick={() => zoom(0.8)}>
          <Minus />
        </button>
        <button aria-label="지도 맞춤" onClick={reset}>
          <Scan />
        </button>
      </div>
    </>
  );
}
