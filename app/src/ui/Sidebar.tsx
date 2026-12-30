import {
  ArrowDownToLine,
  BookOpen,
  Brain,
  Check,
  Cloud,
  FileOutput,
  History,
  Inbox,
  Layers3,
  Network,
  Plus,
  Sparkles,
  Tags,
  Trash2,
  X,
} from 'lucide-react';
import { type Library, type Notebook } from '../data/index.ts';
import { toggleBook } from '../workspace/actions.ts';
import { useInstall } from '../pwa/index.ts';

export const views = {
  map: { icon: Network, label: '지식 지도' },
  inbox: { icon: Inbox, label: '수집함' },
  records: { icon: History, label: '기록 모아보기' },
  review: { icon: Brain, label: '기억 복습' },
  concepts: { icon: Tags, label: '개념 정리' },
  insights: { icon: Sparkles, label: '정리 추천' },
};
export type Page = keyof typeof views;
type Props = {
  library: Library;
  page: Page;
  opened: boolean;
  close: () => void;
  go: (view: Page) => void;
  open: (panel: 'new' | 'backup' | 'install' | 'export' | { deleteBook: Notebook }) => void;
  selection: string[];
  select: (ids: string[]) => void;
};
export function Sidebar({ library, page, opened, close, go, open, selection, select }: Props) {
  const install = useInstall();
  const counts = new Map<string, number>();
  for (const entry of library.entries) {
    const key = entry.inbox ? '' : entry.bookId;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  function launch(panel: Parameters<Props['open']>[0]) {
    close();
    open(panel);
  }
  return (
    <>
      {opened && <button aria-label="메뉴 닫기" className="veil" onClick={close} />}
      <aside className={opened ? 'opened' : ''}>
        <div className="brand">
          <img src="./icon-192.png" alt="" />
          Synotes
          <button className="icon mobile" aria-label="사이드바 닫기" onClick={close}>
            <X />
          </button>
        </div>
        <nav>
          {(Object.keys(views) as Page[]).map((key) => {
            const { icon: Icon, label } = views[key];
            return (
              <button
                key={key}
                aria-label={label}
                aria-current={page === key ? 'page' : undefined}
                onClick={() => go(key)}
              >
                <Icon />
                {label}
                {key === 'inbox' && <small className="inbox-total">{counts.get('') ?? 0}</small>}
              </button>
            );
          })}
        </nav>
        <div className="side-title row between">
          노트
          <button className="icon" aria-label="새 노트" title="새 노트" onClick={() => launch('new')}>
            <Plus />
          </button>
        </div>
        <div className="notebooks">
          <button
            aria-label="전체 노트"
            aria-pressed={!selection.length}
            onClick={() => {
              select([]);
              close();
            }}
          >
            <Layers3 />
            전체 노트<small>{library.entries.length}</small>
          </button>
          {library.books.map((b) => (
            <div className="notebook-row" key={b.id}>
              <button
                aria-pressed={selection.includes(b.id)}
                onClick={() => select(toggleBook(selection, b.id))}
              >
                <BookOpen color={b.color} />
                <span>{b.name}</span>
                <small>{selection.includes(b.id) ? <Check size={15} /> : (counts.get(b.id) ?? 0)}</small>
              </button>
              <button
                className="icon delete-book"
                aria-label={'노트 삭제 · ' + b.name}
                title={library.books.length === 1 ? '노트는 하나 이상 남겨야 합니다.' : '노트 삭제'}
                disabled={library.books.length === 1}
                onClick={() => launch({ deleteBook: b })}
              >
                <Trash2 />
              </button>
            </div>
          ))}
        </div>
        <div className="side-footer">
          <button onClick={() => launch('export')}>
            <FileOutput />
            텍스트 내보내기
          </button>
          {!install.installed && (
            <button
              onClick={() => {
                close();
                if (install.canInstall) void install.install();
                else open('install');
              }}
            >
              <ArrowDownToLine />앱 설치
            </button>
          )}
          <button onClick={() => launch('backup')}>
            <Cloud />
            백업 및 복원
          </button>
        </div>
      </aside>
    </>
  );
}
