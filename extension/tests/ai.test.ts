import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { checkAvailability } from '@synotes/shared/analysis/ai/chrome.ts';
import { harmonize } from '@synotes/shared/analysis/words.ts';
import { applySelection, planSelection, restoreSelection } from '../src/selection.ts';
import { makeRow, preview } from '../src/records.ts';
import { suggestConcepts } from '@synotes/shared/analysis/ai/concepts.ts';

type Props = {
  expectedInputs: { languages: string[] }[];
  expectedOutputs: { languages: string[] }[];
  sourceLanguage: string;
  monitor: (target: {
    addEventListener: (name: string, callback: (event: { loaded: number }) => void) => void;
  }) => void;
};
type Prompt = (
  input: string,
  options: { signal?: AbortSignal; responseConstraint: object },
) => Promise<string>;
const note = { id: 'a', words: ['API', 'model'], memo: 'The API runs a model.', group: 'AI' };
const mocks = globalThis as { LanguageModel?: unknown; Translator?: unknown; LanguageDetector?: unknown };

const response = (r1: unknown) => JSON.stringify({ r1 });

test('constrained fields belong to the record, even when responses are reordered', async () => {
  const notes = [
    { id: 'a', words: ['memory', 'method', 'review', 'student'], memo: 'a' },
    { id: 'b', words: ['review', 'recall'], memo: 'b' },
  ];
  const calls = model(async (prompt, { responseConstraint }) => {
    const { topics, records } = JSON.parse(prompt.split('\n').at(-1)!);
    assert.deepEqual(topics[2], ['w3', 'review', 2, 4]);
    assert.deepEqual(records[1].words, ['w3', 'w5']);
    const schema = JSON.parse(JSON.stringify(responseConstraint));
    assert.deepEqual(schema.required, ['r1', 'r2']);
    assert.deepEqual(schema.properties.r2.required, ['w3', 'w5']);
    assert.equal(schema.properties.r2.additionalProperties, false);
    assert.ok(!schema.properties.r2.properties.w3.enum.includes('merge:w3'));
    return JSON.stringify({
      r2: { w5: 'core', w3: 'bridge' },
      r1: { w2: 'exclude', w3: 'bridge', w1: 'core', w4: 'support' },
    });
  });
  assert.deepEqual(await suggestConcepts(notes), {
    skipped: [],
    proposals: [
      { id: 'a', core: ['memory'], bridge: ['review'], edits: [{ word: 'method', checked: true }] },
    ],
  });
  assert.equal(calls.cloned, 1);
});

test('unrecognized fields and conflicting targets are retried without accepting invented concepts', async () => {
  for (const bad of [
    { w1: 'exclude', w3: 'core' },
    { w1: 'exclude' },
    { w1: 'core', w2: 'exclude', w3: 'exclude' },
    { w1: 'AI concept', w2: 'exclude' },
    { w1: 'merge:w99', w2: 'exclude' },
    { w1: 'merge:w1', w2: 'core' },
    { w1: 'merge:w2', w2: 'exclude' },
    { w1: 'merge:w2', w2: 'merge:w1' },
  ]) {
    const calls = model(async () => response(bad));
    assert.deepEqual(await suggestConcepts([note]), { proposals: [], skipped: ['a'] });
    assert.equal(calls.cloned, 2);
    assert.equal(calls.closed, 3);
  }
});

test('retry only an invalid row using a smaller action set and preserve good rows', async () => {
  const notes = [note, { ...note, id: 'b', words: ['new', 'term'], memo: 'second' }, { ...note, id: 'c' }];
  let requests = 0;
  const calls = model(async (prompt, { responseConstraint }) => {
    const { records, topics } = JSON.parse(prompt.split('\n').at(-1)!);
    if (++requests === 1)
      return JSON.stringify({
        r1: { w1: 'core', w2: 'exclude' },
        r2: { w1: 'exclude', w2: 'core' },
        r3: { w1: 'support', w2: 'support' },
      });
    assert.deepEqual(records, [{ key: 'r1', words: ['w1', 'w2'], sentence: 'second' }]);
    assert.equal(topics.length, 2);
    assert.doesNotMatch(JSON.stringify(responseConstraint), /merge:/);
    return response({ w1: 'exclude', w2: 'support' });
  });
  const { proposals, skipped } = await suggestConcepts(notes);
  assert.deepEqual(skipped, []);
  assert.deepEqual(
    proposals.map((p) => [p.id, p.edits[0].word]),
    [
      ['a', 'model'],
      ['b', 'new'],
    ],
  );
  assert.equal(calls.cloned, 2);
});

