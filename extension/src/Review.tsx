import { useMemo, useRef, useState } from 'react';
import { Check, ChevronRight, Copy, Plus, Trash2 } from 'lucide-react';
import { preview, toEntry, type Row } from './records.ts';
import { restoreMap } from './mapEdits.ts';
import { MapButton } from './MapButton.tsx';
import { restoreSelection } from './selection.ts';
import { LabelReview } from './LabelReview.tsx';
import { PolarityControl, polarityShortcut } from '@synotes/shared/map/PolarityControl.tsx';

type Props = {
  rows: Row[];
  update: (rows: Row[]) => void;
  add: () => void;
  sourceIds: string[];
  saveFailed: boolean;
  close: () => void;
  saving: boolean;
  busy: boolean;
};

export function Review({ rows, update, add, sourceIds, saveFailed, close, saving, busy }: Props) {
  const { text, count, errors, records } = useMemo(() => preview(rows), [rows]);
  const review = useRef<HTMLElement>(null);
  const [copied, setCopied] = useState('');
  const [fallback, setFallback] = useState(false);
  const output = useRef<HTMLTextAreaElement>(null);
  const [deleting, setDeleting] = useState<string[]>([]);
  const [restoring, setRestoring] = useState<{ id?: string; kind: 'map' | 'selection' | 'extracted' }>();
  const restorable = rows.filter((row) => row.beforeSelection !== undefined);
  const edited = rows.filter((row) => row.beforeMap);
  function restore(row: Row) {
    if (restoring?.id && row.id !== restoring.id) return row;
    return restoring?.kind === 'map'
      ? restoreMap(row)
      : restoreSelection(row, restoring?.kind === 'extracted');
  }
  const selectable = rows.filter((row) => !row.excluded).length;
  const targets = rows.filter((row) => deleting.includes(row.id));
  function askDelete(ids: string[]) {
    setDeleting(ids);
    requestAnimationFrame(() =>
      review.current?.querySelector('.history-confirm')?.scrollIntoView({ block: 'nearest' }),
    );
  }
  function edit(id: string, patch: Partial<Row>) {
    update(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      setFallback(false);
    } catch {
      setCopied('');
      setFallback(true);
      requestAnimationFrame(() => output.current?.select());
    }
  }

  return (
    <>
      <section className="review" ref={review}>
        <div className="line">
          <h2>
            기록 검토 <span>{rows.length}</span>
          </h2>
          <button onClick={add}>
            <Plus /> 직접 작성
          </button>
        </div>
        {!!rows.length && (
          <div className="line meta">
            <span>{saving ? '저장 중…' : '검토를 닫아도 내역에 남습니다.'}</span>
            <button
              onClick={() => {
                setDeleting([]);
                setRestoring(undefined);
                close();
              }}
            >
              검토 닫기
            </button>
          </div>
        )}
        {!!rows.length && (
          <>
            <MapButton review ids={sourceIds} disabled={!records.length || saving || saveFailed} />
            {errors.size > 0 && <p>수정이 필요한 기록 {errors.size}개는 지도에서 제외됩니다.</p>}
          </>
        )}
        {!rows.length ? (
          <p>추출한 명사를 수정하거나 직접 작성할 수 있어요. 첫 개념은 기억 복습의 단서로 쓰여요.</p>
        ) : (
          <div className="line meta">
            <button
              disabled={!selectable}
              onClick={() =>
                update(rows.map((r) => (r.excluded ? r : { ...r, selected: count !== selectable })))
              }
            >
              {count === selectable ? '전체 해제' : '전체 선택'}
            </button>
            {count ? (
              <button onClick={() => askDelete(rows.filter((row) => row.selected).map((row) => row.id))}>
                선택한 {count}개 삭제
              </button>
            ) : (
              <span>0개 선택</span>
            )}
          </div>
        )}
        {!!records.length && !errors.size && (
          <LabelReview
            records={records}
            rows={rows}
            update={update}
            busy={busy}
            sourceIds={sourceIds}
            mapDisabled={saving || saveFailed}
          />
        )}
        {restorable.length > 0 && (
          <div className="line restore-all">
            <p>
              선별한 기록 {restorable.length}개 · 제외 {restorable.filter((r) => r.excluded).length}개
            </p>
            <button onClick={() => setRestoring({ kind: 'selection' })}>선별 전 일괄 복원</button>
          </div>
        )}
        {edited.length > 0 && (
          <div className="line restore-all">
            <p>지도에서 수정한 기록 {edited.length}개</p>
            <button onClick={() => setRestoring({ kind: 'map' })}>지도 편집 전 일괄 복원</button>
          </div>
        )}
        {restoring && !restoring.id && (restoring.kind === 'map' ? edited : restorable).length > 0 && (
          <div className="history-confirm">
            {restoring.kind === 'map' ? (
              <p>
                기록 {edited.length}개의 개념, 메모와 연결을 첫 지도 편집 직전으로 되돌릴까요? 연결 추가로
                만든 새 기록은 유지됩니다.
              </p>
            ) : (
              <p>
                검토 중인 기록 {restorable.length}개의 개념을 첫 선별 직전으로 되돌릴까요? 이후 직접 바꾼
                개념도 교체되며 메모는 유지됩니다.
              </p>
            )}
            <div className="line">
              <button onClick={() => setRestoring(undefined)}>취소</button>
              <button
                onClick={() => {
                  update(rows.map(restore));
                  setRestoring(undefined);
                }}
              >
                전체 복원
              </button>
            </div>
          </div>
        )}
        {targets.length > 0 && (
          <div className="history-confirm">
            <p>
              {targets.length === 1
                ? '‘' + (targets[0].concepts || '새 기록') + '’'
                : '기록 ' + targets.length + '개'}
              를 분석 내역에서도 삭제할까요? 되돌릴 수 없습니다.
            </p>
            <div className="line">
              <button onClick={() => setDeleting([])}>취소</button>
              <button
                className="danger"
                onClick={() => {
                  update(rows.filter((r) => !deleting.includes(r.id)));
                  setDeleting([]);
                  setCopied('');
                  setFallback(false);
                }}
              >
                삭제
              </button>
            </div>
          </div>
        )}
        {rows.map((row, i) => {
          const n = i + 1;
          const links = toEntry(row).excludedLinks;
          const mapRestore = restoring?.kind === 'map' && row.beforeMap;
          return (
            <article
              key={row.id}
              className={row.excluded ? 'excluded' : row.selected ? 'selected' : ''}
              onKeyDown={(e) => {
                if (!row.excluded) polarityShortcut(e, (polarity) => edit(row.id, { polarity }));
              }}
            >
              <div className="line">
                <label className="check">
                  <input
                    type="checkbox"
                    disabled={row.excluded}
                    checked={row.selected}
                    aria-label={'기록 선택 ' + n}
                    onChange={() => edit(row.id, { selected: !row.selected })}
                  />
                  <span>
                    {row.sentence
                      ? '문장 ' + row.sentence + (row.title ? ' · ' + row.title : '')
                      : n + '. ' + (row.title || row.group || '기록')}
                  </span>
                </label>
                <PolarityControl
                  value={row.polarity}
                  disabled={row.excluded}
                  select={(polarity) => edit(row.id, { polarity })}
                />
                <button aria-label={'기록 삭제 ' + n} onClick={() => askDelete([row.id])}>
                  <Trash2 />
                </button>
              </div>
              {row.excluded && (
                <p className="excluded-message">
                  지도와 복사에서 제외된 기록입니다. 복원한 뒤 선택할 수 있습니다.
                </p>
              )}
              <textarea
                readOnly={row.excluded}
                rows={1}
                aria-label={'개념 ' + n}
                className="concepts"
                placeholder="키워드, 관련 단어"
                value={row.concepts}
                onChange={(e) => edit(row.id, { concepts: e.target.value.replace(/\r?\n/g, ', ') })}
              />
              {links && <p>연결 해제 · {links.map((pair) => pair.join(' ↔ ')).join(', ')}</p>}
              {(row.beforeMap ||
                row.beforeSelection !== undefined ||
                (row.extractedConcepts &&
                  (row.polarity ||
                    row.extractedConcepts !== row.concepts ||
                    row.excluded ||
                    links ||
                    (row.extractedMemo !== undefined && row.extractedMemo !== row.memo)))) && (
                <div className="line restore-actions">
                  {row.beforeMap && (
                    <button onClick={() => setRestoring({ id: row.id, kind: 'map' })}>
                      지도 편집 전 복원
                    </button>
                  )}
                  {row.beforeSelection !== undefined && (
                    <button onClick={() => setRestoring({ id: row.id, kind: 'selection' })}>
                      선별 전 복원
                    </button>
                  )}
                  {row.extractedConcepts && (
                    <button onClick={() => setRestoring({ id: row.id, kind: 'extracted' })}>
                      최초 추출 복원
                    </button>
                  )}
                </div>
              )}
              {restoring?.id === row.id && (
                <div className="history-confirm">
                  <p>
                    {mapRestore
                      ? '첫 지도 편집 전의 개념, 메모와 연결로 복원할까요?'
                      : restoring.kind === 'extracted' && row.extractedMemo !== undefined
                        ? '최초 추출한 개념과 메모로 복원할까요?'
                        : '아래 개념으로 복원할까요? 메모와 출처는 유지됩니다.'}
                  </p>
                  <strong>
                    {mapRestore
                      ? mapRestore.concepts
                      : restoring.kind === 'extracted'
                        ? row.extractedConcepts
                        : row.beforeSelection}
                  </strong>
                  <div className="line">
                    <button onClick={() => setRestoring(undefined)}>취소</button>
                    <button
                      onClick={() => {
                        update(rows.map(restore));
                        setRestoring(undefined);
                      }}
                    >
                      복원하기
                    </button>
                  </div>
                </div>
              )}
              <textarea
                rows={2}
                aria-label={'메모 ' + n}
                placeholder="개념의 관계를 설명하는 메모"
                value={row.memo}
                onChange={(e) => edit(row.id, { memo: e.target.value })}
              />
              <details>
                <summary>
                  <ChevronRight />
                  {row.excerpt ? '원문 근거 · ' : ''}제목 · 그룹 · 출처
                </summary>
                {row.excerpt && <blockquote>{row.excerpt}</blockquote>}
                <label>
                  제목
                  <input
                    value={row.title ?? ''}
                    placeholder="문서 제목"
                    maxLength={50}
                    onChange={(e) => edit(row.id, { title: e.target.value })}
                  />
                </label>
                <label>
                  그룹
                  <input
                    value={row.group ?? ''}
                    placeholder="세부 주제"
                    maxLength={50}
                    onChange={(e) => edit(row.id, { group: e.target.value })}
                  />
                </label>
                <label>
                  출처
                  <input
                    value={row.source ?? ''}
                    placeholder="https://"
                    type="url"
                    onChange={(e) => edit(row.id, { source: e.target.value })}
                  />
                </label>
              </details>
              {errors.has(row.id) && <p role="alert">{errors.get(row.id)}</p>}
            </article>
          );
        })}
      </section>
      {rows.length > 0 && (
        <footer>
          {fallback && text && (
            <>
              <p role="alert">자동 복사에 실패했습니다. 아래 내용을 직접 복사하세요.</p>
              <textarea
                ref={output}
                readOnly
                value={text}
                aria-label="복사할 텍스트"
                onFocus={(e) => e.target.select()}
              />
            </>
          )}
          {errors.size > 0 && <p role="alert">{errors.size}개 기록을 수정하거나 선택 해제하세요.</p>}
          <button className="primary" disabled={!text} onClick={copy}>
            {copied && copied === text ? <Check /> : <Copy />} Synotes 형식으로 복사 <span>{count}개</span>
          </button>
          <p role="status">
            {copied && copied === text ? '복사했어요. ' : ''}Synotes의 ‘일괄 등록’에 붙여 넣으세요.
          </p>
        </footer>
      )}
    </>
  );
}
