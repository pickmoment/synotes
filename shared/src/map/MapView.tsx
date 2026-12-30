import { useLayoutEffect, useMemo, useState, useRef, useEffect } from 'react';
import { Minus, Plus, Scan, Network, MousePointer2, ALargeSmall, Hand, LassoSelect } from 'lucide-react';
import { relationSummary, type graphOf } from '../graph.ts';
import type { Notebook, Entry } from './types.ts';
import { MapFilters } from './MapFilters.tsx';
import type { MapFilter } from './filter.ts';
import { crowdedBadges, labelVisibility, layout } from './layout.ts';
import { idle, toggleNode, type NodeSelection } from './selection.ts';
import { EdgeTip, type HoveredEdge } from './EdgeTip.tsx';
import { EdgeLayer } from './EdgeLayer.tsx';
import { edgeContext, edgeKey, type EdgeContext } from './edgeContext.ts';
import { spread, percentage } from './activation.ts';
import './map.css';
import { SpreadControl, useSpreadSettings } from './SpreadControl.tsx';
import { useMapGestures, type MapTool } from './useMapGestures.ts';

type Props = {
  graph: ReturnType<typeof graphOf>;
  entries: Entry[];
  edge: EdgeContext;
  shared: Set<string>;
  books: Notebook[];
  demo: false | Record<string, number[]>;
  mode?: 'notebook' | 'analysis' | 'comparison';
  selection: NodeSelection;
  select: (s: NodeSelection) => void;
  pick: (word: string) => void;
  filter: MapFilter;
  change: (v: MapFilter) => void;
};
const home = { x: 0, y: 0, z: 1 };
const labelPreference = 'synotes.map.allLabels.v1';
export default function MapView({
  graph,
  edge,
  entries,
  shared,
  books,
  demo,
  mode = 'notebook',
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
  const [allLabels, setAllLabels] = useState(() => {
    try {
      return localStorage.getItem(labelPreference) === 'true';
    } catch {
      return false;
    }
  });
  function toggleLabels() {
    setAllLabels(!allLabels);
    try {
      localStorage.setItem(labelPreference, String(!allLabels));
    } catch {
      // The toggle still works for this view when storage is unavailable.
    }
  }
  const [hover, highlight] = useState('');
  const [nodePreview, preview] = useState<HoveredEdge | null>(null);
  const [overEdge, hoverEdge] = useState<HoveredEdge | null>(null);
  const prefs = useSpreadSettings();
  const { settings } = prefs;
  const context = useMemo(() => {
    if (!overEdge) return settings.enabled && !selection.fromEdge && !selection.entryId ? null : edge;
    if (edge?.key === edgeKey(overEdge.words[0], overEdge.words[1])) return edge;
    return edgeContext(graph, entries, overEdge.words);
  }, [edge, entries, graph, overEdge, settings.enabled, selection.fromEdge, selection.entryId]);
  const [tool, setTool] = useState<MapTool>('select');
  const panMode = tool === 'pan';
  const lasso = tool === 'lasso';
  const touchToggle = useRef(false);
  function toggleLasso() {
    clearHover();
    setTool(lasso ? 'select' : 'lasso');
  }
  useEffect(() => {
    if (!lasso) return;
    function cancel(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      event.stopPropagation();
      setTool('select');
    }
    document.addEventListener('keydown', cancel);
    return () => document.removeEventListener('keydown', cancel);
  }, [lasso]);
  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect: r }]) => resize([r.width, r.height]));
    observer.observe(area.current!);
    return () => observer.disconnect();
  }, []);
  const { nodes, lines, dense, fit } = useMemo(
    () => layout(graph, demo, size[0], size[1]),
    [graph, demo, size],
  );
  const frame = useMemo(() => ({ ...home, z: fit }), [fit]);
  const labelOptions = useMemo(() => {
    const atOverview = camera.z === fit;
    return {
      all: allLabels,
      width: atOverview ? size[0] : undefined,
      height: atOverview ? size[1] : undefined,
      badges: settings.enabled && settings.percentages && camera.z >= 0.95,
    };
  }, [camera.z, fit, size, allLabels, settings.enabled, settings.percentages]);
  const overview = useMemo(
    () => (dense ? labelVisibility(nodes, camera.z, new Set(words), labelOptions) : undefined),
    [nodes, dense, camera.z, words, labelOptions],
  );
  // Don't move a visible label out from under the pointer.
  const reveal = overview?.hidden.has(hover) ? hover : '';
  const labels = useMemo(
    () => (reveal ? labelVisibility(nodes, camera.z, new Set([...words, reveal]), labelOptions) : overview),
    [nodes, camera.z, words, labelOptions, overview, reveal],
  );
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
  const previewWord = nodePreview?.words[0];
  const keywordCount = nodes.find((n) => n.word === previewWord)?.keywordCount;
  const hasKeywords = nodes.some((n) => n.keywordCount);
  const near = new Set(
    lines.flatMap((l) =>
      l.from.word === active ? [l.to.word] : l.to.word === active ? [l.from.word] : [],
    ),
  );
  function clearHover() {
    highlight('');
    preview(null);
    hoverEdge(null);
  }
  function finishLasso(outline: SVGPolygonElement) {
    // Test the projected node centers against the same closed shape the user sees.
    const inside = nodes.filter((node) =>
      outline.isPointInFill({
        x: size[0] / 2 + camera.x + node.x * camera.z,
        y: size[1] / 2 + camera.y + node.y * camera.z,
      }),
    );
    if (!inside.length) return;
    setTool('select');
    select({ many: true, words: [...new Set([...words, ...inside.map((node) => node.word)])] });
  }
  const { handlers, zoom, polygon } = useMapGestures(
    fit,
    move,
    tool,
    clearHover,
    () => {
      if ((!many || (mode !== 'notebook' && selection.fromEdge)) && words.length) reset();
    },
    finishLasso,
  );
  useLayoutEffect(() => {
    clearHover();
    move(frame);
    setTool((current) => (current === 'lasso' ? 'select' : current));
  }, [graph, frame]);
  useLayoutEffect(() => {
    if (many && !focused) return;
    const selected = nodes.find((n) => n.word === focused);
    if (!selected) {
      highlight('');
      move(frame);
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
    z = Math.max(dense ? 1 : 0.68, z);
    move({ x: -selected.x * z, y: -selected.y * z, z });
  }, [selection, nodes, focused, many, lines, size, dense, frame]);
  useEffect(() => {
    hoverEdge(null);
    preview(null);
    current.current?.focus({ preventScroll: true });
  }, [selection]);
  function reset() {
    if (lasso) setTool('select');
    move(frame);
    highlight('');
    select(idle);
  }
  const filtered = !!filter.scope || !!filter.polarity || filter.period !== 'all' || filter.mode !== 'all';
  return (
    <>
      <div
        className={
          demo
            ? 'graph-container'
            : dense
              ? 'graph-container user-map dense-map'
              : 'graph-container user-map'
        }
      >
        {overEdge && context && (
          <EdgeTip
            hover={overEdge}
            entries={context.shown}
            description={relationSummary(context.pairs.get(context.key)!)}
            editable={!demo && mode !== 'comparison'}
            canSelect={!many || !!edge}
          />
        )}
        {nodePreview && !overEdge && (
          <EdgeTip
            hover={nodePreview}
            entries={entries.filter((entry) => entry.words.includes(nodePreview.words[0]))}
            description={
              previewWord
                ? [
                    shared.has(previewWord) && '공통 개념',
                    keywordCount && '키워드 ' + keywordCount + '회',
                    activation.has(previewWord) && '활성화 ' + percentage(activation.get(previewWord)!),
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : undefined
            }
            editable={!demo && mode !== 'comparison'}
            canSelect
          />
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
              {!!overview?.hidden.size && (
                <small className="label-hint">이름 {overview.hidden.size}개 숨김</small>
              )}
              {!!shared.size && <b>공통 개념 {shared.size}개</b>}
            </span>
          )}
          {!demo && (
            <MapFilters value={filter} change={change}>
              {dense && (
                <button
                  className="multi-toggle label-toggle"
                  aria-label="모든 이름 표시"
                  title={allLabels ? '이름 자동 배치로 돌아가기' : '모든 이름 표시'}
                  aria-pressed={allLabels}
                  onClick={toggleLabels}
                >
                  <ALargeSmall size={17} />
                  <span>모든 이름</span>
                </button>
              )}
              <button
                className="multi-toggle"
                aria-label="다중 선택"
                title="다중 선택 (Shift + 클릭)"
                aria-pressed={many}
                onClick={() => {
                  setTool('select');
                  if (many) reset();
                  else select({ many: true, words });
                }}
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
          className={panMode ? 'plot pan-mode' : lasso ? 'plot lasso-mode' : 'plot'}
          role="group"
          aria-label="선택한 기록의 지식 지도"
          ref={area}
          {...handlers}
        >
          {!nodes.length && (
            <div className="empty">
              <Network />
              <h2>
                {filtered || mode !== 'notebook' ? '해당하는 개념이 없어요' : '첫 연결을 만들어 보세요'}
              </h2>
              <p>
                {filtered
                  ? '기간, 비교 방식 또는 정·반 필터를 바꿔 보세요.'
                  : mode !== 'notebook'
                    ? '분석 자료나 기록 검토에서 표시할 기록을 선택하세요.'
                    : '아래에 함께 떠오른 단어를 입력하세요.'}
              </p>
            </div>
          )}
          <div
            className="origin"
            inert={panMode}
            style={{
              transform: 'translate(' + camera.x + 'px,' + camera.y + 'px) scale(' + camera.z + ')',
            }}
          >
            <EdgeLayer
              lines={lines}
              dense={dense}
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
              const r = n.radius;
              const keyword = context ? context.keywords.has(n.word) : !!n.keywordCount;
              const label = labels?.placements.get(n.word);
              const textScale = label?.scale ?? 1;
              return (
                <button
                  className={shared.has(n.word) ? 'vertex shared-word' : 'vertex'}
                  key={n.word}
                  ref={focused === n.word ? current : undefined}
                  aria-label={n.word + ' 개념 보기'}
                  data-tip={
                    n.word === previewWord || overEdge?.words.includes(n.word)
                      ? 'target'
                      : chosen.has(n.word) ||
                          context?.members.has(n.word) ||
                          strength ||
                          near.has(n.word) ||
                          active === n.word
                        ? 'related'
                        : undefined
                  }
                  data-activation={intensity}
                  data-keyword={keyword || undefined}
                  aria-description={
                    [keyword && '키워드', intensity && '활성화 강도 ' + intensity]
                      .filter(Boolean)
                      .join(' · ') || undefined
                  }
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
                  onMouseEnter={(e) => {
                    highlight(n.word);
                    preview({ words: [n.word], x: e.clientX, y: e.clientY });
                  }}
                  onMouseLeave={() => {
                    highlight('');
                    preview(null);
                  }}
                  onFocus={(e) => {
                    highlight(n.word);
                    if (e.currentTarget.matches(':focus-visible')) {
                      const rect = e.currentTarget.getBoundingClientRect();
                      preview({ words: [n.word], x: rect.right, y: rect.top });
                    }
                  }}
                  onBlur={() => {
                    highlight('');
                    preview(null);
                  }}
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
                  {settings.percentages &&
                    intensity &&
                    (!dense || camera.z >= 0.95) &&
                    !hiddenBadges?.has(n.word) && (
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
                      top: 'calc(50% + ' + (label?.y ?? r + 6) + 'px)',
                      left: label ? 'calc(50% + ' + label.x + 'px)' : undefined,
                      fontWeight: n.count > 2 ? 700 : 550,
                      fontSize: n.font * textScale,
                      maxWidth: dense ? n.labelWidth * textScale : undefined,
                      display: labels?.hidden.has(n.word) ? 'none' : undefined,
                    }}
                  >
                    {n.word}
                  </span>
                </button>
              );
            })}
          </div>
          {lasso && (
            <>
              <svg className="lasso-outline" aria-hidden="true">
                <polygon ref={polygon} fillRule="evenodd" />
              </svg>
              <span className="lasso-hint" role="status">
                선택할 개념을 둘러 그리세요
              </span>
            </>
          )}
        </div>
        {hasKeywords && (
          <div className="relation-legend">
            <span>◎ 키워드</span>
            {filter.polarity !== 'negative' && <span className="positive">━ 정</span>}
            {filter.polarity !== 'positive' && <span className="negative">━ 반</span>}
            {!filter.polarity && <span>─ 함께 기록</span>}
          </div>
        )}
      </div>
      <div className="zoom">
        <SpreadControl {...prefs} />
        {!demo && (
          <button
            aria-label="올가미 선택"
            title={lasso ? '올가미 선택 취소 (Esc)' : '올가미 선택 · 개념을 둘러 그려 선택에 추가'}
            aria-pressed={lasso}
            disabled={!nodes.length}
            onPointerDown={(event) => {
              touchToggle.current = event.pointerType === 'touch';
            }}
            onPointerUp={(event) => {
              // After a fast stroke Chromium can suppress the next tap's synthetic click.
              if (!event.isPrimary || event.pointerType !== 'touch' || !nodes.length) return;
              const target = document.elementFromPoint(event.clientX, event.clientY);
              if (event.currentTarget.contains(target)) toggleLasso();
            }}
            onClick={(event) => {
              if (!touchToggle.current || event.detail === 0) toggleLasso();
            }}
          >
            <LassoSelect />
          </button>
        )}
        <button
          aria-label="이동 모드"
          title={panMode ? '이동 모드 끄기' : '이동 모드 · 개념과 연결선 위에서도 지도 이동'}
          aria-pressed={panMode}
          onClick={() => {
            clearHover();
            setTool(panMode ? 'select' : 'pan');
          }}
        >
          <Hand />
        </button>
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
