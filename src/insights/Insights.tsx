import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  ChevronDown,
  FileText,
  Inbox,
  Layers3,
  Network,
  Search,
} from 'lucide-react';
import type { Entry, Library } from '../data/index.ts';
import { Dialog, message } from '../ui/Dialog.tsx';
import { palette } from '../workspace/demo.ts';
import { analyzeLibrary, createSuggestedNotebook, type ConceptGroup } from './model.ts';
import './insights.css';

type Props = {
  library: Library;
  save: (lib: Library) => Promise<void>;
  concept: (word: string) => void;
  modify: (entry: Entry) => void;
  inbox: () => void;
  showMap: (words: string[], label: string) => void;
};

type Proposal = { group: ConceptGroup; kind: 'bookmark' | 'notebook' };

function WordTags({ words, concept }: { words: string[]; concept: Props['concept'] }) {
  return (
    <div className="row wrap insights-tags">
      {words.map((word) => (
        <button key={word} type="button" onClick={() => concept(word)}>
          {word}
        </button>
      ))}
    </div>
  );
}

function Recommendation({
  title,
  icon,
  children,
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className="insights-recommendation">
      <summary>
        {icon}
        <span>{title}</span>
        <ChevronDown size={16} className="insights-caret" />
      </summary>
      <div className="insights-recommendation-body">{children}</div>
    </details>
  );
}

