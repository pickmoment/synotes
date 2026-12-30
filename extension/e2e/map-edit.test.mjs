import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';

test('editing a map syncs to review, preserves exclusions on import and protects concurrent changes', async (t) => {
  const dist = resolve(import.meta.dirname, '../dist');
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: ['--disable-extensions-except=' + dist, '--load-extension=' + dist],
    viewport: { width: 1140, height: 740 },
  });
  t.after(() => context.close());
  context.setDefaultTimeout(6000);
  const errors = [];
  context.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)));
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const panel = await context.newPage();
  await panel.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (value) => {
          window.copied = value;
        },
      },
    }),
  );
  await panel.goto(new URL('index.html', worker.url()).href);
  const button = (p, name) => p.getByRole('button', { name, exact: true });
  const source = ['독서, 기억, 연습', '독서, 복습', '복습, 집중'];
  for (const [i, value] of source.entries()) {
    await button(panel, '직접 작성').click();
    await panel.getByLabel('개념 ' + (i + 1)).fill(value);
    await panel.getByLabel('메모 ' + (i + 1)).fill('기록 메모 ' + (i + 1));
  }
  await expect(panel.getByText('저장 중…')).toHaveCount(0);
  const opening = context.waitForEvent('page');
  await button(panel, '지도 보기').click();
  const map = await opening;
  const tool = (name) => button(map, name);
  const word = (name) => tool(name + ' 개념 보기');
  const dialog = map.getByRole('dialog');
  const selectPair = async (a, b) => {
    await word(a).click();
    await tool('병합·연결').click();
    await word(b).click();
  };
  await tool('올가미 선택').click();
  const { x, y, width, height } = await map.locator('.plot').boundingBox();
  await map.mouse.move(x + 12, y + 12);
  await map.mouse.down();
  await map.mouse.move(x + width - 12, y + 12);
  await map.mouse.move(x + width - 12, y + height - 12);
  await map.mouse.move(x + 12, y + height - 12);
  await map.mouse.up();
  await expect(map.locator('.vertex[aria-pressed=true]')).toHaveCount(5);
  await expect(tool('병합')).toBeVisible();
  await tool('선택 해제').click();
  await word('독서').click();
  await tool('노드 삭제').click();
  await expect(dialog).toContainText('기록 2개 변경');
  await expect(dialog).toContainText('기록 1개는 지도와 복사에서 제외');
  if (process.env.SYNOTES_SCREENSHOTS) await map.screenshot({ path: 'test-results/map-delete.png' });
  await map.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(word('독서')).toHaveAttribute('aria-pressed', 'true');
  await tool('노드 삭제').click();
  await tool('삭제 확정').click();
  await expect(word('독서')).toHaveCount(0);
  await expect(panel.getByLabel('개념 1')).toHaveValue('기억, 연습');
  await expect(panel.getByLabel('기록 선택 2')).toBeDisabled();
  await tool('실행 취소').click();
  await expect(panel.getByLabel('기록 선택 2')).toBeChecked();
  await word('연습').click();
  await tool('이름 변경').click();
  await dialog.getByLabel('새 이름').fill('훈련');
  await tool('이름 변경 적용').click();
  await expect(panel.getByLabel('개념 1')).toHaveValue('독서, 기억, 훈련');
  await expect(word('훈련')).toHaveAttribute('aria-pressed', 'true');
  await tool('기록 수정').click();
  await dialog.getByLabel('메모').fill('바뀐 메모');
  await tool('기록 저장').click();
  await expect(panel.getByLabel('메모 1')).toHaveValue('바뀐 메모');
  await selectPair('기억', '훈련');
  await tool('병합').click();
  await tool('병합 확정').click();
  await expect(panel.getByLabel('개념 1')).toHaveValue('독서, 기억');
  await tool('실행 취소').click();
  await expect(word('훈련')).toBeVisible();
  await selectPair('집중', '기억');
  await tool('연결 추가').click();
  await tool('연결 추가 확정').click();
  await expect(map.locator('.link-hit')).toHaveCount(6);
  await expect(panel.getByLabel('개념 4')).toHaveValue('집중, 기억');
  await tool('실행 취소').click();
  await expect(map.locator('.link-hit')).toHaveCount(5);
  await selectPair('독서', '훈련');
  await tool('연결 해제').click();
  await tool('연결 해제 확정').click();
  await expect(map.locator('.link-hit')).toHaveCount(4);
  await expect(panel.getByText(/연결 해제 ·/)).toBeVisible();
  await panel.getByRole('button', { name: /Synotes 형식으로 복사/ }).click();
  const text = await panel.evaluate(() => window.copied);
  assert.match(text, /@unlink 1-3\n독서, 기억, 훈련 \| 바뀐 메모/);
  await map.reload();
  await expect(map.locator('.link-hit')).toHaveCount(4);
  await map.setViewportSize({ width: 360, height: 700 });
  await word('훈련').click();
  await expect(tool('기록 수정')).toBeVisible();
  await expect(tool('노드 삭제')).toBeVisible();
  assert.ok(await map.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (process.env.SYNOTES_SCREENSHOTS) await map.screenshot({ path: 'test-results/map-editor-mobile.png' });
  await tool('이름 변경').click();
  await dialog.getByLabel('새 이름').fill('연습');
  await panel.getByLabel('메모 1').fill('다른 창의 메모');
  await expect(dialog.getByRole('alert')).toContainText('다른 창');
  await expect(tool('이름 변경 적용')).toBeDisabled();
  await tool('취소').click();
  await panel.reload();
  await button(panel, '지도 편집 전 복원').click();
  await button(panel, '복원하기').click();
  await expect(panel.getByLabel('개념 1')).toHaveValue(source[0]);
  await expect(panel.getByLabel('메모 1')).toHaveValue('기록 메모 1');
  await expect(map.locator('.link-hit')).toHaveCount(5);
  await map.setViewportSize({ width: 1140, height: 740 });
  await map.getByLabel('복습, 집중').uncheck();
  await selectPair('독서', '복습');
  await tool('노드 삭제').click();
  await dialog.getByLabel('포함된 기록 전체 제외').check();
  await tool('삭제 확정').click();
  await expect(map.locator('.vertex')).toHaveCount(0);
  await expect(panel.getByLabel('기록 선택 3')).toBeChecked();
  await expect(panel.getByLabel('기록 선택 1')).toBeDisabled();
  await button(panel, '지도 편집 전 일괄 복원').click();
  await button(panel, '전체 복원').click();
  await expect(map.locator('.vertex')).toHaveCount(4);
  await expect(panel.getByLabel('기록 선택 2')).toBeChecked();
  const server = await preview({
    root: resolve(import.meta.dirname, '../../app'),
    configFile: false,
    preview: { host: '127.0.0.1', port: 0 },
  });
  t.after(() => server.close());
  const app = await context.newPage();
  await app.goto(server.resolvedUrls.local[0]);
  await button(app, '일괄 등록').click();
  await app.getByLabel('등록할 텍스트').fill(text);
  await button(app, '3개 기록 등록').click();
  await expect(app.locator('.link-hit')).toHaveCount(4);
  await button(app, '텍스트 내보내기').click();
  await expect(app.getByLabel('내보낼 텍스트')).toHaveValue(text);
  assert.deepEqual(errors, []);
});
