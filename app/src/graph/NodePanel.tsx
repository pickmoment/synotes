import { useState } from 'react';
import { Check, GitMerge, Link2, Link2Off, Pencil, Tags, Trash2, X } from 'lucide-react';
import type { EdgeContext } from '@synotes/shared/map/edgeContext.ts';
import { hasLink, type Library, type Entry } from '../data/index.ts';
import { Dialog, message } from '../ui/Dialog.tsx';
import { RecordList } from '../workspace/Records.tsx';
import { RelationLabel } from '@synotes/shared/map/PolarityControl.tsx';
import { relationSummary } from '@synotes/shared/graph';
import { ConceptEditor, describe, type Action } from '../concepts/ConceptEditor.tsx';
import { affectedRecords, idle, mergeNodes, type NodeSelection } from './selection.ts';
import { DeleteNodesDialog } from './DeleteNodesDialog.tsx';
import './panel.css';

type Props = {
  library: Library;
  entries: Entry[];
  edge: EdgeContext;
  demo: boolean;
  selection: NodeSelection;
  select: (selection: NodeSelection) => void;
  pick: (word: string) => void;
  manage: (word: string) => void;
  modify: (entry: Entry) => void;
  save: (library: Library, focus?: string) => Promise<void>;
  leaveDemo: () => void;
};
type MergeProps = Pick<Props, 'library' | 'save'> & { words: string[]; close: () => void };

function MergeDialog({ library, words, save, close }: MergeProps) {
  const [keep, choose] = useState(words[0]);
  const [error, fail] = useState('');
  const [busy, setBusy] = useState(false);
  const affected = affectedRecords(library, words, keep);
  async function apply() {
    if (busy) return;
    setBusy(true);
    try {
      const { next } = mergeNodes(library, words, keep);
      await save(next, keep);
      close();
    } catch (e) {
      fail(message(e));
      setBusy(false);
    }
  }
  return (
    <Dialog
      title="개념 병합"
      close={() => {
        if (!busy) close();
      }}
    >
      <fieldset className="dialog-options" disabled={busy}>
        <legend>남길 이름을 선택하세요</legend>
        {words.map((word) => (
          <label key={word}>
            <input
              type="radio"
              name="keep"
              value={word}
              checked={word === keep}
              onChange={() => choose(word)}
            />
            <span>{word}</span>
            {word === keep && <Check size={17} />}
          </label>
        ))}
      </fieldset>
      <div className="provider">
        <strong>전체 노트와 수집함의 기록 {affected}개가 바뀝니다.</strong>
        <p>다른 이름은 ‘{keep}’의 별칭으로 남습니다. 같은 기록 안의 중복 단어는 하나로 합칩니다.</p>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="row between">
        <button className="quiet" disabled={busy} onClick={close}>
          취소
        </button>
        <button className="primary" disabled={busy} onClick={apply}>
          병합 확정
        </button>
      </div>
    </Dialog>
  );
}

