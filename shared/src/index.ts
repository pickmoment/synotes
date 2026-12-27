export type Polarity = 'positive' | 'negative';
export type TextEntry = {
  polarity?: Polarity;
  words: string[];
  excludedLinks?: [string, string][];
  memo: string;
  title?: string;
  group?: string;
  source?: string;
};

export type ParsedText = {
  entries: (TextEntry & { line: number })[];
  errors: { line: number; message: string }[];
};

export const normalizeWord = (word: string) => word.trim().normalize('NFC');

export function memoWithSource({ memo, source }: Pick<TextEntry, 'memo' | 'source'>) {
  if (!source) return memo;
  return (memo ? memo + '\n' : '') + '출처: ' + source;
}

const control = /[\u0000-\u001f\u007f-\u009f]/u;
const memoControl = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u;

function labelError(value?: string) {
  if (value !== undefined && (!value.trim() || value.length > 50 || control.test(value)))
    return '제목과 그룹 이름은 1~50자로 입력해 주세요.';
}

function sourceError(value?: string) {
  if (value === undefined) return;
  if (/^https?:\/\/[^\s\\]+$/iu.test(value) && !control.test(value) && URL.canParse(value)) {
    const url = new URL(value);
    if (!url.username && !url.password) return;
  }
  return '출처는 로그인 정보가 없는 http 또는 https 주소로 입력해 주세요.';
}

export function validateEntry(entry: TextEntry): string | undefined {
  const metadata = labelError(entry.title) ?? labelError(entry.group) ?? sourceError(entry.source);
  if (metadata) return metadata;
  const words = entry.words.map(normalizeWord);
  if (!words.length || words.length > 30) return '한 줄에 개념을 1~30개 입력해 주세요.';
  if (words.some((w) => !w || w.length > 60 || control.test(w)))
    return '빈 개념이 없는지 확인하고 각 개념을 1~60자로 입력해 주세요.';
  if (words.length !== new Set(words).size) return '한 줄에 같은 개념이 두 번 이상 있습니다.';
  if (entry.excludedLinks) {
    const pairs = new Set<string>();
    for (const [a, b] of entry.excludedLinks) {
      const key = JSON.stringify([a, b].sort());
      if (!a || !b || a === b || !words.includes(a) || !words.includes(b) || pairs.has(key))
        return '해제할 연결은 기록 안의 서로 다른 두 개념을 중복 없이 지정해 주세요.';
      pairs.add(key);
    }
  }
  if (memoControl.test(entry.memo)) return '메모에 사용할 수 없는 제어 문자가 있습니다.';
  if (memoWithSource(entry).length > 2000) return '출처를 포함해 메모를 2,000자 이하로 줄여 주세요.';
}

// Scan once so that an escaped comma or pipe is kept in the concept name.
function readRecord(line: string, withMemo = true): Pick<TextEntry, 'words' | 'memo'> {
  const words: string[] = [];
  let word = '';
  let memo = '';
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (
      ch === '\\' &&
      i + 1 < line.length &&
      ('\\,，、|#@'.includes(line[i + 1]) || (withMemo && line[i + 1] === '-'))
    ) {
      word += line[++i];
    } else if (withMemo && ch === '|') {
      memo = line
        .slice(i + 1)
        .trim()
        .replace(/\\([\\nr])/gu, (_, code: string) => (code === 'n' ? '\n' : code === 'r' ? '\r' : '\\'));
      break;
    } else if (',，、'.includes(ch)) {
      words.push(normalizeWord(word));
      word = '';
    } else word += ch;
  }
  words.push(normalizeWord(word));
  return { words, memo };
}

// Only the start of a record carries a sign. A literal leading hyphen is escaped.
function splitRecord(input: string) {
  const value = input.trimStart();
  if (value.startsWith('-')) return { polarity: 'negative' as const, body: value.slice(1).trimStart() };
  if (/^@neutral(?:\s|$)/u.test(value)) return { polarity: undefined, body: value.slice(8).trimStart() };
  return { polarity: 'positive' as const, body: value };
}

