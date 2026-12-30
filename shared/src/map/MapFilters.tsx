import type { ReactNode } from 'react';
import { CalendarDays, ListFilter, X } from 'lucide-react';
import { fullMap, type MapFilter } from './filter.ts';
import './polarity.css';

export function MapFilters({
  value,
  change,
  children,
}: {
  children: ReactNode;
  value: MapFilter;
  change: (v: MapFilter) => void;
}) {
  const { scope, period, mode } = value;
  return (
    <div className="map-filters">
      {scope ? (
        <button
          className="scope-reset"
          title={scope.label}
          aria-label="전체 지도로 돌아가기"
          onClick={() => change(fullMap)}
        >
          <span>{scope.label}</span>
          <X size={14} />
        </button>
      ) : (
        <label>
          <CalendarDays size={15} />
          <select
            aria-label="지도 기간"
            value={period}
            onChange={(e) => {
              const next = e.target.value as MapFilter['period'];
              change({ ...value, period: next, mode: next === 'all' ? 'all' : mode });
            }}
          >
            <option value="all">전체 기간</option>
            <option value="latest">최근 세션</option>
            <option value="today">오늘</option>
            <option value="week">최근 7일</option>
          </select>
        </label>
      )}
      <label>
        <ListFilter size={15} />
        <select
          aria-label="지도 비교"
          value={mode}
          onChange={(e) => {
            const next = e.target.value as MapFilter['mode'];
            change({
              ...value,
              mode: next,
              period: !scope && period === 'all' && next !== 'all' ? 'latest' : period,
            });
          }}
        >
          <option value="all">모든 연결</option>
          <option value="newWords">새로운 개념</option>
          <option value="newLinks">새로운 연결</option>
          <option value="bridges">기존 지식과 연결</option>
        </select>
      </label>
      <div className="polarity-control relation-filter" role="group" aria-label="지도 관계 필터">
        {([undefined, 'positive', 'negative'] as const).map((polarity) => {
          const label = polarity === 'positive' ? '정' : polarity === 'negative' ? '반' : '전체';
          const title = polarity ? label + ' 관계만 보기' : '전체 관계 보기';
          return (
            <button
              type="button"
              key={label}
              data-sign={polarity ?? 'all'}
              aria-pressed={value.polarity === polarity}
              aria-label={title}
              title={title}
              onClick={() => {
                if (value.polarity !== polarity) change({ ...value, polarity });
              }}
            >
              {label}
            </button>
          );
        })}
      </div>
      {children}
    </div>
  );
}
