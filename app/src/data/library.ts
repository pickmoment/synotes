import type { Entry as MapEntry, Notebook } from '@synotes/shared/map/types.ts';
export type { Notebook };
export type Entry = MapEntry & { inbox?: boolean };
export type Library = {
  version: 1 | 2;
  books: Notebook[];
  entries: Entry[];
  aliases?: { alias: string; word: string }[];
  clusters?: { name: string; words: string[] }[];
};

const controlCharacter = /[\u0000-\u001f\u007f-\u009f]/u;
const memoControlCharacter = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u;
const hexColor = /^#[\da-f]{6}$/i;
const timestamp =
  /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

export function emptyLibrary(): Library {
  return { version: 1, books: [{ id: 'default', name: '내 노트', color: '#7663df' }], entries: [] };
}

function isRecord(
  value: unknown,
  keys: string[],
  optional: string[] = [],
): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).every((key) => keys.includes(key) || optional.includes(key)) &&
    keys.every((key) => Object.hasOwn(value, key))
  );
}

function isText(value: unknown, maxLength = Infinity): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= maxLength &&
    !controlCharacter.test(value)
  );
}

function isTimestamp(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const date = timestamp.exec(value)?.[1];
  if (!date || !Number.isFinite(Date.parse(value))) return false;

  const midnight = new Date(date);
  return Number.isFinite(midnight.getTime()) && midnight.toISOString().slice(0, 10) === date;
}

function validateNotebook(value: unknown): Notebook {
  if (
    !isRecord(value, ['id', 'name', 'color']) ||
    !isText(value.id) ||
    !isText(value.name, 50) ||
    typeof value.color !== 'string' ||
    !hexColor.test(value.color)
  ) {
    throw new Error('노트 정보가 올바르지 않습니다.');
  }
  return { id: value.id, name: value.name, color: value.color };
}

function validateEntry(value: unknown, extended: boolean): Entry {
  if (
    !isRecord(
      value,
      ['id', 'bookId', 'words', 'memo', 'createdAt'],
      extended ? ['inbox', 'sessionId', 'sessionName', 'group', 'excludedLinks', 'polarity'] : [],
    ) ||
    !isText(value.id) ||
    !isText(value.bookId) ||
    !isTimestamp(value.createdAt) ||
    typeof value.memo !== 'string' ||
    value.memo.length > 2000 ||
    memoControlCharacter.test(value.memo) ||
    !Array.isArray(value.words) ||
    value.words.length < 1 ||
    value.words.length > 30
  ) {
    throw new Error('기록 정보가 올바르지 않습니다.');
  }

  const words = Array.from(value.words, (word: unknown) => {
    if (!isText(word, 60)) throw new Error('단어는 1~60자여야 합니다.');
    return word;
  });
  if (new Set(words.map((word) => word.trim().normalize('NFC'))).size !== words.length) {
    throw new Error('기록에 같은 단어가 두 번 이상 들어 있습니다.');
  }
  const entry: Entry = {
    id: value.id,
    bookId: value.bookId,
    words,
    memo: value.memo,
    createdAt: value.createdAt,
  };
  if (value.polarity !== undefined) {
    if (value.polarity !== 'positive' && value.polarity !== 'negative')
      throw Error('기록의 긍정·부정 정보를 확인해 주세요.');
    entry.polarity = value.polarity;
  }
  if (value.inbox !== undefined) {
    if (typeof value.inbox !== 'boolean') throw Error('수집함 상태를 확인해 주세요.');
    entry.inbox = value.inbox;
  }
  for (const key of ['sessionId', 'sessionName', 'group'] as const) {
    const label = value[key];
    if (label === undefined) continue;
    if (!isText(label, key === 'sessionId' ? Infinity : 50))
      throw Error('세션과 묶음 정보를 확인해 주세요.');
    entry[key] = label;
  }
  if (value.excludedLinks !== undefined) {
    if (!Array.isArray(value.excludedLinks)) throw Error('연결 정보를 확인해 주세요.');
    const seen = new Set<string>();
    entry.excludedLinks = value.excludedLinks.map((pair): [string, string] => {
      if (
        !Array.isArray(pair) ||
        pair.length !== 2 ||
        pair[0] === pair[1] ||
        !pair.every((w) => words.includes(w))
      ) {
        throw Error('이 기록에 없는 연결입니다.');
      }
      const key = JSON.stringify([...pair].sort());
      if (seen.has(key)) throw Error('중복된 연결입니다.');
      seen.add(key);
      return [pair[0], pair[1]];
    });
  }
  return entry;
}

