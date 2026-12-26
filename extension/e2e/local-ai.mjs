// Runs in the panel via addInitScript, without downloading models or language packs.
export function installKoreanAI({ translations, answers }) {
  Object.defineProperty(window, 'Translator', {
    value: {
      availability: async ({ sourceLanguage, targetLanguage }) =>
        sourceLanguage === 'ko' && targetLanguage === 'en' ? 'available' : 'unavailable',
      create: async () => ({
        destroy() {},
        translate: async (text) => {
          const result = translations[text];
          if (!result) throw new Error('Missing translation for ' + text);
          return result;
        },
      }),
    },
  });
  function verifyEnglish({ expectedInputs, expectedOutputs }) {
    for (const { languages } of [...expectedInputs, ...expectedOutputs]) {
      if (languages.join(',') !== 'en') {
        console.error('Unsupported LanguageModel API languages: ' + languages);
        throw new Error('English required');
      }
    }
  }
  Object.defineProperty(window, 'LanguageModel', {
    value: {
      availability: async (options) => {
        verifyEnglish(options);
        return 'available';
      },
      create: async (options) => {
        verifyEnglish(options);
        return {
          destroy() {},
          clone: async () => ({
            destroy() {},
            prompt: async (input) => {
              if (/\p{Script=Hangul}/u.test(input)) throw new Error('Expected translated input');
              if (!answers.length) throw new Error('Unexpected selection request');
              return JSON.stringify(answers.shift());
            },
          }),
        };
      },
    },
  });
}
