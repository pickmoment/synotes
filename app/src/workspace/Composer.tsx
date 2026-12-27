import { flushSync } from 'react-dom';
import { formatConcepts, parseConcepts, type Polarity } from '@synotes/shared';
import { useEffect, useRef, useState, type ReactNode, type KeyboardEvent, type RefObject } from 'react';
import { ArrowUp, BookOpen, ChevronDown, FileInput, Inbox, NotebookPen, Pin, X } from 'lucide-react';
import { type Library, type Entry } from '../data/index.ts';
import { resolveAliases, suggestWithAliases } from '../concepts/actions.ts';
import { combineWords } from './actions.ts';
import { PolarityControl, polarityShortcut } from '@synotes/shared/map/PolarityControl.tsx';
import { message } from '../ui/Dialog.tsx';

type Props = {
  pinned: string[];
  unpin: (word: string) => void;
  readOnly: boolean;
  children: ReactNode;
  input: RefObject<HTMLInputElement | null>;
  library: Library;
  bookId: string;
  choose: (id: string) => void;
  batch: (text?: string) => void;
  save: (entry: Entry) => Promise<void>;
};
export function Composer({
  input,
  library,
  bookId,
  choose,
  batch,
  save,
  pinned,
  unpin,
  readOnly,
  children,
}: Props) {
  const [chips, setChips] = useState<string[]>([]);
  const [polarity, setPolarity] = useState<Polarity>('positive');
  const [text, setText] = useState('');
  const memoInput = useRef<HTMLTextAreaElement>(null);
  function focusMemo() {
    flushSync(() => expand(true));
    memoInput.current?.focus();
  }
  const [memo, setMemo] = useState('');
  const [expanded, expand] = useState(false);
  const [active, setActive] = useState(false);
  const [cursor, move] = useState(-1);
  const [error, fail] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (readOnly || busy) return;
    function shortcut(event: globalThis.KeyboardEvent) {
      if (
        !event.altKey ||
        document.querySelector('dialog[open]') ||
        !input.current?.getClientRects().length
      )
        return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        target !== input.current &&
        target !== memoInput.current &&
        (target.isContentEditable || target.matches('input, textarea, select'))
      )
        return;
      polarityShortcut(event, (sign) => {
        setPolarity(sign);
        if (target !== memoInput.current) input.current?.focus();
      });
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [input, busy, readOnly]);
  const book = library.books.find((b) => b.id === bookId);
  const parts = parseConcepts(text);
  const query = parts.pop()!;
  const suggestions =
    !busy && active && (text || chips.length)
      ? suggestWithAliases(
          library,
          library.entries,
          [...pinned, ...chips, ...parts.map((s) => s.trim())],
          query.trim(),
        ).slice(0, 6)
      : [];
  function chip(value: string) {
    try {
      setChips(resolveAliases(combineWords(chips, value), library));
      setText('');
      move(-1);
      fail('');
      input.current?.focus();
    } catch (e) {
      fail(message(e));
    }
  }
  const select = (word: string) => chip(formatConcepts([...parts, word]));
  async function commit() {
    if (busy) return;
    try {
      if (pinned.length === 1 && !chips.length && !text.trim() && !memo.trim())
        throw Error('연결할 단어나 메모를 입력해 주세요.');
      const words = resolveAliases(combineWords([...pinned, ...chips], text), library);
      setBusy(true);
      await save({
        words,
        polarity,
        id: crypto.randomUUID(),
        bookId: book?.id ?? library.books[0].id,
        inbox: !book,
        memo: memo.trim(),
        createdAt: new Date().toISOString(),
      });
      setChips([]);
      setPolarity('positive');
      setText('');
      setMemo('');
      if (document.activeElement === memoInput.current) input.current?.focus();
      expand(false);
      fail('');
      move(-1);
    } catch (e) {
      fail(message(e));
    } finally {
      setBusy(false);
    }
  }
  function handleKey(e: KeyboardEvent<HTMLInputElement>) {
    if (busy || e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' && e.shiftKey) {
      e.preventDefault();
      focusMemo();
      return;
    }
    const options = suggestions.length;
    if (e.key === 'Escape') {
      setActive(false);
      move(-1);
      return;
    }
    if (options && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      move((i) => (e.key === 'ArrowUp' ? (i <= 0 ? options - 1 : i - 1) : (i + 1) % options));
    } else if (
      options &&
      ((e.key === 'Tab' && !e.shiftKey) || (e.key === 'Enter' && suggestions[cursor]))
    ) {
      e.preventDefault();
      select(suggestions[cursor] ?? suggestions[0]);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      void commit();
    } else if (e.key === ',' || e.key === '，') {
      e.preventDefault();
      if (text.trim()) chip(text);
    } else if (e.key === 'Backspace' && !text && chips.length) {
      e.preventDefault();
      setText(formatConcepts([chips.at(-1)!]));
      setChips(chips.slice(0, -1));
    }
  }
  return (
    <section className="composer" aria-label="생각 기록">
      {children}
      {!readOnly && (
        <>
          {!!suggestions.length && (
            <div className="suggestions" role="listbox" aria-label="기존 개념">
              <small>{query ? '자동완성' : '함께 기록한 개념'}</small>
              {suggestions.map((word, i) => (
                <button
                  role="option"
                  key={word}
                  aria-selected={i === cursor}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => select(word)}
                >
                  {word}
                </button>
              ))}
            </div>
          )}
          <div className="composer-entry">
            <PolarityControl
              value={polarity}
              disabled={busy}
              select={(sign) => {
                setPolarity(sign);
                if (document.activeElement !== memoInput.current) input.current?.focus();
              }}
            />
            <div className="input-line">
              {pinned.map((word) => (
                <button
                  key={'pin:' + word}
                  className="chip pinned"
                  data-keyword={word === pinned[0] || undefined}
                  aria-label={word + ' 선택 해제'}
                  title="다음 기록에도 포함 · Esc로 전체 선택 해제"
                  disabled={busy}
                  onClick={() => {
                    unpin(word);
                    fail('');
                    input.current?.focus();
                  }}
                >
                  <Pin size={13} />
                  {word}
                  <X size={13} />
                </button>
              ))}
              {chips.map(
                (word, i) =>
                  !pinned.includes(word) && (
                    <button
                      key={'chip:' + word}
                      className="chip"
                      data-keyword={(!pinned.length && i === 0) || undefined}
                      onClick={() => setChips(chips.filter((_, n) => n !== i))}
                    >
                      {word}
                      <X size={13} />
                    </button>
                  ),
              )}
              <input
                aria-label="단어 입력"
                aria-keyshortcuts="/ Shift+Enter"
                autoComplete="off"
                readOnly={busy}
                ref={input}
                placeholder={
                  pinned.length ? '연결할 단어' : chips.length ? '다음 단어' : '키워드, 관련 단어'
                }
                value={text}
                onKeyDown={handleKey}
                onChange={(e) => {
                  setText(e.target.value);
                  move(-1);
                  setActive(true);
                  fail('');
                }}
                onFocus={() => setActive(true)}
                onBlur={() => {
                  setActive(false);
                  move(-1);
                }}
                onPaste={(e) => {
                  if (busy) return;
                  const list = e.clipboardData.getData('text');
                  if (/[\r\n]/.test(list)) {
                    e.preventDefault();
                    const rows = list
                      .trim()
                      .split(/\r\n?|\n/u)
                      .filter((s) => s.trim());
                    if (rows.length > 1 && rows.some((s) => /^\s*(-|@neutral\s)/u.test(s))) {
                      batch(list);
                    } else chip([text, list].join(','));
                  }
                }}
              />
              {!chips.length && !text && <kbd aria-hidden="true">/</kbd>}
            </div>
          </div>
          {expanded && (
            <textarea
              ref={memoInput}
              maxLength={2000}
              readOnly={busy}
              aria-keyshortcuts="Control+Enter Meta+Enter"
              onKeyDown={(e) => {
                if (busy || e.nativeEvent.isComposing || e.keyCode === 229) return;
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void commit();
                }
              }}
              aria-label="메모"
              placeholder="왜 연결했나요? 출처나 생각을 한 줄 남겨 보세요."
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
            />
          )}
          {error && <div role="alert">{error}</div>}
          <div className="row composer-tools">
            <label className="book-picker">
              {book ? <BookOpen size={16} color={book.color} /> : <Inbox size={16} />}
              <span>{book?.name ?? '수집함'}</span>
              <ChevronDown size={14} />
              <select aria-label="저장할 노트" value={bookId} onChange={(e) => choose(e.target.value)}>
                <option value="">수집함</option>
                {library.books.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="memo"
              title={expanded ? '메모 접기' : '메모 입력 (Shift+Enter)'}
              aria-pressed={expanded}
              onClick={() => (expanded ? expand(false) : focusMemo())}
            >
              <NotebookPen size={16} />
              메모
              {!expanded && <kbd aria-hidden="true">Shift ↵</kbd>}
            </button>
            <button
              className="memo open-batch"
              title="일괄 등록"
              aria-label="일괄 등록"
              onClick={() => batch()}
              disabled={busy}
            >
              <FileInput size={16} />
              <span>일괄 등록</span>
            </button>
            <button className="primary" onClick={commit} disabled={busy}>
              <span>연결하기</span>
              {expanded && <kbd aria-hidden="true">Ctrl / ⌘ ↵</kbd>}
              <ArrowUp size={17} />
            </button>
          </div>
        </>
      )}
    </section>
  );
}
