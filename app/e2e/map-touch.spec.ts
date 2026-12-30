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

test('lasso selects the enclosed centers after zoom and pan and adds to the selection', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 850 });
  const toggle = page.getByRole('button', { name: '올가미 선택' });
  await page.getByRole('button', { name: '확대', exact: true }).click();
  await page.getByLabel('이동 모드').click();
  await page.mouse.move(400, 210);
  await page.mouse.down();
  await page.mouse.move(465, 236);
  await page.mouse.up();
  await toggle.click();
  await expect(page.getByLabel('이동 모드')).toHaveAttribute('aria-pressed', 'false');
  const nodes = await Promise.all((await page.locator('.vertex').all()).map(center));
  const [left, middle, right] = nodes.sort((a, b) => a.x - b.x);
  const top = Math.min(left.y, middle.y) - 20;
  const bottom = Math.max(left.y, middle.y) + 20;
  const end = (middle.x + right.x) / 2;
  await page.mouse.move(left.x - 20, top);
  await page.mouse.down();
  await page.mouse.move(end, top + 5);
  await page.mouse.move(end, bottom);
  await page.mouse.move(left.x - 20, bottom);
  await expect(page.locator('.lasso-outline polygon')).toBeVisible();
  await page.mouse.up();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.vertex[aria-pressed=true]')).toHaveCount(2);
  await expect(page.getByText('2개 선택', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '병합', exact: true })).toBeVisible();

  await toggle.click();
  const remaining = page.locator('.vertex[aria-pressed=false]');
  const { x, y } = await center(remaining);
  await page.mouse.move(x - 16, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 16);
  await page.mouse.move(x + 16, y);
  await page.mouse.move(x, y + 16);
  await page.mouse.up();
  await expect(page.locator('.vertex[aria-pressed=true]')).toHaveCount(3);
  await page.locator('.vertex').first().click();
  await expect(page.locator('.vertex[aria-pressed=true]')).toHaveCount(2);
});

test('one-finger lasso selects a node and Escape cancels the next stroke without clearing it', async ({
  page,
}) => {
  const node = page.getByLabel('커피 개념 보기');
  const toggle = page.getByRole('button', { name: '올가미 선택' });
  await toggle.tap();
  const { x, y } = await center(node);
  const touch = await page.context().newCDPSession(page);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x - 20, y }] });
  for (const [dx, dy] of [
    [0, -20],
    [20, 0],
    [0, 20],
    [-20, 0],
  ]) {
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + dx, y: y + dy }],
    });
  }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(node).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('다중 선택')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('1개 선택', { exact: true })).toBeVisible();
  await toggle.tap();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  const other = await center(page.getByLabel('각성 개념 보기'));
  await page.mouse.move(other.x - 15, other.y - 15);
  await page.mouse.down();
  await page.mouse.move(other.x + 15, other.y - 15);
  await page.mouse.move(other.x + 15, other.y + 15);
  await page.mouse.move(other.x - 15, other.y + 15);
  await expect(page.locator('.lasso-outline polygon')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(node).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.vertex[aria-pressed=true]')).toHaveCount(1);
});

test('a second finger cancels a lasso and zooms without selecting nodes', async ({ page }) => {
  const toggle = page.getByRole('button', { name: '올가미 선택' });
  await toggle.tap();
  const node = page.getByLabel('커피 개념 보기');
  const { x, y, width } = await center(node);
  const touch = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...offsets: number[]) =>
    touch.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: offsets.map((dx, id) => ({ x: x + dx, y, id })),
    });
  await send('touchStart', -20);
  await send('touchMove', 0);
  await send('touchStart', 0, 50);
  await send('touchMove', 0, 90);
  await send('touchEnd');
  await expect.poll(async () => (await center(node)).width).toBeGreaterThan(width);
  await expect(page.locator('.vertex[aria-pressed=true]')).toHaveCount(0);
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.lasso-outline polygon')).toBeHidden();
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
