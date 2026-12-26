import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { useEffect, useRef, useState } from 'react';
import type { Analysis } from './history.ts';
import { spelling } from '@synotes/shared/analysis/words.ts';
import { defaultCompounds } from '@synotes/shared/analysis/compounds.ts';

interface ArchiveDB extends DBSchema {
  analyses: { key: string; value: Analysis };
  excludedWords: { key: string; value: string };
  compoundWords: { key: string; value: string };
}
export type WordChange = ({ add: string[] } | { remove: string[] }) & { compound?: boolean };
export type Commit = (before: Analysis[], changes: Analysis[], words?: WordChange) => Promise<void>;
type Database = IDBPDatabase<ArchiveDB>;
class Conflict extends Error {}

// Each source has its own revision. A stale window must not resurrect a deletion.
async function write(db: Database, base: Map<string, Analysis>, changes: Analysis[], words?: WordChange) {
  const tx = db.transaction(['analyses', 'excludedWords', 'compoundWords'], 'readwrite');
  const docs = tx.objectStore('analyses');
  const list = tx.objectStore(words?.compound ? 'compoundWords' : 'excludedWords');
  const current = await Promise.all(changes.map((item) => docs.get(item.id)));
  if (current.some((item, i) => item?.revision !== base.get(changes[i].id)?.revision)) {
    await tx.done;
    throw new Conflict();
  }
  await Promise.all([
    tx.done,
    ...changes.map((item) => (item.rows.length ? docs.put(item) : docs.delete(item.id))),
    ...(words && 'add' in words ? words.add.map((word) => list.put(word, spelling(word))) : []),
    ...(words && 'remove' in words ? words.remove.map((word) => list.delete(spelling(word))) : []),
  ]);
}

