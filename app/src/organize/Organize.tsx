import { useId, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  Check,
  FolderInput,
  Inbox,
  Network,
  Pencil,
  Plus,
  Tag,
  Trash2,
} from 'lucide-react';
import type { Entry, Library, Notebook } from '../data/index.ts';
import { Dialog, message } from '../ui/Dialog.tsx';
import { DeletePreview } from '../workspace/Records.tsx';
import { applyBatch, filterRecords, type BatchAction, type Period } from './organization.ts';
import { hydrateSessions } from './sessions.ts';
import './organize.css';
import { RelationLabel } from '@synotes/shared/map/PolarityControl.tsx';

type Props = {
  library: Library;
  entries: Entry[];
  inbox: boolean;
  save: (library: Library) => Promise<void>;
  pick: (word: string) => void;
  modify: (entry: Entry) => void;
  showMap: (ids: string[], label: string) => void;
  newEntry: () => void;
};

type Panel = { kind: 'move' | 'group' | 'delete' } | { kind: 'session'; id: string; name: string };

const periods: { key: Period; name: string }[] = [
  { key: 'all', name: '전체' },
  { key: 'today', name: '오늘' },
  { key: 'week', name: '최근 7일' },
  { key: 'latest', name: '최근 세션' },
];
const date = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'short' });
const yearDate = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'numeric', day: 'numeric' });
const clock = new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: '2-digit', hour12: false });

function sessionsById(records: Entry[]): Map<string, Entry[]> {
  const sessions = new Map<string, Entry[]>();
  for (const entry of records) {
    const id = entry.sessionId!;
    const session = sessions.get(id);
    if (session) session.push(entry);
    else sessions.set(id, [entry]);
  }
  return sessions;
}

function RecordCard({
  entry,
  book,
  selected,
  busy,
  toggle,
  pick,
  modify,
}: {
  entry: Entry;
  book?: Notebook;
  selected: boolean;
  busy: boolean;
  toggle: () => void;
  pick: Props['pick'];
  modify: Props['modify'];
}) {
  const createdAt = new Date(entry.createdAt);
  return (
    <article className="organize-record" data-selected={selected || undefined}>
      <label className="organize-record-check">
        <input
          type="checkbox"
          checked={selected}
          disabled={busy}
          onChange={toggle}
          aria-label={`${entry.words.join(', ')} 기록 선택`}
        />
      </label>
      <div className="organize-record-body">
        <div className="organize-meta">
          {entry.inbox ? <Inbox size={15} /> : <BookOpen size={15} color={book?.color} />}
          <span>{entry.inbox ? '수집함' : book?.name}</span>
          <RelationLabel polarity={entry.polarity} />
          <time dateTime={entry.createdAt}>
            {yearDate.format(createdAt)} {clock.format(createdAt)}
          </time>
          {entry.group && (
            <span className="organize-group">
              <Tag size={12} />
              {entry.group}
            </span>
          )}
        </div>
        <div className="row tags">
          {entry.words.map((word) => (
            <button
              key={word}
              type="button"
              className="chip"
              data-keyword={(!!entry.polarity && word === entry.words[0]) || undefined}
              onClick={() => pick(word)}
            >
              {word}
            </button>
          ))}
        </div>
        {entry.memo && <p>{entry.memo}</p>}
      </div>
      <button
        type="button"
        className="icon"
        aria-label="기록 수정"
        disabled={busy}
        onClick={() => modify(entry)}
      >
        <Pencil size={16} />
      </button>
    </article>
  );
}

