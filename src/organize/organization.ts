import type { Entry } from '../data/library.ts';
import { entryTime } from './sessions.ts';

export type Period = 'all' | 'today' | 'week' | 'latest';

export function filterRecords(entries: Entry[], period: Period, group: string, now = new Date()): Entry[] {
  const ordered = [...entries].sort((a, b) => entryTime(b) - entryTime(a));
  const latest = ordered[0]?.sessionId;
  const since = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (period === 'week' ? 6 : 0));
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

  return ordered.filter((entry) => {
    if (group && entry.group !== group) return false;
    if (period === 'latest') return entry.sessionId === latest;
    if (period === 'all') return true;
    const time = entryTime(entry);
    return time >= since.getTime() && time < tomorrow.getTime();
  });
}

export type BatchAction =
  | { kind: 'move'; bookId: string }
  | { kind: 'organize' }
  | { kind: 'group'; name: string }
  | { kind: 'session'; id: string; name: string };

export function applyBatch(entries: Entry[], ids: ReadonlySet<string>, action: BatchAction): Entry[] {
  const name = 'name' in action ? action.name.trim().normalize('NFC') : '';
  return entries.map((entry) => {
    if (action.kind === 'session') {
      if (entry.sessionId !== action.id) return entry;
      const { sessionName, ...rest } = entry;
      return name ? { ...rest, sessionName: name } : rest;
    }
    if (!ids.has(entry.id)) return entry;
    if (action.kind === 'move') return { ...entry, bookId: action.bookId, inbox: false };
    if (action.kind === 'organize') return { ...entry, inbox: false };
    const { group, ...rest } = entry;
    return name ? { ...rest, group: name } : rest;
  });
}
