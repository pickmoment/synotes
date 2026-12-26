import test from 'node:test';
import assert from 'node:assert/strict';
import { memoWithSource, parseText } from '@synotes/shared';
import { graphOf } from '@synotes/shared/graph';
import { makeSource } from '../src/source.ts';
import { makeRow, preview } from '../src/records.ts';

test('web captures avoid leaking URL credentials, query and fragment and limit document headings', () => {
  const source = makeSource(
    '  내용  ',
    'a'.repeat(49) + '🙌',
    'https://ab:cd@example.com/post?secret=1#hash',
  );
  assert.equal(source.title, 'a'.repeat(49));
  assert.equal(source.source, 'https://example.com/post');
  assert.equal(source.text, '내용');
  assert.equal(makeSource('x', 'a\nb', 'file:///C:/example.html').source, undefined);
});

test('clipboard rows round-trip selected edits across sources without raw excerpts', () => {
  const item = makeSource('원문', ' 제목\n 줄 ', 'https://example.com');
  const row = makeRow(item, {
    words: ['#제목', '단어, 단어', 'a|b'],
    memo: '메모',
    group: '묶음',
    excerpt: '원문',
  });
  row.memo = '메모\n한 줄 추가';
  const unselected = { ...makeRow(), selected: false };
  const manual = { ...makeRow(), concepts: '기억, 회상' };
  const result = preview([row, unselected, manual]);
  assert.equal(result.count, 2);
  assert.equal(result.errors.size, 0);
  assert.ok(!result.text.includes('원문'));
  const { entries, errors } = parseText(result.text);
  assert.deepEqual(errors, []);
  assert.equal(entries.length, 2);
  assert.deepEqual(entries[0].words, ['#제목', '단어, 단어', 'a|b']);
  assert.equal(entries[0].title, '제목 줄');
  assert.equal(entries[0].memo, row.memo);
  assert.equal(entries[0].source, item.source);
  assert.equal(entries[0].group, '묶음');
  assert.deepEqual(entries[1].words, ['기억', '회상']);
  assert.equal(entries[1].source, undefined);
  assert.equal(entries[1].group, undefined);
  assert.equal(entries[1].title, undefined);
});

test('long sentences keep their original excerpt and leave room for the source in the memo', () => {
  const excerpt = '내용 '.repeat(800) + '끝.';
  const item = makeSource(excerpt, '글', 'https://example.com/post');
  const row = makeRow(item, { words: ['내용'], sentence: 1, memo: excerpt, excerpt });
  assert.equal(row.excerpt, excerpt);
  assert.equal(row.sentence, 1);
  assert.ok(row.memo.endsWith('…'));
  assert.equal(memoWithSource(row).length, 2000);
  const result = preview([row]);
  assert.equal(result.errors.size, 0);
  assert.equal(parseText(result.text).entries[0].memo, row.memo);
});

test('invalid selected entries block clipboard output without dropping records silently', () => {
  const valid = { ...makeRow(), concepts: '기억' };
  for (const invalid of [
    makeRow(),
    { ...makeRow(), concepts: '기억, 기억' },
    { ...makeRow(), concepts: '기억', source: 'https://example.org', memo: 'x'.repeat(1990) },
  ]) {
    const result = preview([valid, invalid]);
    assert.equal(result.text, '');
    assert.equal(result.errors.size, 1);
    assert.ok(result.errors.get(invalid.id));
  }
});

test('map shows the same normalized concepts as copy and omits unchecked and invalid records', () => {
  const rows = ['기억, 복습, 학습', '복습, 기억', '독서', '숨김, 학습', ''].map((concepts) => ({
    ...makeRow(),
    concepts,
  }));
  rows[3].selected = false;
  const { records, errors } = preview(rows);
  assert.equal(errors.size, 1);
  const graph = graphOf(records);
  assert.equal(graph.nodes.length, 4);
  assert.equal(graph.nodes.find((n) => n.word === '기억')?.count, 2);
  assert.equal(graph.links.length, 3);
  assert.equal(graph.links.find((l) => l.source === '기억' && l.target === '복습')?.weight, 2);
  rows[4].selected = false;
  assert.deepEqual(graph, graphOf(parseText(preview(rows).text).entries));
  rows[0].concepts = '학습';
  assert.equal(graphOf(preview(rows).records).links.length, 1);
});