export default function NodePanel({
  library,
  entries,
  edge,
  demo,
  selection,
  select,
  pick,
  manage,
  modify,
  save,
  leaveDemo,
}: Props) {
  const [action, setAction] = useState<Action | { kind: 'delete' }>();
  const { many, words } = selection;
  const [word, other] = words;
  const close = () => setAction(undefined);
  const records = library.entries.filter((e) => e.words.includes(word));
  const shown = entries.filter((e) => e.words.includes(word));
  const linked = words.length === 2 ? records.filter((e) => hasLink(e, word, other)).length : 0;
  return (
    <>
      <section
        aria-label={many ? '선택한 개념' : '개념 정보'}
        className={many ? 'node-panel choosing' : 'node-panel'}
      >
        <div className="row panel-heading">
          {many ? (
            <strong aria-live="polite">{demo ? words.join(' ↔ ') : words.length + '개 선택'}</strong>
          ) : (
            <>
              <h2 title={word}>{word}</h2>
              <small>
                {demo ? '예시 · ' : ''}연결된 기록 {shown.length}개
                {shown.some((e) => e.polarity && e.words[0] === word) &&
                  ' · 키워드 ' + shown.filter((e) => e.polarity && e.words[0] === word).length + '회'}
              </small>
            </>
          )}
          {!demo && words.length > 0 && (
            <button
              className="delete-node"
              title="노드 삭제"
              aria-label="노드 삭제"
              onClick={() => setAction({ kind: 'delete' })}
            >
              <Trash2 size={15} />
              삭제
            </button>
          )}
          <button
            className="icon"
            aria-label="닫기"
            aria-keyshortcuts="Escape"
            title="선택 해제 (Esc)"
            onClick={() => select(idle)}
          >
            <X />
          </button>
        </div>
        {many ? (
          <>
            {demo ? null : words.length < 2 ? (
              <p>
                {words.length
                  ? '지도나 검색에서 더 고르거나 새 단어를 입력하세요.'
                  : '지도나 검색에서 연결하거나 합칠 개념을 고르세요.'}
              </p>
            ) : (
              <div className="row wrap panel-actions">
                {words.length === 2 && (
                  <button
                    className="quiet"
                    onClick={() =>
                      setAction(
                        linked
                          ? { kind: 'unlink', target: other, count: linked }
                          : { kind: 'link', target: other },
                      )
                    }
                  >
                    {linked ? (
                      <>
                        <Link2Off size={16} />
                        연결 해제
                      </>
                    ) : (
                      <>
                        <Link2 size={16} />
                        연결 추가
                      </>
                    )}
                  </button>
                )}
                <button className="primary" onClick={() => setAction({ kind: 'merge' })}>
                  <GitMerge size={16} />
                  병합
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="row wrap panel-actions">
              {demo ? (
                <button className="quiet" onClick={leaveDemo}>
                  내 기록 시작하기
                </button>
              ) : (
                <>
                  <button className="quiet" onClick={() => setAction({ kind: 'rename' })}>
                    <Pencil size={15} />
                    이름 변경
                  </button>
                  <button className="quiet" onClick={() => manage(word)}>
                    <Tags size={15} />
                    상세 정리
                  </button>
                  <button className="primary" onClick={() => select({ many: true, words: [word] })}>
                    <GitMerge size={15} />
                    병합·연결
                  </button>
                </>
              )}
            </div>
            <RecordList
              key={word}
              entries={shown}
              books={library.books}
              pick={pick}
              modify={demo ? undefined : modify}
            />
          </>
        )}
        {edge && (
          <>
            <div className="edge-summary">
              <span aria-live="polite">
                {edge.related.size
                  ? '함께 입력된 연결 ' + edge.related.size + '개'
                  : '함께 입력된 다른 연결이 없어요.'}
              </span>
              {edge.entries.length > 1 ? (
                <select
                  aria-label="함께 입력된 기록"
                  value={selection.entryId ?? ''}
                  onChange={(e) => select({ ...selection, entryId: e.target.value || undefined })}
                >
                  <option value="">전체 기록 {edge.entries.length}개</option>
                  {edge.entries.map((entry, i) => (
                    <option key={entry.id} value={entry.id}>
                      {i + 1}. {entry.polarity && (entry.polarity === 'negative' ? '[반] ' : '[정] ')}
                      {entry.words.join(' · ')}
                      {entry.memo ? ' — ' + entry.memo.slice(0, 70) : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <small>기록 1개</small>
              )}
            </div>
            <section
              className="edge-records"
              aria-label="연결 원본 기록"
              key={JSON.stringify([edge.key, selection.entryId])}
            >
              <small>{relationSummary(edge.pairs.get(edge.key)!)}</small>
              {edge.shown.map((e) => (
                <article key={e.id}>
                  <div className="row">
                    <small>{describe(e, library)}</small>
                    <RelationLabel polarity={e.polarity} />
                    {!demo && (
                      <button className="edge-edit" onClick={() => modify(e)}>
                        <Pencil size={14} />
                        기록 수정
                      </button>
                    )}
                  </div>
                  <strong>{e.words.join(' · ')}</strong>
                  <p>{e.memo.trim() ? e.memo : '메모 없음'}</p>
                </article>
              ))}
            </section>
          </>
        )}
      </section>
      {action?.kind === 'merge' && (
        <MergeDialog words={words} library={library} close={close} save={save} />
      )}
      {action?.kind === 'delete' && (
        <DeleteNodesDialog library={library} words={words} save={save} close={close} />
      )}
      {action && action.kind !== 'merge' && action.kind !== 'delete' && records.length > 0 && (
        <ConceptEditor
          library={library}
          word={word}
          records={records}
          action={action}
          close={close}
          save={async (next, selected) => {
            await save(next, selected);
            close();
          }}
        />
      )}
    </>
  );
}
