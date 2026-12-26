import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import type { Library } from '../data/index.ts';
import { planRestore, type RestoreMode } from './restore.ts';
import { toggleBook } from './actions.ts';

type Props = {
  lib: Library;
  incoming: Library;
  recovery: boolean;
  busy: boolean;
  download: () => void;
  cancel: () => void;
  confirm: (next: Library) => void;
};
const modes = [
  ['merge', '병합'],
  ['select', '선택 복원'],
  ['replace', '전체 교체'],
] as const;
export function RestorePreview({ lib, incoming, recovery, busy, download, cancel, confirm }: Props) {
  const [mode, setMode] = useState<RestoreMode>('merge');
  const [selected, setSelected] = useState<string[]>([]);
  const plan = useMemo(() => planRestore(lib, incoming, mode, selected), [lib, incoming, mode, selected]);
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of incoming.entries) map.set(e.bookId, (map.get(e.bookId) ?? 0) + 1);
    return map;
  }, [incoming]);
  const replace = mode === 'replace';
  return (
    <>
      <div className="row between wrap">
        <h3>{recovery ? '복원 전 자동 백업' : '불러온 백업'}</h3>
        <span>
          노트 {incoming.books.length}개 · 기록 {incoming.entries.length}개
        </span>
      </div>
      <fieldset className="restore-modes" aria-label="복원 방식" disabled={busy}>
        {modes.map(([id, title]) => (
          <label key={id}>
            <input
              type="radio"
              name="restore"
              value={id}
              checked={mode === id}
              onChange={() => setMode(id)}
            />
            {title}
          </label>
        ))}
      </fieldset>
      <div className="restore-body">
        {replace ? (
          <p className="replace-warning">
            현재 노트 {lib.books.length}개와 기록 {lib.entries.length}개를 모두 백업 내용으로 교체합니다.
            백업에 없는 기록은 사라집니다.
          </p>
        ) : (
          <p>
            {mode === 'select'
              ? '선택한 노트와 해당 노트의 수집함 기록만 병합합니다.'
              : '이 기기의 노트와 기록을 유지하고 백업에서 새 항목을 추가합니다.'}
          </p>
        )}
        {mode === 'select' && (
          <fieldset className="restore-list" aria-label="가져올 노트" disabled={busy}>
            {incoming.books.map((b) => (
              <label key={b.id}>
                <input
                  aria-label={b.name}
                  type="checkbox"
                  checked={selected.includes(b.id)}
                  onChange={() => setSelected(toggleBook(selected, b.id))}
                />
                <i style={{ background: b.color }} />
                {b.name}
                <small>기록 {counts.get(b.id) ?? 0}개</small>
              </label>
            ))}
          </fieldset>
        )}
        <div className="restore-summary" aria-live="polite">
          {!plan ? (
            <strong>가져올 노트를 선택하세요.</strong>
          ) : (
            <>
              <strong>
                {plan.changed ? (replace ? '교체 후' : '추가 예정') : '변경할 내용이 없습니다.'}
              </strong>
              {plan.changed && (
                <span>
                  노트 {plan.next.books.length - (replace ? 0 : lib.books.length)}개 · 기록{' '}
                  {plan.next.entries.length - (replace ? 0 : lib.entries.length)}개
                </span>
              )}
              {plan.duplicates > 0 && <p>동일한 기록 {plan.duplicates}개는 건너뜁니다.</p>}
              {plan.conflicts > 0 && (
                <p>같은 ID로 내용이 다른 기록 {plan.conflicts}개는 기기 내용을 유지합니다.</p>
              )}
              {plan.aliasConflicts > 0 && (
                <p>기기와 충돌하는 별칭 {plan.aliasConflicts}개는 가져오지 않습니다.</p>
              )}
              {plan.resolved > 0 && <p>기기의 별칭을 적용한 기록이 {plan.resolved}개 있습니다.</p>}
              {plan.changed &&
                !replace &&
                plan.next.entries.length === lib.entries.length &&
                plan.next.books.length === lib.books.length && <p>별칭 또는 개념 묶음만 갱신합니다.</p>}
            </>
          )}
        </div>
        <p>복원 직전 상태를 이 브라우저에 자동으로 보관합니다. 이전 자동 백업은 새 백업으로 교체됩니다.</p>
        <button className="download-current" onClick={download}>
          <Download size={15} />
          현재 기록 내려받기
        </button>
      </div>
      <div className="row between">
        <button className="quiet" disabled={busy} onClick={cancel}>
          취소
        </button>
        <button
          className={replace ? 'danger' : 'primary'}
          disabled={!plan?.changed || busy}
          onClick={() => plan && confirm(plan.next)}
        >
          복원 확정
        </button>
      </div>
    </>
  );
}
