import { openDB } from 'idb';
import type { DBSchema } from 'idb';
import { emptyLibrary, validateLibrary } from './library.ts';
import type { Library } from './library.ts';

export type RecoveryPoint = { savedAt: number; snapshot: Library };
interface SynotesDatabase extends DBSchema {
  library: { key: string; value: Library | RecoveryPoint };
}

export class LibraryConflictError extends Error {
  constructor() {
    super('다른 탭에서 라이브러리를 변경했습니다.');
    this.name = 'LibraryConflictError';
  }
}

function openLibraryDatabase() {
  return openDB<SynotesDatabase>('synotes', 1, {
    upgrade(database) {
      database.createObjectStore('library');
    },
  });
}

export async function loadLibrary(): Promise<Library> {
  const database = await openLibraryDatabase();
  try {
    const snapshot = await database.get('library', 'snapshot');
    return snapshot === undefined ? emptyLibrary() : validateLibrary(snapshot);
  } finally {
    database.close();
  }
}

export async function loadRecovery(): Promise<RecoveryPoint | undefined> {
  const database = await openLibraryDatabase();
  try {
    const point = await database.get('library', 'before-restore');
    if (!point) return;
    if (!('snapshot' in point) || !Number.isFinite(point.savedAt))
      throw Error('자동 백업을 확인할 수 없습니다.');
    return { savedAt: point.savedAt, snapshot: validateLibrary(point.snapshot) };
  } finally {
    database.close();
  }
}

export async function saveLibrary(
  next: Library,
  expected: Library,
  operation: 'save' | 'restore' = 'save',
): Promise<void> {
  const nextSnapshot = validateLibrary(next);
  const expectedSnapshot = JSON.stringify(validateLibrary(expected));
  const database = await openLibraryDatabase();
  try {
    const transaction = database.transaction('library', 'readwrite');
    const write = transaction.store.get('snapshot').then((snapshot) => {
      const current = snapshot === undefined ? emptyLibrary() : validateLibrary(snapshot);
      if (JSON.stringify(current) !== expectedSnapshot) throw new LibraryConflictError();
      // A failed write must never commit only one half of a restore.
      const writes = [];
      try {
        if (operation === 'restore')
          writes.push(transaction.store.put({ savedAt: Date.now(), snapshot: current }, 'before-restore'));
        writes.push(transaction.store.put(nextSnapshot, 'snapshot'));
      } catch (err) {
        transaction.abort();
        writes.unshift(Promise.reject(err));
      }
      return Promise.all(writes);
    });
    await Promise.all([write, transaction.done]);
  } finally {
    database.close();
  }
}
