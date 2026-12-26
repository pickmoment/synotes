import { expect, test, type Page } from '@playwright/test';

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
async function apply(page: Page, action: string, target?: string) {
  await button(page, action).click();
  const dialog = page.getByRole('dialog');
  if (target) await dialog.getByRole('textbox').fill(target);
  await dialog.getByRole('button', { name: '변경 확정' }).click();
  await expect(dialog).toHaveCount(0);
}
test.beforeEach(async ({ page }) => {
  await page.goto('./');
  const input = page.getByRole('textbox', { name: '단어 입력' });
  for (const words of ['사과, 과일, 배', '사과, 마음']) {
    await input.fill(words);
    await input.press('Enter');
    await expect(input).toHaveValue('');
  }
  await button(page, '개념 정리').click();
  await button(page, '사과 선택').click();
});
test('rename, undo, search by alias and merge', async ({ page }) => {
  await apply(page, '이름 변경', '청사과');
  await expect(button(page, '청사과 선택')).toBeVisible();
  await button(page, '되돌리기').click();
  await button(page, '사과 선택').click();
  await apply(page, '별칭 추가', '애플');
  const search = page.getByRole('searchbox', { name: '개념 또는 별칭 찾기' });
  await search.fill('ㅇㅍ');
  await expect(button(page, '사과 선택')).toBeVisible();
  await expect(button(page, '과일 선택')).toHaveCount(0);
  await search.clear();
  await apply(page, '애플 별칭 삭제');
  await apply(page, '병합', '과일');
  await expect(button(page, '사과 선택')).toHaveCount(0);
  await expect(button(page, '사과 별칭 삭제')).toBeVisible();
  await page.reload();
  const input = page.getByRole('textbox', { name: '단어 입력' });
  await input.fill('사과');
  await expect(page.getByRole('option', { name: '과일', exact: true })).toBeVisible();
  await input.fill('사과, 과일, 포도');
  await input.press('Enter');
  await expect(input).toHaveValue('');
  await button(page, '개념 정리').click();
  await button(page, '과일 선택').click();
  await expect(button(page, '사과 선택')).toHaveCount(0);
  await expect(button(page, '포도 연결 해제')).toBeVisible();
});
test('remove a link, add a pair, and split selected entries on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await apply(page, '과일 연결 해제');
  await expect(button(page, '배 연결 해제')).toBeVisible();
  await expect(button(page, '과일 연결 해제')).toHaveCount(0);
  await apply(page, '연결 추가', '과수원');
  await expect(button(page, '과수원 연결 해제')).toBeVisible();
  await button(page, '분리').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox').fill('사죄');
  await dialog.getByRole('checkbox', { name: /마음/ }).check();
  await expect(dialog).toContainText('기록 1개');
  await button(page, '변경 확정').click();
  await expect(dialog).toHaveCount(0);
  await button(page, '사죄 선택').click();
  await expect(button(page, '마음 연결 해제')).toBeVisible();
  await expect(button(page, '과수원 연결 해제')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  expect(await page.locator('.concepts').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy();
});
