import { test, expect } from '@playwright/test';

test('dense mobile maps keep keyword names and remember the all-names toggle', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('./');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const rows = Array.from({ length: 24 }, (_, i) =>
    ['키워드', '첫 단어', '둘째 단어', '셋째 단어'].map((s) => s + i).join(', '),
  );
  await button('일괄 등록').click();
  await page.getByLabel('등록할 텍스트').fill(rows.join('\n'));
  await button('24개 기록 등록').click();
  const toggle = button('모든 이름 표시');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.vertex[data-keyword] .node-label:visible')).toHaveCount(24);
  const labels = page.locator('.node-label:visible');
  await expect.poll(() => labels.count()).toBeLessThan(96);
  await toggle.click();
  await expect(labels).toHaveCount(96);
  await expect(page.locator('.link-hit')).toHaveCount(144);
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(labels).toHaveCount(96);
  await button('지도 맞춤').click();
  await expect(labels).toHaveCount(96);
  await toggle.click();
  await expect.poll(() => labels.count()).toBeLessThan(96);
  await expect(page.locator('.vertex[data-keyword] .node-label:visible')).toHaveCount(24);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
