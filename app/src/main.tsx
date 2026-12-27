import { createRoot } from 'react-dom/client';
import { loadLibrary } from './data/index.ts';
import { registerPwa } from './pwa/index.ts';
import { App } from './App.tsx';
import './ui/base.css';
import './ui/workspace.css';

const dropboxHash = '#dropbox?';
const dropboxCallback =
  __DROPBOX__ && location.hash.startsWith(dropboxHash)
    ? new URLSearchParams(location.hash.slice(dropboxHash.length))
    : undefined;
if (dropboxCallback) history.replaceState(history.state, '', location.pathname + location.search);

registerPwa();
const root = createRoot(document.getElementById('root')!);
loadLibrary()
  .then((library) => root.render(<App initial={library} initialDropboxCallback={dropboxCallback} />))
  .catch(() => {
    root.render(
      <main className="empty">
        <h2>브라우저 저장소를 열 수 없어요.</h2>
        <p>이 사이트에서 데이터 저장을 허용한 뒤 다시 시도해 주세요.</p>
        <button className="primary" onClick={() => location.reload()}>
          다시 시도
        </button>
      </main>,
    );
  });
