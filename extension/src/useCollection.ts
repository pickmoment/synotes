import { useEffect, useState } from 'react';
import { keyFor, pendingFor, type Source } from './source.ts';

type Collection = { queue: Source[]; active: string[]; draft: string };
const empty: Collection = { queue: [], active: [], draft: '' };

export function useCollection() {
  const [data, setData] = useState(empty);
  const [windowId, setWindowId] = useState<number>();
  const [warning, setWarning] = useState('');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!globalThis.chrome?.storage?.session) {
      setReady(true);
      return;
    }
    async function restore() {
      const { id } = await chrome.windows.getCurrent();
      if (id === undefined) return;
      const key = keyFor(id);
      const result = await chrome.storage.session.get(key);
      const session = result[key] as Collection | undefined;
      if (session) setData({ queue: session.queue, draft: session.draft, active: session.active ?? [] });
      setWindowId(id);
    }
    void restore()
      .catch(() => setWarning('이 창의 작업을 불러오지 못했습니다.'))
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (windowId === undefined) return;
    const storage = chrome.storage.session;
    const prefix = pendingFor(windowId);
    function consume(result: Record<string, unknown>) {
      const keys = Object.keys(result).filter((key) => key.startsWith(prefix) && result[key]);
      if (!keys.length) return;
      setData((old) => {
        const queue = new Map(old.queue.map((item) => [item.id, item]));
        for (const key of keys) {
          const item = result[key] as Source;
          queue.set(item.id, item);
        }
        return { ...old, queue: [...queue.values()] };
      });
      void storage.remove(keys);
    }
    function changed(changes: Record<string, chrome.storage.StorageChange>) {
      consume(Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.newValue])));
    }
    storage.onChanged.addListener(changed);
    void storage.get(null).then(consume);
    return () => storage.onChanged.removeListener(changed);
  }, [windowId]);

  useEffect(() => {
    if (windowId === undefined) return;
    void chrome.storage.session.set({ [keyFor(windowId)]: data }).then(
      () => setWarning(''),
      () => setWarning('임시 저장 공간이 부족합니다. 분석 대기 자료와 입력 중인 글을 확인해 주세요.'),
    );
  }, [windowId, data]);

  return { data, setData, warning, ready };
}
