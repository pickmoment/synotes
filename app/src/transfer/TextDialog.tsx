import { useMemo, useRef, useState } from 'react';
import { setRecordPolarity } from '@synotes/shared';
import { ClipboardPaste, Copy, Download, FileInput, FileOutput } from 'lucide-react';
import type { Library } from '../data/index.ts';
import { Dialog, message } from '../ui/Dialog.tsx';
import { appendText, exportText, libraryIndex, previewText, type Row } from './text.ts';
import { Preview } from './Preview.tsx';
import { SentenceImport, emptyDraft } from './SentenceImport.tsx';
import './transfer.css';

type Props = {
  initial: 'import' | 'export';
  pasted?: string;
  library: Library;
  close: () => void;
  save: (next: Library, destination: string) => Promise<void>;
};

const example = [
  '# 기억을 돕는 학습법',
  '@source https://example.org/study',
  '## 복습 방법',
  '장기기억, 간격 반복 | 시간을 두고 반복해서 공부한다.',
  '장기기억, 인출 연습 | 기억을 스스로 떠올려 본다.',
  '간격 반복, 복습, 망각곡선 | 망각곡선을 고려해 복습 시점을 정한다.',
].join('\n');

function ExportPanel({ library }: { library: Library }) {
  const [scope, setScope] = useState('all');
  const [group, setGroup] = useState('');
  const [status, notify] = useState('');
  const output = useRef<HTMLTextAreaElement>(null);
  const entries = useMemo(
    () =>
      library.entries.filter(
        (e) => scope === 'all' || (e.inbox ? scope === 'inbox' : scope === 'book:' + e.bookId),
      ),
    [scope, library],
  );
  const groups = [...new Set(entries.flatMap((e) => (e.group ? [e.group] : [])))];
  const records = entries.filter((e) => !group || e.group === group);
  const text = exportText(records);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      notify(records.length + '개 기록을 복사했습니다.');
    } catch {
      output.current?.select();
      notify('자동 복사가 차단되었습니다. 선택한 내용을 직접 복사해 주세요.');
    }
  }

  function download() {
    const anchor = document.createElement('a');
    anchor.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    anchor.download = 'synotes-' + new Date().toISOString().slice(0, 10) + '.txt';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(anchor.href), 30000);
  }

  return (
    <>
      <div className="row wrap">
        <select
          aria-label="내보낼 노트"
          data-first
          value={scope}
          onChange={(e) => {
            setScope(e.target.value);
            setGroup('');
            notify('');
          }}
        >
          <option value="all">전체 노트와 수집함</option>
          <option value="inbox">수집함</option>
          {library.books.map((b) => (
            <option key={b.id} value={'book:' + b.id}>
              {b.name}
            </option>
          ))}
        </select>
        {!!groups.length && (
          <select
            aria-label="내보낼 그룹"
            value={group}
            onChange={(e) => {
              setGroup(e.target.value);
              notify('');
            }}
          >
            <option value="">전체 그룹</option>
            {groups.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        )}
        <small>기록 {records.length}개</small>
      </div>
      <textarea
        rows={12}
        ref={output}
        aria-label="내보낼 텍스트"
        value={text}
        readOnly
        placeholder="내보낼 기록이 없습니다."
      />
      <p>
        단어, 메모, 출처, 세션 이름, 그룹과 연결 해제 상태를 내보냅니다. 노트 구분, 시간, 별칭 등도
        보관하려면 ‘백업 및 복원’을 이용하세요.
      </p>
      {status && <p role="status">{status}</p>}
      <div className="row wrap transfer-actions">
        <button className="quiet" onClick={download} disabled={!text}>
          <Download size={16} />
          파일 저장
        </button>
        <button className="primary" onClick={copy} disabled={!text}>
          <Copy size={16} />
          텍스트 복사
        </button>
      </div>
    </>
  );
}

