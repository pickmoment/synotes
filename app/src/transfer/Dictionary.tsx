import { useState } from 'react';
import { defaultCompounds } from '@synotes/shared/analysis/compounds.ts';
import { parseWordList } from '@synotes/shared/analysis/words.ts';
import { message } from '../ui/Dialog.tsx';

const key = 'synotes.sentence-words.v1';
export type Dictionary = { excludedWords: string[]; compoundWords: string[] };

export function readDictionary(): Dictionary {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (
      Array.isArray(data?.compoundWords) &&
      Array.isArray(data?.excludedWords) &&
      [...data.compoundWords, ...data.excludedWords].every((w) => typeof w === 'string')
    )
      return data;
  } catch {
    /* Storage may be disabled. Use the bundled list until the user saves. */
  }
  return { excludedWords: [], compoundWords: defaultCompounds };
}

export function DictionaryEditor({
  value,
  save,
  close,
}: {
  value: Dictionary;
  save: (next: Dictionary, temporary: boolean) => void;
  close: () => void;
}) {
  const [excluded, exclude] = useState(value.excludedWords.join('\n'));
  const [compounds, combine] = useState(value.compoundWords.join('\n'));
  const [error, fail] = useState('');
  function apply() {
    try {
      const next = {
        excludedWords: excluded.trim() ? parseWordList(excluded) : [],
        compoundWords: compounds.trim() ? parseWordList(compounds, true) : [],
      };
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        save(next, true);
        return;
      }
      save(next, false);
    } catch (e) {
      fail(message(e));
    }
  }
  return (
    <>
      <div className="row between">
        <h3>단어 사전</h3>
        <button onClick={close}>취소</button>
      </div>
      <p>쉼표나 줄바꿈으로 구분하세요. 이 브라우저에 저장되고 다음 분석부터 적용됩니다.</p>
      <label>
        제외 단어
        <textarea
          rows={3}
          value={excluded}
          placeholder="관련, 경우"
          onChange={(e) => exclude(e.target.value)}
        />
      </label>
      <label>
        합성 단어
        <textarea
          rows={4}
          value={compounds}
          placeholder="공공 기관, 기후 변화 대응"
          onChange={(e) => combine(e.target.value)}
        />
      </label>
      <small>합성 단어를 먼저 묶고, 완성된 개념이 제외 단어와 일치할 때만 뺍니다.</small>
      {error && <p role="alert">{error}</p>}
      <div className="row between wrap">
        <button
          onClick={() => {
            try {
              combine(parseWordList([compounds, ...defaultCompounds].join('\n'), true).join('\n'));
              fail('');
            } catch (e) {
              fail(message(e));
            }
          }}
        >
          기본 합성 단어 추가
        </button>
        <button className="primary" onClick={apply}>
          사전 저장
        </button>
      </div>
    </>
  );
}