export default function Organize(props: Props) {
  const { library, entries, inbox, save, pick, modify, showMap, newEntry } = props;
  const [period, setPeriod] = useState<Period>('all');
  const [group, setGroup] = useState('');
  const [selected, setSelected] = useState(new Set<string>());
  const [panel, setPanel] = useState<Panel>();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<{ text: string; total: number }>();
  const saving = useRef(false);
  const groupList = useId();

  const all = useMemo(() => hydrateSessions(library.entries), [library.entries]);
  const byId = useMemo(() => new Map(all.map((entry) => [entry.id, entry])), [all]);
  const scope = useMemo(() => entries.map((entry) => byId.get(entry.id) ?? entry), [entries, byId]);
  const groups = useMemo(
    () =>
      [...new Set(scope.flatMap((entry) => (entry.group ? [entry.group] : [])))].sort((a, b) =>
        a.localeCompare(b, 'ko'),
      ),
    [scope],
  );
  const currentGroup = groups.includes(group) ? group : '';
  const visible = filterRecords(scope, inbox ? 'all' : period, currentGroup);
  const visibleSessions = sessionsById(visible);
  const allSessions = useMemo(() => sessionsById(filterRecords(all, 'all', '')), [all]);
  const books = useMemo(() => new Map(library.books.map((book) => [book.id, book])), [library.books]);
  const activeIds = new Set([...selected].filter((id) => byId.has(id)));
  const allChecked = visible.length > 0 && visible.every((entry) => activeIds.has(entry.id));
  const someChecked = visible.some((entry) => activeIds.has(entry.id));
  const canUngroup = [...activeIds].some((id) => byId.get(id)?.group);
  const canOrganize = [...activeIds].some((id) => byId.get(id)?.inbox);
  const deleting = panel?.kind === 'delete' ? all.filter((entry) => activeIds.has(entry.id)) : [];
  const hiddenCount = deleting.length
    ? deleting.length - visible.filter((entry) => activeIds.has(entry.id)).length
    : 0;

  function toggle(rows: Entry[], checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      for (const row of rows) {
        if (checked) next.add(row.id);
        else next.delete(row.id);
      }
      return next;
    });
  }

  function open(next: Panel) {
    setValue(next.kind === 'move' ? library.books[0].id : next.kind === 'session' ? next.name : '');
    setError('');
    setNotice(undefined);
    setPanel(next);
  }

  function close() {
    if (saving.current) return;
    setPanel(undefined);
    setError('');
  }

  async function commit(action: BatchAction, confirmation: string) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    setNotice(undefined);
    try {
      const entries = applyBatch(all, activeIds, action);
      await save({ ...library, entries });
      setPanel(undefined);
      if (action.kind !== 'session') setSelected(new Set());
      setNotice({ text: confirmation, total: entries.length });
    } catch (err) {
      setError(message(err));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function renderRecord(entry: Entry) {
    return (
      <RecordCard
        key={entry.id}
        entry={entry}
        book={books.get(entry.bookId)}
        selected={activeIds.has(entry.id)}
        busy={busy}
        toggle={() => toggle([entry], !activeIds.has(entry.id))}
        pick={pick}
        modify={modify}
      />
    );
  }

  return (
    <div className="organize">
      <div className="organize-top">
        <div>
          <h2>
            {inbox ? '정리할 기록' : '최근 기록'} <span>{visible.length}개</span>
          </h2>
          <p>
            {inbox
              ? '모아 둔 기록을 선택해 노트로 옮기거나 그룹으로 묶을 수 있어요.'
              : '30분 이상 간격이 생기면 새 세션으로 나뉘어요.'}
          </p>
        </div>
        <button type="button" className="primary" onClick={newEntry}>
          <Plus size={16} />새 기록
        </button>
      </div>

      {(!inbox || groups.length > 0) && (
        <div className="organize-filters">
          {!inbox && (
            <div className="organize-periods" role="group" aria-label="기록 기간">
              {periods.map(({ key, name }) => (
                <button
                  type="button"
                  key={key}
                  aria-pressed={key === period}
                  onClick={() => {
                    setPeriod(key);
                    setSelected(new Set());
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
          {groups.length > 0 && (
            <label className="organize-filter-group">
              <Tag size={15} />
              <select
                aria-label="그룹 필터"
                value={currentGroup}
                onChange={(event) => {
                  setGroup(event.target.value);
                  setSelected(new Set());
                }}
              >
                <option value="">모든 그룹</option>
                {groups.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}

      {(visible.length > 0 || activeIds.size > 0) && (
        <div className="organize-select">
          <label>
            <input
              type="checkbox"
              checked={allChecked}
              disabled={!visible.length || busy}
              ref={(input) => {
                if (input) input.indeterminate = someChecked && !allChecked;
              }}
              aria-label="보이는 기록 모두 선택"
              onChange={() => toggle(visible, !allChecked)}
            />
            보이는 기록 모두 선택
          </label>
          {activeIds.size > 0 && (
            <div className="organize-batch">
              <strong>{activeIds.size}개 선택</strong>
              <button
                type="button"
                className="organize-action"
                disabled={busy}
                onClick={() => open({ kind: 'move' })}
              >
                <FolderInput size={16} />
                노트로 이동
              </button>
              {canOrganize && (
                <button
                  type="button"
                  className="organize-action"
                  disabled={busy}
                  onClick={() => void commit({ kind: 'organize' }, '선택한 기록을 정리했어요.')}
                >
                  <Check size={16} />
                  정리 완료
                </button>
              )}
              <button
                type="button"
                className="organize-action"
                disabled={busy}
                onClick={() => open({ kind: 'group' })}
              >
                <Tag size={15} />
                그룹 지정
              </button>
              {canUngroup && (
                <button
                  type="button"
                  className="organize-action"
                  disabled={busy}
                  onClick={() =>
                    void commit({ kind: 'group', name: '' }, '선택한 기록의 그룹을 해제했어요.')
                  }
                >
                  그룹 해제
                </button>
              )}
              <button
                type="button"
                className="organize-action organize-delete"
                disabled={busy}
                onClick={() => open({ kind: 'delete' })}
              >
                <Trash2 size={15} />
                선택 삭제
              </button>
              <button
                type="button"
                className="organize-text-button"
                disabled={busy}
                onClick={() => setSelected(new Set())}
              >
                선택 해제
              </button>
            </div>
          )}
        </div>
      )}
      {notice?.total === all.length && (
        <p className="organize-notice" role="status">
          {notice.text}
        </p>
      )}
      {error && !panel && <p role="alert">{error}</p>}

      {!visible.length && (
        <div className="organize-empty">
          {inbox ? <Inbox size={28} /> : <CalendarDays size={28} />}
          <h3>{inbox && !scope.length ? '수집함이 비어 있어요' : '조건에 맞는 기록이 없어요'}</h3>
          {inbox && !scope.length && <p>수집함에 저장한 기록이 여기에 나타나요.</p>}
        </div>
      )}

      {inbox ? (
        <div className="organize-records">{visible.map(renderRecord)}</div>
      ) : (
        <div className="organize-timeline">
          {[...visibleSessions].map(([id, shown]) => {
            const session = allSessions.get(id) ?? shown;
            const start = new Date(session.at(-1)!.createdAt);
            const end = new Date(session[0].createdAt);
            const name = session.find((entry) => entry.sessionName)?.sessionName ?? '';
            const endTime =
              start.toDateString() === end.toDateString()
                ? clock.format(end)
                : `${date.format(end)} ${clock.format(end)}`;
            const startTime = clock.format(start);
            const time = startTime === endTime ? startTime : `${startTime}–${endTime}`;
            const title = name || `${date.format(start)} ${time} 세션`;
            const checked = session.every((entry) => activeIds.has(entry.id));
            return (
              <section className="organize-session" key={id}>
                <div className="organize-session-top">
                  <div className="organize-session-date">
                    <CalendarDays size={18} />
                    <div>
                      <h3>{title}</h3>
                      <p>
                        {name && `${date.format(start)} ${time} · `}기록 {session.length}개
                      </p>
                    </div>
                  </div>
                  <div className="organize-session-actions">
                    <button
                      type="button"
                      className="organize-action"
                      aria-pressed={checked}
                      disabled={busy}
                      onClick={() => toggle(session, !checked)}
                    >
                      <Check size={15} />
                      세션 전체 선택
                    </button>
                    <button
                      type="button"
                      className="organize-action"
                      onClick={() =>
                        showMap(
                          session.map((entry) => entry.id),
                          title,
                        )
                      }
                    >
                      <Network size={15} />
                      세션 지도
                    </button>
                    <button
                      type="button"
                      className="organize-action"
                      disabled={busy}
                      onClick={() => open({ kind: 'session', id, name })}
                    >
                      <Pencil size={15} />
                      세션 이름 지정
                    </button>
                  </div>
                </div>
                <div className="organize-records">{shown.map(renderRecord)}</div>
              </section>
            );
          })}
        </div>
      )}

      {panel?.kind === 'delete' && (
        <Dialog title="선택한 기록 삭제" close={close}>
          <div>
            <strong>선택한 기록 {deleting.length}개와 메모를 삭제할까요?</strong>
            {hiddenCount > 0 && (
              <p className="organize-delete">현재 필터에 보이지 않는 기록 {hiddenCount}개가 포함됩니다.</p>
            )}
          </div>
          <DeletePreview entries={deleting} books={library.books} />
          <small>새로고침 전에는 ‘되돌리기’로 한 번에 복원할 수 있습니다.</small>
          {error && <p role="alert">{error}</p>}
          <div className="row between">
            <button data-first className="quiet" disabled={busy} onClick={close}>
              취소
            </button>
            <button
              className="danger"
              disabled={busy || !deleting.length}
              onClick={() => void commit({ kind: 'delete' }, `기록 ${deleting.length}개를 삭제했어요.`)}
            >
              삭제 확정
            </button>
          </div>
        </Dialog>
      )}
      {panel && panel.kind !== 'delete' && (
        <Dialog
          title={
            panel.kind === 'move' ? '노트로 이동' : panel.kind === 'group' ? '그룹 지정' : '세션 이름 지정'
          }
          close={close}
        >
          <form
            className="organize-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (panel.kind === 'move')
                void commit({ kind: 'move', bookId: value }, `${activeIds.size}개 기록을 노트로 옮겼어요.`);
              if (panel.kind === 'group' && value.trim())
                void commit({ kind: 'group', name: value }, '선택한 기록을 그룹으로 묶었어요.');
              if (panel.kind === 'session')
                void commit({ kind: 'session', id: panel.id, name: value }, '세션 이름을 저장했어요.');
            }}
          >
            {panel.kind === 'move' ? (
              <label>
                이동할 노트
                <select data-first value={value} onChange={(event) => setValue(event.target.value)}>
                  {library.books.map((book) => (
                    <option key={book.id} value={book.id}>
                      {book.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label>
                {panel.kind === 'group' ? '그룹 이름' : '세션 이름'}
                <input
                  data-first
                  maxLength={50}
                  list={panel.kind === 'group' && groups.length ? groupList : undefined}
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                />
              </label>
            )}
            {panel.kind === 'group' && groups.length > 0 && (
              <datalist id={groupList}>
                {groups.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            )}
            {error && <p role="alert">{error}</p>}
            <button
              className="primary"
              type="submit"
              disabled={busy || (panel.kind === 'group' && !value.trim())}
            >
              {panel.kind === 'move' ? '이동' : panel.kind === 'group' ? '그룹 저장' : '이름 저장'}
            </button>
          </form>
        </Dialog>
      )}
    </div>
  );
}
