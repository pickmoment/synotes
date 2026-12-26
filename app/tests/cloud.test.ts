import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as drive from '../src/cloud/drive.ts';
import * as dropbox from '../src/cloud/dropbox.ts';

const backup = '{"title":"한글 메모"}';
const file = 'synotes-backup.json';
const origin = 'https://notes.example';
const redirect = origin + '/app/oauth.html';

function network(...responses: Response[]) {
  const calls: Request[] = [];
  globalThis.fetch = async (input, init) => {
    calls.push(new Request(input, init));
    const response = responses.shift();
    assert.ok(response, 'Unexpected network request');
    return response;
  };
  return calls;
}

type TokenOptions = {
  client_id: string;
  scope: string;
  include_granted_scopes: boolean;
  callback: (data: object) => void;
};

function google(result: object = { access_token: 'short-lived' }) {
  const auth: TokenOptions[] = [];
  Object.assign(globalThis, {
    window: {
      google: {
        accounts: {
          oauth2: {
            initTokenClient(options: TokenOptions) {
              auth.push(options);
              return { requestAccessToken: () => options.callback(result) };
            },
          },
        },
      },
    },
  });
  return auth;
}

test('Drive creates a private appData backup and sends only the requested scope', async () => {
  const auth = google();
  const requests = network(Response.json({ files: [] }), Response.json({ id: 'new' }));
  await drive.backup('public-client', backup);
  const [list, create] = requests;
  assert.equal(auth[0].client_id, 'public-client');
  assert.equal(auth[0].scope, 'https://www.googleapis.com/auth/drive.appdata');
  assert.equal(auth[0].include_granted_scopes, false);
  const search = new URL(list.url).searchParams;
  assert.equal(search.get('spaces'), 'appDataFolder');
  assert.ok(search.get('q')?.includes(file));
  assert.ok(search.get('q')?.includes('trashed = false'));
  assert.equal(search.get('orderBy'), 'modifiedTime desc');
  assert.equal(create.method, 'POST');
  assert.equal(create.url, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart');
  assert.equal(create.headers.get('authorization'), 'Bearer short-lived');
  const body = await create.text();
  assert.ok(body.includes('"parents":["appDataFolder"]'));
  assert.ok(body.includes(backup));
});

test('Drive retries loading Google Identity Services after a network error', async () => {
  let attempts = 0;
  Object.assign(globalThis, {
    window: {},
    document: {
      createElement: () => ({ remove() {} }),
      head: {
        append(script: HTMLScriptElement) {
          assert.equal(script.src, 'https://accounts.google.com/gsi/client');
          attempts++;
          queueMicrotask(() => script.onerror?.(new Event('error')));
        },
      },
    },
  });
  await assert.rejects(drive.restore('client'), /불러/);
  await assert.rejects(drive.restore('client'), /불러/);
  assert.equal(attempts, 2);
});

test('Drive overwrites the existing file and downloads its content on a new grant', async () => {
  const auth = google();
  const list = () => Response.json({ files: [{ id: 'existing' }] });
  const calls = network(list(), Response.json({}), list(), new Response(backup));
  await drive.backup('client', backup);
  assert.equal(calls[1].method, 'PATCH');
  assert.equal(calls[1].url, 'https://www.googleapis.com/upload/drive/v3/files/existing?uploadType=media');
  assert.equal(await calls[1].text(), backup);
  assert.equal(await drive.restore('client'), backup);
  assert.equal(calls[3].url, 'https://www.googleapis.com/drive/v3/files/existing?alt=media');
  assert.equal(auth.length, 2);
});

test('Drive reports a missing backup, rejected login and expired token in Korean', async () => {
  google();
  const calls = network(Response.json({ files: [] }), new Response('sensitive', { status: 401 }));
  await assert.rejects(drive.restore('client'), /백업.*없/);
  await assert.rejects(drive.restore('client'), /인증|로그인/);
  google({ error: 'access_denied' });
  await assert.rejects(drive.backup('client', backup), /인증|로그인/);
  assert.equal(calls.length, 2);
});

function popup(stateOverride?: string) {
  Object.assign(globalThis, { window: { location: { href: origin + '/app/#home' } } });
  const auth = new URLSearchParams();
  const dialog = {
    closed: false,
    close() {
      this.closed = true;
    },
    location: {
      href: 'about:blank',
      replace(url: string) {
        const target = new URL(url);
        assert.equal(target.origin + target.pathname, 'https://www.dropbox.com/oauth2/authorize');
        target.searchParams.forEach((value, key) => auth.set(key, value));
        const state = stateOverride ?? auth.get('state');
        this.href = redirect + '?code=abc&state=' + state;
      },
    },
  };
  return { auth, dialog: dialog as unknown as Window };
}

test('Dropbox exchanges a matching PKCE code and overwrites only the app backup', async () => {
  const { auth, dialog } = popup();
  const calls = network(Response.json({ access_token: 'ephemeral' }), Response.json({}));
  await dropbox.backup('app-key', dialog, backup);
  assert.ok(dialog.closed);
  assert.equal(auth.get('client_id'), 'app-key');
  assert.equal(auth.get('redirect_uri'), redirect);
  assert.equal(auth.get('response_type'), 'code');
  assert.equal(auth.get('token_access_type'), 'online');
  assert.equal(auth.get('code_challenge_method'), 'S256');
  assert.ok(auth.get('state'));
  assert.equal(calls[0].url, 'https://api.dropboxapi.com/oauth2/token');
  const params = new URLSearchParams(await calls[0].text());
  assert.equal(params.get('code'), 'abc');
  assert.equal(params.get('redirect_uri'), redirect);
  assert.equal(params.has('client_secret'), false);
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(params.get('code_verifier')!),
  );
  assert.equal(auth.get('code_challenge'), Buffer.from(digest).toString('base64url'));
  assert.equal(calls[1].url, 'https://content.dropboxapi.com/2/files/upload');
  assert.equal(calls[1].headers.get('authorization'), 'Bearer ephemeral');
  const args = JSON.parse(calls[1].headers.get('Dropbox-API-Arg')!);
  assert.equal(args.path, '/' + file);
  assert.equal(args.mode, 'overwrite');
  assert.equal(await calls[1].text(), backup);
});

test('Dropbox closes a mismatched callback without exchanging its code', async () => {
  const { dialog } = popup('wrong-state');
  const calls = network();
  await assert.rejects(dropbox.restore('app-key', dialog), /인증/);
  assert.ok(dialog.closed);
  assert.equal(calls.length, 0);
});

test('Dropbox downloads the same path and distinguishes absent files', async () => {
  const token = () => Response.json({ access_token: 'tmp' });
  const missing = Response.json({ error_summary: 'path/not_found/..' }, { status: 409 });
  const calls = network(token(), new Response(backup), token(), missing);
  assert.equal(await dropbox.restore('key', popup().dialog), backup);
  assert.equal(calls[1].url, 'https://content.dropboxapi.com/2/files/download');
  assert.equal(JSON.parse(calls[1].headers.get('Dropbox-API-Arg')!).path, '/' + file);
  await assert.rejects(dropbox.restore('key', popup().dialog), /백업.*없/);
});
