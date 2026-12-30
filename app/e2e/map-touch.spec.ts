import { expect, test, type Locator } from '@playwright/test';

test.use({ hasTouch: true, viewport: { width: 360, height: 740 } });

async function center(node: Locator) {
  const box = (await node.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width };
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  const input = page.getByLabel('단어 입력');
  await input.fill('커피, 집중, 각성');
  await input.press('Enter');
  await expect(input).toHaveValue('');
  await expect(page.getByLabel('커피 개념 보기')).toBeVisible();
});

test('pinching from a node anchors the zoom and continues panning after lifting one finger', async ({
  page,
}) => {
  const node = page.getByLabel('커피 개념 보기');
  await node.tap();
  await expect(node).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('개념 정보')).toBeVisible();
  const start = await center(node);
  const touch = await page.context().newCDPSession(page);
  const point = (id: number, dx: number, dy = 0) => ({ id, x: start.x + dx, y: start.y + dy });
  const dispatch = (
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    ...touchPoints: ReturnType<typeof point>[]
  ) => touch.send('Input.dispatchTouchEvent', { type, touchPoints });
  await dispatch('touchStart', point(1, -12));
  await dispatch('touchMove', point(1, 0));
  await dispatch('touchStart', point(1, 0), point(2, 60));
  await dispatch('touchMove', point(1, 0), point(2, 120));
  await expect.poll(async () => (await center(node)).width).toBeCloseTo(start.width * 2, 0);
  expect((await center(node)).x).toBeCloseTo(start.x, 0);
  await dispatch('touchMove', point(1, 0), point(2, 80));
  await expect.poll(async () => (await center(node)).width).toBeCloseTo((start.width * 4) / 3, 0);
  await dispatch('touchEnd', point(2, 80));
  await dispatch('touchMove', point(1, 30, 25));
  await dispatch('touchEnd');
  await expect.poll(async () => (await center(node)).x).toBeCloseTo(start.x + 30, 0);
  expect((await center(node)).y).toBeCloseTo(start.y + 25, 0);
  await expect(node).toHaveAttribute('aria-pressed', 'true');
});

test('pan mode lets drags start on concepts and prevents accidental selection until switched off', async ({
  page,
}) => {
  const toggle = page.getByRole('button', { name: '이동 모드' });
  const node = page.locator('.vertex[aria-label="커피 개념 보기"]');
  await toggle.tap();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  const start = await center(node);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 45, start.y + 40);
  await page.mouse.up();
  await expect.poll(async () => (await center(node)).x).toBeCloseTo(start.x + 45, 0);
  await page.touchscreen.tap(start.x + 45, start.y + 40);
  await expect(node).toHaveAttribute('aria-pressed', 'false');
  await toggle.tap();
  await node.tap();
  await expect(node).toHaveAttribute('aria-pressed', 'true');
});
