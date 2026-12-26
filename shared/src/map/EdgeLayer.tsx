import { Fragment } from 'react';
import type { HoveredEdge } from './EdgeTip.tsx';
import type { layout } from './layout.ts';
import { edgeKey, type EdgeContext } from './edgeContext.ts';

type Props = {
  lines: ReturnType<typeof layout>['lines'];
  colors: Map<string, string>;
  dense: boolean;
  active: string;
  activation: Map<string, number>;
  chosen: Set<string>;
  context: EdgeContext;
  hover: (edge: HoveredEdge | null) => void;
  choose?: (words: string[]) => void;
};

export function EdgeLayer({
  lines,
  dense,
  colors,
  active,
  activation,
  chosen,
  context,
  hover,
  choose,
}: Props) {
  const opacity = dense ? Math.min(0.29, Math.max(0.095, 4.2 / Math.sqrt(lines.length))) : 0.43;
  return (
    <svg width="1" height="1" aria-hidden="true">
      {lines.map(({ from, to, weight }) => {
        const key = edgeKey(from.word, to.word);
        const selected = context?.key === key;
        const related = context?.related.has(key);
        const strength = Math.min(activation.get(from.word) ?? 0, activation.get(to.word) ?? 0);
        const hot = active
          ? from.word === active || to.word === active
          : chosen.has(from.word) && chosen.has(to.word);
        const pair = [from.word, to.word];
        return (
          <Fragment key={key}>
            <line
              data-tip={
                selected
                  ? 'target'
                  : related || (!context && (activation.size ? strength : hot))
                    ? 'related'
                    : undefined
              }
              className={selected ? 'edge-selected' : related ? 'edge-related' : undefined}
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
              stroke={
                (activation.size ? strength : hot) && !context
                  ? '#8371e4'
                  : from.bookId === to.bookId
                    ? colors.get(from.bookId)
                    : '#939ab7'
              }
              opacity={
                context
                  ? dense
                    ? 0.035
                    : 0.09
                  : activation.size
                    ? strength
                      ? 0.23 + 0.77 * strength
                      : dense
                        ? 0.035
                        : 0.08
                    : active
                      ? hot
                        ? 0.87
                        : dense
                          ? 0.035
                          : 0.11
                      : opacity
              }
              strokeWidth={Math.min(5, 1.1 + (weight - 1) * 0.95) + strength * 1.8}
            />
            <path
              className="link-hit"
              d={`M${from.x},${from.y} L${to.x},${to.y}`}
              strokeWidth={dense ? 7 : 14}
              stroke="transparent"
              vectorEffect="non-scaling-stroke"
              onPointerEnter={(e) => {
                if (e.pointerType === 'mouse') hover({ words: pair, x: e.clientX, y: e.clientY });
              }}
              onPointerLeave={() => hover(null)}
              onPointerCancel={() => hover(null)}
              onClick={
                choose
                  ? () => {
                      hover(null);
                      choose(pair);
                    }
                  : undefined
              }
            >
              <desc>
                {from.word} ↔ {to.word} · 함께 입력된 기록 {weight}개
              </desc>
            </path>
          </Fragment>
        );
      })}
    </svg>
  );
}
