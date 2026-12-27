import test from 'node:test';
import assert from 'node:assert/strict';
import { parseText } from '@synotes/shared';
import { graphOf } from '@synotes/shared/graph';
import { analysis, type Analysis } from '../src/history.ts';
import { makeRow, preview, toEntry } from '../src/records.ts';
import { planMapEdit, restoreMap, undoMapEdit } from '../src/mapEdits.ts';
import { applySelection, planSelection, restoreSelection } from '../src/selection.ts';

const row = (...words: string[]) => makeRow(undefined, { words, memo: '원문', sentence: 1 });
const scope = (...items: Analysis[]) => ({
  items,
  entries: items.flatMap((item) =>
    item.rows.map((r) => ({
      ...toEntry(r),
      id: r.id,
      bookId: item.id,
      createdAt: new Date(item.createdAt).toISOString(),
    })),
  ),
});

test('node deletion protects filtered and unchecked rows and preserves original sources', () => {
  const a = analysis(
    [row('가', '나', '다'), row('가', '다'), { ...row('가', '라'), selected: false }],
    'local',
  );
  const b = analysis([row('나', '라')], 'local');
  const view = scope(a, b);
  view.entries = view.entries.filter((e) => e.id !== a.rows[2].id);
  const patch = planMapEdit(view, { kind: 'delete', words: ['가', '라'], whole: false });
  assert.deepEqual([patch.affected, patch.excluded], [3, 2]);
  const [first, second, untouched] = patch.after[0].rows;
  assert.equal(first.concepts, '나, 다');
  assert.equal(second.excluded, true);
  assert.equal(untouched, a.rows[2]);
  assert.equal(preview(patch.after.flatMap((item) => item.rows)).text, '@neutral 나, 다 | 원문');
  assert.equal(restoreMap(structuredClone(second)).concepts, '가, 다');
  assert.equal(restoreMap(second).selected, true);
  assert.equal(a.rows[0].concepts, '가, 나, 다');
  const whole = planMapEdit(view, { kind: 'delete', words: ['가'], whole: true });
  assert.equal(whole.excluded, 2);
  assert.equal(whole.after.length, 1);
  assert.equal(whole.after[0].rows[0].memo, '원문');
});

test('unlink, rename, merge and AI selection keep only valid exclusions through copy', () => {
  const book = analysis([row('가', '나', '다'), row('가', '나')], 'local');
  const cut = planMapEdit(scope(book), { kind: 'unlink', words: ['가', '나'] });
  assert.equal(cut.affected, 2);
  const rename = planMapEdit(scope(...cut.after), { kind: 'rename', words: ['나'], target: '라' });
  const rows = rename.after[0].rows;
  const copied = parseText(preview(rows).text);
  assert.deepEqual(copied.errors, []);
  assert.equal(graphOf(copied.entries).links.length, 2);
  assert.deepEqual(copied.entries[0].excludedLinks, [['가', '라']]);
  const merge = planMapEdit(scope(...rename.after), { kind: 'merge', words: ['가', '다'], target: '가' });
  assert.equal(merge.after[0].rows[0].excludedLinks, undefined);
  assert.equal(merge.after[0].rows[0].concepts, '가, 라');
  const ai = planSelection(rows, [
    { id: rows[0].id, core: [], bridge: [], edits: [{ word: '라', into: '마', checked: true }] },
  ]);
  const changed = applySelection(rows, ai)[0];
  assert.deepEqual(toEntry(changed).excludedLinks, [['가', '마']]);
  assert.deepEqual(toEntry(restoreSelection(changed)).excludedLinks, [['가', '라']]);
  assert.equal(restoreMap(changed).concepts, '가, 나, 다');
});

test('link targets only one source, undo rebases revisions and refuses stale tabs', () => {
  const a = analysis([row('가', '나')], 'local');
  const b = analysis([row('다', '라')], 'local');
  const first = planMapEdit(scope(a, b), { kind: 'link', words: ['나', '다'], destination: b.id });
  assert.equal(first.after.length, 1);
  assert.equal(first.after[0].id, b.id);
  const added = first.after[0].rows[1];
  assert.equal(added.concepts, '나, 다');
  assert.equal(added.source, undefined);
  const second = planMapEdit(scope(...first.after), {
    kind: 'edit',
    id: added.id,
    concepts: '다, 나',
    memo: '직접 연결',
  });
  const undo = undoMapEdit([first, second], second.after);
  assert.notEqual(undo.after[0].revision, first.after[0].revision);
  assert.deepEqual(undoMapEdit(undo.previous, undo.after).after[0].rows, b.rows);
  assert.throws(() => undoMapEdit([first], second.after), /다른 창/);
  assert.throws(() => planMapEdit(scope(a), { kind: 'rename', words: ['가'], target: '나' }), /이미/);
  assert.throws(
    () => planMapEdit(scope(a), { kind: 'edit', id: a.rows[0].id, concepts: '가, 가', memo: '' }),
    /두 번/,
  );
});
