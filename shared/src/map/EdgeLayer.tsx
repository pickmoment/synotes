import { Fragment } from 'react';
import type { HoveredEdge } from './EdgeTip.tsx';
import type { layout } from './layout.ts';
import { edgeKey, type EdgeContext } from './edgeContext.ts';
import { relationStrokes } from './relations.ts';
import { relationSummary } from '../graph.ts';

type Props = {
  lines: ReturnType<typeof layout>['lines'];
  dense: boolean;
  active: string;
  activation: Map<string, number>;
  chosen: Set<string>;
  context: EdgeContext;
  hover: (edge: HoveredEdge | null) => void;
  choose?: (words: string[]) => void;
};

export function EdgeLayer({ lines, dense, active, activation, chosen, context, hover, choose }: Props) {
  const opacity = dense ? Math.min(0.29, Math.max(0.095, 4.2 / Math.sqrt(lines.length))) : 0.43;
  return (
    <svg width="1" height="1" aria-hidden="true">
      {lines.map((line) => {
        const { from, to } = line;
        const key = edgeKey(from.word, to.word);
        const counts = context?.pairs.get(key) ?? line;
        const selected = context?.key === key;
        const related = context?.related.has(key);
        const strength = Math.min(activation.get(from.word) ?? 0, activation.get(to.word) ?? 0);
        const hot = active
          ? from.word === active || to.word === active
          : chosen.has(from.word) && chosen.has(to.word);
        const pair = [from.word, to.word];
        const strokes = relationStrokes(from, to, counts, selected ? 2 : related ? 0.9 : strength * 1.8);
        return (
          <Fragment key={key}>
            {strokes.map(({ kind, color, width, transform }) => (
              <line
                key={kind}
                data-relation={kind}
                transform={transform}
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
                stroke={color}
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
                        : kind === 'together'
                          ? opacity
                          : Math.min(0.84, opacity * 1.9)
                }
                strokeWidth={width}
              />
            ))}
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
                {from.word} ↔ {to.word} · 함께 입력된 기록 {counts.weight}개 · {relationSummary(counts)}
              </desc>
            </path>
          </Fragment>
        );
      })}
    </svg>
  );
}
