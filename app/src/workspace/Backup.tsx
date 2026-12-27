import { useEffect, useRef, useState } from 'react';
import { Download, Upload, Settings2, History } from 'lucide-react';
import { completeDropbox, providers, type Provider } from '../cloud/index.ts';
import {
  loadRecovery,
  type RecoveryPoint,
  decodeBackup,
  encodeBackup,
  type Library,
} from '../data/index.ts';
import { Dialog, message } from '../ui/Dialog.tsx';

import { CloudSettings } from '../cloud/CloudSettings.tsx';
import { RestorePreview } from './RestorePreview.tsx';
import './backup.css';

function download(lib: Library, prefix = 'synotes-') {
  const blob = new Blob([encodeBackup(lib)], { type: 'application/json' });
  const anchor = document.createElement('a');
  anchor.href = URL.createObjectURL(blob);
  anchor.download = prefix + new Date().toISOString().slice(0, 10) + '.json';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 30000);
}

type Props = {
  lib: Library;
  restore: (lib: Library) => Promise<void>;
  close: () => void;
  dropboxCallback?: URLSearchParams;
};
export default function Backup({ lib, restore, close, dropboxCallback }: Props) {
  const file = useRef<HTMLInputElement>(null);
  const [incoming, preview] = useState<Library>();
  const [error, fail] = useState('');
  const [status, notify] = useState('');
  const [settings, configure] = useState(false);
  const [recovery, setRecovery] = useState<RecoveryPoint>();
  useEffect(() => {
    let active = true;
    loadRecovery()
      .then((point) => {
        if (active) setRecovery(point);
      })
      .catch(() => {
        if (active) fail('자동 백업을 읽지 못했습니다.');
      });
    return () => {
      active = false;
    };
  }, []);
  const [busy, working] = useState(Boolean(dropboxCallback));
  const resumed = useRef(false);
  function resetMessages() {
    fail('');
    notify('');
  }
  async function run(task: () => Promise<void>) {
    resetMessages();
    working(true);
    try {
      await task();
    } catch (err) {
      fail(
        err instanceof DOMException && err.name === 'QuotaExceededError'
          ? '저장 공간이 부족해 복원을 중단했습니다. 기존 기록과 자동 백업은 유지됩니다.'
          : message(err),
      );
    } finally {
      working(false);
    }
  }
  useEffect(() => {
    if (!__DROPBOX__ || !dropboxCallback || resumed.current) return;
    resumed.current = true;
    void run(async () => {
      const result = await completeDropbox(dropboxCallback, () => encodeBackup(lib));
      if (result.kind === 'backup') notify('Dropbox에 백업했습니다.');
      else preview(decodeBackup(result.json));
    });
  }, [dropboxCallback, lib]);
  const backup = (provider: Provider) =>
    run(async () => {
      const json = encodeBackup(lib);
      if (provider.id === 'dropbox') return provider.start({ kind: 'backup', json });
      await provider.backup(json);
      notify(provider.name + '에 백업했습니다.');
    });
  const restoreBackup = (provider: Provider) =>
    run(async () => {
      if (provider.id === 'dropbox') return provider.start({ kind: 'restore' });
      preview(decodeBackup(await provider.restore()));
    });
  return (
    <Dialog
      title="백업 및 복원"
      close={() => {
        if (!busy) close();
      }}
    >
      {settings ? (
        <CloudSettings
          done={(saved) => {
            configure(false);
            if (saved) notify('연결 설정을 이 브라우저에 저장했습니다.');
          }}
        />
      ) : incoming ? (
        <RestorePreview
          lib={lib}
          incoming={incoming}
          recovery={incoming === recovery?.snapshot}
          busy={busy}
          download={() => download(lib)}
          cancel={() => {
            preview(undefined);
            resetMessages();
          }}
          confirm={(next) =>
            run(async () => {
              await restore(next);
              close();
            })
          }
        />
      ) : (
        <>
          <p>기록은 이 브라우저에 저장됩니다. 사이트 데이터를 지우거나 기기를 바꾸기 전에 백업해 두세요.</p>
          <div className="row wrap">
            <button className="primary" onClick={() => download(lib)}>
              <Download size={16} />
              파일로 백업
            </button>
            <button className="quiet" disabled={busy} onClick={() => file.current?.click()}>
              <Upload size={16} />
              파일에서 복원
            </button>
          </div>
          <input
            ref={file}
            type="file"
            hidden
            accept=".json,application/json"
            onChange={(e) => {
              const selected = e.target.files?.[0];
              e.target.value = '';
              if (selected) void run(async () => preview(decodeBackup(await selected.text())));
            }}
          />
          {providers.length > 0 && (
            <>
              <hr />
              <div className="row between wrap">
                <h3>클라우드 백업</h3>
                <button
                  className="setup-link"
                  disabled={busy}
                  onClick={() => {
                    resetMessages();
                    configure(true);
                  }}
                >
                  <Settings2 size={16} />
                  클라우드 연결 설정
                </button>
              </div>
              <p>
                백업할 때마다 선택한 계정의 이전 백업을 덮어씁니다. 자동 동기화되지 않으며 백업 파일은
                암호화되지 않은 JSON입니다.
              </p>
              {providers.map((p) => (
                <div className="row between wrap provider" key={p.id}>
                  <strong>{p.name}</strong>
                  {p.configured ? (
                    <div className="row">
                      <button className="quiet" disabled={busy} onClick={() => backup(p)}>
                        백업
                      </button>
                      <button className="quiet" disabled={busy} onClick={() => restoreBackup(p)}>
                        복원
                      </button>
                    </div>
                  ) : (
                    <small>{p.id === 'drive' ? 'OAuth 클라이언트 ID' : '앱 키'} 설정 필요</small>
                  )}
                </div>
              ))}
            </>
          )}
          {recovery && (
            <>
              <hr />
              <section className="recovery">
                <h3>
                  <History size={17} />
                  복원 전 자동 백업
                </h3>
                <small>
                  {new Date(recovery.savedAt).toLocaleString('ko-KR')} · 노트{' '}
                  {recovery.snapshot.books.length}개 · 기록 {recovery.snapshot.entries.length}개
                </small>
                <div className="row wrap">
                  <button
                    className="quiet"
                    disabled={busy}
                    onClick={() => {
                      resetMessages();
                      preview(recovery.snapshot);
                    }}
                  >
                    자동 백업 불러오기
                  </button>
                  <button
                    className="download-current"
                    onClick={() => download(recovery.snapshot, 'synotes-recovery-')}
                  >
                    <Download size={15} />
                    자동 백업 내려받기
                  </button>
                </div>
              </section>
            </>
          )}
        </>
      )}
      {(busy || status) && <p role="status">{busy ? '처리 중…' : status}</p>}
      {error && <p role="alert">{error}</p>}
    </Dialog>
  );
}
