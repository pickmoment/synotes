import test from 'node:test';
import assert from 'node:assert/strict';
import type { Entry } from '../src/data/library.ts';
import { applyBatch, filterRecords } from '../src/organize/organization.ts';
import { assignSession, hydrateSessions } from '../src/organize/sessions.ts';

function entry(id: string, time: string, fields: Partial<Entry> = {}): Entry {
  return { id, createdAt: time, bookId: 'notebook', words: [id], memo: '', ...fields };
}

const first = entry('a', '2026-12-26T00:00:00Z', { inbox: true });
const second = entry('b', '2026-12-26T00:29:00Z', { bookId: 'other' });
const third = entry('c', '2026-12-26T00:59:00Z', { inbox: true });

test('sessions use consecutive time gaps across notebooks and keep the original entry order', () => {
  const fourth = entry('d', '2026-12-26T01:28:00Z');
  const fifth = entry('e', '2026-12-26T01:57:00Z');
  const derived = hydrateSessions([fifth, second, first, fourth, third]);
  assert.deepEqual(
    derived.map((e) => [e.id, e.sessionId]),
    [
      ['e', 'c'],
      ['b', 'a'],
      ['a', 'a'],
      ['d', 'c'],
      ['c', 'c'],
    ],
  );
  assert.equal(first.sessionId, undefined);
  assert.deepEqual(hydrateSessions(derived), derived);
});

test('hydration preserves explicit IDs and names while filling missing fields', () => {
  const named = { ...second, sessionId: 'stable', sessionName: '아침 생각' };
  const distinct = entry('other', '2026-12-26T00:28:00Z', {
    sessionId: 'distinct',
    sessionName: '별도 세션',
  });
  assert.deepEqual(hydrateSessions([named, first]), [
    named,
    { ...first, sessionId: 'stable', sessionName: '아침 생각' },
  ]);
  assert.deepEqual(hydrateSessions([named, distinct]), [named, distinct]);
});

test('entries with matching timestamps derive the same ID across backup orderings', () => {
  const entries = [entry('a', first.createdAt), entry('Z', first.createdAt)];
  assert.deepEqual(
    hydrateSessions(entries).map((e) => e.sessionId),
    ['Z', 'Z'],
  );
  assert.deepEqual(
    hydrateSessions(entries.reverse()).map((e) => e.sessionId),
    ['Z', 'Z'],
  );
});

test('a new record within a named session inherits its stable ID and name', () => {
  const named = { ...first, sessionId: 'stable', sessionName: '아침 생각' };
  assert.deepEqual(assignSession([named], second), {
    ...second,
    sessionId: 'stable',
    sessionName: '아침 생각',
  });
  assert.deepEqual(assignSession([named, second], third), { ...third, sessionId: 'c' });
  assert.deepEqual(assignSession([second], first), { ...first, sessionId: 'b' });
});

test('batch actions preserve record content and update only the selected records', () => {
  const entries = [first, second, third];
  const ids = new Set(['a', 'c']);
  const moved = applyBatch(entries, ids, { kind: 'move', bookId: 'other' });
  assert.deepEqual(moved, [
    { ...first, inbox: false, bookId: 'other' },
    second,
    { ...third, inbox: false, bookId: 'other' },
  ]);
  const grouped = applyBatch(moved, ids, { kind: 'group', name: ' 읽을거리 ' });
  assert.deepEqual(
    grouped.map((e) => e.group),
    ['읽을거리', undefined, '읽을거리'],
  );
  assert.deepEqual(applyBatch(grouped, ids, { kind: 'group', name: '' }), moved);
  assert.deepEqual(applyBatch(entries, ids, { kind: 'organize' }), [
    { ...first, inbox: false },
    second,
    { ...third, inbox: false },
  ]);
  assert.equal(entries[0].inbox, true);
});

test('batch deletion removes only the selected IDs across notebooks and inbox', () => {
  const entries = [first, second, third];
  const action = { kind: 'delete' } as const;
  assert.deepEqual(applyBatch(entries, new Set(['b', 'a']), action), [third]);
  assert.deepEqual(applyBatch(entries, new Set(), action), [first, second, third]);
  assert.deepEqual(applyBatch(entries, new Set(['c', 'a', 'b']), action), []);
  assert.deepEqual(entries, [first, second, third]);
});

test('session rename reaches every notebook and can be cleared', () => {
  const entries = hydrateSessions([first, second, third]);
  const named = applyBatch(entries, new Set(), { kind: 'session', id: 'a', name: '오전' });
  assert.deepEqual(
    named.map((e) => e.sessionName),
    ['오전', '오전', undefined],
  );
  assert.deepEqual(applyBatch(named, new Set(), { kind: 'session', id: 'a', name: ' ' }), entries);
});

test('periods and group filters work together and records appear newest first', () => {
  const now = new Date(2026, 11, 26, 12);
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString();
  const entries = hydrateSessions([
    entry('yesterday', at(25, 10), { group: 'ideas' }),
    entry('old', at(19, 10)),
    entry('today', at(26, 10), { group: 'ideas' }),
    entry('latest', at(26, 11)),
    entry('edge', at(20, 0)),
  ]);
  const ids = (result: Entry[]) => result.map((e) => e.id);
  assert.deepEqual(ids(filterRecords(entries, 'today', '', now)), ['latest', 'today']);
  assert.deepEqual(ids(filterRecords(entries, 'week', '', now)), ['latest', 'today', 'yesterday', 'edge']);
  assert.deepEqual(ids(filterRecords(entries, 'latest', '', now)), ['latest']);
  assert.deepEqual(ids(filterRecords(entries, 'all', 'ideas', now)), ['today', 'yesterday']);
});
