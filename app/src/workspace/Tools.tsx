import { useState } from 'react';
import { LocateFixed, Check, Plus } from 'lucide-react';
import { type Library, type Entry, type Notebook } from '../data/index.ts';
import { resolveAliases, suggestWithAliases } from '../concepts/actions.ts';
import { Dialog, message } from '../ui/Dialog.tsx';
import { useResultNavigation } from '../ui/useResultNavigation.ts';
import { palette } from './demo.ts';

type Close = { close: () => void };
export function SearchDialog({
  library,
  entries,
  selected,
  pick,
  close,
}: Close & { library: Library; entries: Entry[]; selected?: string[]; pick: (word: string) => void }) {
  const [query, set] = useState('');
  const exact = resolveAliases([query], library)[0];
  const result = suggestWithAliases(library, entries, selected ?? [], query)
    .sort((a, b) => Number(b === exact) - Number(a === exact))
    .slice(0, 40);
  const navigation = useResultNavigation(result, pick);
  return (
    <Dialog title={selected ? '개념 검색 · 선택에 추가' : '개념 검색'} close={close}>
      <input
        data-first
        placeholder="개념 검색"
        value={query}
        aria-label="개념 검색"
        {...navigation.input}
        onChange={(e) => {
          navigation.input.onChange();
          set(e.target.value);
        }}
      />
      <div className="search-results" {...navigation.list}>
        {result.length ? (
          result.map((w, i) => (
            <button
              {...navigation.item(i)}
              className="result"
              title={selected ? '선택에 추가' : '지도에서 보기'}
              key={w}
              aria-label={w + ' 검색 결과'}
              onClick={() => pick(w)}
            >
              {w}
              {selected ? <Plus size={16} /> : <LocateFixed size={16} />}
            </button>
          ))
        ) : (
          <p>일치하는 개념이 없어요.</p>
        )}
      </div>
      {!!result.length && (
        <small className="search-help">
          ↑ ↓ 이동 · Enter {selected ? '선택에 추가' : '지도에서 보기'} · Esc 닫기
        </small>
      )}
    </Dialog>
  );
}

export function NewBook({
  books,
  create,
  close,
}: Close & { books: Notebook[]; create: (b: Notebook) => Promise<void> }) {
  const [name, set] = useState('');
  const [error, fail] = useState('');
  const [color, choose] = useState(palette[books.length % palette.length]);
  async function submit() {
    if (!name.trim()) return fail('노트 이름을 입력해 주세요.');
    if (books.some((b) => b.name === name.trim())) return fail('이미 사용 중인 이름입니다.');
    try {
      await create({ name: name.trim(), color, id: crypto.randomUUID() });
      close();
    } catch (e) {
      fail(message(e));
    }
  }
  return (
    <Dialog title="새 노트" close={close}>
      <label>
        노트 이름
        <input
          data-first
          placeholder="예) 읽고 있는 책"
          value={name}
          maxLength={50}
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) void submit();
          }}
        />
      </label>
      <div className="row">
        {palette.map((c, i) => (
          <button
            className="swatch"
            aria-label={'색상 ' + (i + 1)}
            aria-pressed={c === color}
            key={c}
            style={{ background: c }}
            onClick={() => choose(c)}
          >
            {c === color && <Check size={16} />}
          </button>
        ))}
      </div>
      {error && <div role="alert">{error}</div>}
      <button className="primary" onClick={submit}>
        만들기
      </button>
    </Dialog>
  );
}

export function InstallHelp({ close }: Close) {
  return (
    <Dialog title="앱 설치" close={close}>
      <p>Chrome이나 Edge에서는 주소창의 설치 아이콘 또는 브라우저 메뉴에서 앱 설치를 선택하세요.</p>
      <p>iPhone과 iPad에서는 Safari의 공유 메뉴에서 ‘홈 화면에 추가’를 선택하세요.</p>
      <p>
        설치 후 첫 실행은 온라인에서 해 주세요. 기기나 브라우저를 옮길 때는 기존 기록을 백업한 뒤
        복원하세요.
      </p>
    </Dialog>
  );
}
