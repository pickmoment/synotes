import type { Entry } from '../data/library.ts';

const sessionGap = 30 * 60 * 1000;

export function entryTime(entry: Entry): number {
  return Date.parse(entry.createdAt);
}

export function hydrateSessions(entries: Entry[]): Entry[] {
  const ordered = [...entries].sort((a, b) => {
    const elapsed = entryTime(a) - entryTime(b);
    if (elapsed || a.id === b.id) return elapsed;
    return a.id < b.id ? -1 : 1;
  });
  const sessionIds = new Map<string, string>();
  const names = new Map<string, string>();
  let start = 0;

  while (start < ordered.length) {
    let end = start + 1;
    while (end < ordered.length && entryTime(ordered[end]) - entryTime(ordered[end - 1]) < sessionGap) {
      end++;
    }
    const group = ordered.slice(start, end);
    let sessionId = group.find((entry) => entry.sessionId)?.sessionId ?? group[0].id;
    for (const entry of group) {
      sessionId = entry.sessionId ?? sessionId;
      sessionIds.set(entry.id, sessionId);
      if (entry.sessionName && !names.has(sessionId)) names.set(sessionId, entry.sessionName);
    }
    start = end;
  }

  return entries.map((entry) => {
    const sessionId = sessionIds.get(entry.id)!;
    const sessionName = entry.sessionName ?? names.get(sessionId);
    if (entry.sessionId === sessionId && entry.sessionName === sessionName) return entry;
    return sessionName ? { ...entry, sessionId, sessionName } : { ...entry, sessionId };
  });
}

export function assignSession(entries: Entry[], entry: Entry): Entry {
  return hydrateSessions([...hydrateSessions(entries), entry]).at(-1)!;
}