test('permanent failures do not discard valid proposals or stop later batches', async () => {
  const notes = Array.from({ length: 6 }, (_, i) => ({ ...note, id: String(i), memo: String(i) }));
  model(async (prompt) => {
    const { records } = JSON.parse(prompt.split('\n').at(-1)!);
    return JSON.stringify(
      Object.fromEntries(
        records.map(({ key, sentence }: { key: string; sentence: string }) => [
          key,
          sentence === '2' ? {} : { w1: 'core', w2: 'exclude' },
        ]),
      ),
    );
  });
  const { proposals, skipped } = await suggestConcepts(notes);
  assert.deepEqual(skipped, ['2']);
  assert.deepEqual(
    proposals.map((p) => p.id),
    ['0', '1', '3', '4', '5'],
  );
});

test('merges are opt-in and use only original labels, including across batches', async () => {
  const notes = Array.from({ length: 6 }, (_, i) => ({
    id: String(i),
    memo: String(i),
    words:
      i === 0
        ? ['artificial intelligence', 'research']
        : i === 5
          ? ['AI', 'model']
          : Array.from({ length: 10 }, (_, j) => 'term' + i + 'x' + j),
  }));
  model(async (prompt) => {
    const { records, topics } = JSON.parse(prompt.split('\n').at(-1)!);
    const answers: Record<string, Record<string, string>> = {};
    for (const record of records) {
      answers[record.key] = Object.fromEntries(record.words.map((key: string) => [key, 'support']));
      if (record.sentence === '5') {
        const target = topics.find(([, label]: string[]) => label === 'artificial intelligence');
        assert.ok(target);
        answers[record.key][record.words[0]] = 'merge:' + target[0];
      }
    }
    return JSON.stringify(answers);
  });
  const { proposals: changes } = await suggestConcepts(notes);
  assert.deepEqual(changes[0].edits, [{ word: 'AI', into: 'artificial intelligence', checked: false }]);
  const rows = [{ ...makeRow(), id: '5', concepts: 'AI, model' }];
  assert.equal(planSelection(rows, changes).size, 0);
  changes[0].edits[0].checked = true;
  assert.equal(
    applySelection(rows, planSelection(rows, changes))[0].concepts,
    'artificial intelligence, model',
  );
});

test('selection excludes short records, protects unchecked rows, and preserves extraction and metadata', () => {
  const row = makeRow(undefined, {
    words: ['기억', '복습', '간격'],
    memo: '원문',
    sentence: 1,
    excerpt: '원문',
    source: 'https://example.org/',
  });
  row.concepts = '기억, 복습, 방법';
  const unchecked = { ...row, id: 'unselected', selected: false };
  const rows = [row, unchecked];
  const edits = [
    { word: '방법', checked: true },
    { word: '복습', into: '기억', checked: true },
  ];
  const plan = planSelection(
    rows,
    rows.map(({ id }) => ({ id, core: [], bridge: [], edits })),
  );
  const next = applySelection(rows, plan);
  assert.equal(next[1], unchecked);
  assert.equal(next[0].concepts, '기억');
  assert.ok(next[0].excluded);
  assert.equal(preview(next).text, '');
  assert.equal(preview([{ ...next[0], selected: true }]).records.length, 0);
  const persisted = JSON.parse(JSON.stringify(next[0]));
  assert.equal(restoreSelection(persisted).concepts, row.concepts);
  assert.equal(restoreSelection(persisted, true).concepts, '기억, 복습, 간격');
  assert.equal(restoreSelection(persisted).selected, true);
  assert.equal(restoreSelection(persisted).memo, row.memo);
  assert.equal(restoreSelection(persisted).source, row.source);
});

