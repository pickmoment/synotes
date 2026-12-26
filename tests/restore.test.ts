import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateLibrary, type Library, type Entry } from '../src/data/library.ts';
import { planRestore } from '../src/workspace/restore.ts';

test('a local alias does not leak metadata from an unselected notebook', () => {
  const source: Library = {
    version: 2,
    books: [book('b'), book('c')],
    entries: [record('1', 'b', '내 기록'), record('2', 'c', '별명')],
    aliases: [{ alias: '외부', word: '별명' }],
    clusters: [{ name: '기타', words: ['별명'] }],
  };
  const p = planRestore(local, source, 'select', ['b'])!;
  assert.deepEqual(p.next.aliases, local.aliases);
  assert.deepEqual(p.next.clusters, local.clusters);
});

const book = (id: string, name = id) => ({ id, name, color: '#aa11bb' });
const record = (id: string, bookId: string, ...words: string[]): Entry => ({
  id,
  bookId,
  words,
  memo: id,
  createdAt: '2025-03-01T12:00:00Z',
  sessionId: id,
});
const local: Library = {
  version: 2,
  books: [book('a', '내 독서')],
  entries: [record('local', 'a', '내 기록'), record('shared', 'a', '공통')],
  aliases: [{ alias: '별명', word: '내 기록' }],
  clusters: [{ name: '그룹', words: ['내 기록'] }],
};
const backup: Library = {
  version: 2,
  books: [book('a', '옛 독서'), book('b', '수학'), book('c', '과학')],
  entries: [
    record('shared', 'a', '공통'),
    record('local', 'a', '예전 내용'),
    {
      ...record('new', 'b', '새 기록', '개념'),
      inbox: true,
      group: '모음',
      sessionName: '공부',
      excludedLinks: [['새 기록', '개념']],
    },
    record('other', 'c', '기타'),
  ],
  aliases: [
    { alias: '별명', word: '새 기록' },
    { alias: '새것', word: '새 기록' },
    { alias: '다른 것', word: '기타' },
  ],
  clusters: [{ name: '그룹', words: ['새 기록', '기타'] }],
};

test('merge keeps local edits and identities, reports collisions and is idempotent', () => {
  const before = JSON.stringify([local, backup]);
  const p = planRestore(local, backup, 'merge')!;
  assert.equal(p.duplicates, 1);
  assert.equal(p.conflicts, 1);
  assert.equal(p.aliasConflicts, 1);
  assert.deepEqual(p.next.books, [...local.books, ...backup.books.slice(1)]);
  assert.deepEqual(p.next.entries, [...local.entries, ...backup.entries.slice(2)]);
  assert.deepEqual(p.next.clusters, [{ name: '그룹', words: ['내 기록', '새 기록', '기타'] }]);
  assert.deepEqual(p.next.aliases, [...local.aliases!, ...backup.aliases!.slice(1)]);
  assert.deepEqual(validateLibrary(p.next), p.next);
  const again = planRestore(p.next, backup, 'merge')!;
  assert.equal(again.changed, false);
  assert.deepEqual(again.next, p.next);
  assert.equal(JSON.stringify([local, backup]), before);
});
test('selected books include assigned inbox entries and only relevant metadata', () => {
  assert.equal(planRestore(local, backup, 'select', []), null);
  assert.equal(planRestore(local, backup, 'select', ['unknown']), null);
  const { next } = planRestore(local, backup, 'select', ['b'])!;
  assert.deepEqual(next.books, [...local.books, backup.books[1]]);
  assert.deepEqual(next.entries, [...local.entries, backup.entries[2]]);
  assert.deepEqual(next.aliases, [...local.aliases!, backup.aliases![1]]);
  assert.deepEqual(next.clusters, [{ name: '그룹', words: ['내 기록', '새 기록'] }]);
  assert.deepEqual(validateLibrary(next), next);
});
test('replacement uses the complete backup, including previous names and edited records', () => {
  const p = planRestore(local, backup, 'replace', ['b'])!;
  assert.deepEqual(p.next, backup);
  assert.equal(p.changed, true);
  assert.equal(planRestore(backup, backup, 'replace')!.changed, false);
});
test('local aliases resolve imported concepts, preserving exclusions, even on repeated merge', () => {
  const incoming: Library = {
    version: 2,
    books: local.books,
    entries: [{ ...record('fresh', 'a', '별명', '새 기록'), excludedLinks: [['별명', '새 기록']] }],
    clusters: [{ name: '관계', words: ['별명'] }],
  };
  const p = planRestore(local, incoming, 'merge')!;
  assert.equal(p.resolved, 1);
  assert.deepEqual(p.next.entries.at(-1)?.words, ['내 기록', '새 기록']);
  assert.deepEqual(p.next.entries.at(-1)?.excludedLinks, [['내 기록', '새 기록']]);
  assert.deepEqual(p.next.clusters?.at(-1)?.words, ['내 기록']);
  assert.deepEqual(validateLibrary(p.next), p.next);
  assert.equal(planRestore(p.next, incoming, 'merge')!.changed, false);
});
test('legacy backups upgrade before comparison and duplicate book names keep distinct IDs', () => {
  const v1: Library = {
    version: 1,
    books: [book('x', '내 독서')],
    entries: [{ id: 'x', bookId: 'x', createdAt: '2024-03-01T12:00:00Z', words: [' 개념 '], memo: '' }],
  };
  const p = planRestore(local, v1, 'merge')!;
  assert.equal(p.next.entries.at(-1)?.sessionId, 'x');
  assert.equal(p.next.entries.at(-1)?.words[0], '개념');
  assert.equal(p.next.books[1].id, 'x');
  assert.notEqual(p.next.books[1].name, '내 독서');
  assert.equal(planRestore(p.next, v1, 'merge')!.changed, false);
});
