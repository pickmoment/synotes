import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  Menu,
  Search,
  HardDrive,
  Undo2,
  Maximize,
  Minimize,
  PanelBottomOpen,
  PanelBottomClose,
} from 'lucide-react';
import { graphOf, type Library, type Entry, type Notebook } from './data/index.ts';
import { resolveAliases } from './concepts/actions.ts';
import { Composer } from './workspace/Composer.tsx';
import { EditDialog, Review } from './workspace/Records.tsx';
import { DeleteBook, InstallHelp, NewBook, SearchDialog } from './workspace/Tools.tsx';
import { message } from './ui/Dialog.tsx';
import { Sidebar, views, type Page } from './ui/Sidebar.tsx';
import { exampleBooks, examples, positions } from './workspace/demo.ts';
import { filterEntries } from './workspace/actions.ts';
import { useLibrary } from './workspace/useLibrary.ts';
import { mapSlice, fullMap, type MapFilter, type Scope } from '@synotes/shared/map/filter.ts';
import { useMapFullscreen } from '@synotes/shared/map/useMapFullscreen.ts';
import './graph/fullscreen.css';
import { edgeContext } from '@synotes/shared/map/edgeContext.ts';
import { idle, type NodeSelection } from './graph/selection.ts';

const NodePanel = lazy(() => import('./graph/NodePanel.tsx'));
const MapView = lazy(() => import('@synotes/shared/map/MapView.tsx'));
const Backup = lazy(() => import('./workspace/Backup.tsx'));
const TextDialog = lazy(() => import('./transfer/TextDialog.tsx'));
const Organize = lazy(() => import('./organize/Organize.tsx'));
const Concepts = lazy(() => import('./concepts/Concepts.tsx'));
const Insights = lazy(() => import('./insights/Insights.tsx'));
type Panel =
  | 'search'
  | 'backup'
  | 'new'
  | 'install'
  | 'import'
  | 'export'
  | { edit: Entry }
  | { paste: string }
  | { deleteBook: Notebook };