test('compound spellings stay consistent', () => {
  const vocabulary = new Map<string, string>();
  assert.deepEqual(harmonize(['기계 학습', '모델'], vocabulary), ['기계 학습', '모델']);
  assert.deepEqual(harmonize(['기계학습', '학습', '데이터'], vocabulary), ['기계 학습', '학습', '데이터']);
  assert.deepEqual(harmonize(['인공지능', '인공 지능'], vocabulary), ['인공지능']);
});

test('identical translations preserve distinct original IDs', async () => {
  mocks.Translator = {
    availability: async () => 'available',
    create: async () => ({ translate: async () => 'memory', destroy() {} }),
  };
  model(async () => response({ w1: 'core', w2: 'exclude' }));
  const results = await suggestConcepts([
    { id: 'ko', words: ['기억력', '메모리'], memo: '메모리와 기억력' },
  ]);
  assert.deepEqual(results.proposals[0].edits, [{ word: '메모리', checked: true }]);
});

afterEach(() => {
  delete mocks.LanguageModel;
  delete mocks.Translator;
  delete mocks.LanguageDetector;
});

function model(prompt: Prompt, supported = ['en']) {
  const calls = { created: 0, cloned: 0, closed: 0, languages: [] as string[][] };
  function recordLanguages({ expectedInputs, expectedOutputs }: Props) {
    calls.languages.push([...expectedInputs, ...expectedOutputs].flatMap((item) => item.languages));
  }
  function destroy() {
    calls.closed++;
  }
  mocks.LanguageModel = {
    async availability(options: Props) {
      recordLanguages(options);
      return supported.includes(options.expectedOutputs[0].languages[0]) ? 'available' : 'unavailable';
    },
    async create(options: Props) {
      recordLanguages(options);
      const { monitor } = options;
      calls.created++;
      monitor({
        addEventListener(name, cb) {
          assert.equal(name, 'downloadprogress');
          cb({ loaded: 0.5 });
        },
      });
      return {
        async clone() {
          calls.cloned++;
          return { prompt, destroy };
        },
        destroy,
      };
    },
  };
  return calls;
}

test('unsupported language requires a local translation route, never a remote fallback', async () => {
  assert.equal(await checkAvailability('hello'), 'unavailable');
  const calls = model(async () => 'unused');
  assert.equal(await checkAvailability('안녕'), 'unavailable');
  await assert.rejects(suggestConcepts([{ id: 'x', words: ['안녕'], memo: '안녕' }]), /로컬 AI/);
  assert.equal(calls.created, 0);
  assert.deepEqual(calls.languages, []);
});

test('optional selection only configures the English model for Korean labels', async () => {
  const source = 'API가 모델을 실행한다.';
  const translated = new Map([
    [source, note.memo],
    ['모델', 'model'],
    ['model', '모델'],
  ]);
  mocks.Translator = {
    availability: async () => 'downloadable',
    create: async () => ({ translate: async (s: string) => translated.get(s) ?? s, destroy() {} }),
  };
  const calls = model(async (prompt, { responseConstraint }) => {
    assert.match(prompt, /The API runs a model/);
    assert.doesNotMatch(prompt, /[가-힣]/);
    assert.ok('properties' in responseConstraint);
    return response({ w1: 'exclude', w2: 'core' });
  });
  assert.equal(await checkAvailability(source), 'downloadable');
  assert.equal(calls.created, 0);
  const progress: string[] = [];
  const labels = await suggestConcepts([{ id: 'x', words: ['모델', 'API'], memo: source }], {
    onProgress: (s) => progress.push(s),
  });
  assert.deepEqual(labels.proposals[0].edits, [{ word: '모델', checked: true }]);
  assert.ok(progress.some((s) => s.includes('50%')));
  assert.deepEqual(calls.languages, [
    ['en', 'en'],
    ['en', 'en'],
    ['en', 'en'],
  ]);
  assert.equal(calls.closed, 2);
});

