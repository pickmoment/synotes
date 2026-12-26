import { useEffect, useMemo, useRef, useState } from 'react';
import { WandSparkles } from 'lucide-react';
import { parseConcepts } from '@synotes/shared';
import { graphOf } from '@synotes/shared/graph';
import { suggestConcepts } from '@synotes/shared/analysis/ai/concepts.ts';
import { AnalysisError } from '@synotes/shared/analysis/ai/chrome.ts';
import { preview, type Row } from './records.ts';
import { planSelection, applySelection, type Suggestion } from './selection.ts';
import { MapButton } from './MapButton.tsx';

type Records = ReturnType<typeof preview>['records'];
type Props = {
  records: Records;
  rows: Row[];
  update: (rows: Row[]) => void;
  busy: boolean;
  sourceIds: string[];
  mapDisabled: boolean;
};

export function LabelReview({ records, rows, update, busy, sourceIds, mapDisabled }: Props) {
  const [changes, setChanges] = useState<Suggestion[]>([]);
  const [message, setMessage] = useState('');
  const controller = useRef<AbortController | undefined>(undefined);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    setChanges([]);
    setMessage('');
    setRunning(false);
    return () => controller.current?.abort();
  }, [rows]);

  async function start() {
    const task = new AbortController();
    controller.current = task;
    setRunning(true);
    setMessage('Chrome 로컬 AI 준비 중…');
    try {
      const { proposals, skipped } = await suggestConcepts(records, {
        signal: task.signal,
        onProgress: setMessage,
      });
      if (task.signal.aborted) return;
      setChanges(proposals);
      if (skipped.length) {
        const numbers = skipped.slice(0, 5).map((id) => rows.findIndex((row) => row.id === id) + 1);
        setMessage(
          'AI 응답을 확인하지 못한 기록 ' +
            skipped.length +
            '개는 그대로 두었습니다. (' +
            numbers.join(', ') +
            (skipped.length > 5 ? '…' : '') +
            '번)',
        );
      } else {
        setMessage(proposals.length ? '' : '제외하거나 통합할 개념을 찾지 못했습니다.');
      }
    } catch (error) {
      if (!task.signal.aborted)
        setMessage(
          error instanceof AnalysisError
            ? error.message
            : '개념 선별에 실패했습니다. 선택한 기록을 줄여 다시 시도하세요.',
        );
    } finally {
      if (controller.current === task) {
        controller.current = undefined;
        setRunning(false);
      }
    }
  }
  function cancel() {
    controller.current?.abort();
    setRunning(false);
    setChanges([]);
    setMessage('');
  }
  const reviewing = changes.length > 0;
  const plan = useMemo(() => planSelection(rows, changes), [rows, changes]);
  const before = useMemo(() => (reviewing ? graphOf(records) : undefined), [records, reviewing]);
  const next = useMemo(() => applySelection(rows, plan), [rows, plan]);
  const after = useMemo(() => (reviewing ? graphOf(preview(next).records) : undefined), [next, reviewing]);
  const excluded = [...plan.values()].filter((item) => item.excluded).length;
  const byId = new Map(changes.map((item) => [item.id, item]));
  function checkAll(checked: boolean) {
    setChanges(changes.map((item) => ({ ...item, edits: item.edits.map((e) => ({ ...e, checked })) })));
  }
  return (
    <div className="label-review">
      {!changes.length && !running && (
        <button disabled={busy} onClick={start}>
          <WandSparkles /> AI로 개념 선별하기
        </button>
      )}
      {message && <p role="status">{message}</p>}
      {running && <button onClick={cancel}>취소</button>}
      {before && after && (
        <div className="suggestions">
          <div className="line">
            <h3>개념 선별 제안</h3>
            <button onClick={cancel}>취소</button>
          </div>
          <div className="selection-stats" aria-live="polite">
            <span>
              개념{' '}
              <strong>
                {before.nodes.length} → {after.nodes.length}
              </strong>
            </span>
            <span>
              연결{' '}
              <strong>
                {before.links.length} → {after.links.length}
              </strong>
            </span>
          </div>
          <p>통합은 뜻이 같은지 확인한 뒤 선택하세요. 적용 전에는 기존 기록이 복사됩니다.</p>
          <MapButton review ids={sourceIds} plan={plan} disabled={mapDisabled} />
          <div className="line">
            <button onClick={() => checkAll(true)}>제안 전체 선택</button>
            <button onClick={() => checkAll(false)}>제안 전체 해제</button>
          </div>
          <div className="proposal-list">
            {rows.map((row, i) => {
              const item = byId.get(row.id);
              if (!item) return null;
              const change = plan.get(row.id);
              const classified = new Set([...item.core, ...item.bridge, ...item.edits.map((e) => e.word)]);
              const support = parseConcepts(row.concepts).filter((word) => !classified.has(word));
              return (
                <div className="proposal" key={row.id}>
                  <h3>
                    기록 {i + 1}
                    {row.title && ' · ' + row.title}
                  </h3>
                  {row.memo && <p>{row.memo}</p>}
                  {!!item.core.length && <p>핵심 · {item.core.join(', ')}</p>}
                  {!!item.bridge.length && <p>연결 · {item.bridge.join(', ')}</p>}
                  {!!support.length && <p>보조 · {support.join(', ')}</p>}
                  {item.edits.map((edit) => (
                    <label key={edit.word}>
                      <input
                        type="checkbox"
                        checked={edit.checked}
                        onChange={() => {
                          setChanges(
                            changes.map((p) =>
                              p !== item
                                ? p
                                : {
                                    ...p,
                                    edits: p.edits.map((e) =>
                                      e !== edit ? e : { ...e, checked: !e.checked },
                                    ),
                                  },
                            ),
                          );
                        }}
                      />
                      <span>{edit.into ? '통합' : '제외'}</span>
                      {edit.word}
                      {edit.into && ' → ' + edit.into}
                    </label>
                  ))}
                  <div className="proposal-result">
                    <p>현재 · {row.concepts}</p>
                    {change?.excluded ? (
                      <strong>기록 제외 · 남는 개념이 2개 미만입니다.</strong>
                    ) : (
                      <strong>선별 후 · {change?.concepts ?? row.concepts}</strong>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {!!excluded && (
            <p>기록 {excluded}개는 지도와 복사에서 제외됩니다. 분석 내역에서 복원할 수 있어요.</p>
          )}
          <div className="line">
            <button onClick={cancel}>취소</button>
            <button className="primary" disabled={!plan.size || busy} onClick={() => update(next)}>
              기록 {plan.size}개에 적용
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
