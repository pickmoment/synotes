import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
  type ReactNode,
} from 'react';
import { BookOpen, ClipboardPaste, ScanText, WandSparkles } from 'lucide-react';
import {
  formatConcepts,
  parseConcepts,
  validateEntry,
  type TextEntry,
  type Polarity,
} from '@synotes/shared';
import { PolarityControl, polarityShortcut } from '@synotes/shared/map/PolarityControl.tsx';
import { analyze, type AnalysisEntry } from '@synotes/shared/analysis/analysis.ts';
import { suggestConcepts } from '@synotes/shared/analysis/ai/concepts.ts';
import { AnalysisError } from '@synotes/shared/analysis/ai/chrome.ts';
import type { Suggestion } from '@synotes/shared/analysis/suggestions.ts';
import { resolveAliases } from '../concepts/actions.ts';
import { message } from '../ui/Dialog.tsx';
import { previewEntries, type LibraryIndex, type Row } from './text.ts';
import { DictionaryEditor, readDictionary } from './Dictionary.tsx';
import { SentenceReview } from './SentenceReview.tsx';
import { Preview } from './Preview.tsx';

type Notes = { entries: AnalysisEntry[]; overrides: Map<number, boolean> };
type Draft = Notes & {
  raw: string;
  analyzed?: string;
  previous?: Notes & { raw: string; analyzed: string };
};
export const emptyDraft: Draft = { raw: '', entries: [], overrides: new Map() };
type Props = {
  draft: Draft;
  update: Dispatch<SetStateAction<Draft>>;
  index: LibraryIndex;
  actions: (selected: Row[], locked: boolean) => ReactNode;
  setWorking: (working: boolean) => void;
};
const example =
  '도서관에서 학생이 독서와 토론을 했다. 독서는 기억력과 집중력을 높인다.\nThe API runs a model.';