export default function Insights({ library, save, concept, modify, inbox, showMap }: Props) {
  const analysis = useMemo(() => analyzeLibrary(library), [library]);
  const bookmarks = library.clusters ?? [];
  const [proposal, open] = useState<Proposal>();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const notebookCandidates = analysis.groups.filter((group) => group.candidates.length);

  async function removeBookmark(name: string) {
    setBusy(true);
    setError('');
    try {
      await save({ ...library, clusters: bookmarks.filter((group) => group.name !== name) });
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  function start(kind: Proposal['kind'], group: ConceptGroup) {
    setError('');
    setName(group.name);
    open({ kind, group });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!proposal || busy) return;
    const title = name.trim().normalize('NFC');
    const { words } = proposal.group;
    if (!title) return setError('이름을 입력해 주세요.');
    setBusy(true);
    setError('');
    try {
      if (proposal.kind === 'bookmark') {
        if (bookmarks.some(({ name }) => name.normalize('NFC') === title)) {
          throw new Error('이미 저장한 묶음 이름입니다.');
        }
        await save({ ...library, version: 2, clusters: [...bookmarks, { name: title, words }] });
      } else {
        await save(
          createSuggestedNotebook(library, words, {
            name: title,
            id: crypto.randomUUID(),
            color: palette[library.books.length % palette.length],
          }),
        );
      }
      open(undefined);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="insights">
      <section aria-labelledby="insights-review">
        <div className="insights-section-title">
          <h2 id="insights-review">살펴볼 기록</h2>
        </div>
        <div className="insights-recommendations">
          <button className="insights-inbox" type="button" onClick={inbox}>
            <Inbox size={18} />
            <span>미분류 기록 {analysis.unfiled.length}개</span>
            <ArrowRight size={16} />
          </button>
          <Recommendation title={`중복 의심 ${analysis.duplicates.length}쌍`} icon={<Search size={18} />}>
            {analysis.duplicates.length ? (
              <ul className="insights-items">
                {analysis.duplicates.map(({ words, kind }) => (
                  <li key={JSON.stringify(words)}>
                    <WordTags words={words} concept={concept} />
                    <small>{kind === 'format' ? '띄어쓰기 또는 대소문자 차이' : '철자가 비슷해요'}</small>
                  </li>
                ))}
              </ul>
            ) : (
              <p>비슷한 표기의 개념이 없어요.</p>
            )}
          </Recommendation>
          <Recommendation title={`고립된 개념 ${analysis.isolated.length}개`} icon={<Network size={18} />}>
            {analysis.isolated.length ? (
              <WordTags words={analysis.isolated} concept={concept} />
            ) : (
              <p>다른 개념과 연결되지 않은 단어가 없어요.</p>
            )}
          </Recommendation>
          <Recommendation
            title={`메모 없는 기록 ${analysis.withoutMemo.length}개`}
            icon={<FileText size={18} />}
          >
            {analysis.withoutMemo.length ? (
              <ul className="insights-items">
                {analysis.withoutMemo.map((entry) => (
                  <li key={entry.id}>
                    <button type="button" className="result" onClick={() => modify(entry)}>
                      <span>{entry.words.join(' · ')}</span>
                      <small>메모 추가</small>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p>메모를 추가할 기록이 없어요.</p>
            )}
          </Recommendation>
          <Recommendation title={`추천 노트 ${notebookCandidates.length}개`} icon={<BookOpen size={18} />}>
            {notebookCandidates.length ? (
              <ul className="insights-items">
                {notebookCandidates.map((group) => (
                  <li key={JSON.stringify(group.words)}>
                    <button type="button" className="result" onClick={() => start('notebook', group)}>
                      <span>{group.name}</span>
                      <small>미분류 기록 {group.candidates.length}개</small>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p>한 묶음에 속하는 미분류 기록이 없어요.</p>
            )}
          </Recommendation>
        </div>
      </section>

      {bookmarks.length > 0 && (
        <section aria-labelledby="insights-bookmarks">
          <div className="insights-section-title">
            <h2 id="insights-bookmarks">저장한 묶음</h2>
            {error && !proposal && <p role="alert">{error}</p>}
          </div>
          <div className="insights-grid">
            {bookmarks.map(({ name, words }) => (
              <article className="insights-card" key={name}>
                <div className="insights-group-heading">
                  <Bookmark size={18} />
                  <h3>{name}</h3>
                </div>
                <WordTags words={words} concept={concept} />
                <div className="row wrap">
                  <button className="quiet" type="button" onClick={() => showMap(words, name)}>
                    지도 보기
                  </button>
                  <button
                    className="insights-link"
                    type="button"
                    disabled={busy}
                    title="기록은 남기고 저장한 묶음만 삭제합니다"
                    onClick={() => removeBookmark(name)}
                  >
                    묶음 삭제
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="insights-groups">
        <div className="insights-section-title">
          <h2 id="insights-groups">자동으로 찾은 묶음</h2>
          {analysis.groups.length > 0 && <p>같은 기록에 자주 등장한 개념을 묶었어요.</p>}
        </div>
        {analysis.groups.length ? (
          <div className="insights-grid">
            {analysis.groups.map((group) => (
              <article className="insights-card" key={JSON.stringify(group.words)}>
                <div className="insights-group-heading">
                  <Layers3 size={18} />
                  <h3>{group.name}</h3>
                  <small>개념 {group.words.length}개</small>
                </div>
                <WordTags words={group.words} concept={concept} />
                <div className="row wrap">
                  <button className="quiet" type="button" onClick={() => showMap(group.words, group.name)}>
                    지도 보기
                  </button>
                  <button className="quiet" type="button" onClick={() => start('bookmark', group)}>
                    묶음 저장
                  </button>
                  {group.candidates.length > 0 && (
                    <button
                      className="insights-link"
                      type="button"
                      onClick={() => start('notebook', group)}
                    >
                      노트 만들기
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="insights-card">한 기록에 단어를 두 개 이상 연결하면 묶음을 찾을 수 있어요.</p>
        )}
      </section>

      {proposal && (
        <Dialog
          title={proposal.kind === 'bookmark' ? '개념 묶음 저장' : '추천 노트 만들기'}
          close={() => {
            if (!busy) open(undefined);
          }}
        >
          <form className="insights-form" onSubmit={submit}>
            <label>
              {proposal.kind === 'bookmark' ? '묶음 이름' : '노트 이름'}
              <input
                data-first
                value={name}
                maxLength={50}
                onChange={(event) => setName(event.target.value)}
                disabled={busy}
              />
            </label>
            {proposal.kind === 'notebook' ? (
              <div className="insights-preview">
                <h3>이동할 기록 {proposal.group.candidates.length}개</h3>
                <p>개념이 모두 이 묶음에 속하는 미분류 기록을 이동해요.</p>
                <ul className="insights-items">
                  {proposal.group.candidates.map((entry) => (
                    <li key={entry.id}>
                      <strong>{entry.words.join(' · ')}</strong>
                      {entry.memo && <p>{entry.memo}</p>}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p>{proposal.group.words.join(' · ')}</p>
            )}
            {error && <div role="alert">{error}</div>}
            <button className="primary" type="submit" disabled={busy}>
              {proposal.kind === 'bookmark' ? '저장' : '노트 만들고 이동'}
            </button>
          </form>
        </Dialog>
      )}
    </div>
  );
}