export function App({
  initial,
  initialDropboxCallback,
}: {
  initial: Library;
  initialDropboxCallback?: URLSearchParams;
}) {
  const { library, save, undo } = useLibrary(initial);
  const [page, navigate] = useState<Page>('map');
  const { shell, expanded, details, setDetails, toggle, exit } = useMapFullscreen(page === 'map');
  const [selection, filter] = useState<string[]>([]);
  const [nodes, selectNodes] = useState<NodeSelection>(idle);
  const inspecting = nodes.many || nodes.words.length > 0;
  const [target, choose] = useState('');
  const [panel, open] = useState<Panel | undefined>(initialDropboxCallback ? 'backup' : undefined);
  const [dropboxCallback, setDropboxCallback] = useState(initialDropboxCallback);
  const [sidebar, showSidebar] = useState(false);
  const [demo, showDemo] = useState(!initial.entries.length);
  const [focusWord, focus] = useState<string>();
  const [mapFilter, setMap] = useState<MapFilter>(fullMap);
  const [undoError, fail] = useState('');
  const wordInput = useRef<HTMLInputElement>(null);
  const visible = useMemo(() => {
    if (page === 'inbox') return library.entries.filter((e) => e.inbox);
    if (page === 'insights' || page === 'concepts') return library.entries;
    return filterEntries(library.entries, selection);
  }, [library.entries, selection, page]);
  const preview = demo && !library.entries.length && !selection.length && page === 'map';
  const map = useMemo(() => {
    if (page !== 'map') return null;
    if (preview) return { graph: graphOf(examples), entries: examples, shared: new Set<string>() };
    return mapSlice(visible, mapFilter);
  }, [page, preview, visible, mapFilter]);
  const edge = useMemo(
    () => (map ? edgeContext(map.graph, map.entries, nodes.words, nodes.entryId) : null),
    [map, nodes],
  );
  function close() {
    if (panel === 'backup') setDropboxCallback(undefined);
    open(undefined);
  }
  function inspect(choice: NodeSelection) {
    selectNodes(choice);
    if (expanded) setDetails(choice.many || choice.words.length > 0);
  }
  function focusInput() {
    flushSync(() => {
      if (page !== 'map' || (preview && inspecting)) go('map');
      if (expanded) setDetails(true);
    });
    wordInput.current?.focus();
  }
  const drawerLabel = details ? '입력창 접기' : '입력창 열기';
  const fullLabel = expanded ? '전체화면 종료' : '지도 전체화면';
  function pick(word: string) {
    close();
    showSidebar(false);
    focus(undefined);
    navigate('map');
    if (!map?.graph.nodes.some((n) => n.word === word)) {
      setMap(fullMap);
      if (selection.length && !visible.some((e) => e.words.includes(word))) filter([]);
    }
    inspect(
      nodes.many && !preview
        ? { many: true, words: [...nodes.words, word], focus: word }
        : { many: false, words: [word] },
    );
  }
  const modify = (edit: Entry) => open({ edit });

  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.keyCode === 229 ||
        document.querySelector('dialog[open]')
      )
        return;
      if (e.key === 'Escape') {
        if (expanded) {
          exit();
          return;
        }
        showSidebar(false);
        selectNodes(idle);
      }
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !panel) {
        const target = e.target;
        if (
          target instanceof HTMLElement &&
          (target.isContentEditable || target.matches('input, textarea, select'))
        )
          return;
        e.preventDefault();
        focusInput();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!panel) open('search');
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [panel, page, preview, inspecting, expanded, exit]);

  function select(ids: string[]) {
    selectNodes(idle);
    filter(ids);
    choose(ids.at(-1) ?? '');
    setMap(fullMap);
    if (page === 'inbox' || page === 'concepts' || page === 'insights') go('map');
  }
  function go(next: Page) {
    selectNodes(idle);
    navigate(next);
    showSidebar(false);
    focus(undefined);
    setMap(fullMap);
    if (next === 'inbox' || next === 'concepts' || next === 'insights') {
      filter([]);
      choose('');
    }
  }
  function concept(word: string) {
    close();
    go('concepts');
    focus(word);
  }
  function showMap(kind: Scope['kind'], values: string[], label: string) {
    go('map');
    filter([]);
    choose('');
    setMap({ ...fullMap, scope: { kind, values, label } });
  }
  async function update(next: Library, operation: 'save' | 'restore' = 'save') {
    await save(next, operation);
    showDemo(false);
    fail('');
  }
  async function undoLast() {
    if (!undo) return;
    try {
      await undo();
      selectNodes(idle);
      fail('');
      filter([]);
      choose('');
      setMap(fullMap);
    } catch (err) {
      fail(message(err));
    }
  }
  return (
    <div
      ref={shell}
      className={expanded ? (details ? 'shell map-full' : 'shell map-full map-only') : 'shell'}
    >
      <Sidebar
        library={library}
        opened={sidebar}
        close={() => showSidebar(false)}
        page={page}
        go={go}
        open={open}
        selection={selection}
        select={select}
      />
      <main>
        <header className="row">
          <button className="icon mobile" aria-label="메뉴 열기" onClick={() => showSidebar(true)}>
            <Menu />
          </button>
          <h1>{views[page].label}</h1>
          <div className="row head-end">
            {undo ? (
              <button
                className="undo-action"
                title="최근 변경 되돌리기"
                aria-label="되돌리기"
                onClick={undoLast}
              >
                <Undo2 size={16} />
                <span>되돌리기</span>
              </button>
            ) : (
              <span className="row local">
                <HardDrive size={15} />이 기기에 저장
              </span>
            )}
            <button aria-label="개념 검색" className="search" onClick={() => open('search')}>
              <Search size={16} />
              <span>개념 검색</span>
              <kbd>Ctrl K</kbd>
            </button>
            {expanded && (
              <button
                type="button"
                className="icon"
                aria-label={drawerLabel}
                aria-expanded={details}
                title={details ? drawerLabel : drawerLabel + ' (/)'}
                onClick={() => {
                  if (details) setDetails(false);
                  else if (preview && inspecting) setDetails(true);
                  else focusInput();
                }}
              >
                {details ? <PanelBottomClose /> : <PanelBottomOpen />}
              </button>
            )}
            {map && (
              <button
                className="screen-toggle"
                type="button"
                onClick={toggle}
                aria-label={fullLabel}
                title={expanded ? '전체화면 종료 (Esc)' : fullLabel}
              >
                {expanded ? <Minimize size={18} /> : <Maximize size={18} />}
                <span>전체화면</span>
              </button>
            )}
          </div>
        </header>
        {undoError && (
          <div className="history-error" role="alert">
            {undoError}
          </div>
        )}
        <div className="content">
          {map && (
            <>
              <Suspense fallback={null}>
                <MapView
                  graph={map.graph}
                  entries={map.entries}
                  edge={edge}
                  shared={map.shared}
                  books={preview ? exampleBooks : library.books}
                  demo={preview ? positions : false}
                  pick={pick}
                  filter={mapFilter}
                  selection={nodes}
                  select={inspect}
                  change={(v) => {
                    inspect(idle);
                    setMap(v);
                  }}
                />
              </Suspense>
              {!inspecting && !library.entries.length && !selection.length && (
                <button className="example-switch" onClick={() => showDemo(!demo)}>
                  {demo ? '예시 숨기기' : '예시 보기'}
                </button>
              )}

              <Composer
                pinned={preview ? [] : nodes.words}
                unpin={(word) => {
                  const remaining = nodes.words.filter((w) => w !== word);
                  selectNodes(remaining.length ? { many: nodes.many, words: remaining } : idle);
                }}
                readOnly={preview && inspecting}
                input={wordInput}
                library={library}
                bookId={target}
                choose={choose}
                batch={(text) => open(text ? { paste: text } : 'import')}
                save={async (entry) => {
                  await update({ ...library, entries: [entry, ...library.entries] });
                  if (selection.length && !selection.includes(target))
                    filter(target ? [...selection, target] : []);
                  if (mapFilter.scope || mapFilter.mode !== 'all') setMap(fullMap);
                }}
              >
                {inspecting && (
                  <Suspense fallback={null}>
                    <NodePanel
                      key={nodes.many ? 'many' : 'word:' + nodes.words[0]}
                      library={preview ? { ...library, books: exampleBooks, entries: examples } : library}
                      entries={map.entries}
                      edge={edge}
                      demo={preview}
                      selection={nodes}
                      select={inspect}
                      pick={pick}
                      manage={concept}
                      modify={modify}
                      save={async (next, word) => {
                        await update(next);
                        setMap(fullMap);
                        selectNodes(word ? { many: false, words: [word] } : idle);
                      }}
                      leaveDemo={() => {
                        showDemo(false);
                        go('map');
                      }}
                    />
                  </Suspense>
                )}
              </Composer>
            </>
          )}
          {page !== 'map' && (
            <div key={page} className={'scroll ' + (page === 'review' ? 'review' : '')}>
              <Suspense fallback={<p role="status">불러오는 중…</p>}>
                {(page === 'records' || page === 'inbox') && (
                  <Organize
                    key={JSON.stringify(selection)}
                    library={library}
                    entries={visible}
                    inbox={page === 'inbox'}
                    save={update}
                    pick={pick}
                    modify={modify}
                    showMap={(ids, label) => showMap('entries', ids, label)}
                    newEntry={() => {
                      flushSync(() => go('map'));
                      wordInput.current?.focus();
                    }}
                  />
                )}
                {page === 'review' && <Review key={JSON.stringify(selection)} entries={visible} />}
                {page === 'concepts' && (
                  <Concepts
                    showNode={pick}
                    library={library}
                    initialWord={focusWord}
                    save={update}
                    modify={modify}
                  />
                )}
                {page === 'insights' && (
                  <Insights
                    library={library}
                    save={update}
                    modify={modify}
                    concept={concept}
                    inbox={() => go('inbox')}
                    showMap={(words, label) => showMap('words', words, label)}
                  />
                )}
              </Suspense>
            </div>
          )}
        </div>
      </main>
      {panel === 'new' && (
        <NewBook
          books={library.books}
          close={close}
          create={async (b) => {
            await update({ ...library, books: [...library.books, b] });
            go('map');
            select([b.id]);
          }}
        />
      )}
      {typeof panel === 'object' && 'deleteBook' in panel && (
        <DeleteBook
          library={library}
          book={panel.deleteBook}
          close={close}
          save={async (next) => {
            await update(next);
            const remaining = selection.filter((id) => id !== panel.deleteBook.id);
            filter(remaining);
            if (target === panel.deleteBook.id) choose(remaining.at(-1) ?? '');
            selectNodes(idle);
            setMap(fullMap);
          }}
        />
      )}
      {panel === 'backup' && (
        <Suspense fallback={null}>
          <Backup
            lib={library}
            dropboxCallback={dropboxCallback}
            close={close}
            restore={async (lib) => {
              await update(lib, 'restore');
              select([]);
              go('map');
            }}
          />
        </Suspense>
      )}
      {panel === 'install' && <InstallHelp close={close} />}
      {(panel === 'import' || panel === 'export' || (typeof panel === 'object' && 'paste' in panel)) && (
        <Suspense fallback={null}>
          <TextDialog
            initial={typeof panel === 'object' ? 'import' : panel}
            pasted={typeof panel === 'object' ? panel.paste : undefined}
            library={library}
            close={close}
            save={async (next, destination) => {
              await update(next);
              go('map');
              select(destination ? [destination] : []);
              close();
            }}
          />
        </Suspense>
      )}
      {panel === 'search' && (
        <SearchDialog
          library={library}
          selected={nodes.many && !preview ? nodes.words : undefined}
          entries={preview ? examples : library.entries}
          close={close}
          pick={pick}
        />
      )}
      {typeof panel === 'object' && 'edit' in panel && (
        <EditDialog
          entry={panel.edit}
          close={close}
          save={async (replacement) => {
            const edited = replacement
              ? { ...replacement, words: resolveAliases(replacement.words, library) }
              : null;
            const next = library.entries.flatMap((e) =>
              e.id === panel.edit.id ? (edited ? [edited] : []) : [e],
            );
            await update({ ...library, entries: next });
            if (!inspecting) return;
            const updated = mapSlice(filterEntries(next, selection), mapFilter);
            if (edge) {
              const remaining = edgeContext(updated.graph, updated.entries, nodes.words);
              if (!remaining) selectNodes(idle);
              else if (nodes.entryId && !remaining.entries.some((e) => e.id === nodes.entryId))
                selectNodes({ ...nodes, entryId: undefined });
            } else if (!updated.graph.nodes.some((n) => n.word === nodes.words[0])) selectNodes(idle);
          }}
        />
      )}
    </div>
  );
}
