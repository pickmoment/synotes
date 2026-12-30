import { expect, test, type Page } from '@playwright/test';

const input = (p: Page) => p.getByRole('textbox', { name: '단어 입력' });
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
async function add(p: Page, words: string) {
  await input(p).fill(words);
  await expect(input(p)).toHaveValue(words);
  await button(p, '연결하기').click();
  await expect(input(p)).toHaveValue('');
  await expect(p.getByRole('alert')).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await expect(input(page)).toBeVisible();
});

test('composer focus stays on the word input for consecutive Enter saves', async ({ page }) => {
  const words = input(page);
  await words.fill('습관');
  await page.keyboard.press(',');
  await page.keyboard.insertText('독서');
  await page.keyboard.press('Enter');
  await expect(button(page, '독서 개념 보기')).toBeVisible();
  await expect(words).toBeFocused();
  // Both words also appear in the demo. Wait for the actual first save to finish.
  await expect(words).toBeEditable();
  await expect(words).toHaveValue('');
  await page.keyboard.insertText('기억, 반복');
  await page.keyboard.press('Enter');
  await expect(button(page, '기억 개념 보기')).toBeVisible();
  await expect(words).toBeFocused();
  await expect(words).toHaveValue('');
});

test('composer focus shortcut works from every view and preserves typed slashes', async ({ page }) => {
  for (const view of ['지식 지도', '기록 모아보기', '기억 복습']) {
    await button(page, view).click();
    await page.keyboard.press('/');
    await expect(input(page)).toBeFocused();
    await expect(input(page)).toHaveValue('');
  }
  await page.keyboard.press('/');
  await expect(input(page)).toHaveValue('/');
  await button(page, '메모').click();
  const memo = page.getByRole('textbox', { name: '메모' });
  await memo.click();
  await page.keyboard.press('/');
  await expect(memo).toHaveValue('/');
  await button(page, '개념 검색').click();
  const search = page.getByPlaceholder('개념 검색');
  await search.click();
  await page.keyboard.press('/');
  await expect(search).toHaveValue('/');
});

test('create offline, reload, autocomplete from IndexedDB, edit and recall', async ({ page, context }) => {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect(input(page)).toBeVisible();
  await context.setOffline(true);
  await add(page, '독서, 운동, 복습');
  await page.reload();
  await expect(button(page, '독서 개념 보기')).toBeVisible();
  await input(page).fill('ㄷㅅ');
  await page.getByRole('option', { name: '독서', exact: true }).click();
  await input(page).fill('시간');
  await input(page).press('Enter');
  await button(page, '독서 개념 보기').click();
  await expect(page.getByText('연결된 기록 2개')).toBeVisible();
  await button(page, '닫기').click();
  await button(page, '기록 모아보기').click();
  await button(page, '기록 수정').first().click();
  await page.getByLabel('기록 단어').fill('독서, 저녁');
  await button(page, '수정 저장').click();
  await expect(page.getByText('저녁', { exact: true })).toBeVisible();
  await button(page, '기억 복습').click();
  await button(page, '정답 확인').click();
  await expect(button(page, '다음 기록')).toBeVisible();
});

test('create and filter notebooks, search across the map', async ({ page }) => {
  await add(page, '시간, 산책');
  await button(page, '새 노트').click();
  await page.getByLabel('노트 이름').fill('과학');
  await button(page, '만들기').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: '저장할 노트' }).locator('option:checked')).toHaveText(
    '과학',
  );
  await add(page, '시냅스, 기억');
  await expect(button(page, '시냅스 개념 보기')).toBeVisible();
  await expect(button(page, '산책 개념 보기')).toHaveCount(0);
  await button(page, '전체 노트').click();
  await expect(button(page, '산책 개념 보기')).toBeVisible();
  await button(page, '개념 검색').click();
  await page.getByPlaceholder('개념 검색').fill('시냅스');
  await button(page, '시냅스 검색 결과').click();
  await expect(page.getByText('연결된 기록 1개')).toBeVisible();
});

test('notebook deletion defaults to inbox, supports cancel and undo, and preserves other selections', async ({
  page,
}) => {
  await expect(button(page, '노트 삭제 · 내 노트')).toBeDisabled();
  await button(page, '새 노트').click();
  await page.getByLabel('노트 이름').fill('과학');
  await button(page, '만들기').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const destination = page.getByLabel('저장할 노트');
  await expect(destination.locator('option:checked')).toHaveText('과학');
  await add(page, '별빛, 은하');
  const remove = button(page, '노트 삭제 · 과학');
  await remove.click();
  await expect(page.getByRole('dialog')).toContainText('기록 1개');
  await expect(page.getByRole('radio', { name: '수집함으로 옮기기' })).toBeChecked();
  await button(page, '취소').click();
  await expect(button(page, '과학')).toHaveAttribute('aria-pressed', 'true');

  await page.locator('.notebooks').getByText('내 노트', { exact: true }).click();
  await destination.selectOption({ label: '과학' });
  await remove.click();
  await button(page, '삭제 확정').click();
  await expect(remove).toHaveCount(0);
  await expect(button(page, '내 노트')).toHaveAttribute('aria-pressed', 'true');
  await expect(destination.locator('option:checked')).toHaveText('내 노트');
  await button(page, '수집함').click();
  await expect(button(page, '별빛')).toBeVisible();
  await button(page, '되돌리기').click();
  await expect(remove).toBeEnabled();
  await expect(button(page, '별빛')).toHaveCount(0);
  await button(page, '지식 지도').click();
  await expect(button(page, '별빛 개념 보기')).toBeVisible();
});

