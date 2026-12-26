import assert from 'node:assert/strict';
import test from 'node:test';
import { analysis, findAnalyses, heading, reviewChanges } from '../src/history.ts';
import { makeRow } from '../src/records.ts';
import { makeSource } from '../src/source.ts';

test('a page or text request keeps its name when an extracted concept is edited or deleted', () => {
  const page = analysis(
    [first, second],
    'ai',
    makeSource('article', '읽는 방법', 'https://example.org/post?query=1'),
  );
  const request = analysis([first, second], 'ai', makeSource('외우는 방법\n두 번째 줄'));
  const changed = reviewChanges([page], [second])[0];
  assert.equal(heading(changed), '읽는 방법');
  assert.equal(changed.url, 'https://example.org/post');
  assert.equal(heading(request), '외우는 방법');
  assert.deepEqual(findAnalyses([page, request], '외우는'), [request]);
});

const first = { ...makeRow(), concepts: '복습, 간격 반복', memo: '시간을 두고 복습한다.' };
const second = {
  ...makeRow(),
  concepts: '독서, 인출',
  memo: '책에서 읽은 내용',
  group: '이해',
  source: 'https://example.com/article',
};
const item = { ...analysis([first, second], 'ai'), createdAt: 1 };
const manual = { ...analysis([{ ...makeRow(), title: 'My Note' }], 'manual'), createdAt: 2 };

test('history sorts newest first and searches all records in a source', () => {
  assert.equal(heading(item), first.concepts);
  assert.equal(heading(manual), 'My Note');
  const all = [item, manual];
  assert.deepEqual(findAnalyses(all, ''), [manual, item]);
  for (const q of ['시간', '독서'.normalize('NFD'), '책에서', '이해', 'EXAMPLE.com']) {
    assert.deepEqual(findAnalyses(all, q), [item]);
  }
  assert.deepEqual(findAnalyses(all, 'note'), [manual]);
  assert.deepEqual(findAnalyses(all, '없는 단어'), []);
});

test('editing and removing records preserve the batch, timestamp and other sources', () => {
  const [edited] = reviewChanges(
    [item, manual],
    [{ ...first, memo: '바꾼 내용', selected: false }, ...manual.rows],
  );
  assert.equal(edited.id, item.id);
  assert.notEqual(edited.revision, item.revision);
  assert.equal(edited.createdAt, item.createdAt);
  assert.equal(edited.rows.length, 1);
  assert.equal(edited.rows[0].memo, '바꾼 내용');
  assert.equal(edited.rows[0].selected, false);
  const removed = reviewChanges([item, manual], manual.rows);
  assert.deepEqual(
    removed.map((entry) => [entry.id, entry.rows]),
    [[item.id, []]],
  );
  assert.deepEqual(reviewChanges([item], item.rows), []);
});
