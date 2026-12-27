import { test, expect, type Page } from '@playwright/test';

test('a failed second write rolls back the automatic backup as well as the restore', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('./');
  await save(page, '기존');
  await preview(page);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (key === 'snapshot') throw new DOMException('저장 공간 부족', 'QuotaExceededError');
      return put.call(this, value, key);
    };
  });
  await btn(page, '복원 확정').click();
  await expect(page.getByRole('alert')).toContainText('저장 공간');
  await page.reload();
  await expect(btn(page, '기존 개념 보기')).toBeVisible();
  await expect(btn(page, '독서 개념 보기')).toHaveCount(0);
  await btn(page, '백업 및 복원').click();
  await expect(btn(page, '자동 백업 불러오기')).toHaveCount(0);
  expect(errors).toEqual([]);
});
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const data = {
  version: 1,
  books: ['책', '음악'].map((id) => ({ id, name: id, color: '#abcdef' })),
  entries: ['책', '음악'].map((bookId, i) => ({
    id: bookId,
    bookId,
    words: [i ? '악보' : '독서'],
    memo: '',
    createdAt: '2025-01-01T00:00:00Z',
  })),
};
async function preview(p: Page) {
  await btn(p, '백업 및 복원').click();
  await p.locator('input[type=file]').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  });
  await expect(p.getByRole('radio', { name: '병합', exact: true })).toBeChecked();
}
async function save(p: Page, word: string) {
  const input = p.getByLabel('단어 입력');
  await input.fill(word);
  await input.press('Enter');
  await expect(input).toHaveValue('');
}
test('merge is the default and repeated imports do not replace the last recovery point', async ({
  page,
}) => {
  await page.goto('./');
  await save(page, '현재');
  await preview(page);
  await btn(page, '복원 확정').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  for (const w of ['현재', '독서', '악보']) await expect(btn(page, w + ' 개념 보기')).toBeVisible();
  await page.reload();
  await preview(page);
  await expect(btn(page, '복원 확정')).toBeDisabled();
  await btn(page, '취소').click();
  await btn(page, '자동 백업 불러오기').click();
  await page.getByRole('radio', { name: '전체 교체' }).check();
  await btn(page, '복원 확정').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await expect(btn(page, '현재 개념 보기')).toBeVisible();
  await expect(btn(page, '독서 개념 보기')).toHaveCount(0);
  await expect(btn(page, '악보 개념 보기')).toHaveCount(0);
});
test('selective import requires a choice, keeps the device note and skips other notebooks', async ({
  page,
}) => {
  await page.goto('./');
  await save(page, '현재');
  await preview(page);
  await page.getByRole('radio', { name: '선택 복원' }).check();
  await expect(btn(page, '복원 확정')).toBeDisabled();
  await page.getByRole('checkbox', { name: '책', exact: true }).check();
  await btn(page, '복원 확정').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await expect(btn(page, '현재 개념 보기')).toBeVisible();
  await expect(btn(page, '독서 개념 보기')).toBeVisible();
  await expect(btn(page, '악보 개념 보기')).toHaveCount(0);
  await expect(btn(page, '음악')).toHaveCount(0);
});
test('stale tab restore cannot overwrite either device data or the recovery point', async ({
  page,
  context,
}) => {
  await page.goto('./');
  await save(page, '기존');
  await preview(page);
  const other = await context.newPage();
  await other.goto('./');
  await save(other, '추가');
  await page.getByRole('radio', { name: '전체 교체' }).check();
  await btn(page, '복원 확정').click();
  await expect(page.getByRole('alert')).toContainText('다른 탭');
  await page.reload();
  await expect(btn(page, '추가 개념 보기')).toBeVisible();
  await btn(page, '백업 및 복원').click();
  await expect(btn(page, '자동 백업 불러오기')).toHaveCount(0);
});
test('cloud settings show the registration URLs and persist public identifiers without contacting providers', async ({
  page,
}) => {
  const mode = process.env.SYNOTES_BUILD_MODE;
  const google = mode !== 'dropbox';
  const dropbox = mode !== 'drive';
  await page.goto('./');
  await btn(page, '백업 및 복원').click();
  const settings = btn(page, '클라우드 연결 설정');
  if (mode === 'local-only') {
    await expect(settings).toHaveCount(0);
    return;
  }
  await settings.click();
  const client = page.getByLabel('Google OAuth 클라이언트 ID');
  const key = page.getByLabel('Dropbox 앱 키');
  const origin = new URL(page.url()).origin;
  if (google) {
    await expect(page.getByText(origin, { exact: true })).toBeVisible();
    await client.fill('invalid');
    await btn(page, '설정 저장').click();
    await expect(page.getByRole('alert')).toBeVisible();
    await client.fill('123-example.apps.googleusercontent.com');
  }
  if (dropbox) {
    await expect(page.getByText(new URL('./oauth.html', page.url()).href, { exact: true })).toBeVisible();
    await key.fill('exampleappkey01');
  }
  await btn(page, '설정 저장').click();
  await expect(btn(page, '백업')).toHaveCount(Number(google) + Number(dropbox));
  await page.reload();
  await btn(page, '백업 및 복원').click();
  await settings.click();
  if (google) await expect(client).toHaveValue('123-example.apps.googleusercontent.com');
  if (dropbox) await expect(key).toHaveValue('exampleappkey01');
  await btn(page, '기본값 복원').click();
  await btn(page, '설정 저장').click();
  await expect(settings).toBeVisible();
  const external = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .filter((r) => new URL(r.name).origin !== location.origin)
      .map((r) => r.name),
  );
  expect(external).toEqual([]);
});

