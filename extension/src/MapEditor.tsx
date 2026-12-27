import { useEffect, useRef, useState, useMemo } from 'react';
import { PolarityControl, polarityShortcut } from '@synotes/shared/map/PolarityControl.tsx';
import { Trash2, GitMerge, Pencil, Link2, Link2Off, X, Undo2, Ban, Combine } from 'lucide-react';
import { idle, type NodeSelection } from '@synotes/shared/map/selection.ts';
import { heading, type Analysis } from './history.ts';
import {
  currentVersion,
  planMapEdit,
  planExclusions,
  undoMapEdit,
  type Scope,
  type Patch,
  type Command,
  type Undo,
} from './mapEdits.ts';
import type { Row } from './records.ts';
import './mapEditor.css';

import type { Commit } from './useArchive.ts';
import { parseWordList } from '@synotes/shared/analysis/words.ts';
type Action =
  | Command
  | { kind: 'exclude'; words: string[]; current: boolean }
  | { kind: 'compound'; words: string[]; target: string };
type Draft = { scope: Scope; action: Action };
const titles = {
  compound: '합성 단어 등록',
  exclude: '제외 단어 등록',
  delete: '노드 삭제',
  rename: '이름 변경',
  merge: '개념 병합',
  link: '연결 추가',
  unlink: '연결 해제',
  edit: '기록 수정',
};
const confirm = {
  compound: '합성 단어 등록',
  exclude: '제외 단어 등록',
  delete: '삭제 확정',
  rename: '이름 변경 적용',
  merge: '병합 확정',
  link: '연결 추가 확정',
  unlink: '연결 해제 확정',
  edit: '기록 저장',
};

