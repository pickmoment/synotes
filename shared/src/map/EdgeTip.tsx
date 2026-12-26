import { useLayoutEffect, useRef } from 'react';
import { NotebookPen } from 'lucide-react';
import { positionTip } from './tipPlacement.ts';
import type { Entry } from './types.ts';

export type HoveredEdge = { words: string[]; x: number; y: number };

export function EdgeTip({
  hover,
  entries,
  editable,
  canSelect,
  description,
}: {
  hover: HoveredEdge;
  entries: Entry[];
  editable: boolean;
  canSelect: boolean;
  description?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const tip = box.current!;
    positionTip(tip, hover);
    const observer = new ResizeObserver(() => positionTip(tip, hover));
    observer.observe(tip.offsetParent!);
    return () => observer.disconnect();
  }, [hover, entries, description]);
  const notes = entries.filter((e) => e.memo.trim());
  return (
    <div ref={box} className="edge-tip" role="tooltip">
      <div className="row">
        <NotebookPen size={14} />
        <strong>{hover.words.join(' ↔ ')}</strong>
        <small>기록 {entries.length}개</small>
      </div>
      {description && <small>{description}</small>}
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
