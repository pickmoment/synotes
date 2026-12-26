import { useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
  GitMerge,
  Network,
  Link2Off,
  Pencil,
  Plus,
  Search,
  Split,
  Tags,
  X,
} from 'lucide-react';
import { graphOf, type Entry, type Library } from '../data/index.ts';
import { useResultNavigation } from '../ui/useResultNavigation.ts';
import { ConceptEditor, describe, type Action } from './ConceptEditor.tsx';
import { suggestWithAliases } from './actions.ts';
import './concepts.css';

type Props = {
  library: Library;
  initialWord?: string;
  showNode: (word: string) => void;
  save: (lib: Library) => Promise<void>;
  modify: (entry: Entry) => void;
};
export default function Concepts({ library, initialWord, save, modify, showNode }: Props) {
  const [selection, pick] = useState(initialWord);
  const [query, search] = useState('');
  const [action, open] = useState<Action>();
  useEffect(() => {
    pick(initialWord);
    search('');
  }, [initialWord]);
  const graph = useMemo(() => graphOf(library.entries), [library.entries]);
  const counts = useMemo(() => new Map(graph.nodes.map((n) => [n.word, n.count])), [graph]);
  const words = useMemo(() => suggestWithAliases(library, library.entries, [], query), [library, query]);
  const navigation = useResultNavigation(words, pick);
  const word = selection && counts.has(selection) ? selection : graph.nodes[0]?.word;
  if (!word)
    return (
      <div className="empty">
        <Tags />
        <h2>정리할 개념이 없습니다</h2>
        <p>지식 지도에서 단어를 기록하면 여기에 모입니다.</p>
      </div>
    );
  const records = library.entries.filter((e) => e.words.some((w) => w.trim().normalize('NFC') === word));
  const aliases = library.aliases?.filter((a) => a.word === word) ?? [];
  const links = graph.links
    .filter((l) => l.source === word || l.target === word)
    .sort((a, b) => b.weight - a.weight);
  return (
    <div className="concepts">
      <section className="concept-browser">
        <div className="row between">
          <h3>전체 개념 {counts.size}개</h3>
          <small>기록 수</small>
        </div>
        <label className="row">
          <Search size={16} />
          <input
            type="search"
            aria-label="개념 또는 별칭 찾기"
            placeholder="개념 또는 별칭 찾기"
            value={query}
            {...navigation.input}
            onChange={(e) => {
              navigation.input.onChange();
              search(e.target.value);
            }}
          />
        </label>
        <div className="concept-results" {...navigation.list}>
          {!words.length && <p>검색 결과가 없습니다.</p>}
          {words.map((w, i) => (
            <button
              {...navigation.item(i)}
              className="result"
              key={w}
              aria-label={w + ' 선택'}
              aria-pressed={w === word}
              onClick={() => pick(w)}
            >
              <span>{w}</span>
              <small>{counts.get(w)}</small>
            </button>
          ))}
        </div>
      </section>
      <section className="concept-detail">
        <small>전체 노트 · 수집함 포함</small>
        <div className="row wrap">
          <h2 style={{ marginRight: 'auto' }}>{word}</h2>
          <button className="quiet" onClick={() => showNode(word)}>
            <Network size={16} />
            지도에서 보기
          </button>
        </div>
        <div className="row wrap">
          <button className="quiet" onClick={() => open({ kind: 'rename' })}>
            <Pencil size={15} />
            이름 변경
          </button>
          <button className="quiet" onClick={() => open({ kind: 'merge' })}>
            <GitMerge size={16} />
            병합
          </button>
          <button className="quiet" onClick={() => open({ kind: 'split' })}>
            <Split size={16} />
            분리
          </button>
        </div>
        <div className="row between">
          <h3>별칭 {aliases.length}개</h3>
          <button onClick={() => open({ kind: 'alias' })}>
            <Plus size={16} />
            별칭 추가
          </button>
        </div>
        {!aliases.length && <p>다른 이름으로 입력해도 이 개념으로 저장할 수 있어요.</p>}
        <div className="row wrap">
          {aliases.map(({ alias }) => (
            <button
              className="chip"
              key={alias}
              aria-label={alias + ' 별칭 삭제'}
              onClick={() => open({ kind: 'unalias', target: alias })}
            >
              {alias}
              <X size={14} />
            </button>
          ))}
        </div>
        <div className="row between">
          <h3>연결 {links.length}개</h3>
          <button onClick={() => open({ kind: 'link' })}>
            <Plus size={16} />
            연결 추가
          </button>
        </div>
        {!links.length && <p>연결된 개념이 없습니다.</p>}
        <div className="row wrap">
          {links.map((l) => {
            const other = l.source === word ? l.target : l.source;
            return (
              <div className="concept-edge row" key={other}>
                <button onClick={() => pick(other)}>
                  {other}
                  <small>{l.weight}</small>
                </button>
                <button
                  className="icon"
                  title="연결 해제"
                  aria-label={other + ' 연결 해제'}
                  onClick={() => open({ kind: 'unlink', target: other, count: l.weight })}
                >
                  <Link2Off size={15} />
                </button>
              </div>
            );
          })}
        </div>
        <div className="row between">
          <h3>원본 기록 {records.length}개</h3>
          <small>선택해서 수정</small>
        </div>
        {records.map((e) => (
          <button className="result" key={e.id} onClick={() => modify(e)}>
            <span>
              <small>{describe(e, library)}</small>
              <br />
              {e.words.join(' · ')}
              {e.memo && <p>{e.memo}</p>}
            </span>
            <ChevronRight size={16} />
          </button>
        ))}
      </section>
      {action && (
        <ConceptEditor
          library={library}
          action={action}
          word={word}
          records={records}
          close={() => open(undefined)}
          save={async (next, selected) => {
            await save(next);
            pick(selected);
            search('');
            open(undefined);
          }}
        />
      )}
    </div>
  );
}