export function validateLibrary(value: unknown): Library {
  if (
    !isRecord(value, ['version', 'books', 'entries'], ['aliases', 'clusters']) ||
    (value.version !== 1 && value.version !== 2) ||
    (value.version === 1 && ('aliases' in value || 'clusters' in value)) ||
    !Array.isArray(value.books) ||
    !Array.isArray(value.entries)
  ) {
    throw new Error('Synotes 백업 형식이 올바르지 않습니다.');
  }
  if (value.books.length === 0) throw new Error('노트가 하나 이상 있어야 합니다.');

  const books = Array.from(value.books, validateNotebook);
  const entries = Array.from(value.entries, (e) => validateEntry(e, value.version === 2));
  const bookIds = new Set(books.map((book) => book.id));
  const entryIds = new Set(entries.map((entry) => entry.id));
  if (bookIds.size !== books.length || entryIds.size !== entries.length) {
    throw new Error('같은 ID가 두 번 이상 사용되었습니다.');
  }
  if (entries.some((entry) => !bookIds.has(entry.bookId))) {
    throw new Error('기록에 연결된 노트를 찾을 수 없습니다.');
  }

  const library: Library = { version: value.version, books, entries };
  const words = new Set(entries.flatMap((e) => e.words.map((w) => w.trim().normalize('NFC'))));
  if (value.aliases !== undefined) {
    if (!Array.isArray(value.aliases)) throw Error('별칭 목록을 확인해 주세요.');
    const seen = new Set<string>();
    library.aliases = value.aliases.map((a) => {
      if (
        !isRecord(a, ['alias', 'word']) ||
        !isText(a.alias, 60) ||
        !isText(a.word, 60) ||
        !words.has(a.word.trim().normalize('NFC')) ||
        words.has(a.alias.trim().normalize('NFC')) ||
        seen.has(a.alias.trim().normalize('NFC'))
      )
        throw Error('별칭이 중복되었거나 대상 개념이 없습니다.');
      const alias = a.alias.trim().normalize('NFC');
      seen.add(alias);
      return { alias, word: a.word.trim().normalize('NFC') };
    });
  }
  if (value.clusters !== undefined) {
    if (!Array.isArray(value.clusters)) throw Error('개념 그룹 목록을 확인해 주세요.');
    const seen = new Set<string>();
    library.clusters = value.clusters.map((c) => {
      if (
        !isRecord(c, ['name', 'words']) ||
        !isText(c.name, 50) ||
        seen.has(c.name) ||
        !Array.isArray(c.words) ||
        !c.words.length ||
        c.words.some((w) => !isText(w, 60) || !words.has(w.trim().normalize('NFC')))
      )
        throw Error('개념 그룹의 이름이나 단어를 확인해 주세요.');
      seen.add(c.name);
      const members = c.words.map((w: string) => w.trim().normalize('NFC'));
      if (new Set(members).size !== members.length) throw Error('개념 그룹의 단어가 중복됩니다.');
      return { name: c.name, words: members };
    });
  }
  return library;
}

export function encodeBackup(library: Library): string {
  return JSON.stringify(validateLibrary(library), null, 2);
}

export function decodeBackup(json: string): Library {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error('백업 파일이 올바른 JSON이 아닙니다.');
  }
  return validateLibrary(value);
}
