import type { Entry } from '../data/library.ts';
export { filterRecords, type Period } from '@synotes/shared/map/sessions.ts';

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
