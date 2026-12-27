import { useMemo, useState } from 'react';
import { List, Network, Pencil } from 'lucide-react';
import { edgeKey } from '@synotes/shared/map/edgeContext.ts';
import { layout } from '@synotes/shared/map/layout.ts';
import { relationStrokes } from '@synotes/shared/map/relations.ts';
import type { Polarity } from '@synotes/shared';
import { RelationLabel, PolarityControl, polarityShortcut } from '@synotes/shared/map/PolarityControl.tsx';
import { previewGraph, type LibraryIndex, type Row } from './text.ts';

type Props = {
  rows: Row[];
  selected: Row[];
  index: LibraryIndex;
  choose: (row: Row) => void;
  chooseAll: (all: boolean) => void;
  edit?: (row: Row) => void;
  setPolarity?: (row: Row, value: Polarity) => void;
  locked?: boolean;
};

function MiniMap({
  graph,
  index,
}: {
  graph: ReturnType<typeof previewGraph>['graph'];
  index: LibraryIndex;
}) {
  const width = Math.max(405, Math.ceil(Math.sqrt(graph.nodes.length)) * 115);
  const height = Math.max(230, width * 0.63);
  const { nodes, lines, fit } = useMemo(() => layout(graph, false, width, height), [graph, width, height]);
  return (
    <div className="transfer-map">
      <svg
        className={nodes.length <= 9 ? 'compact-map' : undefined}
        width={width}
        height={height}
        viewBox={[-width / (2 * fit), -height / (2 * fit), width / fit, height / fit].join(' ')}
        role="img"
        aria-label="선택한 기록의 지식 지도"
      >
        {lines.flatMap((line) => {
          const { from, to } = line;
          const key = edgeKey(from.word, to.word);
          const known = index.links.has(key);
          return relationStrokes(from, to, line).map(({ kind, color, transform, width }) => (
            <line
              key={key + kind}
              transform={transform}
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
              stroke={color}
              strokeDasharray={known ? '4 4' : undefined}
              strokeWidth={width}
            />
          ));
        })}
        {nodes.map(({ word, x, y, keywordCount }) => (
          <g key={word} transform={'translate(' + x + ',' + y + ')'}>
            <title>{word}</title>
            {!!keywordCount && <circle r={10} fill="none" stroke="#504780" strokeWidth={1.6} />}
            <circle
              r={8}
              stroke="white"
              strokeWidth="2"
              fill={index.words.has(word) ? '#83899e' : 'var(--accent)'}
            />
            <text
              y={24}
              textAnchor="middle"
              fontSize="12"
              fill="#34384d"
              stroke="#fafbfe"
              strokeWidth="4"
              paintOrder="stroke"
            >
              {Array.from(word).length > 7 ? Array.from(word).slice(0, 6).join('') + '…' : word}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function Preview({ rows, selected, index, choose, chooseAll, edit, locked, setPolarity }: Props) {
  const [map, setMap] = useState(false);
  const { graph, oldWords, oldLinks } = useMemo(() => previewGraph(selected, index), [selected, index]);
  const chosen = new Set(selected);
  const duplicates = rows.filter((r) => r.duplicate).length;
  const showMap = map && selected.length > 0;
  return (
    <section className="transfer-preview">
      <div className="row between wrap">
        <h3>
          등록 미리보기{' '}
          <small>
            {selected.length} / {rows.length}개
          </small>
        </h3>
        {!!rows.length && (
          <div className="row">
            {!showMap && (
              <button disabled={locked} onClick={() => chooseAll(rows.length !== selected.length)}>
                {rows.length === selected.length ? '전체 해제' : '전체 선택'}
              </button>
            )}
            {!!selected.length && (
              <button onClick={() => setMap(!showMap)}>
                {showMap ? (
                  <>
                    <List size={15} />
                    목록
                  </>
                ) : (
                  <>
                    <Network size={15} />
                    지도
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </div>
      {!rows.length ? (
        <div className="transfer-empty">
          <Network size={29} />
          {edit ? (
            <p>
              문장을 분석하면 개념과 원문 메모를
              <br />
              여기서 검토할 수 있어요.
            </p>
          ) : (
            <p>
              한 줄에 한 기록씩 입력하면
              <br />새 개념과 연결을 확인할 수 있어요.
            </p>
          )}
        </div>
      ) : (
        <>
          <div className="transfer-counts" aria-live="polite">
            <span>
              <b>새 개념 {graph.nodes.length - oldWords}개</b> · 기존 {oldWords}개
            </span>
            <span>
              <b>새 연결 {graph.links.length - oldLinks}개</b> · 기존 {oldLinks}개
            </span>
          </div>
          {showMap ? (
            <>
              <small>
                ◎ 키워드 · 녹색은 긍정, 빨간색은 부정, 회색 선은 함께 기록한 단어입니다. 회색 점과 점선은
                기존 개념과 연결입니다.
              </small>
              <MiniMap graph={graph} index={index} />
            </>
          ) : (
            <>
              {!!duplicates && (
                <small>관계와 단어, 메모가 같은 중복 후보 {duplicates}개는 처음에 선택하지 않습니다.</small>
              )}
              <div className="transfer-list">
                {rows.map((row) => (
                  <div
                    key={row.line}
                    className="transfer-item"
                    onKeyDown={(e) => {
                      if (setPolarity && !locked) polarityShortcut(e, (sign) => setPolarity(row, sign));
                    }}
                  >
                    <label>
                      <input
                        type="checkbox"
                        disabled={locked}
                        checked={chosen.has(row)}
                        aria-label={row.line + (edit ? '번 기록 선택' : '줄 기록 선택')}
                        onChange={() => choose(row)}
                      />
                      <span className="transfer-body">
                        <small>
                          {[row.sentence ? '문장 ' + row.sentence : row.line + '줄', row.title, row.group]
                            .filter(Boolean)
                            .join(' · ')}{' '}
                          {row.duplicate && <strong>{row.duplicate}</strong>}
                        </small>
                        <span className="row wrap">
                          {!setPolarity && <RelationLabel polarity={row.polarity} />}
                          {row.words.map((word) => (
                            <span
                              key={word}
                              data-keyword={(!!row.polarity && word === row.words[0]) || undefined}
                              className={'chip' + (index.words.has(word) ? ' known' : '')}
                            >
                              {word}
                            </span>
                          ))}
                        </span>
                        {!!row.aliases.length && <small>별칭 적용 · {row.aliases.join(', ')}</small>}
                        {row.memo && <span className="transfer-memo">{row.memo}</span>}
                        {row.excludedLinks?.length && (
                          <small>
                            연결 해제 · {row.excludedLinks.map((pair) => pair.join(' ↔ ')).join(', ')}
                          </small>
                        )}
                      </span>
                    </label>
                    {setPolarity && (
                      <PolarityControl
                        value={row.polarity}
                        disabled={locked}
                        select={(sign) => setPolarity(row, sign)}
                      />
                    )}
                    {edit && (
                      <button
                        disabled={locked}
                        title="기록 수정"
                        aria-label={row.line + '번 기록 수정'}
                        onClick={() => edit(row)}
                      >
                        <Pencil size={15} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
