import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { cloudIds, defaultCloudIds, storeCloudIds } from './settings.ts';
import { message } from '../ui/Dialog.tsx';

export function CloudSettings({ done }: { done: (saved: boolean) => void }) {
  const [ids, set] = useState(cloudIds);
  const [error, fail] = useState('');
  return (
    <form
      className="cloud-setup"
      onSubmit={(e) => {
        e.preventDefault();
        try {
          storeCloudIds(ids);
          done(true);
        } catch (err) {
          fail(message(err));
        }
      }}
    >
      <div>
        <h3>클라우드 연결 설정</h3>
        <p>
          사용할 서비스만 입력하세요. 이 브라우저에만 저장되며 백업에 포함되지 않습니다. 비밀번호나 앱
          시크릿은 입력하지 마세요.
        </p>
      </div>
      {__DRIVE__ && (
        <section>
          <div className="row between wrap">
            <strong>Google Drive</strong>
            <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">
              Google Cloud 콘솔 <ExternalLink size={13} />
            </a>
          </div>
          <p>
            Drive API를 켜고 웹 애플리케이션용 OAuth 클라이언트를 만드세요. 아래 주소를 승인된 JavaScript
            원본에 등록하세요.
          </p>
          <code>{location.origin}</code>
          <label>
            Google OAuth 클라이언트 ID
            <input
              autoComplete="off"
              spellCheck={false}
              placeholder="….apps.googleusercontent.com"
              value={ids.drive}
              onChange={(e) => set({ ...ids, drive: e.target.value })}
            />
          </label>
        </section>
      )}
      {__DROPBOX__ && (
        <section>
          <div className="row between wrap">
            <strong>Dropbox</strong>
            <a href="https://www.dropbox.com/developers/apps" target="_blank" rel="noreferrer">
              Dropbox 앱 콘솔 <ExternalLink size={13} />
            </a>
          </div>
          <p>
            App folder 앱에 files.content.read와 files.content.write 권한을 켜고 아래 주소를 Redirect URIs에
            등록하세요.
          </p>
          <code>{new URL('./oauth.html', location.href).href}</code>
          <label>
            Dropbox 앱 키
            <input
              autoComplete="off"
              spellCheck={false}
              placeholder="App key"
              value={ids.dropbox}
              onChange={(e) => set({ ...ids, dropbox: e.target.value })}
            />
          </label>
        </section>
      )}
      <p>저장 후 백업 또는 복원을 누르면 로그인합니다. 다른 기기에서는 같은 앱과 계정을 사용하세요.</p>
      {error && <p role="alert">{error}</p>}
      <div className="row between wrap">
        <button
          type="button"
          className="reset-cloud"
          onClick={() => {
            set(defaultCloudIds());
            fail('');
          }}
        >
          기본값 복원
        </button>
        <div className="row">
          <button type="button" className="quiet" onClick={() => done(false)}>
            취소
          </button>
          <button className="primary" type="submit">
            설정 저장
          </button>
        </div>
      </div>
    </form>
  );
}