test('mobile notebook deletion with contents persists without deleting existing inbox entries', async ({
  page,
}) => {
  await add(page, '보관, 수집');
  await page.getByLabel('저장할 노트').selectOption({ label: '내 노트' });
  await add(page, '지울내용, 정리');
  await button(page, '새 노트').click();
  await page.getByLabel('노트 이름').fill('남길 노트');
  await button(page, '만들기').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.setViewportSize({ width: 360, height: 740 });
  await button(page, '메뉴 열기').click();
  await button(page, '노트 삭제 · 내 노트').click();
  await expect(page.getByRole('dialog')).toContainText('기록 1개');
  await page.getByRole('radio', { name: '기록과 메모도 함께 삭제' }).check();
  await button(page, '삭제 확정').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await expect(button(page, '보관 개념 보기')).toBeVisible();
  await expect(button(page, '지울내용 개념 보기')).toHaveCount(0);
  await button(page, '메뉴 열기').click();
  await expect(button(page, '노트 삭제 · 남길 노트')).toBeDisabled();
  await button(page, '수집함').click();
  await expect(button(page, '보관')).toBeVisible();
});

test('manual backup excludes demo, malformed restore never replaces notes, confirmed restore persists', async ({
  page,
}) => {
  await add(page, '독립, 보관');
  await button(page, '백업 및 복원').click();
  const downloaded = page.waitForEvent('download');
  await button(page, '파일로 백업').click();
  const path = await (await downloaded).path();
  const file = page.locator('input[type=file]');
  await file.setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(page.getByRole('alert')).toBeVisible();
  await button(page, '닫기').click();
  await add(page, '오늘, 내일');
  await button(page, '백업 및 복원').click();
  await file.setInputFiles(path);
  await expect(page.getByText('노트 1개 · 기록 1개')).toBeVisible();
  await page.getByRole('radio', { name: '전체 교체' }).check();
  await button(page, '복원 확정').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(button(page, '오늘 개념 보기')).toHaveCount(0);
  await page.reload();
  await expect(button(page, '독립 개념 보기')).toBeVisible();
  await expect(button(page, '오늘 개념 보기')).toHaveCount(0);
});

test('selected cloud modules are available offline without contacting a provider on startup', async ({
  page,
  context,
}) => {
  const mode = process.env.SYNOTES_BUILD_MODE;
  test.skip(!mode, 'Variant is set by the production build');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await context.setOffline(true);
  await button(page, '백업 및 복원').click();
  await expect(button(page, '파일로 백업')).toBeVisible();
  const drive = mode === 'production' || mode === 'drive';
  const dropbox = mode === 'production' || mode === 'dropbox';
  await expect(page.getByText('Google Drive', { exact: true })).toHaveCount(drive ? 1 : 0);
  await expect(page.getByText('Dropbox', { exact: true })).toHaveCount(dropbox ? 1 : 0);
  if (drive || dropbox) await expect(page.getByText(/덮어씁니다/)).toBeVisible();
  const external = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .filter((r) => new URL(r.name).origin !== location.origin)
      .map((r) => r.name),
  );
  expect(external).toEqual([]);
});

test('deleting one entry preserves the other occurrence of the same link', async ({ page }) => {
  await add(page, '습관, 기억, 반복');
  await add(page, '습관, 기억, 학습');
  await button(page, '기록 모아보기').click();
  await button(page, '기록 수정').first().click();
  await button(page, '삭제').click();
  await button(page, '삭제 확정').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await button(page, '지식 지도').click();
  await expect(button(page, '학습 개념 보기')).toHaveCount(0);
  await button(page, '습관 개념 보기').click();
  await expect(page.getByText('연결된 기록 1개')).toBeVisible();
  await expect(button(page, '반복')).toBeVisible();
});

test('mobile full width and IME-safe input', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await input(page).fill('메모, 연상');
  await input(page).dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await expect(input(page)).toHaveValue('메모, 연상');
  await input(page).press('Enter');
  await expect(button(page, '연상 개념 보기')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await button(page, '메뉴 열기').click();
  await button(page, '기록 모아보기').click();
  await expect(page.getByText('연상', { exact: true })).toBeVisible();
});
test('Shift+Enter goes to a multiline memo and Ctrl or Cmd+Enter resumes consecutive input with pins', async ({
  page,
}) => {
  const words = input(page);
  const memo = page.getByRole('textbox', { name: '메모' });
  await add(page, '기록, 독서');
  await button(page, '기록 개념 보기').click();
  for (const [shortcut, term] of [
    ['Control+Enter', '문장'],
    ['Meta+Enter', '질문'],
  ]) {
    await words.fill(term);
    await words.press('Shift+Enter');
    await expect(memo).toBeFocused();
    await expect(words).toHaveValue(term);
    await memo.fill(term + ' 첫 줄');
    await memo.press('Enter');
    await page.keyboard.insertText('둘째 줄');
    await expect(memo).toHaveValue(term + ' 첫 줄\n둘째 줄');
    await memo.press(shortcut);
    await expect(memo).toHaveCount(0);
    await expect(words).toBeFocused();
    await expect(words).toHaveValue('');
    await expect(button(page, '기록 선택 해제')).toBeVisible();
    await expect(page.getByText(term + ' 첫 줄 둘째 줄')).toBeVisible();
  }
  await expect(page.getByText('연결된 기록 3개')).toBeVisible();
});
