import { useMemo, useState } from 'react';
import type { Library } from '../data/index.ts';
import { Dialog, message } from '../ui/Dialog.tsx';
import { describe } from '../concepts/ConceptEditor.tsx';
import { planDeletion, type DeletionMode } from './deletion.ts';

type Props = {
  library: Library;
  words: string[];
  save: (next: Library) => Promise<void>;
  close: () => void;
};

export function DeleteNodesDialog({ library, words, save, close }: Props) {
  const [mode, choose] = useState<DeletionMode>('nodes');
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const { next, changes, extraWords } = useMemo(
    () => planDeletion(library, words, mode),
    [library, words, mode],
  );
  const removed = changes.filter((c) => !c.remaining.length);
  const lostMemos = removed.filter((c) => c.entry.memo.trim()).length;
  async function apply() {
    if (busy || !changes.length) return;
    setBusy(true);
    try {
      await save(next);
      close();
    } catch (err) {
      setBusy(false);
      fail(message(err));
    }
  }
  return (
    <Dialog
      title="노드 삭제"
      close={() => {
        if (!busy) close();
      }}
    >
      <div className="delete-scope">
        <strong>{words.join(' · ')}</strong>
        <p>현재 필터와 관계없이 모든 노트와 수집함에 적용됩니다.</p>
      </div>
      <fieldset className="dialog-options" disabled={busy}>
        <legend>삭제 범위</legend>
        <label>
          <input type="radio" name="range" checked={mode === 'nodes'} onChange={() => choose('nodes')} />
          선택한 단어만 삭제
        </label>
        <label>
          <input
            type="radio"
            name="range"
            checked={mode === 'entries'}
            onChange={() => choose('entries')}
          />
          포함된 기록 전체 삭제
        </label>
      </fieldset>
      <div className="provider delete-summary" aria-live="polite">
        <strong>
          기록 {removed.length}개 삭제 · 기록 {changes.length - removed.length}개 수정
        </strong>
        <p>
          {mode === 'nodes'
            ? '나머지 단어와 메모는 유지됩니다. 단어가 하나도 남지 않는 기록은 메모까지 삭제됩니다.'
            : '선택한 단어가 하나라도 들어 있는 기록은 다른 단어와 메모까지 통째로 삭제됩니다.'}
        </p>
        {lostMemos > 0 && <p className="loss">삭제되는 메모 {lostMemos}개</p>}
        {!!extraWords.length && (
          <p className="loss">
            함께 사라지는 다른 개념 {extraWords.length}개 · {extraWords.join(' · ')}
          </p>
        )}
      </div>
      <ul className="delete-preview" aria-label="영향받는 기록">
        {changes.map(({ entry, remaining }) => (
          <li key={entry.id}>
            <small>{describe(entry, library)}</small>
            <div>
              <b className={remaining.length ? '' : 'loss'}>{remaining.length ? '수정' : '삭제'}</b>{' '}
              {entry.words.join(' · ')}
            </div>
            {remaining.length > 0 && <div>→ {remaining.join(' · ')}</div>}
            {entry.memo && <p>{entry.memo}</p>}
          </li>
        ))}
      </ul>
      {error && <div role="alert">{error}</div>}
      <div className="row between">
        <button className="quiet" disabled={busy} onClick={close}>
          취소
        </button>
        <button className="danger" disabled={busy || !changes.length} onClick={apply}>
          삭제 확정
        </button>
      </div>
    </Dialog>
  );
}
