import { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { matchesWord } from '@synotes/shared/map/search.ts';

type Props = { nodes: { word: string; count: number }[]; pick: (word: string) => void };
export function MapSearch({ nodes, pick }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const results = query.trim()
    ? nodes
        .filter((n) => matchesWord(n.word, query))
        .sort((a, b) => b.count - a.count)
        .slice(0, 8)
    : [];
  const active = results[index] ?? results[0];
  useEffect(() => {
    function focus(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    }
    window.addEventListener('keydown', focus);
    return () => window.removeEventListener('keydown', focus);
  }, []);
  function choose(word: string) {
    setQuery('');
    pick(word);
  }
  return (
    <div className="map-search">
      <Search size={16} />
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-label="개념 검색"
        placeholder="개념 검색"
        aria-keyshortcuts="Control+k Meta+k"
        aria-expanded={!!query.trim()}
        aria-controls="concept-options"
        aria-autocomplete="list"
        aria-activedescendant={active ? 'option-' + results.indexOf(active) : undefined}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setIndex(0);
        }}
        onBlur={() => setQuery('')}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Escape') {
            e.stopPropagation();
            setQuery('');
            input.current?.blur();
          }
          if (!active) return;
          if (e.key === 'Enter') {
            e.preventDefault();
            choose(active.word);
          }
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setIndex(
              (results.indexOf(active) + (e.key === 'ArrowDown' ? 1 : -1) + results.length) %
                results.length,
            );
          }
        }}
      />
      {query.trim() && (
        <div role="listbox" id="concept-options">
          {results.map((node, i) => (
            <button
              key={node.word}
              role="option"
              id={'option-' + i}
              aria-selected={node === active}
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(node.word)}
            >
              {node.word}
              <small>{node.count}개</small>
            </button>
          ))}
          {!active && <p>일치하는 개념이 없습니다.</p>}
        </div>
      )}
    </div>
  );
}
