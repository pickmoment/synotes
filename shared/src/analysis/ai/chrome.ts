// Keep browser feature detection local. No hosted model or third-party SDK is used.
export type Availability = 'available' | 'downloadable' | 'downloading' | 'unavailable';
export type Task = { signal?: AbortSignal; onProgress?: (message: string) => void };
type Download = {
  addEventListener(type: 'downloadprogress', cb: (event: { loaded: number }) => void): void;
};
type Create = { signal?: AbortSignal; monitor: (target: Download) => void };
type Prompt = { signal?: AbortSignal; responseConstraint: object };
type Session = {
  prompt(input: string, options: Prompt): Promise<string>;
  clone(options: { signal?: AbortSignal }): Promise<Session>;
  destroy(): void;
};
type Translator = {
  translate(text: string, options: { signal?: AbortSignal }): Promise<string>;
  destroy(): void;
};
type Detection = {
  detect(
    text: string,
    options: { signal?: AbortSignal },
  ): Promise<{ detectedLanguage: string; confidence: number }[]>;
  destroy(): void;
};
type Factory<Options, Result> = {
  availability(options: Options): Promise<Availability>;
  create(options: Options & Create): Promise<Result>;
};
type Pair = { sourceLanguage: string; targetLanguage: string };
type APIs = {
  LanguageModel?: Factory<ReturnType<typeof modelOptions>, Session>;
  Translator?: Factory<Pair, Translator>;
  LanguageDetector?: {
    availability(): Promise<Availability>;
    create(options: { signal?: AbortSignal }): Promise<Detection>;
  };
};

const chromeAI = globalThis as APIs;
export class AnalysisError extends Error {}

async function detect(text: string, signal?: AbortSignal) {
  const sample = text.slice(0, 3000);
  if (/\p{Script=Hangul}/u.test(text)) return 'ko';
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(sample)) return 'ja';
  // Availability checks must never start a download.
  const detector = chromeAI.LanguageDetector;
  if (detector) {
    try {
      if ((await detector.availability()) === 'available') {
        const session = await detector.create({ signal });
        try {
          const [top] = await session.detect(sample, { signal });
          if (top?.confidence >= 0.75 && top.detectedLanguage !== 'und') return top.detectedLanguage;
        } finally {
          session.destroy();
        }
      }
    } catch {
      signal?.throwIfAborted();
    }
  }
  return 'en';
}

// Chrome reports unsupported language codes even on availability() probes.
// Only the Translator API should see a source language outside this list.
const promptLanguages = ['de', 'en', 'es', 'fr', 'ja'] as const;
type PromptLanguage = (typeof promptLanguages)[number];

function modelOptions(language: PromptLanguage) {
  const languages = language === 'en' ? ['en'] : ['en', language];
  return {
    expectedInputs: [{ type: 'text', languages }],
    expectedOutputs: [{ type: 'text', languages: [language] }],
  };
}

async function plan(text: string, signal?: AbortSignal) {
  const { LanguageModel, Translator } = chromeAI;
  if (!LanguageModel) return;
  const language = await detect(text, signal);
  signal?.throwIfAborted();
  const base = language.toLowerCase().split('-')[0];
  const direct = promptLanguages.find((code) => code === base);
  if (direct) {
    const model = modelOptions(direct);
    let availability: Availability;
    try {
      availability = await LanguageModel.availability(model);
    } catch {
      // Older versions can reject an otherwise supported code synchronously.
      availability = 'unavailable';
    }
    if (availability !== 'unavailable') {
      return { availability, language: direct, model, pairs: [] };
    }
  }
  if (direct === 'en' || !Translator) return;
  const model = modelOptions('en');
  const pairs = [{ sourceLanguage: language, targetLanguage: 'en' }];
  const statuses = await Promise.all([
    LanguageModel.availability(model),
    ...pairs.map((pair) => Translator.availability(pair)),
  ]);
  if (statuses.includes('unavailable')) return;
  const status: Availability = statuses.includes('downloading')
    ? 'downloading'
    : statuses.includes('downloadable')
      ? 'downloadable'
      : 'available';
  return { availability: status, language: 'en', model, pairs };
}

export async function checkAvailability(text = '한국어'): Promise<Availability> {
  try {
    return (await plan(text))?.availability ?? 'unavailable';
  } catch {
    return 'unavailable';
  }
}

export async function openModels(text: string, { signal, onProgress }: Task) {
  const route = await plan(text, signal);
  signal?.throwIfAborted();
  if (!route) {
    throw new AnalysisError(
      '이 언어에 필요한 로컬 AI를 사용할 수 없습니다. Chrome 버전과 기기 지원 여부를 확인하거나 직접 정리하세요.',
    );
  }
  const monitor = (name: string) => (target: Download) => {
    target.addEventListener('downloadprogress', ({ loaded }) => {
      if (!signal?.aborted) onProgress?.(name + ' 다운로드 ' + Math.round(loaded * 100) + '%');
    });
  };
  // Start all downloads during the same user gesture. Release partial successes on failure.
  const results = await Promise.allSettled([
    chromeAI.LanguageModel!.create({ ...route.model, signal, monitor: monitor('Gemini Nano') }),
    ...route.pairs.map((pair) =>
      chromeAI.Translator!.create({
        ...pair,
        signal,
        monitor: monitor(pair.sourceLanguage + ' → ' + pair.targetLanguage),
      }),
    ),
  ] as const);
  function close() {
    for (const result of results) if (result.status === 'fulfilled') result.value.destroy();
  }
  const failed = results.find((result) => result.status === 'rejected');
  if (failed || signal?.aborted) {
    close();
    signal?.throwIfAborted();
    if (failed?.reason?.name === 'NotAllowedError') {
      throw new AnalysisError(
        '모델을 준비하려면 AI로 개념 선별하기 버튼을 다시 누르세요. Chrome의 AI 사용 정책도 확인해 주세요.',
      );
    }
    throw failed?.reason;
  }
  const [model, input] = results;
  if (model.status !== 'fulfilled') throw model.reason;
  const translated = new Map<string, string>();
  return {
    session: model.value,
    language: route.language,
    async toModel(value: string) {
      const korean = route.pairs[0]?.sourceLanguage === 'ko';
      if (!value || input?.status !== 'fulfilled' || (korean && !/\p{Script=Hangul}/u.test(value)))
        return value;
      if (!translated.has(value)) {
        const result = await input.value.translate(value, { signal });
        // A proper name may be returned untranslated. Keep its numeric ID, never
        // pass unsupported Korean text to the English-only Prompt API.
        translated.set(value, korean ? result.replace(/\p{Script=Hangul}+/gu, '[name]') : result);
      }
      return translated.get(value)!;
    },
    close,
  };
}
