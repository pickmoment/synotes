import { useState } from 'react';
import { formatConcepts } from '@synotes/shared';
import { PolarityControl, polarityShortcut, RelationLabel } from '@synotes/shared/map/PolarityControl.tsx';
import { BookOpen, Pencil, Trash2, Brain, ArrowRight } from 'lucide-react';
import type { Entry, Notebook } from '../data/index.ts';
import { Dialog, message } from '../ui/Dialog.tsx';
import { editEntry } from './actions.ts';

type Props = { entries: Entry[]; books: Notebook[]; pick: (word: string) => void };
export function DeletePreview({ entries, books }: Pick<Props, 'entries' | 'books'>) {
  const names = new Map(books.map((book) => [book.id, book.name]));
  return (
    <ul className="delete-preview" aria-label="삭제할 기록">
      {entries.map((entry) => (
        <li key={entry.id}>
          <small>
            {entry.inbox ? '수집함' : names.get(entry.bookId)} ·{' '}
            {new Date(entry.createdAt).toLocaleDateString('ko-KR')}
          </small>
          <div>{entry.words.join(' · ')}</div>
          {entry.memo && <p>{entry.memo}</p>}
        </li>
      ))}
    </ul>
  );
}

export function RecordList({ entries, books, pick, modify }: Props & { modify?: (e: Entry) => void }) {
  if (!entries.length) return <p className="empty-text">저장한 기록이 없어요.</p>;
  return (
    <div className="records">
      {entries.map((e) => {
        const book = books.find((b) => b.id === e.bookId)!;
        return (
          <article key={e.id}>
            <div className="row meta">
              <BookOpen size={15} color={book.color} />
              <span>{e.inbox ? '수집함' : book.name}</span>
              <RelationLabel polarity={e.polarity} />
              {e.createdAt && <time>{new Date(e.createdAt).toLocaleDateString('ko-KR')}</time>}
              {modify && (
                <button className="icon" aria-label="기록 수정" onClick={() => modify(e)}>
                  <Pencil size={16} />
                </button>
              )}
            </div>
            <div className="row tags">
              {e.words.map((w) => (
                <button
                  key={w}
                  className="chip"
                  data-keyword={(!!e.polarity && w === e.words[0]) || undefined}
                  onClick={() => pick(w)}
                >
                  {w}
                </button>
              ))}
            </div>
            {e.memo && <p>{e.memo}</p>}
          </article>
        );
      })}
    </div>
  );
}

type EditProps = { entry: Entry; close: () => void; save: (entry?: Entry) => Promise<void> };
export function EditDialog({ entry, close, save }: EditProps) {
  const [words, change] = useState(formatConcepts(entry.words));
  const [polarity, setPolarity] = useState(entry.polarity);
  const [memo, setMemo] = useState(entry.memo);
  const [error, fail] = useState('');
  const [removing, remove] = useState(false);
  async function submit() {
    try {
      await save(removing ? undefined : editEntry([entry], entry.id, words, memo, polarity)[0]);
      close();
    } catch (e) {
      fail(message(e));
    }
  }
  return (
    <Dialog title={removing ? '이 기록을 삭제할까요?' : '기록 수정'} close={close}>
      {removing ? (
        <p>이 기록에서 만든 연결만 사라집니다.</p>
      ) : (
        <>
          <div className="row">
            <PolarityControl value={polarity} select={setPolarity} />
            <small>
              {polarity ? '첫 단어가 키워드입니다.' : '정·반을 선택하면 첫 단어가 키워드가 됩니다.'}
            </small>
          </div>
          <label>
            기록 단어
            <input
              data-first
              value={words}
              onKeyDown={(e) => polarityShortcut(e, setPolarity)}
              onChange={(e) => change(e.target.value)}
            />
          </label>
          <label>
            메모
            <textarea
              maxLength={2000}
              value={memo}
              onKeyDown={(e) => polarityShortcut(e, setPolarity)}
              onChange={(e) => setMemo(e.target.value)}
            />
          </label>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="row between">
        <button className="quiet" onClick={() => remove(!removing)}>
          {removing ? (
            '취소'
          ) : (
            <>
              <Trash2 size={16} />
              삭제
            </>
          )}
        </button>
        <button className={removing ? 'danger' : 'primary'} onClick={submit}>
          {removing ? '삭제 확정' : '수정 저장'}
        </button>
      </div>
    </Dialog>
  );
}

export function Review({ entries }: { entries: Entry[] }) {
  const [index, next] = useState(0);
  const [visible, reveal] = useState(false);
  const eligible = entries.filter((e) => e.words.length > 1);
  if (!eligible.length)
    return (
      <div className="empty">
        <Brain />
        <h2>복습할 기록이 없어요</h2>
        <p>두 단어 이상 연결한 기록이 여기에 표시됩니다.</p>
      </div>
    );
  const e = eligible[index % eligible.length];
  return (
    <div className="center-card">
      <small>
        기억 복습 · {(index % eligible.length) + 1} / {eligible.length}
      </small>
      <h2>{e.words[0]}</h2>
      <RelationLabel polarity={e.polarity} />
      <p>{visible ? '함께 기록한 단어' : '어떤 단어를 함께 적었나요?'}</p>
      <div className="row tags">
        {e.words.slice(1).map((w, i) => (
          <span className="chip" key={i}>
            {visible ? w : '?'}
          </span>
        ))}
      </div>
      {visible && e.memo && <p>{e.memo}</p>}
      <button
        className="primary"
        onClick={() => {
          if (visible) next(index + 1);
          reveal(!visible);
        }}
      >
        {visible ? '다음 기록' : '정답 확인'}
        <ArrowRight size={17} />
      </button>
    </div>
  );
}
