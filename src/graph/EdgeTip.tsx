import { useLayoutEffect, useRef } from 'react';
import { NotebookPen } from 'lucide-react';
import type { Entry } from '../data/index.ts';

export type HoveredEdge = { words: string[]; x: number; y: number };

export function EdgeTip({
  hover,
  entries,
  editable,
  canSelect,
}: {
  hover: HoveredEdge;
  entries: Entry[];
  editable: boolean;
  canSelect: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const tip = box.current!;
    const bounds = tip.offsetParent!.getBoundingClientRect();
    const x = hover.x - bounds.left,
      y = hover.y - bounds.top;
    const w = tip.offsetWidth,
      h = tip.offsetHeight;
    // Place the preview on the side with room, independent of map zoom and pan.
    const left = x + w + 22 <= bounds.width ? x + 14 : x - w - 14;
    const top = y + h + 22 <= bounds.height ? y + 14 : y - h - 14;
    tip.style.left = Math.max(8, Math.min(left, bounds.width - w - 8)) + 'px';
    tip.style.top = Math.max(8, Math.min(top, bounds.height - h - 8)) + 'px';
  }, [hover, entries]);
  const notes = entries.filter((e) => e.memo.trim());
  return (
    <div ref={box} className="edge-tip" role="tooltip">
      <div className="row">
        <NotebookPen size={14} />
        <strong>{hover.words.join(' ↔ ')}</strong>
        <small>기록 {entries.length}개</small>
      </div>
      {notes.length ? notes.slice(0, 3).map((e) => <p key={e.id}>{e.memo}</p>) : <p>메모 없음</p>}
      <small>
        {notes.length > 3 && '메모 ' + (notes.length - 3) + '개 더 있음 · '}
        {!canSelect
          ? '다중 선택을 해제하고 클릭해 보세요'
          : editable
            ? '클릭해서 원본 보기 및 수정'
            : '클릭해서 원본 보기'}
      </small>
    </div>
  );
}
