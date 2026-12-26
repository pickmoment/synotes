import { useState } from 'react';
import type { Entry, Library } from '../data/index.ts';
import { Dialog, message } from '../ui/Dialog.tsx';
import { planConcept, resolveAliases, suggestWithAliases, type ConceptEdit } from './actions.ts';
import './concepts.css';

const labels = {
  rename: '이름 변경',
  merge: '병합',
  split: '분리',
  alias: '별칭 추가',
  unalias: '별칭 삭제',
  link: '연결 추가',
  unlink: '연결 해제',
};
export type Action = { kind: ConceptEdit['kind']; target?: string; count?: number };
export const describe = (e: Entry, lib: Library) =>
  [
    e.inbox ? '수집함' : lib.books.find((b) => b.id === e.bookId)?.name,
    e.sessionName,
    e.createdAt && new Date(e.createdAt).toLocaleDateString('ko'),
  ]
    .filter(Boolean)
    .join(' · ');

export function ConceptEditor({
  library,
  action,
  word,
  records,
  save,
  close,
}: {
  library: Library;
  action: Action;
  word: string;
  records: Entry[];
  save: (next: Library, selected: string) => Promise<void>;
  close: () => void;
}) {
  const { kind } = action;
  const [target, setTarget] = useState(action.target ?? '');
  const [ids, select] = useState<string[]>([]);
  const [location, choose] = useState(records[0].inbox ? '' : records[0].bookId);
  const [error, report] = useState('');
  const [busy, setBusy] = useState(false);
  const pair = kind === 'merge' || kind === 'link';
  const canonical = pair ? resolveAliases([target], library)[0] : target;
  const suggestions =
    pair && !action.target ? suggestWithAliases(library, library.entries, [word], target).slice(0, 6) : [];
  const preview = {
    rename: '모든 노트와 수집함의 기록 ' + records.length + '개에서 이름을 변경합니다.',
    merge:
      '기록 ' +
      records.length +
      '개를 변경하고 기존 이름은 별칭으로 남깁니다. 같은 기록 안에서 겹치는 단어는 하나로 합칩니다.',
    split:
      '선택한 기록 ' + ids.length + '개에서만 이름을 바꿉니다. 기존 이름에도 기록을 하나 이상 남겨 주세요.',
    alias: '별칭 1개를 추가합니다. 앞으로 이 별칭으로 검색하거나 입력하면 원래 개념으로 연결됩니다.',
    unalias: '별칭 1개를 삭제합니다. 원본 기록은 그대로 유지됩니다.',
    link: '두 단어를 함께 담은 기록 1개를 추가합니다.',
    unlink:
      '전체 노트와 수집함의 기록 ' +
      action.count +
      '개에서 두 단어의 연결만 해제합니다. 단어와 다른 연결은 그대로 남습니다.',
  };
  async function apply() {
    if (busy) return;
    setBusy(true);
    try {
      const edit: ConceptEdit =
        kind === 'split'
          ? { kind, target, ids }
          : kind === 'link'
            ? { kind, target, bookId: location || records[0].bookId, inbox: !location }
            : { kind, target };
      const plan = planConcept(library, word, edit);
      await save(plan.next, plan.word);
    } catch (err) {
      report(message(err));
      setBusy(false);
    }
  }
  const impossible = kind === 'split' && records.length < 2;
  return (
    <Dialog
      title={labels[kind]}
      close={() => {
        if (!busy) close();
      }}
    >
      {!action.target && !impossible && (
        <label>
          {kind === 'merge'
            ? '병합할 기존 개념'
            : kind === 'link'
              ? '연결할 개념'
              : kind === 'alias'
                ? '새 별칭'
                : '새 개념 이름'}
          <input
            data-first
            value={target}
            onChange={(e) => {
              setTarget(e.target.value);
              report('');
            }}
            placeholder={pair ? '이름 입력 또는 아래에서 선택' : '이름 입력'}
          />
        </label>
      )}
      {!!suggestions.length && (
        <div className="row wrap">
          {suggestions.map((w) => (
            <button
              key={w}
              className="chip"
              onClick={() => {
                setTarget(w);
                report('');
              }}
            >
              {w}
            </button>
          ))}
        </div>
      )}
      {kind === 'link' && (
        <label>
          저장할 곳
          <select className="concept-location" value={location} onChange={(e) => choose(e.target.value)}>
            <option value="">수집함</option>
            {library.books.map((b) => (
              <option value={b.id} key={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {kind === 'split' && !impossible && (
        <div className="concept-subset">
          {records.map((e) => (
            <label className="row" key={e.id}>
              <input
                type="checkbox"
                checked={ids.includes(e.id)}
                onChange={(event) => {
                  select(event.target.checked ? [...ids, e.id] : ids.filter((id) => id !== e.id));
                  report('');
                }}
              />
              <span>
                {e.words.join(' · ')}
                <br />
                <small>{describe(e, library)}</small>
                {e.memo && <p>{e.memo}</p>}
              </span>
            </label>
          ))}
        </div>
      )}
      <div className="provider">
        <strong>
          {word}
          {canonical && ' → ' + canonical}
        </strong>
        <p>{impossible ? '기록이 2개 이상인 개념만 분리할 수 있습니다.' : preview[kind]}</p>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="row between">
        <button className="quiet" onClick={close} disabled={busy}>
          취소
        </button>
        {!impossible && (
          <button
            className={kind === 'unlink' || kind === 'unalias' ? 'danger' : 'primary'}
            disabled={busy}
            onClick={apply}
          >
            변경 확정
          </button>
        )}
      </div>
    </Dialog>
  );
}
