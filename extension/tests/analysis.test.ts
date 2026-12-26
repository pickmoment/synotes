import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatText, parseText } from '@synotes/shared';
import { graphOf } from '@synotes/shared/graph';
import { analyze, sentences } from '@synotes/shared/analysis/analysis.ts';
import { parseWordList } from '@synotes/shared/analysis/words.ts';

test('excluded concepts use normalized whole words before the two-name minimum and batching', async () => {
  const excludedWords = parseWordList(' 기억, 간격 반복，간격반복\napi, API、기억');
  assert.deepEqual(excludedWords, ['기억', '간격 반복', 'api']);
  assert.throws(() => parseWordList('가'.repeat(61)), /60자/);
  const source = '장기기억, 기억, 복습. 간격 반복은 시간을 두고 복습한다. The API runs a model.';
  const rows = await analyze(source, { excludedWords });
  assert.deepEqual(
    rows.map((r) => r.words),
    [
      ['장기기억', '복습'],
      ['시간', '복습'],
    ],
  );
  assert.equal(rows[0].memo, '장기기억, 기억, 복습.');
  const words = Array.from({ length: 31 }, (_, i) => '항목' + (i + 1));
  const remaining = await analyze(words.join(', ') + '.', { excludedWords: ['항목1'] });
  assert.deepEqual(
    remaining.map((row) => row.words),
    [words.slice(1)],
  );
});

test('compound dictionary matches longest whole phrases before exclusions and retains original memo', async () => {
  const compoundWords = parseWordList('공공 기관, 기후 변화, 기후 변화 대응, machine learning', true);
  const source =
    '공공 기관은 지방 이전을 검토한다. 공공기관과 국회가 논의한다. 기후 변화 대응과 기술 발전. 기후, 변화 대응. 기후와 변화 대응. Machine learning uses a model.';
  const rows = await analyze(source, { compoundWords });
  assert.deepEqual(
    rows.map((r) => r.words),
    [
      ['공공 기관', '지방', '이전', '검토'],
      ['공공 기관', '국회', '논의'],
      ['기후 변화 대응', '기술', '발전'],
      ['기후', '변화', '대응'],
      ['기후', '변화', '대응'],
      ['machine learning', 'model'],
    ],
  );
  assert.equal(rows[1].memo, '공공기관과 국회가 논의한다.');
  assert.deepEqual(await analyze('공공 기관, 국회.', { compoundWords, excludedWords: ['공공기관'] }), []);
  assert.deepEqual(
    (await analyze('공공 기관, 국회.', { compoundWords, excludedWords: ['기관'] }))[0].words,
    ['공공 기관', '국회'],
  );
  assert.deepEqual((await analyze('공공 기관, 국회.', { compoundWords: [] }))[0].words, [
    '공공',
    '기관',
    '국회',
  ]);
  assert.throws(() => parseWordList('한', true), /두 글자/);
});

test('sentence boundaries survive decimal points, quotes and line breaks', () => {
  const list = sentences('과일은 3.5kg이다. 수박도 있다!\n\n“배는?” 사과도 있다.');
  assert.deepEqual(
    list.map((x) => x.excerpt),
    ['과일은 3.5kg이다.', '수박도 있다!', '“배는?”', '사과도 있다.'],
  );
  assert.deepEqual(
    list.map((x) => x.paragraph),
    [1, 1, 2, 2],
  );
});

test('only sentences with at least two distinct grounded nouns form records', async () => {
  const input = [
    '도서관에서 학생이 독서와 토론, 발표를 했다.',
    '독서는 기억력과 집중력을 높인다.',
    '휴식!',
  ];
  const notes = await analyze(input.join(' '));
  assert.deepEqual(
    notes.map((n) => n.words),
    [
      ['도서관', '학생', '독서', '토론', '발표'],
      ['독서', '기억력', '집중력'],
    ],
  );
  assert.deepEqual(
    notes.map((n) => n.memo),
    input.slice(0, 2),
  );
  assert.deepEqual(
    notes.map((n) => n.excerpt),
    input.slice(0, 2),
  );
  assert.deepEqual(
    notes.map((n) => n.sentence),
    [1, 2],
  );
  const graph = graphOf(notes);
  assert.equal(graph.nodes.find((n) => n.word === '독서')?.count, 2);
  assert.equal(graph.links.length, 13);
  assert.ok(!graph.nodes.some((n) => n.word === '휴식'));
  assert.ok(!formatText(notes).includes('휴식'));
});

