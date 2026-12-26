import { useMemo, useState } from 'react';
import { Ban, Plus, Search, X } from 'lucide-react';
import { defaultCompounds } from '@synotes/shared/analysis/compounds.ts';
import { parseWordList, spelling } from '@synotes/shared/analysis/words.ts';
import type { Analysis } from './history.ts';
import { preview } from './records.ts';
import { currentVersion, planExclusions, undoMapEdit, type Undo } from './mapEdits.ts';
import type { Commit, WordChange } from './useArchive.ts';
import './words.css';

type Props = { compound: boolean; words: string[]; open: Analysis[]; commit: Commit; disabled: boolean };

export function WordManager({ compound, words, open, commit, disabled }: Props) {
  const label = compound ? '합성 단어' : '제외 단어';
  const existing = new Set(words.map(spelling));
  const missingDefaults = compound ? defaultCompounds.filter((word) => !existing.has(spelling(word))) : [];
  const [text, input] = useState('');
  const [query, search] = useState('');
  const [notice, tell] = useState('');
  const [error, fail] = useState('');
  const [clearing, clear] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [last, remember] = useState<Undo>();
  const busy = disabled || processing;
  const key = spelling(query);
  const filtered = words.filter((w) => spelling(w).includes(key));
  const patch = useMemo(() => {
    if (compound || !words.length) return;
    const entries = open.flatMap((item) =>
      preview(item.rows).records.map((r) => ({ ...r, bookId: item.id })),
    );
    return planExclusions({ items: open, entries }, words);
  }, [open, words, compound]);
  async function save(change?: WordChange | 'undo') {
    if (busy) return;
    setProcessing(true);
    tell('');
    fail('');
    try {
      if (change === 'undo' && last) {
        const { before, after } = undoMapEdit([last], open);
        await commit(before, after);
        remember(undefined);
        tell('기록을 되돌렸습니다. 제외 목록은 유지됩니다.');
      } else if (change && change !== 'undo') {
        await commit([], [], { ...change, compound });
        if ('add' in change) {
          tell(change.add.length + '개를 추가했습니다.');
          input('');
          search('');
        } else {
          tell(change.remove.length + '개를 목록에서 삭제했습니다.');
          if (change.remove.length === words.length) search('');
        }
      } else if (!change && patch) {
        await commit(patch.before, patch.after);
        remember({ before: patch.before, after: patch.after });
        tell('기록 ' + patch.affected + '개에 적용했습니다.');
      }
      clear(false);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setProcessing(false);
    }
  }
  function add() {
    try {
      const fresh = parseWordList(text, compound).filter((w) => !existing.has(spelling(w)));
      if (!fresh.length) {
        fail('이미 등록된 단어입니다.');
        tell('');
        return;
      }
      void save({ add: fresh });
    } catch (e) {
      fail((e as Error).message);
      tell('');
    }
  }
  return (
    <section className="exclusions">
      <h2>
        {label} 관리 <span>{words.length}</span>
      </h2>
      {compound ? (
        <p>
          여러 단어를 한 개념으로 추출합니다. ‘공공 기관’을 등록하면 ‘공공기관’도 같은 개념으로 묶습니다.
          다음 분석부터 긴 표현을 우선합니다.
        </p>
      ) : (
        <p>
          다음 명사 추출부터 이 단어를 뺍니다. 한글 띄어쓰기와 영문 대소문자는 구분하지 않습니다. ‘기억’을
          빼도 ‘장기기억’은 남습니다.
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <textarea
          aria-label={compound ? '등록할 합성 단어' : '제외할 단어'}
          rows={3}
          placeholder={compound ? '공공 기관, 개인 정보 보호' : '예시, 관련, 경우'}
          value={text}
          disabled={busy}
          onChange={(e) => {
            input(e.target.value);
            fail('');
            tell('');
            clear(false);
          }}
        />
        <div className="line">
          <small>쉼표나 줄바꿈으로 구분하세요.</small>
          <button className="primary" disabled={busy || !text.trim()}>
            <Plus />
            추가
          </button>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {last && currentVersion(open, last.after) && (
        <button disabled={busy} onClick={() => void save('undo')}>
          방금 적용한 기록 되돌리기
        </button>
      )}
      {missingDefaults.length > 0 && (
        <button disabled={busy} onClick={() => void save({ add: missingDefaults })}>
          기본 합성 단어 {missingDefaults.length}개 복원
        </button>
      )}
      {patch && (
        <div className="exclusion-preview">
          <h3>검토 중인 선택 기록에 적용</h3>
          <p>
            자료 {patch.before.length}개 · 기록 {patch.affected}개가 바뀝니다.{' '}
            {patch.excluded > 0 &&
              '개념이 2개 미만인 기록 ' + patch.excluded + '개는 지도와 복사에서 제외됩니다.'}
          </p>
          <details>
            <summary>변경할 기록 확인</summary>
            {patch.changes.map(({ previous, next }) => (
              <p key={next.id}>
                {previous?.concepts} → {next.excluded ? '기록 제외' : next.concepts}
              </p>
            ))}
          </details>
          <button disabled={busy} onClick={() => void save()}>
            기록 {patch.affected}개에 적용
          </button>
        </div>
      )}
      {words.length > 0 ? (
        <>
          <div className="line">
            <h3>등록한 단어</h3>
            <button disabled={busy} onClick={() => clear(true)}>
              전체 삭제
            </button>
          </div>
          {clearing && (
            <div className="history-confirm">
              <p>
                {label} 목록의 단어 {words.length}개를 모두 삭제할까요? 저장된 분석 기록은 바뀌지 않습니다.
              </p>
              <div className="line">
                <button disabled={busy} onClick={() => clear(false)}>
                  취소
                </button>
                <button disabled={busy} className="danger" onClick={() => void save({ remove: words })}>
                  목록 비우기
                </button>
              </div>
            </div>
          )}
          <label className="history-search">
            <Search />
            <input
              type="search"
              aria-label={label + ' 검색'}
              placeholder={label + ' 검색'}
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <div className="excluded-tags">
            {filtered.map((word) => (
              <button
                key={word}
                disabled={busy}
                aria-label={word + (compound ? ' 합성 해제' : ' 제외 해제')}
                onClick={() => void save({ remove: [word] })}
              >
                {word}
                <X />
              </button>
            ))}
            {!filtered.length && <p>일치하는 단어가 없습니다.</p>}
          </div>
          <p>
            {compound
              ? '목록에서 삭제하면 다음 분석부터 기본 분석기가 단어를 구분합니다.'
              : '목록에서 삭제하면 다음 분석부터 다시 추출합니다.'}{' '}
            저장된 기록과 원문은 바뀌지 않습니다.
          </p>
        </>
      ) : (
        <div className="history-empty">
          <Ban />
          <p>
            등록한 단어가 없습니다.
            <br />
            {compound
              ? '두 단어 이상을 띄어 쓰거나 붙여 써서 등록하세요.'
              : '지도에서도 개념을 골라 추가할 수 있습니다.'}
          </p>
        </div>
      )}
    </section>
  );
}
