import { useId, useLayoutEffect, useState, type KeyboardEvent } from 'react';

export function useResultNavigation(words: string[], pick: (word: string) => void) {
  const id = useId();
  const [focused, setFocused] = useState(false);
  const [index, move] = useState(0);
  const current = index < words.length ? index : 0;
  const activeId = focused && words.length ? id + '-' + current : undefined;
  const active = words[current];
  useLayoutEffect(() => {
    if (activeId)
      document.getElementById(activeId)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeId, active]);
  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing || e.keyCode === 229 || !words.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      move((current + (e.key === 'ArrowDown' ? 1 : -1) + words.length) % words.length);
    } else if (e.key === 'Enter') {
      // A graph button may receive focus on selection. Do not activate it with the same Enter.
      e.preventDefault();
      pick(active);
    }
  }
  return {
    input: {
      'aria-controls': id,
      'aria-activedescendant': activeId,
      onKeyDown,
      onFocus: () => setFocused(true),
      onBlur: () => setFocused(false),
      onChange: () => move(0),
    },
    list: { id, role: 'group', 'aria-label': '검색 결과' },
    item: (i: number) => ({
      id: id + '-' + i,
      'aria-current': focused && i === current ? true : undefined,
    }),
  };
}
