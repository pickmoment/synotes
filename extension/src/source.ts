export type Source = {
  id: string;
  text: string;
  title?: string;
  source?: string;
};

export function makeSource(text: string, title?: string, url?: string): Source {
  const item: Source = { id: crypto.randomUUID(), text: text.trim() };
  const name = title
    ?.replace(/[\s\p{Cc}]+/gu, ' ')
    .trim()
    .slice(0, 50)
    .replace(/[\uD800-\uDBFF]$/, '')
    .trim();
  if (name) item.title = name;
  if (url && URL.canParse(url)) {
    const link = new URL(url);
    // Avoid copying credentials, search terms and tracking parameters to notes.
    if (/^https?:$/.test(link.protocol)) item.source = link.origin + link.pathname;
  }
  return item;
}

export const keyFor = (windowId: number) => 'panel-' + windowId;
export const pendingFor = (windowId: number) => 'pending-' + windowId + '-';