export function SentenceImport({ draft, update, index, actions, setWorking }: Props) {
  const { raw, analyzed, entries, overrides } = draft;
  const [dictionary, setDictionary] = useState(readDictionary);
  const [settings, configure] = useState(false);
  const [editing, edit] = useState<{ line: number; concepts: string; memo: string; polarity?: Polarity }>();
  function setPolarity(polarity: Polarity) {
    if (editing) edit({ ...editing, polarity });
  }
  const [suggestions, propose] = useState<Suggestion[]>([]);
  const [progress, report] = useState('');
  const [notice, tell] = useState('');
  const [error, fail] = useState('');
  const job = useRef<AbortController | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => () => job.current?.abort(), []);
  const stale = analyzed !== undefined && raw !== analyzed;
  const rows = useMemo(
    () =>
      stale
        ? []
        : previewEntries(
            entries.map((entry, i) => ({ ...entry, line: i + 1 })),
            index,
          ).filter((row) => row.words.length >= 2),
    [entries, index, stale],
  );
  const selected = useMemo(
    () => rows.filter((row) => overrides.get(row.line) ?? !row.duplicate),
    [rows, overrides],
  );
  const running = !!progress;
  const locked = running || !!editing || settings || !!suggestions.length;
  function choose(row: Row) {
    update({ ...draft, overrides: new Map(overrides).set(row.line, !selected.includes(row)) });
  }
  function changeSource(value: string) {
    update((current) => ({ ...current, raw: value }));
    tell('');
    fail('');
  }
  async function paste() {
    try {
      const target = input.current;
      const text = await navigator.clipboard.readText();
      if (!input.current || input.current !== target || job.current) return;
      if (!text.trim()) return fail('클립보드에 텍스트가 없습니다.');
      const current = input.current.value;
      changeSource(current.trim() ? current + '\n' + text : text);
    } catch {
      fail('원문 입력란에 직접 붙여넣어 주세요.');
    }
  }
  function cancel() {
    job.current?.abort();
    job.current = null;
    report('');
    setWorking(false);
  }
  async function run(ai = false) {
    if (job.current) return;
    const controller = new AbortController();
    job.current = controller;
    const signal = controller.signal;
    const onProgress = (s: string) => {
      if (!signal.aborted) report(s);
    };
    setWorking(true);
    fail('');
    tell('');
    report(ai ? 'Chrome 로컬 AI 준비 중…' : '문장을 나누는 중…');
    try {
      if (ai) {
        const { proposals, skipped } = await suggestConcepts(
          selected.map((r) => ({ id: String(r.line), words: r.words, memo: r.memo })),
          { signal, onProgress },
        );
        signal.throwIfAborted();
        propose(proposals);
        if (skipped.length) tell('응답을 확인하지 못한 기록 ' + skipped.length + '개는 그대로 두었습니다.');
        else if (!proposals.length) tell('변경을 제안할 개념이 없습니다.');
      } else {
        const result = await analyze(raw, { ...dictionary, signal, onProgress });
        signal.throwIfAborted();
        let shortened = 0;
        const notes = result.map((entry) => {
          if (entry.memo.length > 2000) {
            shortened++;
            entry = { ...entry, memo: entry.memo.slice(0, 1999).replace(/[\uD800-\uDBFF]$/u, '') + '…' };
          }
          const error = validateEntry(entry);
          if (error) throw Error('문장 ' + entry.sentence + ' · ' + error);
          return entry;
        });
        update({
          raw,
          analyzed: raw,
          entries: notes,
          overrides: new Map(),
          previous:
            entries.length && analyzed ? { raw: analyzed, analyzed, entries, overrides } : undefined,
        });
        if (!notes.length) tell('서로 다른 개념이 2개 이상인 문장이 없습니다.');
        else if (shortened)
          tell('긴 문장의 메모 ' + shortened + '개를 2,000자로 줄였습니다. 원문 입력란에서 확인하세요.');
      }
    } catch (e) {
      if (!signal.aborted)
        fail(
          ai && !(e instanceof AnalysisError)
            ? 'Chrome 로컬 AI 선별을 마치지 못했습니다. 분석 결과는 그대로 유지됩니다.'
            : message(e),
        );
    } finally {
      if (job.current === controller) cancel();
    }
  }
  function replace(changes: Map<number, TextEntry>) {
    const next = entries.map((e, i) => {
      const changed = changes.get(i + 1);
      return changed ? { ...e, words: changed.words, memo: changed.memo, polarity: changed.polarity } : e;
    });
    update({ ...draft, entries: next, previous: { raw, analyzed: raw, entries, overrides } });
    edit(undefined);
    propose([]);
    tell('');
    fail('');
  }
  function applyEdit() {
    if (!editing) return;
    const entry = {
      words: parseConcepts(editing.concepts),
      polarity: editing.polarity,
      memo: editing.memo.trim(),
    };
    const error = validateEntry(entry);
    if (error) return fail(error);
    if (resolveAliases(entry.words, index.library).length < 2)
      return fail('서로 다른 개념을 2개 이상 입력하세요.');
    replace(new Map([[editing.line, entry]]));
  }
  return (
    <>
      <div className="transfer-grid sentence-grid">
        <section className="transfer-editor">
          {settings ? (
            <DictionaryEditor
              value={dictionary}
              close={() => configure(false)}
              save={(next, temporary) => {
                setDictionary(next);
                configure(false);
                tell(
                  temporary
                    ? '사전을 저장하지 못해 이번 창에서만 적용합니다.'
                    : '사전을 저장했습니다. 다음 분석부터 적용됩니다.',
                );
              }}
            />
          ) : editing ? (
            <>
              <div className="row between">
                <h3>문장 {entries[editing.line - 1].sentence} 수정</h3>
                <button
                  onClick={() => {
                    edit(undefined);
                    fail('');
                  }}
                >
                  취소
                </button>
              </div>
              <div className="row">
                <PolarityControl value={editing.polarity} select={setPolarity} />
                <small>정·반을 선택하면 첫 단어가 키워드가 됩니다.</small>
              </div>
              <label>
                개념
                <textarea
                  onKeyDown={(e) => polarityShortcut(e, setPolarity)}
                  autoFocus
                  rows={2}
                  value={editing.concepts}
                  onChange={(e) => edit({ ...editing, concepts: e.target.value.replace(/\r?\n/g, ', ') })}
                />
              </label>
              <label>
                메모
                <textarea
                  rows={5}
                  onKeyDown={(e) => polarityShortcut(e, setPolarity)}
                  value={editing.memo}
                  onChange={(e) => edit({ ...editing, memo: e.target.value })}
                />
              </label>
              <button className="primary" onClick={applyEdit}>
                수정 적용
              </button>
            </>
          ) : suggestions.length ? (
            <SentenceReview
              rows={selected}
              proposals={suggestions}
              apply={replace}
              close={() => {
                propose([]);
                tell('');
              }}
            />
          ) : (
            <>
              <div className="row between wrap">
                <h3>원문</h3>
                <div className="row">
                  {!raw && <button onClick={() => changeSource(example)}>예시 입력</button>}
                  <button disabled={running} onClick={paste}>
                    <ClipboardPaste size={15} />
                    {raw ? '이어서 붙여넣기' : '붙여넣기'}
                  </button>
                </div>
              </div>
              <textarea
                ref={input}
                autoFocus
                aria-label="분석할 원문"
                className="sentence-source"
                readOnly={running}
                value={raw}
                onChange={(e) => changeSource(e.target.value)}
                placeholder="한국어나 영어로 쓴 문장을 붙여넣으세요."
              />
              {!entries.length && (
                <p>서로 다른 명사가 2개 이상인 문장만 기록하고 원문을 메모로 남깁니다.</p>
              )}
              {running ? (
                <div className="row between">
                  <small role="status">{progress}</small>
                  <button onClick={cancel}>분석 취소</button>
                </div>
              ) : (
                <>
                  <div className="row between wrap">
                    <button
                      onClick={() => {
                        configure(true);
                        fail('');
                        tell('');
                      }}
                    >
                      <BookOpen size={16} />
                      단어 사전
                    </button>
                    <button className="primary" disabled={!raw.trim()} onClick={() => void run()}>
                      <ScanText size={16} />
                      {entries.length ? '다시 분석' : '명사 추출하기'}
                    </button>
                  </div>
                  {stale && (
                    <div className="row between">
                      <small>원문이 바뀌었습니다. 다시 분석하세요.</small>
                      <button onClick={() => changeSource(analyzed!)}>원문 복원</button>
                    </div>
                  )}
                  {!stale && (!!selected.length || draft.previous) && (
                    <div className="sentence-tools">
                      {!!selected.length && (
                        <button onClick={() => void run(true)}>
                          <WandSparkles size={15} />
                          AI로 개념 선별하기
                        </button>
                      )}
                      {draft.previous && (
                        <button
                          onClick={() => {
                            update({ ...draft, ...draft.previous!, previous: undefined });
                            fail('');
                            tell('');
                          }}
                        >
                          변경 전 복원
                        </button>
                      )}
                      {!!selected.length && (
                        <small>
                          선택한 기록만 기기에서 선별합니다. 처음 사용하면 Chrome이 AI 모델을 다운로드할 수
                          있습니다.
                        </small>
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          )}
          {error && <div role="alert">{error}</div>}
          {notice && <small role="status">{notice}</small>}
          {!stale && entries.length > rows.length && (
            <small>
              별칭과 변경 사항을 반영한 뒤 개념이 2개 미만인 기록 {entries.length - rows.length}개를
              제외했습니다.
            </small>
          )}
        </section>
        <Preview
          rows={rows}
          selected={selected}
          index={index}
          locked={locked}
          choose={choose}
          chooseAll={(all) => update({ ...draft, overrides: new Map(rows.map((r) => [r.line, all])) })}
          edit={(row) => {
            fail('');
            tell('');
            const original = entries[row.line - 1];
            edit({
              line: row.line,
              concepts: formatConcepts(original.words),
              polarity: original.polarity,
              memo: row.memo,
            });
          }}
        />
      </div>
      {actions(selected, locked)}
    </>
  );
}
