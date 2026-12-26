import type { Library } from '../data/library.ts';
import { hydrateSessions } from '../organize/sessions.ts';
import { normalizeImportedWords } from '../concepts/actions.ts';

export function currentVersion(lib: Library): Library {
  return normalizeImportedWords({ ...lib, version: 2, entries: hydrateSessions(lib.entries) });
}