export default function TextDialog({ initial, pasted = '', library, close, save }: Props) {
  const [sentences, setSentences] = useState(false);
  const [draft, setDraft] = useState(emptyDraft);
  const [working, setWorking] = useState(false);
  const [importing, setImporting] = useState(initial === 'import');
  const [text, setText] = useState(pasted);
  const [destination, setDestination] = useState('');
  const [overrides, setOverrides] = useState(new Map<number, boolean>());
  const [error, fail] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const index = useMemo(() => libraryIndex(library), [library]);
  const { rows, errors } = useMemo(() => previewText(text, index), [text, index]);
  const selected = useMemo(
    () => rows.filter((row) => overrides.get(row.line) ?? !row.duplicate),
    [rows, overrides],
  );

  function edit(value: string) {
    setText(value);
    setOverrides(new Map());
    fail('');
  }
  function choose(row: Row) {
    const checked = overrides.get(row.line) ?? !row.duplicate;
    setOverrides(new Map(overrides).set(row.line, !checked));
  }
  async function paste() {
    try {
      const value = await navigator.clipboard.readText();
      if (!input.current) return;
      const current = input.current.value;
      if (value.trim()) {
        // A title resets all metadata. Isolate a separate untitled clipboard block too.
        const separator = /^#(?:\s|$)/u.test(value.trimStart()) ? '\n' : '\n#\n';
        edit(current.trim() ? current + separator + value : value);
      } else fail('클립보드에 텍스트가 없습니다.');
    } catch {
      fail('클립보드를 읽을 수 없습니다. 입력창에 직접 붙여넣어 주세요.');
    }
    input.current?.focus();
  }
  function actions(selected: Row[], locked: boolean) {
    return (
      <>
        {error && <div role="alert">{error}</div>}
        <div className="row between wrap transfer-actions">
          <label className="row">
            등록 위치
            <select
              aria-label="등록 위치"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
            >
              <option value="">수집함</option>
              {library.books.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <button
            className="primary"
            disabled={!selected.length || locked}
            onClick={() => void commit(selected)}
          >
            {selected.length}개 기록 등록
          </button>
        </div>
      </>
    );
  }
  async function commit(selected: Row[]) {
    if (busy || working || !selected.length) return;
    setBusy(true);
    try {
      await save(appendText(library, selected, destination), destination);
    } catch (err) {
      fail(message(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={importing ? '일괄 등록' : '텍스트 내보내기'}
      close={() => {
        if (!busy) close();
      }}
    >
      <fieldset className="transfer" disabled={busy}>
        <button
          className="transfer-switch"
          disabled={working}
          onClick={() => {
            fail('');
            setImporting(!importing);
          }}
        >
          {importing ? (
            <>
              <FileOutput size={16} />
              텍스트 내보내기
            </>
          ) : (
            <>
              <FileInput size={16} />
              일괄 등록
            </>
          )}
        </button>
        {importing ? (
          <>
            <div className="import-modes" role="group" aria-label="입력 방식">
              <button
                disabled={working}
                aria-pressed={!sentences}
                onClick={() => {
                  setSentences(false);
                  fail('');
                }}
              >
                Synotes 형식
              </button>
              <button
                disabled={working}
                aria-pressed={sentences}
                onClick={() => {
                  setSentences(true);
                  fail('');
                }}
              >
                문장 분석
              </button>
            </div>
            {sentences ? (
              <SentenceImport
                index={index}
                actions={actions}
                setWorking={setWorking}
                draft={draft}
                update={setDraft}
              />
            ) : (
              <>
                <div className="transfer-grid">
                  <section className="transfer-editor">
                    <div className="row between wrap">
                      <h3>텍스트 입력</h3>
                      <div className="row">
                        {!text && <button onClick={() => edit(example)}>예시 입력</button>}
                        <button onClick={paste}>
                          <ClipboardPaste size={15} />
                          {text ? '이어서 붙여넣기' : '붙여넣기'}
                        </button>
                      </div>
                    </div>
                    <textarea
                      data-first
                      ref={input}
                      aria-label="등록할 텍스트"
                      value={text}
                      onChange={(e) => edit(e.target.value)}
                      spellCheck={false}
                      placeholder={'단어, 단어 | 메모\n독서, 습관 | 잠들기 전에 책 읽기'}
                    />
                    <details>
                      <summary>입력 형식 안내</summary>
                      <p>
                        첫 단어가 키워드입니다. 미리보기에서 정(긍정)과 반(부정)을 선택할 수 있습니다. 반은
                        텍스트 맨 앞에 -로 표시됩니다. @neutral은 관계를 지정하지 않은 기록입니다. 쉼표로
                        단어를 나누고 | 뒤에 메모를 적습니다. 기존 별칭은 대표 이름으로 바뀝니다.
                      </p>
                      <p>
                        선택 사항으로 # 제목, @source 웹 주소, ## 그룹을 각각 한 줄에 적으면 아래 기록에
                        적용됩니다. 출처는 메모 끝에 저장됩니다.
                      </p>
                      <p>기록 바로 위에 @unlink 1-2를 적으면 첫 번째와 두 번째 개념의 연결만 제외됩니다.</p>
                      <p>
                        ‘이어서 붙여넣기’는 새 문서로 시작합니다. # 한 줄로도 제목, 그룹과 출처를 초기화할
                        수 있습니다. 텍스트를 바꾸면 기록 선택이 초기화됩니다.
                      </p>
                    </details>
                    {!!errors.length && (
                      <div role="alert">
                        {errors.map(({ line, message }, i) => (
                          <div key={i}>
                            {line}줄 · {message}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                  <Preview
                    rows={rows}
                    selected={selected}
                    index={index}
                    choose={choose}
                    setPolarity={(row, sign) => {
                      if (row.polarity === sign) return;
                      const lines = text.split(/\r\n?|\n/u);
                      lines[row.line - 1] = setRecordPolarity(lines[row.line - 1], sign);
                      setText(lines.join('\n'));
                    }}
                    chooseAll={(all) => setOverrides(new Map(rows.map((row) => [row.line, all])))}
                  />
                </div>
                {actions(selected, !!errors.length)}
              </>
            )}
          </>
        ) : (
          <ExportPanel library={library} />
        )}
      </fieldset>
    </Dialog>
  );
}
