import { useMemo, useRef, useState } from 'react';
import { type Library, saveLibrary } from '../data/index.ts';
import { currentVersion } from './version.ts';
import { cleanupConcepts } from '../concepts/actions.ts';

const historyLimit = 20;

export function useLibrary(initial: Library) {
  // The CAS comparison must match the stored version, even for a first write from a v1 tab.
  const [stored, setStored] = useState(initial);
  const library = useMemo(() => currentVersion(stored), [stored]);
  const [history, setHistory] = useState<Library[]>([]);
  const pending = useRef(false);
  const [writing, setWriting] = useState(false);
  async function commit(next: Library, operation: 'save' | 'undo' | 'restore') {
    if (pending.current) throw Error('저장 중입니다. 잠시 후 다시 시도해 주세요.');
    pending.current = true;
    setWriting(true);
    try {
      await saveLibrary(next, stored, operation === 'restore' ? 'restore' : 'save');
      setStored(next);
      setHistory((h) => (operation === 'undo' ? h.slice(0, -1) : [...h.slice(1 - historyLimit), library]));
      if (navigator.storage?.persist) void navigator.storage.persist().catch(() => {});
    } finally {
      pending.current = false;
      setWriting(false);
    }
  }
  const save = (next: Library, operation: 'save' | 'restore' = 'save') =>
    commit(cleanupConcepts(currentVersion(next)), operation);
  const previous = history.at(-1);
  const undo = previous && !writing ? () => commit(previous, 'undo') : undefined;
  return { library, save, undo };
}