test('local analysis never probes the Chrome AI APIs, including in mixed queues', async (t) => {
  let accessed = false;
  for (const key of ['LanguageModel', 'Translator', 'LanguageDetector']) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, {
      configurable: true,
      get() {
        accessed = true;
        throw new Error(key);
      },
    });
    t.after(() => {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  const input = '학생들은 도서관에서 인공지능의 역사와 기술 발전에 대해 토론했다.\nThe API runs a model.';
  const entries = await analyze(input);
  assert.deepEqual(
    entries.map((entry) => entry.words),
    [
      ['학생', '도서관', '인공지능', '역사', '기술', '발전', '토론'],
      ['API', 'model'],
    ],
  );
  assert.equal(accessed, false);
});

test('Korean nouns appear in sentence order without crossing boundaries', async () => {
  const input = [
    '도서관에서 학생들이 독서와 토론, 발표를 했다.',
    '교실에서 아이들이 좋은 책을 읽는다.',
    '책을 읽는 아이들은 책과 책을 비교한다.',
    '기억력을 높이는 새로운 방법을 찾는다.',
    '학생들은 학생과 학생을 만났다.',
  ];
  const entries = await analyze(input.join(' '));
  assert.deepEqual(
    entries.map((entry) => entry.words),
    [
      ['도서관', '학생', '독서', '토론', '발표'],
      ['교실', '아이', '책'],
      ['책', '아이', '비교'],
      ['기억력', '방법'],
    ],
  );
  assert.deepEqual(
    entries.map((entry) => entry.memo),
    input.slice(0, 4),
  );
});

test('keep one-syllable words, technical names and noun suffixes in source order', async () => {
  const entries = await analyze(
    '사과,배,포도. 서울대학교의 연구자들은 창의성과 생산성을 비교한다. OpenAI의 GPT-4와 API를 쓴다.',
  );
  assert.deepEqual(
    entries.map((entry) => entry.words),
    [
      ['사과', '배', '포도'],
      ['서울대학교', '연구자', '창의성', '생산성', '비교'],
      ['OpenAI', 'GPT-4', 'API'],
    ],
  );
});

test('particles, adjective stems, repeated nouns and spelling variants cannot create a pair', async () => {
  const vocabulary = new Map<string, string>();
  const input =
    '독서와 독서. 기계학습과 기계 학습. 간격 반복. 휴식. 비가 온다. 나는 스스로 열심히 걸었다. 기억은 중요하다. Student student.';
  assert.deepEqual(await analyze(input, { vocabulary }), []);
  assert.equal(vocabulary.size, 0);
});

test('compounds remain intact and a bare modifier is kept without borrowing from another sentence', async () => {
  const entries = await analyze(
    '데이터 분석은 중요하다. 학생은 데이터를 모았다. 데이터베이스 기술이 발전했다. 장기기억에는 간격 반복이 좋다. 간격 반복은 시간을 두고 복습한다.',
  );
  assert.deepEqual(
    entries.map((entry) => entry.words),
    [
      ['데이터', '분석'],
      ['학생', '데이터'],
      ['데이터베이스', '기술', '발전'],
      ['장기기억', '간격 반복'],
      ['간격 반복', '시간', '복습'],
    ],
  );
});

test('Korean labels and verbal nouns use the original wording without translation', async () => {
  const entries = await analyze(
    '학생의 기억력이 좋아졌다. 컴퓨터의 메모리가 부족하다. 주식의 가격이 하락했다.',
  );
  assert.deepEqual(
    entries.map((entry) => entry.words),
    [
      ['학생', '기억력'],
      ['컴퓨터', '메모리'],
      ['주식', '가격', '하락'],
    ],
  );
});

test('repeated sentences and paragraph numbers survive singleton removal', async () => {
  const notes = await analyze('수면과 휴식. 그렇다.\n수면과 휴식.');
  assert.deepEqual(
    notes.map((n) => [n.paragraph, n.sentence]),
    [
      [1, 1],
      [2, 3],
    ],
  );
  assert.equal(graphOf(notes).nodes[0].count, 2);
});

test('long sentences rejoin before counting distinct concepts', async () => {
  const source = '도서관 '.repeat(510) + '학생.';
  const entries = await analyze(source);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].memo, source);
  assert.deepEqual(entries[0].words, ['도서관', '학생']);
});

test('long unspaced lists retain both ends of the same sentence', async () => {
  const source = '사과,배,포도,'.repeat(260) + '딸기.';
  const entries = await analyze(source);
  assert.deepEqual(
    entries.map((n) => n.words),
    [['사과', '배', '포도', '딸기']],
  );
});

test('only the shared record limit splits the nouns of one sentence', async () => {
  const words = Array.from({ length: 31 }, (_, i) => '항목' + (i + 1));
  const source = words.join(', ') + '.';
  const entries = await analyze(source);
  assert.deepEqual(
    entries.map((e) => e.words.length),
    [29, 2],
  );
  assert.deepEqual(
    entries.flatMap((e) => e.words),
    words,
  );
  assert.ok(entries.every((e) => e.sentence === 1 && e.memo === source));
  assert.deepEqual(parseText(formatText(entries)).errors, []);
});

test('cancellation and empty input never produce partial records', async () => {
  const controller = new AbortController();
  await assert.rejects(
    analyze('독서와 토론. '.repeat(60), {
      signal: controller.signal,
      onProgress: () => controller.abort(),
    }),
    { name: 'AbortError' },
  );
  await assert.rejects(analyze('  '), /본문/);
});

test('more than eight non-Korean sentences are retained without Chrome or translation', async () => {
  const entries = await analyze('Le modèle et son fonctionnement. '.repeat(11));
  assert.equal(entries.length, 11);
  assert.deepEqual(entries[0].words, ['modèle', 'fonctionnement']);
});
