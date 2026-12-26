import { filename, loginError, missing, request } from './http.ts';

type GoogleOAuth = {
  initTokenClient(options: {
    client_id: string;
    scope: string;
    include_granted_scopes: boolean;
    callback: (result: { access_token?: string; error?: string }) => void;
    error_callback: (error: { type: string }) => void;
  }): { requestAccessToken(): void };
};

function googleOAuth() {
  return (window as Window & { google?: { accounts: { oauth2: GoogleOAuth } } }).google?.accounts.oauth2;
}

let loading: Promise<GoogleOAuth> | undefined;

function loadGoogle() {
  loading ??= new Promise<GoogleOAuth>((resolve, reject) => {
    const script = document.createElement('script');
    function fail() {
      clearTimeout(timer);
      script.remove();
      loading = undefined;
      reject(new Error('Google 로그인 화면을 불러올 수 없습니다. 인터넷 연결을 확인해 주세요.'));
    }
    const timer = setTimeout(fail, 15_000);
    script.src = 'https://accounts.google.com/gsi/client';
    script.onerror = fail;
    script.onload = () => {
      clearTimeout(timer);
      const oauth = googleOAuth();
      if (oauth) resolve(oauth);
      else fail();
    };
    document.head.append(script);
  });
  return loading;
}

async function authorize(clientId: string) {
  // Reuse only the library. A retry can open the popup within the click handler.
  const oauth = googleOAuth() ?? (await loadGoogle());
  return new Promise<string>((resolve, reject) => {
    const client = oauth.initTokenClient({
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/drive.appdata',
      include_granted_scopes: false,
      callback: ({ access_token, error }) => {
        if (access_token && !error) resolve(access_token);
        else reject(new Error(loginError));
      },
      error_callback: ({ type }) =>
        reject(
          new Error(
            type === 'popup_failed_to_open'
              ? '로그인 팝업을 허용하고 다시 눌러 주세요.'
              : 'Google 로그인이 취소되었습니다.',
          ),
        ),
    });
    client.requestAccessToken();
  });
}

const files = 'https://www.googleapis.com/drive/v3/files';
const upload = 'https://www.googleapis.com/upload/drive/v3/files';

async function latest(clientId: string) {
  const headers = { Authorization: 'Bearer ' + (await authorize(clientId)) };
  const query = new URLSearchParams({
    spaces: 'appDataFolder',
    q: `name = '${filename}' and trashed = false`,
    orderBy: 'modifiedTime desc',
    fields: 'files(id)',
    pageSize: '1',
  });
  const response = await request(files + '?' + query, { headers });
  const data: { files: { id: string }[] } = await response.json();
  return { headers, id: data.files[0]?.id };
}

export async function backup(clientId: string, json: string) {
  const { headers, id } = await latest(clientId);
  if (id) {
    await request(`${upload}/${encodeURIComponent(id)}?uploadType=media`, {
      headers: { ...headers, 'Content-Type': 'application/json' },
      method: 'PATCH',
      body: json,
    });
    return;
  }

  // Create metadata and content in one request so a failed upload leaves no empty backup.
  const metadata = JSON.stringify({ name: filename, parents: ['appDataFolder'] });
  const boundary = crypto.randomUUID();
  const part = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`;
  await request(upload + '?uploadType=multipart', {
    headers: { ...headers, 'Content-Type': 'multipart/related; boundary=' + boundary },
    method: 'POST',
    body: `${part}${metadata}\r\n${part}${json}\r\n--${boundary}--\r\n`,
  });
}

export async function restore(clientId: string) {
  const { headers, id } = await latest(clientId);
  if (!id) throw new Error(missing);
  const response = await request(`${files}/${encodeURIComponent(id)}?alt=media`, { headers });
  return response.text();
}
