import { test, expect } from '@playwright/test';

test('map relation buttons filter mixed links independently of the period and composer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('./');
  const input = page.getByLabel('단어 입력');
  for (const words of ['커피, 집중, 각성', '커피, 집중, 불안']) {
    if (words.includes('불안')) await input.press('Alt+2');
    await input.fill(words);
    await input.press('Enter');
    await expect(input).toHaveValue('');
  }
  await page.getByLabel('반 관계만 보기').click();
  await page.getByLabel('지도 기간').selectOption('today');
  await expect(page.getByLabel('반 관계만 보기')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('line[data-relation]')).toHaveCount(2);
  await expect(page.locator('line[data-relation=negative]')).toHaveCount(2);
  await expect(page.getByLabel('각성 개념 보기')).toHaveCount(0);
  await expect(page.locator('.composer-entry button[data-sign=positive]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByLabel('정 관계만 보기').click();
  await expect(page.locator('line[data-relation=positive]')).toHaveCount(2);
  await expect(page.getByLabel('불안 개념 보기')).toHaveCount(0);
  await page.getByLabel('전체 관계 보기').click();
  await expect(page.getByLabel('지도 기간')).toHaveValue('today');
  await expect(page.locator('line[data-relation]')).toHaveCount(6);
});

test('record signs with buttons and shortcuts, keep all pairs and edit after reload', async ({ page }) => {
  await page.goto('./');
  const input = page.getByLabel('단어 입력');
  const sign = (name: string) => page.locator('.composer-entry').getByRole('button', { name, exact: true });
  await expect(sign('정')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Alt+2');
  await expect(sign('반')).toHaveAttribute('aria-pressed', 'true');
  await expect(input).toBeFocused();
  await page.keyboard.press('Alt+1');
  await input.fill('커피, 집중력, 각성');
  await input.press('Enter');
  await expect(input).toHaveValue('');
  await sign('반').click();
  await expect(input).toBeFocused();
  await input.fill('커피');
  await input.press(',');
  await input.fill('집중력, 불안');
  await input.press('Alt+1');
  await expect(sign('정')).toHaveAttribute('aria-pressed', 'true');
  await input.press('Shift+Enter');
  const memo = page.getByRole('textbox', { name: '메모', exact: true });
  await memo.press('Alt+2');
  await expect(sign('반')).toHaveAttribute('aria-pressed', 'true');
  await memo.press('Control+Enter');
  await expect(sign('정')).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.locator('.vertex[data-keyword]')).toHaveText('커피');
  await expect(page.locator('.link-hit')).toHaveCount(5);
  for (const kind of ['positive', 'negative', 'together'])
    await expect(page.locator('line[data-relation=' + kind + ']')).toHaveCount(2);
  if (process.env.SYNOTES_SCREENSHOTS) await page.screenshot({ path: '../test-results/relations.png' });
  const mixed = page.locator('.link-hit').filter({ hasText: '긍정 1건 · 부정 1건' });
  await mixed.hover();
  await expect(page.getByRole('tooltip')).toContainText('긍정 1건 · 부정 1건');
  await mixed.click();
  await page.getByLabel('함께 입력된 기록', { exact: true }).selectOption({ index: 1 });
  await expect(page.locator('line.edge-selected[data-relation=negative]')).toHaveCount(1);
  await expect(page.locator('line.edge-selected[data-relation=positive]')).toHaveCount(0);
  await page.getByRole('button', { name: '기록 수정', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: '반', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await dialog.getByLabel('기록 단어').press('Alt+1');
  await expect(dialog.getByRole('button', { name: '정', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await dialog.getByRole('button', { name: '수정 저장' }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(page.locator('line[data-relation=positive]')).toHaveCount(3);
  await expect(page.locator('line[data-relation=negative]')).toHaveCount(0);
});

test('mobile bulk preview separates conflicting records and saves the selected sign', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('./');
  await page.getByRole('button', { name: '일괄 등록', exact: true }).click();
  const text = page.getByLabel('등록할 텍스트');
  await text.fill('커피, 수면\n커피, 수면');
  const second = page.locator('.transfer-item').nth(1);
  await expect(second.getByRole('checkbox')).not.toBeChecked();
  await second.getByRole('button', { name: '반', exact: true }).click();
  await expect(second.getByRole('checkbox')).toBeChecked();
  await expect(text).toHaveValue('커피, 수면\n-커피, 수면');
  await page.getByRole('button', { name: '2개 기록 등록' }).click();
  await expect(page.locator('line[data-relation]')).toHaveCount(2);
  await expect(page.locator('.link-hit')).toHaveCount(1);
  if (process.env.SYNOTES_SCREENSHOTS)
    await page.screenshot({ path: '../test-results/relations-mobile.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
