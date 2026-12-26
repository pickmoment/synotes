import { test, expect, type Page } from '@playwright/test';
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const node = (p: Page, w: string) => button(p, w + ' 개념 보기');
test('spread updates immediately on a filtered map, preserves a draft and persists preferences only', async ({
  page,
}) => {
  await page.goto('./');
  const input = page.getByLabel('단어 입력');
  for (const words of ['책, 독서', '독서, 습관', '습관, 행동', '기타, 자료']) {
    await input.fill(words);
    await input.press('Enter');
    await expect(input).toHaveValue('');
  }
  await page.getByLabel('지도 기간').selectOption('today');
  await input.fill('초안');
  await node(page, '독서').click();
  const options = button(page, '활성화 확산 설정');
  await options.click();
  const enabled = page.getByRole('checkbox', { name: '활성화 확산 사용' });
  await expect(enabled).not.toBeChecked();
  await enabled.check();
  const depth = page.getByRole('slider', { name: '확산 단계' });
  const decay = page.getByRole('slider', { name: '단계별 감소율' });
  await depth.press('Home');
  await expect(node(page, '행동')).not.toHaveAttribute('data-activation', /.+/);
  await depth.press('ArrowRight');
  await decay.press('Home');
  for (let i = 0; i < 4; i++) await decay.press('ArrowRight');
  await expect(node(page, '독서')).toHaveAttribute('data-activation', '100%');
  await expect(node(page, '습관')).toHaveAttribute('data-activation', '50%');
  await expect(node(page, '행동')).toHaveAttribute('data-activation', '25%');
  await expect(node(page, '기타')).not.toHaveAttribute('data-activation', /.+/);
  await page.keyboard.press('Escape');
  await expect(enabled).toHaveCount(0);
  await expect(node(page, '독서')).toHaveAttribute('aria-pressed', 'true');
  await expect(input).toHaveValue('초안');
  await expect(page.getByLabel('지도 기간')).toHaveValue('today');
  await page.reload();
  await node(page, '독서').hover();
  await expect(node(page, '행동')).toHaveAttribute('data-activation', '25%');
  await options.click();
  await expect(depth).toHaveValue('2');
  await expect(decay).toHaveValue('50');
  await enabled.uncheck();
  await expect(page.locator('[data-activation]')).toHaveCount(0);
});
test('spread controls work on a narrow fullscreen demo and edge previews still take priority', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('./');
  await button(page, '지도 전체화면').click();
  await expect(button(page, '전체화면 종료')).toBeVisible();
  await button(page, '활성화 확산 설정').click();
  await page.getByRole('checkbox', { name: '활성화 확산 사용' }).check();
  await button(page, '확산 설정 닫기').click();
  await node(page, '습관').hover();
  await expect(node(page, '반복')).toHaveAttribute('data-activation', '70%');
  await page.locator('.link-hit').filter({ hasText: '습관' }).filter({ hasText: '신호' }).hover();
  await expect(page.locator('line.edge-related')).toHaveCount(4);
  await expect(page.locator('[data-activation]')).toHaveCount(0);
  await button(page, '전체화면 종료').click();
});

test('manually selecting a linked pair spreads from both and honors frequency and badge settings', async ({
  page,
}) => {
  await page.goto('./');
  const input = page.getByLabel('단어 입력');
  for (const words of ['책, 독서', '독서, 습관', '습관, 행동', '습관, 행동']) {
    await input.fill(words);
    await input.press('Enter');
    await expect(input).toHaveValue('');
  }
  await button(page, '다중 선택').click();
  await node(page, '독서').click();
  await node(page, '습관').click();
  await button(page, '활성화 확산 설정').click();
  await page.getByRole('checkbox', { name: '활성화 확산 사용' }).check();
  await expect(node(page, '독서')).toHaveAttribute('data-activation', '100%');
  await expect(node(page, '습관')).toHaveAttribute('data-activation', '100%');
  await expect(node(page, '행동')).toHaveAttribute('data-activation', '70%');
  await page.getByRole('checkbox', { name: '연결 빈도 반영' }).check();
  await expect(node(page, '행동')).toHaveAttribute('data-activation', '79%');
  await expect(node(page, '책')).toHaveAttribute('data-activation', '70%');
  await expect(node(page, '행동').locator('.strength')).toBeVisible();
  await page.getByRole('checkbox', { name: '노드에 강도 표시' }).uncheck();
  await expect(page.locator('.strength')).toHaveCount(0);
  await button(page, '기본값 복원').click();
  await expect(page.locator('[data-activation]')).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: '연결 빈도 반영' })).not.toBeChecked();
});
test('strength badges leave room for concept names on small screens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('./');
  await button(page, '활성화 확산 설정').click();
  await page.getByRole('checkbox', { name: '활성화 확산 사용' }).check();
  await button(page, '확산 설정 닫기').click();
  await node(page, '습관').click();
  await page.mouse.move(2, 2);
  await expect(node(page, '습관')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.strength:visible').first()).toBeVisible();
  const collisions = await page.locator('.strength:visible').evaluateAll((badges) => {
    const labels = [...document.querySelectorAll('.node-label,.orb')].map((el) =>
      el.getBoundingClientRect(),
    );
    return badges
      .filter((el) => {
        const a = el.getBoundingClientRect();
        return labels.some(
          (b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top,
        );
      })
      .map((el) => el.parentElement?.getAttribute('aria-label'));
  });
  expect(collisions).toEqual([]);
});
