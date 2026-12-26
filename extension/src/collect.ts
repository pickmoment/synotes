import { makeSource } from './source.ts';

declare const Readability: typeof import('@mozilla/readability').Readability;

// Injected into the isolated world. Keep this function free of module references.
export function extract(selection: boolean) {
  const url = location.href;
  if (selection) return { text: window.getSelection()?.toString() ?? '', title: document.title, url };
  const copy = document.cloneNode(true) as Document;
  copy
    .querySelectorAll('form, input, textarea, [hidden], [contenteditable=true], [aria-hidden=true]')
    .forEach((el) => el.remove());
  const article = new Readability(copy, {
    serializer: (node) => {
      (node as Element)
        .querySelectorAll('p, h1, h2, h3, h4, li, br, pre, blockquote')
        .forEach((el) => el.after('\n'));
      return node.textContent ?? '';
    },
  }).parse();
  const text = (article?.content ?? '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
    .join('\n');
  return { text, title: article?.title || document.title, url };
}

export async function collect(selection: boolean) {
  let data: ReturnType<typeof extract> | undefined;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url?.match(/^https?:\/\//)) throw Error();
    const target = { tabId: tab.id };
    if (!selection) await chrome.scripting.executeScript({ target, files: ['Readability.js'] });
    const [injection] = await chrome.scripting.executeScript({ target, func: extract, args: [selection] });
    data = injection?.result;
  } catch {
    throw Error(
      '웹페이지에서 Synotes 확장 아이콘을 눌러 접근을 허용하세요. 읽을 수 없는 페이지는 텍스트를 붙여 넣으세요.',
    );
  }
  if (!data?.text.trim()) {
    throw Error(
      selection
        ? '페이지에서 담을 글을 먼저 선택하세요.'
        : '본문을 찾지 못했습니다. 필요한 부분을 직접 선택해 주세요.',
    );
  }
  return makeSource(data.text, data.title, data.url);
}
