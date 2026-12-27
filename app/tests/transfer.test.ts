import test from 'node:test';
import assert from 'node:assert/strict';
import { validateLibrary, type Library } from '../src/data/library.ts';
import { combineWords, editEntry } from '../src/workspace/actions.ts';
import { appendText, exportText, libraryIndex, previewGraph, previewText } from '../src/transfer/text.ts';

const library: Library = {
  version: 2,
  books: [
    { id: 'base', name: '첫 노트', color: '#335577' },
    { id: 'next', name: '둘째', color: '#663366' },
  ],
  entries: [
    {
      id: 'first',
      bookId: 'base',
      createdAt: '2026-12-26T00:00:00Z',
      words: ['독서', '습관', '책상'],
      excludedLinks: [['책상', '독서']],
      memo: '기록',
    },
  ],
  aliases: [{ alias: '책 읽기', word: '독서' }],
};

test('resolve aliases before duplicate detection, distinguish memos and account for excluded links', () => {
  const index = libraryIndex(library);
  const { rows, errors } = previewText(
    '@neutral 습관, 책 읽기, 책상 | 기록\n독서, 습관, 책상 | 새 기록\n독서, 책상, 습관 | 새 기록\n운동, 독서, 책 읽기',
    index,
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(
    rows.map((r) => !!r.duplicate),
    [true, false, true, false],
  );
  assert.deepEqual(rows[3].aliases, ['책 읽기']);
  assert.deepEqual(rows[3].words, ['운동', '독서']);
  const { graph, oldWords, oldLinks } = previewGraph(rows, index);
  assert.deepEqual([graph.nodes.length, oldWords, graph.links.length, oldLinks], [4, 3, 4, 2]);
});

test('import sessions, titles, groups, multiline memos, and URL survive v2 validation and text export', () => {
  const index = libraryIndex(library);
  const input =
    '# 기억 훈련\n@source https://example.com/study?a=1#result\n## 아침\n회상, 연습 | 첫 줄\\n둘째 줄\n## 저녁\n회상, 복습\n# 쉬는 날\n휴식, 걷기';
  const { rows, errors } = previewText(input, index);
  assert.deepEqual(errors, []);
  const next = validateLibrary(appendText(library, rows, ''));
  assert.equal(next.entries.length, 4);
  assert.equal(library.entries.length, 1);
  const [a, b, c] = next.entries;
  assert.equal(a.sessionName, '기억 훈련');
  assert.equal(a.sessionId, b.sessionId);
  assert.notEqual(b.sessionId, c.sessionId);
  assert.equal(a.group, '아침');
  assert.equal(b.group, '저녁');
  assert.equal(c.group, undefined);
  assert.equal(c.bookId, 'base');
  assert.equal(c.inbox, true);
  assert.equal(a.memo, '첫 줄\n둘째 줄\n출처: https://example.com/study?a=1#result');
  assert.equal(b.memo, '출처: https://example.com/study?a=1#result');
  assert.equal(exportText([a, b, c]), input.replace('\n# 쉬는 날', '\n\n# 쉬는 날'));
  const added = validateLibrary(appendText(library, [rows[0]], 'next')).entries[0];
  assert.equal(added.bookId, 'next');
  assert.equal(added.inbox, false);
});

test('invalid rows point to original line numbers without changing the library', () => {
  const { rows, errors } = previewText(
    '# 문서\n정상\n\n, 잘못된 형식\n같은, 같은\n@source file:///readme',
    libraryIndex(library),
  );
  assert.deepEqual(
    errors.map((e) => e.line),
    [4, 5, 6],
  );
  assert.equal(rows.length, 1);
  assert.equal(library.entries.length, 1);
});

test('one-record unlink directives survive alias resolution, preview and re-export', () => {
  const input = '@unlink 1-2 1-3\n책상, 책 읽기, 독서, 습관 | 읽기\n독서, 습관';
  const index = libraryIndex(library);
  const { rows, errors } = previewText(input, index);
  assert.deepEqual(errors, []);
  assert.equal(previewGraph(rows, index).graph.links.length, 2);
  const imported = validateLibrary(appendText(library, rows, 'next')).entries.slice(0, 2);
  assert.equal(imported[0].excludedLinks?.length, 1);
  assert.equal(imported[1].excludedLinks, undefined);
  assert.equal(exportText(imported), '@unlink 1-2\n책상, 독서, 습관 | 읽기\n독서, 습관');
  for (const bad of ['@unlink 2-3', '@unlink 1-2 2-1', '@unlink 1-1', '@unlink x', '@unlink']) {
    assert.ok(previewText(bad + '\n가, 나', index).errors.length);
  }
  assert.ok(previewText('@unlink 1-2', index).errors.length);
});

test('escaped commas remain part of a single concept in edits and pinned words', () => {
  const text = 'A\\, B, C\\|D';
  const { rows } = previewText(text, libraryIndex(library));
  const [added] = appendText(library, rows, '').entries;
  assert.deepEqual(added.words, ['A, B', 'C|D']);
  assert.deepEqual(combineWords(added.words, 'E'), ['A, B', 'C|D', 'E']);
  assert.deepEqual(editEntry([added], added.id, text, '메모')[0].words, added.words);
  assert.equal(exportText([added]), text);
});

test('signed records keep the keyword, opposing signs and neutral history through import and backup', () => {
  const index = libraryIndex(library);
  const text =
    '독서, 습관, 책상\n-독서, 습관, 책상\n습관, 독서, 책상\n@neutral 독서, 습관, 책상\n\\-독서, 책상';
  const { rows, errors } = previewText(text + '\n-책 읽기, 책상, 습관', index);
  assert.deepEqual(errors, []);
  assert.deepEqual(
    rows.map((r) => !!r.duplicate),
    [false, false, false, false, false, true],
  );
  const next = validateLibrary(appendText(library, rows.slice(0, 5), 'base'));
  assert.equal(exportText(next.entries.slice(0, 5)), text);
  assert.deepEqual(next.entries[1].words, ['독서', '습관', '책상']);
  assert.equal(next.entries[4].words[0], '-독서');
  assert.throws(() => validateLibrary({ ...next, entries: [{ ...next.entries[0], polarity: 'bad' }] }));
});