test('aborting a prompt releases sessions and stops remaining chunks', async () => {
  const controller = new AbortController();
  const calls = model(async (_, { signal }) => {
    controller.abort();
    signal?.throwIfAborted();
    return '{}';
  });
  await assert.rejects(suggestConcepts(Array(8).fill(note), { signal: controller.signal }), {
    name: 'AbortError',
  });
  assert.equal(calls.cloned, 1);
  assert.equal(calls.closed, 2);
});

test('failed translator activation closes successfully created instances', async () => {
  const calls = model(async () => 'unused');
  let closed = 0;
  mocks.Translator = {
    async availability() {
      return 'downloadable';
    },
    async create({ sourceLanguage }: Props) {
      if (sourceLanguage === 'ko') throw new DOMException('Click first', 'NotAllowedError');
      return {
        destroy() {
          closed++;
        },
      };
    },
  };
  await assert.rejects(suggestConcepts([{ id: 'x', words: ['한국어'], memo: '한국어' }]), /버튼을 다시/);
  assert.equal(calls.closed, 1);
  assert.equal(closed, 0);
});

test('invalid JSON or missing records never change the originals and release all sessions', async () => {
  for (const raw of ['not JSON', '{}']) {
    const calls = model(async () => raw);
    assert.deepEqual(await suggestConcepts([note]), { proposals: [], skipped: ['a'] });
    assert.equal(calls.closed, 3);
  }
});

test('detected languages outside the Prompt API list use local translation for label selection', async () => {
  mocks.LanguageDetector = {
    availability: async () => 'available',
    create: async () => ({
      detect: async () => [{ detectedLanguage: 'it', confidence: 0.99 }],
      destroy() {},
    }),
  };
  const pairs: string[] = [];
  mocks.Translator = {
    availability: async () => 'available',
    create: async ({
      sourceLanguage,
      targetLanguage,
    }: {
      sourceLanguage: string;
      targetLanguage: string;
    }) => {
      pairs.push(sourceLanguage + '-' + targetLanguage);
      return { translate: async (s: string) => (s === 'memory' ? 'memoria' : 'memory'), destroy() {} };
    },
  };
  const calls = model(async (prompt) => {
    assert.match(prompt, /memory/);
    return response({ w1: 'support' });
  });
  const words = await suggestConcepts([{ id: 'x', words: ['la memoria'], memo: 'La memoria.' }]);
  assert.deepEqual(words, { proposals: [], skipped: [] });
  assert.deepEqual(pairs, ['it-en']);
  assert.deepEqual(calls.languages, [
    ['en', 'en'],
    ['en', 'en'],
  ]);
});

test('retry a malformed or oversized batch without leaking sessions or partial changes', async () => {
  for (const reason of ['malformed', 'quota']) {
    const calls = model(async (prompt) => {
      const { records } = JSON.parse(prompt.split('\n').at(-1)!);
      if (records.length > 1) {
        if (reason === 'quota') throw new DOMException('limit', 'QuotaExceededError');
        return JSON.stringify({});
      }
      return response({ w1: 'core', w2: 'exclude' });
    });
    const { proposals: changes } = await suggestConcepts([note, { ...note, id: 'b' }]);
    assert.deepEqual(
      changes.map((c) => c.edits.map((e) => e.word)),
      [['model'], ['model']],
    );
    assert.equal(calls.cloned, 3);
    assert.equal(calls.closed, 4);
  }
});

test('zero surviving words stay archived, and repeated applications keep the first restore point', () => {
  const row = { ...makeRow(), concepts: 'AI, study, method' };
  const once = applySelection([row], new Map([[row.id, { concepts: 'AI, study', excluded: false }]]))[0];
  const plan = planSelection(
    [once],
    [
      {
        id: row.id,
        core: [],
        bridge: [],
        edits: [
          { word: 'AI', checked: true },
          { word: 'study', checked: true },
        ],
      },
    ],
  );
  const twice = applySelection([once], plan)[0];
  assert.equal(twice.concepts, '');
  assert.equal(preview([twice]).count, 0);
  assert.equal(restoreSelection(twice).concepts, row.concepts);
});
