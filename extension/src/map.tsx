import { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Maximize, Minimize, PanelRightClose, PanelRightOpen, X } from 'lucide-react';
import MapView from '@synotes/shared/map/MapView.tsx';
import { RelationLabel } from '@synotes/shared/map/PolarityControl.tsx';
import { fullMap, mapSlice } from '@synotes/shared/map/filter.ts';
import { edgeContext } from '@synotes/shared/map/edgeContext.ts';
import { hasLink } from '@synotes/shared/graph';
import { hydrateSessions } from '@synotes/shared/map/sessions.ts';
import { idle, toggleNode, type NodeSelection } from '@synotes/shared/map/selection.ts';
import { useMapFullscreen } from '@synotes/shared/map/useMapFullscreen.ts';
import { useArchive } from './useArchive.ts';
import { heading, type Analysis } from './history.ts';
import { applySelection, type Plan } from './selection.ts';
import { preview } from './records.ts';
import { MapSearch } from './MapSearch.tsx';
import { useMapEditor } from './MapEditor.tsx';
import './map.css';

const hash = location.hash.slice(1);
const comparison = hash.startsWith('compare/') ? hash.split('/')[1] : undefined;
const review = !!comparison || hash.startsWith('review/');
const ids = [
  ...new Set(
    hash
      .replace(/^(?:review|compare\/[^/]+)\//, '')
      .split(',')
      .filter(Boolean),
  ),
];
const palette = ['#7663df', '#518bdb', '#eb9256', '#cf6193', '#72814a', '#1ba38a'];

function mapData(items: Analysis[]) {
  const owners = new Map<string, Analysis>();
  const books = items.map((item) => ({
    id: item.id,
    name: heading(item),
    color: palette[ids.indexOf(item.id) % palette.length],
  }));
  const rows = items.flatMap((item) =>
    item.rows.map((row) => {
      owners.set(row.id, item);
      return review ? row : { ...row, selected: true };
    }),
  );
  const { records, errors } = preview(rows);
  const entries = hydrateSessions(
    records.map((r) => {
      const owner = owners.get(r.id)!;
      return { ...r, bookId: owner.id, createdAt: new Date(owner.createdAt).toISOString() };
    }),
  );
  return { books, entries, errors };
}

function MapTab() {
  const { items, ready, warning, commit } = useArchive();
  const [plan, setPlan] = useState<Plan | null>();
  const [after, setAfter] = useState(true);
  useEffect(() => {
    if (!comparison) return;
    const channel = new BroadcastChannel(comparison);
    const timer = setTimeout(() => setPlan(null), 3000);
    channel.onmessage = ({ data }) => {
      clearTimeout(timer);
      setPlan(data);
    };
    channel.postMessage('ready');
    return () => {
      clearTimeout(timer);
      channel.close();
    };
  }, []);
  const [hidden, setHidden] = useState<string[]>([]);
  const [wide, setWide] = useState(() => matchMedia('(min-width: 881px)').matches);
  const [panelOpen, setPanelOpen] = useState<boolean>();
  const [filter, change] = useState(fullMap);
  const [selection, select] = useState(idle);
  const full = useMapFullscreen(true);
  const selected = useMemo(() => ids.flatMap((id) => items.find((item) => item.id === id) ?? []), [items]);
  const available = useMemo(
    () =>
      selected
        .map((item) => ({
          ...item,
          rows: (after && plan ? applySelection(item.rows, plan) : item.rows).filter(
            (row) => !row.excluded && (!review || row.selected),
          ),
        }))
        .filter((item) => item.rows.length),
    [selected, after, plan],
  );
  const shown = useMemo(() => available.filter((item) => !hidden.includes(item.id)), [available, hidden]);
  const { books, entries, errors } = useMemo(() => mapData(shown), [shown]);
  const map = useMemo(() => mapSlice(entries, filter), [entries, filter]);
  const { graph } = map;
  const { common, shared, visible } = useMemo(() => {
    const visible = new Set(graph.nodes.map((node) => node.word));
    const sources = new Map<string, Set<string>>();
    for (const entry of map.entries)
      for (const word of entry.words) {
        if (!visible.has(word)) continue;
        const owners = sources.get(word) ?? new Set();
        owners.add(entry.bookId);
        sources.set(word, owners);
      }
    const common = [...sources]
      .filter(([, owners]) => owners.size > 1)
      .sort((a, b) => b[1].size - a[1].size);
    const shared = filter.mode === 'bridges' ? map.shared : new Set(common.map(([word]) => word));
    return { common, shared, visible };
  }, [map, graph, filter]);
  const edge = useMemo(
    () => edgeContext(graph, map.entries, selection.words, selection.entryId),
    [graph, map, selection],
  );
  const details =
    edge?.shown ??
    (selection.words.length
      ? map.entries.filter((r) => selection.words.every((word) => r.words.includes(word)))
      : []);
  const names = new Map(books.map((b) => [b.id, b.name]));
  const sourceIds = new Set(map.entries.map((e) => e.bookId));
  const scope = { items: selected.filter((item) => sourceIds.has(item.id)), entries: map.entries };
  const originals = new Map(scope.items.flatMap((item) => item.rows.map((row) => [row.id, row] as const)));
  const linked =
    selection.words.length === 2 &&
    map.entries.some((e) => hasLink(e, selection.words[0], selection.words[1]));
  const editor = useMapEditor(scope, items, commit, selection, select, linked);
  useEffect(() => {
    const query = matchMedia('(min-width: 881px)');
    function sync() {
      setWide(query.matches);
      setPanelOpen(undefined);
    }
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  useEffect(() => {
    if (selection.words.some((word) => !visible.has(word))) select(idle);
  }, [visible, selection]);
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (document.querySelector('dialog[open]')) return;
      if (e.key === 'Escape' && !e.isComposing) {
        if (full.expanded) full.exit();
        else select(idle);
      }
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [full.expanded, full.exit]);
  function pick(word: string) {
    select({ many: false, words: [word] });
  }
  function choose(next: NodeSelection) {
    if (next.fromEdge && selection.fromEdge && next.words.every((word, i) => selection.words[i] === word))
      select(idle);
    else select(next);
  }
  if (!ready) return <p role="status">{warning || '지도를 불러오는 중…'}</p>;
  if (comparison && !plan)
    return (
      <p className="compare-ended" role="status">
        {plan === null
          ? '비교가 끝났습니다. 기록 검토에서 선별 제안을 다시 열어 주세요.'
          : '비교 지도를 준비하는 중…'}
      </p>
    );
  const showSources = full.expanded ? full.details : (panelOpen ?? wide);
  const setSources = full.expanded ? full.setDetails : setPanelOpen;
  return (
    <div className="map-tab" ref={full.shell}>
      <header>
        <h1>
          <img src="./icon.png" alt="" />
          Synotes <span>지식 지도</span>
        </h1>
        <MapSearch
          nodes={graph.nodes}
          pick={(word) =>
            selection.many && !selection.fromEdge
              ? select({ many: true, words: toggleNode(selection.words, word), focus: word })
              : pick(word)
          }
        />
        <div className="map-actions">
          <small>
            {review ? '검토 중 · ' : ''}자료 {shown.length}개 · 기록 {map.entries.length}개
          </small>
          {!comparison && editor.undo}
          <button
            className="icon"
            onClick={() => void full.toggle()}
            aria-label={full.expanded ? '전체화면 종료' : '전체화면'}
            title={full.expanded ? '전체화면 종료' : '전체화면'}
          >
            {full.expanded ? <Minimize /> : <Maximize />}
          </button>
          <button
            className="toggle-sources"
            aria-expanded={showSources}
            aria-controls="sources"
            aria-label={showSources ? '분석 자료 닫기' : '분석 자료 열기'}
            onClick={() => setSources(!showSources)}
          >
            {showSources ? <PanelRightClose /> : <PanelRightOpen />}
            <span>분석 자료</span>
          </button>
        </div>
      </header>
      {comparison && (
        <div className="compare-map">
          <strong>선별 미리보기</strong>
          <div role="group" aria-label="지도 비교">
            <button
              aria-pressed={!after}
              onClick={() => {
                select(idle);
                setAfter(false);
              }}
            >
              선별 전
            </button>
            <button
              aria-pressed={after}
              onClick={() => {
                select(idle);
                setAfter(true);
              }}
            >
              선별 후
            </button>
          </div>
          <span>
            개념 {graph.nodes.length}개 · 연결 {graph.links.length}개
          </span>
        </div>
      )}
      {warning && <p role="alert">{warning}</p>}
      {!comparison && editor.dialog}
      <main>
        <div className="workspace">
          <div className="canvas">
            {!comparison && editor.status}
            <MapView
              graph={graph}
              entries={map.entries}
              edge={edge}
              shared={shared}
              books={books}
              demo={false}
              mode={comparison ? 'comparison' : 'analysis'}
              selection={selection}
              select={choose}
              pick={pick}
              filter={filter}
              change={(next) => {
                change(next);
                select(idle);
              }}
            />
          </div>
          {selection.words.length > 0 && (
            <section className="map-details" aria-label={edge ? '연결 원본 기록' : '개념 정보'}>
              <div className="row details-heading">
                <strong title={selection.words.join(' · ')}>
                  {selection.words.join(edge ? ' ↔ ' : ' · ')}
                </strong>
                <small>기록 {details.length}개</small>
                {edge && edge.entries.length > 1 && (
                  <select
                    aria-label="함께 입력된 기록"
                    value={selection.entryId ?? ''}
                    onChange={(e) => select({ ...selection, entryId: e.target.value || undefined })}
                  >
                    <option value="">전체 기록 {edge.entries.length}개</option>
                    {edge.entries.map((entry, i) => (
                      <option value={entry.id} key={entry.id}>
                        {i + 1}. {entry.polarity && (entry.polarity === 'negative' ? '[반] ' : '[정] ')}
                        {entry.words.join(' · ')}
                      </option>
                    ))}
                  </select>
                )}
                {!comparison && editor.actions}
                <button
                  className="icon"
                  aria-label="선택 해제"
                  title="선택 해제 (Esc)"
                  onClick={() => select(idle)}
                >
                  <X />
                </button>
              </div>
              <div className="notes" key={JSON.stringify(selection.words)}>
                {details.map((entry) => (
                  <div className="source-note" key={entry.id}>
                    <div className="note-heading">
                      <small>{names.get(entry.bookId)}</small>
                      <RelationLabel polarity={entry.polarity} />
                      {!comparison && editor.edit(originals.get(entry.id)!)}
                    </div>
                    <div>
                      {entry.words.map((word) => (
                        <button key={word} disabled={!visible.has(word)} onClick={() => pick(word)}>
                          {word}
                        </button>
                      ))}
                    </div>
                    <p>{entry.memo || '메모 없음'}</p>
                  </div>
                ))}
                {!details.length && <p>선택한 개념이 모두 포함된 기록이 없습니다.</p>}
              </div>
            </section>
          )}
        </div>
        <aside id="sources" hidden={!showSources} aria-label="분석 자료">
          <div className="row between">
            <h2>
              분석 자료 <span>{shown.length}</span>
            </h2>
            <button className="icon" aria-label="자료 목록 접기" onClick={() => setSources(false)}>
              <X />
            </button>
          </div>
          {available.map((item) => (
            <label className="source" key={item.id}>
              <input
                type="checkbox"
                checked={!hidden.includes(item.id)}
                style={{ accentColor: palette[ids.indexOf(item.id) % palette.length] }}
                onChange={() => {
                  select(idle);
                  setHidden(toggleNode(hidden, item.id));
                }}
              />
              <span title={heading(item)}>{heading(item)}</span>
              <small>{review ? item.rows.filter((row) => row.selected).length : item.rows.length}개</small>
            </label>
          ))}
          {ids.length > selected.length && (
            <p>삭제되었거나 찾을 수 없는 자료 {ids.length - selected.length}개는 제외했습니다.</p>
          )}
          {!available.length && (
            <p>
              {comparison
                ? '선별 후 표시할 기록이 없습니다.'
                : '확장 프로그램에서 지도에 표시할 기록을 선택하세요.'}
            </p>
          )}
          {errors.size > 0 && <p>입력 오류가 있는 기록 {errors.size}개는 제외했습니다.</p>}
          {shown.length > 1 && (
            <section>
              <h2>
                공통 개념 <span>{common.length}</span>
              </h2>
              <div className="shared-words">
                {common.map(([word, owners]) => (
                  <button
                    key={word}
                    aria-pressed={selection.words.includes(word)}
                    onClick={() => (selection.words.includes(word) ? select(idle) : pick(word))}
                  >
                    {word} · {owners.size}
                  </button>
                ))}
              </div>
              {!common.length && <p>여러 자료에 같은 이름으로 등장한 개념이 없습니다.</p>}
            </section>
          )}
          <p className="map-hint">
            개념이나 연결선에 마우스를 올리면 메모가 보입니다.{' '}
            {comparison
              ? '선별 미리보기에서는 편집할 수 없습니다.'
              : '클릭하면 아래에서 기록을 편집할 수 있습니다. Shift를 누른 채 여러 개념을 고르면 병합하거나 연결할 수 있습니다.'}
          </p>
        </aside>
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<MapTab />);