test('Drive restore uses the saved app ID and the same local merge preview with simulated responses', async ({
  page,
}) => {
  test.skip(['local-only', 'dropbox'].includes(process.env.SYNOTES_BUILD_MODE ?? ''), 'Drive excluded');
  const id = '123-example.apps.googleusercontent.com';
  await page.route('https://accounts.google.com/gsi/client', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `window.google={accounts:{oauth2:{initTokenClient(options){return {requestAccessToken(){
      options.callback(options.client_id===${JSON.stringify(id)}?{access_token:'test-only'}:{error:'invalid_client'});
    }}}}}};`,
    }),
  );
  await page.route('https://www.googleapis.com/drive/v3/files**', (route) => {
    const url = new URL(route.request().url());
    return route.fulfill({ json: url.pathname.endsWith('/test') ? data : { files: [{ id: 'test' }] } });
  });
  await page.goto('./');
  await save(page, '현재');
  await btn(page, '백업 및 복원').click();
  await btn(page, '클라우드 연결 설정').click();
  await page.getByLabel('Google OAuth 클라이언트 ID').fill(id);
  await btn(page, '설정 저장').click();
  await page
    .locator('.provider')
    .filter({ hasText: 'Google Drive' })
    .getByRole('button', { name: '복원', exact: true })
    .click();
  await expect(page.getByRole('radio', { name: '병합', exact: true })).toBeChecked();
  await btn(page, '복원 확정').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(btn(page, '독서 개념 보기')).toBeVisible();
  await expect(btn(page, '현재 개념 보기')).toBeVisible();
});

test('Dropbox completes backup and opens the restore preview with popups blocked', async ({ page }) => {
  test.skip(['local-only', 'drive'].includes(process.env.SYNOTES_BUILD_MODE ?? ''), 'Dropbox excluded');
  const key = 'exampleappkey01';
  const uploads: string[] = [];
  let authorizations = 0;
  await page.addInitScript(() => {
    window.open = () => null;
  });
  await page.route('https://www.dropbox.com/oauth2/authorize?**', (route) => {
    authorizations++;
    const params = new URL(route.request().url()).searchParams;
    expect(params.get('client_id')).toBe(key);
    expect(params.get('code_challenge_method')).toBe('S256');
    const callback = new URL(params.get('redirect_uri')!);
    expect(callback.pathname).toBe('/synotes/oauth.html');
    callback.searchParams.set('state', params.get('state')!);
    callback.searchParams.set('code', 'test-only');
    return route.fulfill({ status: 302, headers: { location: callback.href } });
  });
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'authorization, content-type, dropbox-api-arg',
    'access-control-allow-methods': 'POST',
  };
  await page.route('https://api.dropboxapi.com/oauth2/token', (route) => {
    const params = new URLSearchParams(route.request().postData()!);
    expect(params.get('code')).toBe('test-only');
    expect(params.get('code_verifier')).toBeTruthy();
    return route.fulfill({ headers, json: { access_token: 'test-only' } });
  });
  await page.route('https://content.dropboxapi.com/2/files/*', (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (request.url().endsWith('/download')) return route.fulfill({ headers, json: data });
    uploads.push(request.postData()!);
    return route.fulfill({ headers, json: {} });
  });

  await page.goto('./');
  const appUrl = page.url();
  await save(page, '현재');
  await btn(page, '백업 및 복원').click();
  await btn(page, '클라우드 연결 설정').click();
  await page.getByLabel('Dropbox 앱 키').fill(key);
  await btn(page, '설정 저장').click();
  const dropbox = page.locator('.provider').filter({ hasText: 'Dropbox' });
  await dropbox.getByRole('button', { name: '백업', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Dropbox에 백업했습니다.');
  await expect(page).toHaveURL(appUrl);
  expect(uploads).toHaveLength(1);
  expect(JSON.parse(uploads[0]).entries[0].words).toEqual(['현재']);

  await page.reload();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await btn(page, '백업 및 복원').click();
  await dropbox.getByRole('button', { name: '복원', exact: true }).click();
  await expect(page.getByRole('radio', { name: '병합', exact: true })).toBeChecked();
  await expect(page).toHaveURL(appUrl);
  await btn(page, '복원 확정').click();
  await expect(btn(page, '독서 개념 보기')).toBeVisible();
  expect(uploads).toHaveLength(1);
  expect(authorizations).toBe(2);
});
