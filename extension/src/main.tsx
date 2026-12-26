import { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ChevronRight,
  Ban,
  Combine,
  FileText,
  Globe,
  Highlighter,
  History as HistoryIcon,
  Plus,
  ShieldCheck,
  ScanText,
  X,
} from 'lucide-react';
import { analyze } from '@synotes/shared/analysis/analysis.ts';
import { collect } from './collect.ts';
import { useCollection } from './useCollection.ts';
import { makeSource, type Source } from './source.ts';
import { makeRow } from './records.ts';
import { Review } from './Review.tsx';
import { History } from './History.tsx';
import { WordManager } from './WordManager.tsx';
import { analysis, reviewChanges, type Analysis } from './history.ts';
import { useArchive } from './useArchive.ts';
import './panel.css';

function Panel() {
  const {
    data: { active, draft, queue },
    setData,
    ready,
    warning,
  } = useCollection();
  const archive = useArchive();
  const [tab, setTab] = useState<'review' | 'history' | 'words' | 'compounds'>('review');
  const managing = tab === 'words' || tab === 'compounds';
  const open = useMemo(() => {
    const byId = new Map(archive.items.map((item) => [item.id, item]));
    return active.flatMap((id) => byId.get(id) ?? []);
  }, [archive.items, active]);
  const rows = useMemo(() => open.flatMap((item) => item.rows), [open]);
  const [task, setTask] = useState<AbortController>();
  const [progress, setProgress] = useState('');
  const [skipped, setSkipped] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  function add(item: Source, clearDraft = false) {
    setError('');
    setData((d) => ({ ...d, draft: clearDraft ? '' : d.draft, queue: [...d.queue, item] }));
  }

  async function capture(selection: boolean) {
    setLoading(true);
    try {
      add(await collect(selection));
    } catch (e) {
      setError(e instanceof Error ? e.message : '다시 시도해 주세요.');
    } finally {
      setLoading(false);
    }
  }

  function addAnalysis(doc: Analysis, sourceId?: string) {
    archive.change([doc]);
    setData((d) => ({
      ...d,
      active: [...d.active, doc.id],
      queue: sourceId ? d.queue.filter((s) => s.id !== sourceId) : d.queue,
    }));
  }

  function review(ids: string[]) {
    setData((d) => ({ ...d, active: ids }));
    setTab('review');
    requestAnimationFrame(() => {
      if (ids.length) document.querySelector('.review')?.scrollIntoView({ block: 'start' });
      else window.scrollTo(0, 0);
    });
  }

  function manual(item?: Source) {
    addAnalysis(analysis([makeRow(item)], 'manual', item));
    requestAnimationFrame(() => {
      const field = document.querySelector<HTMLTextAreaElement>('article:last-of-type .concepts');
      field?.focus({ preventScroll: true });
      field?.scrollIntoView({ block: 'center' });
    });
  }

  async function start() {
    const batch = [...queue];
    if (draft.trim()) {
      const next = makeSource(draft);
      batch.push(next);
      add(next, true);
    }
    const controller = new AbortController();
    const signal = controller.signal;
    setTask(controller);
    const vocabulary = new Map<string, string>();
    setSkipped([]);
    let added = false;
    setError('');
    try {
      for (const [i, item] of batch.entries()) {
        const entries = await analyze(item.text, {
          vocabulary,
          excludedWords: archive.excludedWords,
          compoundWords: archive.compoundWords,
          signal,
          onProgress: (msg) => setProgress('자료 ' + (i + 1) + '/' + batch.length + ' · ' + msg),
        });
        signal.throwIfAborted();
        if (!entries.length) {
          setSkipped((ids) => [...ids, item.id]);
          continue;
        }
        const next = entries.map((entry) => makeRow(item, entry));
        addAnalysis(analysis(next, 'local', item), item.id);
        added = true;
      }
      if (added)
        requestAnimationFrame(() => document.querySelector('.review')?.scrollIntoView({ block: 'start' }));
    } catch (e) {
      if (!signal.aborted) setError(e instanceof Error ? e.message : '명사를 추출할 수 없습니다.');
    } finally {
      setTask(undefined);
      setProgress('');
    }
  }

  if (!archive.ready && archive.warning) return <p role="alert">{archive.warning}</p>;
  if (!ready || !archive.ready) return <p role="status">작업 불러오는 중…</p>;
  const busy = !!task || loading;
  const size = queue.length + Number(!!draft.trim());
  return (
    <>
      <header className="line">
        <h1>
          <img src="./icon.png" alt="" />
          Synotes
        </h1>
        <span className="status">
          <ShieldCheck />
          기기 내 분석
        </span>
      </header>
      <nav className="panel-tabs" aria-label="확장 프로그램 메뉴">
        <button
          aria-pressed={tab === 'review'}
          disabled={managing && archive.saving}
          onClick={() => setTab('review')}
        >
          <FileText />
          수집 · 검토
        </button>
        <button
          aria-pressed={tab === 'history'}
          disabled={busy || (managing && archive.saving)}
          onClick={() => setTab('history')}
        >
          <HistoryIcon />
          분석 내역 <span>{archive.items.length}</span>
        </button>
        <button
          aria-pressed={tab === 'words'}
          disabled={busy || (managing && archive.saving)}
          onClick={() => setTab('words')}
        >
          <Ban />
          제외 단어
        </button>
        <button
          aria-pressed={tab === 'compounds'}
          disabled={busy || (managing && archive.saving)}
          onClick={() => setTab('compounds')}
        >
          <Combine />
          합성 단어
        </button>
      </nav>
      {archive.warning && (
        <div className="archive-warning">
          <p role="alert">{archive.warning}</p>
          {archive.retry && <button onClick={archive.retry}>다시 저장</button>}
        </div>
      )}
      {managing ? (
        <WordManager
          key={tab}
          compound={tab === 'compounds'}
          words={tab === 'compounds' ? archive.compoundWords : archive.excludedWords}
          open={open}
          commit={archive.commit}
          disabled={archive.saving || !!archive.retry}
        />
      ) : tab === 'history' ? (
        <History
          items={archive.items}
          saving={archive.saving || !!archive.retry}
          open={review}
          remove={(item) => archive.change([{ ...item, rows: [] }])}
        />
      ) : (
        <>
          <main>
            {warning && <p role="alert">{warning}</p>}
            <section>
              <div className="line">
                <h2>자료 수집</h2>
                {!!archive.excludedWords.length && (
                  <button disabled={busy} onClick={() => setTab('words')}>
                    제외 단어 {archive.excludedWords.length}개 적용 중
                  </button>
                )}
              </div>
              <div className="capture">
                <button disabled={busy} onClick={() => capture(false)}>
                  <Globe /> 페이지 본문
                </button>
                <button disabled={busy} onClick={() => capture(true)}>
                  <Highlighter /> 선택 영역
                </button>
              </div>
              <div className="draft">
                <textarea
                  rows={3}
                  aria-label="원문 텍스트"
                  placeholder="이곳에 글을 붙여 넣거나 위에서 웹페이지의 내용을 가져오세요."
                  value={draft}
                  disabled={busy}
                  onChange={(e) => setData({ queue, active, draft: e.target.value })}
                />
                <div className="line">
                  <span className="meta">{draft.length.toLocaleString()}자</span>
                  <button disabled={busy || !draft.trim()} onClick={() => add(makeSource(draft), true)}>
                    <Plus /> 목록에 담기
                  </button>
                </div>
              </div>
              {queue.length > 0 && (
                <div className="queue">
                  <h3>대기 중인 자료 {queue.length}개</h3>
                  {queue.map((item, i) => (
                    <div className="queued" key={item.id}>
                      <details>
                        <summary>
                          <ChevronRight />
                          <FileText />
                          <span>{item.title || item.text.slice(0, 48)}</span>
                          <small>
                            {skipped.includes(item.id)
                              ? '등록할 문장 없음'
                              : item.text.length.toLocaleString() + '자'}
                          </small>
                        </summary>
                        {item.source && <p>{item.source}</p>}
                        <blockquote>{item.text}</blockquote>
                        <button onClick={() => manual(item)}>
                          <Plus /> 이 자료로 직접 작성
                        </button>
                      </details>
                      <button
                        aria-label={'자료 삭제 ' + (i + 1)}
                        disabled={busy}
                        onClick={() =>
                          setData((d) => ({ ...d, queue: d.queue.filter((s) => s.id !== item.id) }))
                        }
                      >
                        <X />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <p>
                문장마다 명사를 추출하고 원문을 메모로 남깁니다. 서로 다른 명사가 2개 이상인 문장만
                기록합니다.
              </p>
              {task ? (
                <>
                  <p role="status">{progress}</p>
                  <button className="primary" onClick={() => task.abort()}>
                    <X /> 정리 취소
                  </button>
                </>
              ) : (
                <>
                  <button className="primary" disabled={!size || busy} onClick={start}>
                    <ScanText /> 명사 추출하기 {size > 0 && <span>{size}개</span>}
                  </button>
                  {error && <p role="alert">{error}</p>}
                  <p>기본 분석은 Chrome AI나 번역 없이 실행돼요. 분석 내역은 이 기기에 저장돼요.</p>
                </>
              )}
            </section>
          </main>
          <Review
            rows={rows}
            busy={busy}
            sourceIds={open.map((item) => item.id)}
            saveFailed={!!archive.retry}
            update={(next) => archive.change(reviewChanges(open, next))}
            close={() => review([])}
            saving={archive.saving}
            add={() => manual()}
          />
        </>
      )}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<Panel />);