function EditorDialog({
  draft,
  items,
  close,
  save,
}: {
  draft: Draft;
  items: Analysis[];
  close: () => void;
  save: (patch: Patch | undefined, action: Action) => Promise<void>;
}) {
  const { scope } = draft;
  const [action, set] = useState(draft.action);
  const [saving, busy] = useState(false);
  const [error, fail] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current!.showModal();
  }, []);
  const result = useMemo(() => {
    try {
      if (action.kind === 'compound') {
        if (parseWordList(action.target, true).length !== 1 || /[,，、]/u.test(action.target))
          throw Error('합성 단어 한 개를 입력해 주세요.');
        return { patch: undefined };
      }
      if (action.kind === 'exclude')
        return { patch: action.current ? planExclusions(scope, action.words) : undefined };
      return { patch: planMapEdit(scope, action) };
    } catch (e) {
      return { message: (e as Error).message };
    }
  }, [scope, action]);
  const listOnly =
    (action.kind === 'exclude' && !action.current) || (action.kind === 'compound' && !result.message);
  const stale = !listOnly && !currentVersion(items, scope.items);
  const { patch } = result;
  const row =
    action.kind === 'edit'
      ? scope.items.flatMap((item) => item.rows).find((r) => r.id === action.id)
      : undefined;
  async function apply() {
    if ((!patch && !listOnly) || saving || stale) return;
    busy(true);
    try {
      await save(patch, action);
    } catch (e) {
      fail((e as Error).message);
      busy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="edit-dialog"
      aria-labelledby="edit-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void apply();
        }}
      >
        <div className="row between">
          <h2 id="edit-title">{titles[action.kind]}</h2>
          <button type="button" className="icon" aria-label="편집 닫기" disabled={saving} onClick={close}>
            <X />
          </button>
        </div>
        {action.kind !== 'edit' && (
          <div className="edit-words">
            {action.words.join(action.kind === 'link' || action.kind === 'unlink' ? ' ↔ ' : ' · ')}
          </div>
        )}
        {action.kind === 'compound' && (
          <>
            <label>
              합성 단어 이름
              <input
                autoFocus
                value={action.target}
                onChange={(e) => set({ ...action, target: e.target.value })}
              />
            </label>
            <p>
              원문에 나오는 순서대로 입력하세요. 다음 분석부터 한 개념으로 추출하며 현재 지도의 개념과
              기록은 유지됩니다.
            </p>
          </>
        )}
        {action.kind === 'exclude' && (
          <>
            <p>
              다음 분석부터 이 단어를 추출하지 않습니다. 확장 프로그램의 ‘제외 단어’에서 해제할 수 있습니다.
            </p>
            <fieldset>
              <label>
                <input
                  type="checkbox"
                  checked={action.current}
                  onChange={(e) => set({ ...action, current: e.target.checked })}
                />
                현재 지도에 표시한 기록에도 적용
              </label>
            </fieldset>
            {action.current && <small>실행 취소는 기록만 되돌립니다. 제외 목록은 유지됩니다.</small>}
          </>
        )}
        {action.kind === 'delete' && (
          <fieldset>
            <legend>삭제 범위</legend>
            <label>
              <input
                type="radio"
                name="whole"
                checked={!action.whole}
                onChange={() => set({ ...action, whole: false })}
              />
              선택한 개념만 삭제
            </label>
            <label>
              <input
                type="radio"
                name="whole"
                checked={action.whole}
                onChange={() => set({ ...action, whole: true })}
              />
              포함된 기록 전체 제외
            </label>
          </fieldset>
        )}
        {action.kind === 'merge' && (
          <fieldset>
            <legend>남길 이름을 선택하세요</legend>
            {action.words.map((word) => (
              <label key={word}>
                <input
                  type="radio"
                  name="keep"
                  checked={word === action.target}
                  onChange={() => set({ ...action, target: word })}
                />
                {word}
              </label>
            ))}
          </fieldset>
        )}
        {action.kind === 'rename' && (
          <label>
            새 이름
            <input
              autoFocus
              maxLength={60}
              value={action.target}
              onFocus={(e) => e.target.select()}
              onChange={(e) => set({ ...action, target: e.target.value })}
            />
          </label>
        )}
        {action.kind === 'edit' && (
          <>
            {row?.excerpt && (
              <details>
                <summary>원문 근거</summary>
                <p>{row.excerpt}</p>
              </details>
            )}
            <PolarityControl value={action.polarity} select={(polarity) => set({ ...action, polarity })} />
            <label>
              개념
              <input
                onKeyDown={(e) => polarityShortcut(e, (polarity) => set({ ...action, polarity }))}
                autoFocus
                value={action.concepts}
                onChange={(e) => set({ ...action, concepts: e.target.value })}
              />
            </label>
            <label>
              메모
              <textarea
                rows={4}
                value={action.memo}
                onKeyDown={(e) => polarityShortcut(e, (polarity) => set({ ...action, polarity }))}
                onChange={(e) => set({ ...action, memo: e.target.value })}
              />
            </label>
          </>
        )}
        {action.kind === 'link' && (
          <>
            <label>
              저장할 분석 자료
              <select
                value={action.destination}
                onChange={(e) => set({ ...action, destination: e.target.value })}
              >
                {scope.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {heading(item)}
                  </option>
                ))}
              </select>
            </label>
            <p>선택한 두 개념으로 새 기록을 만듭니다. 원문과 구분하기 위해 메모와 출처는 비워 둡니다.</p>
          </>
        )}
        {action.kind === 'unlink' && (
          <p>
            현재 지도에서 두 개념을 연결하는 모든 기록에 적용합니다. 개념과 메모는 남고 이 연결만
            해제됩니다.
          </p>
        )}
        {patch && (
          <div className="edit-summary" aria-live="polite">
            <strong>
              자료 {patch.before.length}개 · 기록 {patch.affected}개{' '}
              {action.kind === 'link' ? '추가' : '변경'}
            </strong>
            {!!patch.excluded && (
              <p>
                {action.kind === 'delete' && action.whole
                  ? '선택한 개념을 포함한'
                  : '남는 개념이 2개 미만인'}{' '}
                기록 {patch.excluded}개는 지도와 복사에서 제외됩니다.
              </p>
            )}
            {!!patch.extraWords.length && (
              <p role="alert">
                함께 사라지는 개념 {patch.extraWords.length}개 · {patch.extraWords.slice(0, 8).join(' · ')}
                {patch.extraWords.length > 8 ? '…' : ''}
              </p>
            )}
            {['delete', 'merge', 'rename', 'exclude'].includes(action.kind) && (
              <details>
                <summary>변경할 기록 확인</summary>
                {patch.changes.map(({ previous, next }) => (
                  <p key={next.id}>
                    {previous?.concepts} → {next.excluded ? '기록 제외' : next.concepts}
                  </p>
                ))}
              </details>
            )}
            <small>분석 내역과 기록 검토에 함께 반영됩니다.</small>
          </div>
        )}
        {stale ? (
          <p role="alert">다른 창에서 자료를 변경했습니다. 창을 닫고 최신 기록을 확인하세요.</p>
        ) : error ? (
          <p role="alert">{error}</p>
        ) : (
          result.message && <small>{result.message}</small>
        )}
        <div className="row between">
          <button type="button" disabled={saving} onClick={close}>
            취소
          </button>
          <button
            className={action.kind === 'delete' ? 'apply remove' : 'apply'}
            disabled={stale || saving || (!patch && !listOnly)}
          >
            {saving ? '저장 중…' : confirm[action.kind]}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function useMapEditor(
  scope: Scope,
  items: Analysis[],
  commit: Commit,
  selection: NodeSelection,
  select: (s: NodeSelection) => void,
  linked: boolean,
) {
  const [draft, open] = useState<Draft>();
  const [stack, history] = useState<Undo[]>([]);
  const [message, notify] = useState('');
  const [busy, saving] = useState(false);
  const { words } = selection;
  const last = stack.at(-1);
  const canUndo = last && currentVersion(items, last.after);
  function start(action: Action) {
    open({ scope, action });
    notify('');
  }
  async function save(patch: Patch | undefined, action: Action) {
    await commit(
      patch?.before ?? [],
      patch?.after ?? [],
      action.kind === 'exclude'
        ? { add: action.words }
        : action.kind === 'compound'
          ? { add: parseWordList(action.target, true), compound: true }
          : undefined,
    );
    if (!patch) {
      open(undefined);
      notify(titles[action.kind] + ' 완료 · 다음 분석부터 적용됩니다.');
      return;
    }
    history((previous) => [...previous.slice(-19), { before: patch.before, after: patch.after }]);
    open(undefined);
    select(
      action.kind === 'merge' || action.kind === 'rename'
        ? { many: false, words: [action.target.trim().normalize('NFC')] }
        : idle,
    );
    notify(
      titles[action.kind] +
        ' 완료 · 기록 ' +
        patch.affected +
        '개' +
        (patch.excluded ? ' 중 ' + patch.excluded + '개 제외' : ''),
    );
  }
  async function undo() {
    if (busy || !canUndo) return;
    saving(true);
    try {
      const { before, after, previous } = undoMapEdit(stack, items);
      await commit(before, after);
      history(previous);
      select(idle);
      notify('마지막 편집을 되돌렸습니다.');
    } catch (e) {
      notify((e as Error).message);
    } finally {
      saving(false);
    }
  }
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => notify(''), 4000);
    return () => clearTimeout(timer);
  }, [message]);
  return {
    dialog: draft && <EditorDialog draft={draft} items={items} save={save} close={() => open(undefined)} />,
    undo: canUndo && (
      <button
        className="icon"
        title="마지막 지도 편집 되돌리기"
        aria-label="실행 취소"
        disabled={busy}
        onClick={undo}
      >
        <Undo2 />
      </button>
    ),
    status: message && (
      <div className="map-notice" role="status">
        {message}
      </div>
    ),
    actions: (
      <div className="edit-actions">
        {words.length === 1 && (
          <>
            <button onClick={() => start({ kind: 'rename', words, target: words[0] })}>
              <Pencil />
              이름 변경
            </button>
            {!selection.many && (
              <button onClick={() => select({ many: true, words })}>
                <GitMerge />
                병합·연결
              </button>
            )}
          </>
        )}
        {words.length === 2 &&
          (linked ? (
            <button onClick={() => start({ kind: 'unlink', words })}>
              <Link2Off />
              연결 해제
            </button>
          ) : (
            <button
              onClick={() =>
                start({
                  kind: 'link',
                  words,
                  destination: scope.entries.find((e) => e.words.includes(words[0]))!.bookId,
                })
              }
            >
              <Link2 />
              연결 추가
            </button>
          ))}
        {words.length >= 2 && (
          <button onClick={() => start({ kind: 'merge', words, target: words[0] })}>
            <GitMerge />
            병합
          </button>
        )}
        {words.length >= 2 && (
          <button
            aria-label="합성 단어 등록"
            onClick={() => start({ kind: 'compound', words, target: words.join(' ') })}
          >
            <Combine />
            합성 단어
          </button>
        )}
        <button
          title="다음 분석에서 제외"
          aria-label="제외 단어 등록"
          onClick={() => start({ kind: 'exclude', words, current: true })}
        >
          <Ban />
          제외 단어
        </button>
        <button
          className="remove"
          aria-label="노드 삭제"
          onClick={() => start({ kind: 'delete', words, whole: false })}
        >
          <Trash2 />
          삭제
        </button>
      </div>
    ),
    edit: (row: Row) => (
      <button
        className="edit-record"
        onClick={() =>
          start({
            kind: 'edit',
            id: row.id,
            concepts: row.concepts,
            memo: row.memo,
            polarity: row.polarity,
          })
        }
      >
        <Pencil />
        기록 수정
      </button>
    ),
  };
}
