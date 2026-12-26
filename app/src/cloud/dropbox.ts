import { filename, loginError, request } from './http.ts';

function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

function nonce() {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

async function readCode(popup: Window, redirect: URL, state: string) {
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    if (popup.closed) throw new Error('Dropbox 로그인이 취소되었습니다.');
    let callback: URL | undefined;
    try {
      callback = new URL(popup.location.href);
    } catch {
      // Cross-origin reads fail until Dropbox returns to our static page.
    }
    if (callback?.origin === redirect.origin && callback.pathname === redirect.pathname) {
      const code = callback.searchParams.get('code');
      if (callback.searchParams.get('state') !== state || !code) throw new Error(loginError);
      return code;
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error('Dropbox 로그인 시간이 초과되었습니다. 다시 시도해 주세요.');
}

async function authorize(appKey: string, popup: Window) {
  const redirect = new URL('./oauth.html', window.location.href);
  const common = { client_id: appKey, redirect_uri: redirect.href };
  const verifier = nonce();
  const state = nonce();
  let code: string;
  try {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const query = new URLSearchParams({
      ...common,
      state,
      response_type: 'code',
      token_access_type: 'online',
      scope: 'files.content.write files.content.read',
      code_challenge_method: 'S256',
      code_challenge: base64url(new Uint8Array(hash)),
    });
    popup.location.replace('https://www.dropbox.com/oauth2/authorize?' + query);
    code = await readCode(popup, redirect, state);
  } finally {
    popup.close();
  }

  const response = await request('https://api.dropboxapi.com/oauth2/token', {
    method: 'POST',
    body: new URLSearchParams({
      ...common,
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
    }),
  });
  const { access_token } = await response.json();
  if (!access_token) throw new Error(loginError);
  return 'Bearer ' + access_token;
}

const content = 'https://content.dropboxapi.com/2/files/';
const path = '/' + filename;

export async function backup(appKey: string, popup: Window, json: string) {
  const Authorization = await authorize(appKey, popup);
  await request(content + 'upload', {
    method: 'POST',
    body: json,
    headers: {
      Authorization,
      'Dropbox-API-Arg': JSON.stringify({ path, mode: 'overwrite' }),
      'Content-Type': 'application/octet-stream',
    },
  });
}

export async function restore(appKey: string, popup: Window) {
  const Authorization = await authorize(appKey, popup);
  const response = await request(content + 'download', {
    method: 'POST',
    headers: { Authorization, 'Dropbox-API-Arg': JSON.stringify({ path }) },
  });
  return response.text();
}
