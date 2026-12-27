import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseConcepts,
  formatConcepts,
  formatText,
  memoWithSource,
  parseText,
  setRecordPolarity,
  validateEntry,
  type TextEntry,
} from '@synotes/shared';

test('changing a sign never turns a keyword into a directive or a second sign', () => {
  for (const value of ['--주제, 다음', '-# 제목, 다음', '@neutral @source 예시, 다음']) {
    const signed = setRecordPolarity(value, 'positive');
    const result = parseText(signed).entries[0];
    assert.deepEqual(result.words, parseText(value).entries[0].words);
    assert.equal(result.polarity, 'positive');
    assert.equal(parseText(setRecordPolarity(signed, 'negative')).entries[0].polarity, 'negative');
  }
});

test('CRLF, optional memo, alternative separators and metadata resets', () => {
  const text =
    '\uFEFF# 기억\r\n@source https://example.org/a\r\n## 학습\r\n\r\n인출， 연습、학습 | 메모 | 둘\r\n##\r\n한 개념\r\n# 다음\r\n연습';
  const first = { title: '기억', source: 'https://example.org/a', polarity: 'positive' };
  assert.deepEqual(parseText(text), {
    entries: [
      { ...first, group: '학습', words: ['인출', '연습', '학습'], memo: '메모 | 둘', line: 5 },
      { ...first, words: ['한 개념'], memo: '', line: 7 },
      { title: '다음', words: ['연습'], memo: '', line: 9, polarity: 'positive' },
    ],
    errors: [],
  });
});

test('copy and reimport mixed sources and names without leaking context', () => {
  const source = 'https://example.org/test';
  const data: TextEntry[] = [
    {
      title: '책',
      group: '한 쌍',
      source,
      words: ['# 주제', 'a,b', '가、나', 'x|y', '문자\\'],
      memo: '한 줄\r\n둘째 줄 | a\\nb',
    },
    { title: '책', group: '한 쌍', words: ['@source', '나'], memo: '경로 C:\\news' },
    { title: '책', words: ['##', '독서'], memo: '' },
    { words: ['a', 'b'], memo: '셋' },
    { source, words: ['단어'], memo: '' },
    { words: ['한글'], memo: '마지막' },
  ];
  const { errors, entries } = parseText(formatText(data));
  assert.deepEqual(errors, []);
  assert.deepEqual(
    entries.map(({ line: _, ...entry }) => entry),
    data,
  );
});

test('editing concepts treats | as text and preserves empty fields for validation', () => {
  const names = ['# heading', 'one,two', '|', 'a\\b', '가，나'];
  assert.deepEqual(parseConcepts(formatConcepts(names)), names);
  assert.deepEqual(parseConcepts('a|b, ,  다'), ['a|b', '', '다']);
});

test('invalid lines carry original numbers and valid neighbors are retained', () => {
  const text = [
    '# ' + 'a'.repeat(51),
    '## ' + 'x'.repeat(51),
    '@source javascript:bad',
    '정상',
    'A,,B',
    '말, ' + '말'.normalize('NFD'),
    'a'.repeat(61),
    Array.from({ length: 31 }, (_, i) => i).join(','),
    'A | x\u0000',
    '끝',
  ].join('\n');
  const result = parseText(text);
  assert.deepEqual(
    result.errors.map((e) => e.line),
    [1, 2, 3, 5, 6, 7, 8, 9],
  );
  assert.deepEqual(
    result.entries.map((e) => e.line),
    [4, 10],
  );
  for (const source of ['https://a:b@test.org', 'file:///abc', 'http://', 'https://foo bar']) {
    assert.ok(validateEntry({ source, words: ['test'], memo: '' }));
  }
});

test('memo validation includes source line and uses UTF-16 lengths like the app', () => {
  const source = 'https://example.org';
  const suffix = '출처: ' + source;
  const memo = 'x'.repeat(1999 - suffix.length);
  const good = { words: ['가'.repeat(60)], source, memo };
  assert.equal(memoWithSource({ source, memo: '' }), suffix);
  assert.equal(memoWithSource(good).length, 2000);
  assert.equal(validateEntry(good), undefined);
  assert.ok(validateEntry({ ...good, memo: memo + 'x' }));
  assert.ok(validateEntry({ ...good, words: ['🐈'.repeat(31)] }));
  assert.equal(parseText(formatText([good])).errors.length, 0);
});
