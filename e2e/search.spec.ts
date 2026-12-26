import { test, expect, type Page } from '@playwright/test';

const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
test.beforeEach(async ({ page }) => {
  await page.goto('./');
  const words = page.getByLabel('단어 입력');
  await words.fill('기억,기억력,기억법,저장');
  await words.press('Enter');
  await expect(words).toHaveValue('');
});
test('arrows highlight search hits while typing, Enter selects and adds, IME and empty queries are safe', async ({
  page,
}) => {
  await page.keyboard.press('Control+k');
  const search = page.getByPlaceholder('개념 검색');
  await search.fill('기억');
  await expect(btn(page, '기억 검색 결과')).toHaveAttribute('aria-current', 'true');
  await search.press('ArrowDown');
  await expect(search).toBeFocused();
  await expect(btn(page, '기억력 검색 결과')).toHaveAttribute('aria-current', 'true');
  await search.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await expect(search).toBeVisible();
  await search.press('Enter');
  await expect(btn(page, '기억력 개념 보기')).toHaveAttribute('aria-pressed', 'true');
  await btn(page, '병합·연결').click();
  await page.keyboard.press('Control+k');
  await search.fill('없는단어');
  await search.press('ArrowDown');
  await search.press('Enter');
  await expect(search).toBeVisible();
  await search.fill('기억');
  await search.press('ArrowUp');
  await expect(btn(page, '기억법 검색 결과')).toHaveAttribute('aria-current', 'true');
  await search.press('ArrowDown');
  await expect(btn(page, '기억 검색 결과')).toHaveAttribute('aria-current', 'true');
  await search.press('ArrowUp');
  await search.press('Enter');
  await expect(btn(page, '기억법 선택 해제')).toBeVisible();
  await expect(btn(page, '기억력 선택 해제')).toBeVisible();
});
test('concept browser moves the keyboard highlight and confirms the highlighted concept on Enter', async ({
  page,
}) => {
  await btn(page, '개념 정리').click();
  const search = page.getByRole('searchbox', { name: '개념 또는 별칭 찾기' });
  await search.fill('기억');
  await search.press('ArrowUp');
  await expect(btn(page, '기억법 선택')).toHaveAttribute('aria-current', 'true');
  await search.press('Enter');
  await expect(btn(page, '기억법 선택')).toHaveAttribute('aria-pressed', 'true');
  await search.fill('저장');
  await search.press('Enter');
  await expect(btn(page, '저장 선택')).toHaveAttribute('aria-pressed', 'true');
});
