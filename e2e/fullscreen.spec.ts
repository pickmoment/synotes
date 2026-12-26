import { test, expect, type Page } from '@playwright/test';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const input = (page: Page) => page.getByRole('textbox', { name: '단어 입력' });
const isNative = (page: Page) =>
  page.evaluate(() => document.fullscreenElement === document.querySelector('.shell'));

test('map fullscreen fits the viewport and keeps the filter, selected word, memo and draft on exit', async ({
  page,
}) => {
  await page.goto('./');
  await input(page).fill('지도, 연결');
  await input(page).press('Enter');
  await expect(input(page)).toHaveValue('');
  await page.getByLabel('지도 기간').selectOption('today');
  await input(page).fill('작성 중');
  await button(page, '메모').click();
  await page.getByRole('textbox', { name: '메모' }).fill('임시 메모');
  await button(page, '지도 개념 보기').click();
  const graph = page.locator('.graph-container');
  const before = await graph.boundingBox();
  await button(page, '지도 전체화면').click();
  await expect.poll(() => isNative(page)).toBe(true);
  await expect(button(page, '전체화면 종료')).toBeVisible();
  await expect(page.locator('aside')).toBeHidden();
  await expect(input(page)).toBeHidden();
  await expect(button(page, '지도 개념 보기')).toHaveAttribute('aria-pressed', 'true');
  const size = await graph.boundingBox();
  expect(size!.width).toBeGreaterThan(before!.width);
  expect(size!.height).toBeGreaterThan(before!.height);
  await page.keyboard.press('/');
  await expect(input(page)).toBeFocused();
  await expect(input(page)).toHaveValue('작성 중');
  await expect(page.getByRole('textbox', { name: '메모' })).toHaveValue('임시 메모');
  await button(page, '전체화면 종료').click();
  await expect.poll(() => isNative(page)).toBe(false);
  await expect(page.locator('aside')).toBeVisible();
  await expect(page.getByLabel('지도 기간')).toHaveValue('today');
  await expect(button(page, '지도 개념 보기')).toHaveAttribute('aria-pressed', 'true');
  await expect(input(page)).toHaveValue('작성 중');
});

test('fullscreen supports search, editing, and browser-initiated exit', async ({ page }) => {
  await page.goto('./');
  await input(page).fill('공부, 메모장');
  await input(page).press('Enter');
  await expect(input(page)).toHaveValue('');
  await button(page, '지도 전체화면').click();
  await expect.poll(() => isNative(page)).toBe(true);
  await button(page, '개념 검색').click();
  await button(page, '공부 검색 결과').click();
  await button(page, '기록 수정').click();
  await page.getByRole('dialog').getByLabel('메모').fill('큰 화면에서 수정');
  await button(page, '수정 저장').click();
  await expect(page.getByText('큰 화면에서 수정')).toBeVisible();
  await button(page, '입력창 접기').click();
  await expect(input(page)).toBeHidden();
  await page.evaluate(() => document.exitFullscreen());
  await expect(button(page, '지도 전체화면')).toBeVisible();
  await expect(input(page)).toBeVisible();
  await expect(page.getByText('큰 화면에서 수정')).toBeVisible();
});

test('phone fallback expands the demo without native fullscreen and keeps Escape local to dialogs', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.addInitScript(() => Object.defineProperty(document, 'fullscreenEnabled', { value: false }));
  await page.goto('./');
  await button(page, '지도 전체화면').click();
  await expect(button(page, '전체화면 종료')).toBeVisible();
  await expect(button(page, '메뉴 열기')).toBeHidden();
  await expect(page.locator('.graph-container')).toHaveCSS('height', '740px');
  await button(page, '확대').click();
  await button(page, '지도 맞춤').click();
  await button(page, '개념 검색').click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(button(page, '전체화면 종료')).toBeVisible();
  await button(page, '입력창 열기').click();
  await input(page).fill('초안');
  await page.keyboard.press('Escape');
  await expect(button(page, '메뉴 열기')).toBeVisible();
  await expect(input(page)).toHaveValue('초안');
});
test('phone map filters have their own row when browser fullscreen is denied', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = async () => {
      throw new Error('unavailable');
    };
  });
  await page.goto('./');
  await input(page).fill('지식, 정리');
  await input(page).press('Enter');
  await expect(input(page)).toHaveValue('');
  await button(page, '지도 전체화면').click();
  await expect(button(page, '전체화면 종료')).toBeVisible();
  const controls = await button(page, '지도 맞춤').boundingBox();
  const filters = await page.getByLabel('지도 기간').boundingBox();
  expect(filters!.y).toBeGreaterThan(controls!.y + controls!.height);
  await button(page, '다중 선택').click();
  await button(page, '지식 개념 보기').click();
  await expect(button(page, '지식 선택 해제')).toBeVisible();
});