export function useArchive() {
  const [items, setItems] = useState<Analysis[]>([]);
  const [excludedWords, setExcludedWords] = useState<string[]>([]);
  const [compoundWords, setCompoundWords] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [warning, setWarning] = useState('');
  const [saving, setSaving] = useState(false);
  const db = useRef<Database | undefined>(undefined);
  const channel = useRef<BroadcastChannel | undefined>(undefined);
  const base = useRef(new Map<string, Analysis>());
  const pending = useRef(new Map<string, Analysis>());
  const writing = useRef(false);
  const generation = useRef(0);
  const refreshNeeded = useRef(false);
  async function refreshWords() {
    if (!db.current) return;
    const [excluded, compounds] = await Promise.all([
      db.current.getAll('excludedWords'),
      db.current.getAll('compoundWords'),
    ]);
    setExcludedWords(excluded);
    setCompoundWords(compounds);
  }

  async function refresh() {
    if (!db.current) return;
    if (pending.current.size || writing.current) {
      refreshNeeded.current = true;
      return;
    }
    refreshNeeded.current = false;
    const version = ++generation.current;
    const saved = await db.current.getAll('analyses');
    if (version !== generation.current) return;
    base.current = new Map(saved.map((item) => [item.id, item]));
    setItems(saved);
  }

  useEffect(() => {
    let closed = false;
    async function load() {
      const store = await openDB<ArchiveDB>('synotes-extension', 3, {
        upgrade(database, oldVersion) {
          if (oldVersion < 1) database.createObjectStore('analyses', { keyPath: 'id' });
          if (oldVersion < 2) database.createObjectStore('excludedWords');
          if (oldVersion < 3) {
            const dictionary = database.createObjectStore('compoundWords');
            for (const name of defaultCompounds) void dictionary.add(name, spelling(name));
          }
        },
        blocked() {
          setWarning('이전 버전의 지도와 패널을 닫으면 저장소 업데이트가 계속됩니다.');
        },
        blocking() {
          db.current?.close();
        },
      });
      if (closed) {
        store.close();
        return;
      }
      db.current = store;
      channel.current = new BroadcastChannel('synotes-analysis-changes');
      channel.current.onmessage = ({ data }) => {
        void (data === 'words' ? refreshWords() : refresh()).catch(() =>
          setWarning('다른 창의 변경 사항을 불러오지 못했습니다.'),
        );
      };
      await Promise.all([refresh(), refreshWords()]);
      setWarning('');
      setReady(true);
    }
    void load().catch(() =>
      setWarning('분석 내역을 열지 못했습니다. Chrome 저장 공간을 확인한 후 패널을 다시 열어 주세요.'),
    );
    return () => {
      closed = true;
      channel.current?.close();
      db.current?.close();
    };
  }, []);

  async function flush() {
    const store = db.current;
    if (!store || writing.current) return;
    writing.current = true;
    setSaving(true);
    setWarning('');
    try {
      while (pending.current.size) {
        const batch = Array.from(pending.current.values());
        try {
          await write(store, base.current, batch);
        } catch (error) {
          if (!(error instanceof Conflict)) throw error;
          // Keep unrelated additions and discard only conflicting local changes.
          for (const item of batch) {
            const saved = await store.get('analyses', item.id);
            if (saved?.revision !== base.current.get(item.id)?.revision) pending.current.delete(item.id);
          }
          refreshNeeded.current = true;
          setWarning('다른 창에서 바꾼 자료는 해당 창의 최신 상태로 표시합니다.');
          continue;
        }
        for (const item of batch) {
          if (item.rows.length) base.current.set(item.id, item);
          else base.current.delete(item.id);
          if (pending.current.get(item.id) === item) pending.current.delete(item.id);
        }
        channel.current?.postMessage('changed');
      }
    } catch {
      setWarning('저장하지 못했습니다. 창을 닫기 전에 기기의 여유 공간을 확인하고 다시 저장하세요.');
    } finally {
      writing.current = false;
      setSaving(false);
      if (refreshNeeded.current && !pending.current.size) {
        void refresh().catch(() => setWarning('다른 창의 변경 사항을 불러오지 못했습니다.'));
      }
    }
  }

  function change(changes: Analysis[]) {
    if (!changes.length) return;
    generation.current++;
    const updates = new Map(changes.map((item) => [item.id, item]));
    for (const item of changes) pending.current.set(item.id, item);
    setItems((previous) => [
      ...changes.filter((item) => item.rows.length),
      ...previous.filter((item) => !updates.has(item.id)),
    ]);
    void flush();
  }
  // Map commands can span several sources. Save the entire confirmed set or none
  // of it, even if another window edits one source while a dialog is open.
  async function commit(before: Analysis[], changes: Analysis[], words?: WordChange) {
    const store = db.current;
    if (!store || writing.current || pending.current.size)
      throw Error('저장이 끝난 뒤 다시 시도해 주세요.');
    writing.current = true;
    setSaving(true);
    setWarning('');
    if (changes.length) generation.current++;
    try {
      await write(store, new Map(before.map((item) => [item.id, item])), changes, words);
      if (changes.length) generation.current++;
      if (words) {
        channel.current?.postMessage('words');
        await refreshWords().catch(() =>
          setWarning('저장한 제외 단어를 다시 불러오지 못했습니다. 패널을 다시 열어 주세요.'),
        );
      }
      if (!changes.length) return;
      const updates = new Map(changes.map((item) => [item.id, item]));
      for (const item of changes) base.current.set(item.id, item);
      setItems((previous) => previous.map((item) => updates.get(item.id) ?? item));
      channel.current?.postMessage('changed');
    } catch (error) {
      if (error instanceof Conflict) {
        refreshNeeded.current = true;
        throw Error('다른 창에서 자료를 변경했습니다. 최신 내용을 확인한 뒤 다시 시도하세요.');
      }
      throw Error('저장할 수 없습니다. 기기의 저장 공간을 확인해 주세요.');
    } finally {
      writing.current = false;
      setSaving(false);
      if (refreshNeeded.current)
        void refresh().catch(() => setWarning('최신 변경 사항을 불러오지 못했습니다.'));
    }
  }
  return {
    items,
    excludedWords,
    compoundWords,
    change,
    commit,
    ready,
    warning,
    saving,
    retry: pending.current.size ? flush : undefined,
  };
}