export function setRecordPolarity(line: string, sign: Polarity) {
  const { body } = splitRecord(line);
  return (sign === 'negative' ? '-' : '') + body.replace(/^[#@-]/u, '\\$&');
}

export function parseText(text: string): ParsedText {
  const result: ParsedText = { entries: [], errors: [] };
  let context: Pick<TextEntry, 'title' | 'group' | 'source'> = {};
  let unlink: { line: number; value: string } | undefined;
  function orphan() {
    if (unlink)
      result.errors.push({ line: unlink.line, message: '@unlink 바로 다음 줄에 기록을 입력해 주세요.' });
    unlink = undefined;
  }
  for (const [index, raw] of text.split(/\r\n?|\n/u).entries()) {
    const value = raw.trim();
    if (!value) continue;
    const line = index + 1;
    if (/^@unlink(?:\s|$)/u.test(value)) {
      orphan();
      unlink = { line, value: value.slice(7).trim() };
      continue;
    }
    const header = /^(##|#|@source)(?:\s+(.*))?$/u.exec(value);
    if (header) {
      orphan();
      const [, kind, rest] = header;
      const name = rest?.trim() || undefined;
      const key = kind === '#' ? 'title' : kind === '##' ? 'group' : 'source';
      const message = key === 'source' ? sourceError(name) : labelError(name);
      if (message) result.errors.push({ line, message });
      if (key === 'title') context = {};
      if (name && !message) context[key] = name;
      else delete context[key];
      continue;
    }
    const { polarity, body } = splitRecord(value);
    const entry: TextEntry & { line: number } = {
      ...context,
      ...readRecord(body),
      ...(polarity && { polarity }),
      line,
    };
    if (unlink) {
      const directive = unlink;
      unlink = undefined;
      const pairs = directive.value.split(/\s+/u);
      if (pairs.length > 435 || pairs.some((pair) => !/^[1-9]\d?-[1-9]\d?$/u.test(pair))) {
        result.errors.push({
          line: directive.line,
          message: '@unlink 뒤에 개념 번호를 1-2 2-3 형식으로 입력해 주세요.',
        });
        continue;
      }
      entry.excludedLinks = pairs.map((pair) => {
        const [a, b] = pair.split('-').map(Number);
        return [entry.words[a - 1], entry.words[b - 1]];
      });
    }
    const message = validateEntry(entry);
    if (message) result.errors.push({ line, message });
    else result.entries.push(entry);
  }
  orphan();
  return result;
}

function escapeWord(word: string) {
  return normalizeWord(word)
    .replace(/[\\,，、|]/gu, '\\$&')
    .replace(/^[#@]/u, '\\$&');
}

export function parseConcepts(text: string) {
  return readRecord(text, false).words;
}

export function formatConcepts(words: readonly string[]) {
  return words.map(escapeWord).join(', ');
}

function formatRecord({ words, polarity }: Pick<TextEntry, 'words' | 'polarity'>) {
  const body = formatConcepts(words).replace(/^-/, '\\-');
  return (polarity === 'negative' ? '-' : polarity ? '' : '@neutral ') + body;
}

export function formatText(entries: readonly TextEntry[]) {
  const lines: string[] = [];
  let previous: Partial<TextEntry> = {};
  for (const entry of entries) {
    const { title, source, group, words, memo } = entry;
    if (title !== previous.title) {
      if (lines.length) lines.push('');
      lines.push(title ? '# ' + title : '#');
      previous = {};
    }
    if (source !== previous.source) lines.push(source ? '@source ' + source : '@source');
    if (group !== previous.group) lines.push(group ? '## ' + group : '##');
    if (entry.excludedLinks?.length) {
      const indexes = new Map(words.map((w, i) => [normalizeWord(w), i + 1]));
      const pairs = entry.excludedLinks.map(([a, b]) =>
        [indexes.get(normalizeWord(a))!, indexes.get(normalizeWord(b))!].sort((x, y) => x - y).join('-'),
      );
      lines.push('@unlink ' + pairs.join(' '));
    }
    const body = memo.replaceAll('\\', '\\\\').replaceAll('\n', '\\n').replaceAll('\r', '\\r');
    lines.push(formatRecord(entry) + (body ? ' | ' + body : ''));
    previous = entry;
  }
  return lines.join('\n');
}
