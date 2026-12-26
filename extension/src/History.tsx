import { useMemo, useState } from 'react';
import { BookOpen, Check, ChevronRight, FileText, Search, Trash2 } from 'lucide-react';
import { findAnalyses, heading, type Analysis } from './history.ts';
import { MapButton } from './MapButton.tsx';
import './history.css';

type Props = {
  items: Analysis[];
  open: (ids: string[]) => void;
  remove: (item: Analysis) => void;
  saving: boolean;
};

const date = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });

export function History({ items, open, remove, saving }: Props) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [deleting, setDeleting] = useState<Analysis>();
  const shown = useMemo(() => findAnalyses(items, search), [items, search]);
  const ids = selected.filter((id) => items.some((item) => item.id === id));
  return (
    <section className="history">
      <h2>
        분석 내역 <span>{items.length}</span>
      </h2>
      <p>
        페이지나 요청을 선택하면 새 탭에서 지도로 함께 볼 수 있어요. 제목을 누르면 기록을 편집할 수
        있습니다.
      </p>
      {items.length > 0 && (
        <label className="history-search">
          <Search />
          <input
            type="search"
            value={search}
            placeholder="제목, 개념, 메모, 출처 검색"
            aria-label="분석 내역 검색"
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      )}
      {!shown.length && (
        <div className="history-empty">
          <BookOpen />
          <p>{items.length ? '검색 결과가 없습니다.' : '자료를 정리하면 여기에 표시됩니다.'}</p>
        </div>
      )}
      {shown.map((item) => {
        const title = heading(item);
        const excluded = item.rows.filter((r) => r.excluded).length;
        const checked = ids.includes(item.id);
        const row = item.rows[0];
        const url = item.url || row.source;
        const snippet = url || (row.concepts !== title ? row.concepts : row.memo || row.group);
        const confirm = deleting?.id === item.id && deleting.revision === item.revision;
        return (
          <div key={item.id} className={'history-item' + (checked ? ' checked' : '')}>
            <div className="line">
              <label className="check">
                <input
                  type="checkbox"
                  aria-label={title + ' 선택'}
                  checked={checked}
                  onChange={() =>
                    setSelected(checked ? ids.filter((id) => id !== item.id) : [...ids, item.id])
                  }
                />
                <span>{date.format(item.createdAt)}</span>
              </label>
              <button aria-label={title + ' 내역 삭제'} onClick={() => setDeleting(item)}>
                <Trash2 />
              </button>
            </div>
            <button className="history-open" aria-label={title + ' 열기'} onClick={() => open([item.id])}>
              <span title={title}>
                <strong>{title}</strong>
                {snippet && <small>{snippet}</small>}
                <span className="history-kind">
                  <FileText />
                  {item.kind === 'manual' ? '직접 작성' : url ? '웹페이지' : '텍스트 요청'} · 기록{' '}
                  {item.rows.length}개{excluded > 0 && ' · 제외 ' + excluded + '개'}
                </span>
              </span>
              <ChevronRight />
            </button>
            {confirm && (
              <div className="history-confirm">
                <p>이 자료와 기록 {item.rows.length}개를 내역과 검토에서 삭제할까요? 되돌릴 수 없습니다.</p>
                <div className="line">
                  <button onClick={() => setDeleting(undefined)}>취소</button>
                  <button
                    className="danger"
                    onClick={() => {
                      remove(item);
                      setDeleting(undefined);
                    }}
                  >
                    내역 삭제
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}
      {ids.length > 0 && (
        <div className="history-action">
          <MapButton
            ids={ids}
            disabled={
              saving ||
              !items.some((item) => ids.includes(item.id) && item.rows.some((row) => !row.excluded))
            }
          />
          <div className="line">
            <button onClick={() => open(ids)}>
              <Check />
              선택한 자료 {ids.length}개 열기
            </button>
            <button onClick={() => setSelected([])}>선택 해제</button>
          </div>
        </div>
      )}
    </section>
  );
}
