import { useState } from 'react';
import type { TextEntry } from '@synotes/shared';
import { reviseConcepts, type Suggestion } from '@synotes/shared/analysis/suggestions.ts';
import type { Row } from './text.ts';

type Props = {
  rows: Row[];
  proposals: Suggestion[];
  apply: (changes: Map<number, TextEntry>) => void;
  close: () => void;
};

export function SentenceReview({ rows, proposals, apply, close }: Props) {
  const [suggestions, setSuggestions] = useState(proposals);
  const byLine = new Map(rows.map((row) => [row.line, row]));
  const changes = new Map<number, TextEntry>();
  for (const s of suggestions) {
    const row = byLine.get(Number(s.id));
    const next = row && reviseConcepts(row, s);
    if (next) changes.set(Number(s.id), next);
  }
  function toggle(edit: Suggestion['edits'][number]) {
    setSuggestions(
      suggestions.map((s) =>
        s.edits.includes(edit)
          ? {
              ...s,
              edits: s.edits.map((e) => (e === edit ? { ...e, checked: !e.checked } : e)),
            }
          : s,
      ),
    );
  }
  return (
    <>
      <div className="row between">
        <h3>AI 선별 제안</h3>
        <button onClick={close}>취소</button>
      </div>
      <p>
        뜻이 같은 개념만 통합하세요. 체크한 제안을 적용한 뒤 개념이 2개 미만인 기록은 등록에서 제외됩니다.
      </p>
      <div className="sentence-proposals">
        {suggestions.map((s) => {
          const row = byLine.get(Number(s.id));
          if (!row) return null;
          const next = changes.get(row.line);
          return (
            <div key={s.id}>
              <strong>문장 {row.sentence}</strong>
              <p>{row.memo}</p>
              {!!s.core.length && <small>핵심 · {s.core.join(', ')}</small>}
              {!!s.bridge.length && <small>연결 · {s.bridge.join(', ')}</small>}
              {s.edits.map((e) => (
                <label className="row" key={e.word}>
                  <input type="checkbox" checked={e.checked} onChange={() => toggle(e)} />
                  {e.into ? e.word + ' → ' + e.into : e.word + ' 제외'}
                </label>
              ))}
              {next && (
                <strong>
                  {next.words.length < 2 ? '기록 제외' : '선별 후 · ' + next.words.join(', ')}
                </strong>
              )}
            </div>
          );
        })}
      </div>
      <button disabled={!changes.size} className="primary" onClick={() => apply(changes)}>
        기록 {changes.size}개에 적용
      </button>
    </>
  );
}
