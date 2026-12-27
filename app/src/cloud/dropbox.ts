import { filename, loginError, request } from './http.ts';

export type DropboxOperation = { kind: 'backup'; json: string } | { kind: 'restore' };

type Pending = {
  appKey: string;
  state: string;
  verifier: string;
  expiresAt: number;
} & ({ kind: 'backup'; digest: string } | { kind: 'restore' });

type Completed = { kind: 'backup' } | { kind: 'restore'; json: string };

function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

function nonce() {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

async function digest(value: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return base64url(new Uint8Array(hash));
}

function redirectUri() {
  return new URL('./oauth.html', window.location.href).href;
}

export async function start(appKey: string, operation: DropboxOperation) {
  const redirect = redirectUri();
  const verifier = nonce();
  // The callback page recognizes new same-window flows by this prefix.
  const state = 'synotes.redirect.' + nonce();
  const query = new URLSearchParams({
    client_id: appKey,
    redirect_uri: redirect,
    state,
    response_type: 'code',
    token_access_type: 'online',
    scope: 'files.content.write files.content.read',
    code_challenge_method: 'S256',
    code_challenge: await digest(verifier),
  });
  const common = { appKey, state, verifier, expiresAt: Date.now() + 180_000 };
  const pending: Pending =
    operation.kind === 'backup'
      ? { ...common, kind: 'backup', digest: await digest(operation.json) }
      : { ...common, kind: 'restore' };
  try {
    sessionStorage.setItem('synotes:dropbox:' + redirect, JSON.stringify(pending));
  } catch {
    throw new Error('Dropbox 로그인을 시작하려면 브라우저의 세션 저장소를 허용해 주세요.');
  }
  window.location.assign('https://www.dropbox.com/oauth2/authorize?' + query);
}

function takePending(redirect: string, returnedState: string | null): Pending {
  const key = 'synotes:dropbox:' + redirect;
  let pending: Pending | null;
  try {
    pending = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (pending && (pending.state === returnedState || pending.expiresAt <= Date.now())) {
      sessionStorage.removeItem(key);
    }
  } catch {
    throw new Error(loginError);
  }
  if (!pending || pending.state !== returnedState) throw new Error(loginError);
  if (pending.expiresAt <= Date.now()) {
    throw new Error('Dropbox 로그인 시간이 초과되었습니다. 다시 시도해 주세요.');
  }
  return pending;
}

async function authorize(appKey: string, redirect: string, verifier: string, code: string) {
  const response = await request('https://api.dropboxapi.com/oauth2/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: appKey,
      redirect_uri: redirect,
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
    }),
  });
  const { access_token } = await response.json();
  if (!access_token) throw new Error(loginError);
  return 'Bearer ' + access_token;
}

export async function complete(
  appKey: string,
  callback: URLSearchParams,
  backup: () => string,
): Promise<Completed> {
  const redirect = redirectUri();
  const pending = takePending(redirect, callback.get('state'));
  if (pending.appKey !== appKey) throw new Error(loginError);
  if (callback.get('error') === 'access_denied') throw new Error('Dropbox 로그인이 취소되었습니다.');
  const code = callback.get('code');
  if (!code || callback.has('error')) throw new Error(loginError);

  let json: string | undefined;
  if (pending.kind === 'backup') {
    json = backup();
    if ((await digest(json)) !== pending.digest) {
      throw new Error('Dropbox에 로그인하는 동안 기록이 바뀌었습니다. 백업을 다시 눌러 주세요.');
    }
  }

  const Authorization = await authorize(appKey, redirect, pending.verifier, code);
  const content = 'https://content.dropboxapi.com/2/files/';
  const path = '/' + filename;
  if (json !== undefined) {
    await request(content + 'upload', {
      method: 'POST',
      body: json,
      headers: {
        Authorization,
        'Dropbox-API-Arg': JSON.stringify({ path, mode: 'overwrite' }),
        'Content-Type': 'application/octet-stream',
      },
    });
    return { kind: 'backup' };
  }
  const response = await request(content + 'download', {
    method: 'POST',
    headers: { Authorization, 'Dropbox-API-Arg': JSON.stringify({ path }) },
  });
  return { kind: 'restore', json: await response.text() };
}
