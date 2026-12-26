import { installKoreanAI } from './local-ai.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve, dirname, basename } from 'node:path';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { chromium, expect } from '@playwright/test';

async function assertPreviewClear(tip) {
  const result = await tip.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const container = element.closest('.graph-container');
    const bounds = container.getBoundingClientRect();
    const overlaps = (box) =>
      box.left < rect.right && box.right > rect.left && box.top < rect.bottom && box.bottom > rect.top;
    const nodes = [...container.querySelectorAll('.vertex[data-tip] > *')];
    const lines = [...container.querySelectorAll('line[data-tip]')];
    const hit = lines.some((line) => {
      const matrix = line.getScreenCTM();
      for (let i = 0; i <= 100; i++) {
        const point = line.getPointAtLength((line.getTotalLength() * i) / 100).matrixTransform(matrix);
        if (point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom)
          return true;
      }
      return false;
    });
    return {
      inside:
        rect.left >= bounds.left &&
        rect.right <= bounds.right &&
        rect.top >= bounds.top &&
        rect.bottom <= bounds.bottom,
      hasTargets: nodes.length > 0 && lines.length > 0,
      covered: nodes
        .filter((node) => overlaps(node.getBoundingClientRect()))
        .map((node) => node.textContent),
      hit,
    };
  });
  assert.deepEqual(result, { inside: true, hasTargets: true, covered: [], hit: false });
}

test('analysis history survives restarts, reopens multiple sources, and deletes only after confirmation', async (t) => {
  const root = resolve(import.meta.dirname, '../../test-results');
  await mkdir(root, { recursive: true });
  const profile = await mkdtemp(resolve(root, 'history-profile-'));
  const dist = resolve(import.meta.dirname, '../dist');
  let url;
  let context;
  t.after(async () => {
    await context?.close();
    if (dirname(profile) === root && basename(profile).startsWith('history-profile-')) {
      await rm(profile, { recursive: true, force: true, maxRetries: 5 });
    }
  });
  const errors = [];
  async function start() {
    await context?.close();
    context = await chromium.launchPersistentContext(profile, {
      channel: 'chromium',
      headless: true,
      args: ['--disable-extensions-except=' + dist, '--load-extension=' + dist],
      viewport: { width: 360, height: 800 },
    });
    context.setDefaultTimeout(8000);
    if (!url) {
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
      url = new URL('index.html', worker.url()).href;
    }
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (msg) => {
      if (msg.text().includes('Unsupported LanguageModel API languages')) errors.push(msg.text());
    });
    await page.addInitScript(installKoreanAI, {
      translations: {
        '기억에는 복습이 중요하다.': 'Review is important for memory.',
        '복습은 회상을 돕는다.': 'Review helps recall.',
        방법: 'method',
        '잠들기 전 복습': 'review before sleep',
        기억: 'memory',
        복습: 'review',
        회상: 'recall',
      },
      answers: [
        {
          r1: { w1: 'core', w2: 'bridge', w3: 'exclude', w4: 'support' },
          r2: { w2: 'exclude', w9: 'core' },
        },
        {},
        {
          r1: { w1: 'core', w2: 'bridge', w3: 'exclude', w4: 'merge:w2' },
          r2: { w2: 'bridge', w5: 'exclude' },
        },
      ],
    });
    await page.goto(url);
    await expect(page.getByLabel('원문 텍스트')).toBeVisible();
    return page;
  }

  let page = await start();
  const button = (name) => page.getByRole('button', { name, exact: true });
  const history = () => page.getByRole('button', { name: /^분석 내역/ }).click();
  await page.getByLabel('원문 텍스트').fill('기억에는 복습이 중요하다. 복습은 회상을 돕는다.');
  await expect(page.getByText('기기 내 분석')).toBeVisible();
  await page.getByRole('button', { name: /명사 추출하기/ }).click();
  await page.getByLabel('메모 1').fill('잠들기 전 복습');
  const original = '기억, 복습, 방법, review';
  await page.getByLabel('개념 1').fill(original);
  await button('AI로 개념 선별하기').click();
  await expect(page.getByText(/AI 응답을 확인하지 못한 기록 1개.*2번/)).toBeVisible();
  await expect(button('기록 1개에 적용')).toBeVisible();
  await expect(page.getByLabel('개념 2')).toHaveValue('복습, 회상');
  await page.locator('.suggestions').getByRole('button', { name: '취소' }).first().click();
  await expect(page.getByLabel('개념 1')).toHaveValue(original);
  await button('AI로 개념 선별하기').click();
  await expect(button('기록 2개에 적용')).toBeVisible();
  await expect(page.getByLabel('개념 1')).toHaveValue(original);
  const merge = page.getByRole('checkbox', { name: /통합.*review/ });
  await expect(merge).not.toBeChecked();
  const compareTab = context.waitForEvent('page');
  await button('선별 전후 지도 비교').click();
  const comparison = await compareTab;
  await comparison.setViewportSize({ width: 1140, height: 740 });
  await expect(comparison.locator('.vertex')).toHaveCount(3);
  await comparison.locator('.vertex').first().click();
  await expect(comparison.locator('.source-note').first()).toBeVisible();
  await expect(comparison.locator('.edit-actions,.edit-record')).toHaveCount(0);
  await comparison.keyboard.press('Escape');
  await comparison.getByRole('button', { name: '선별 전', exact: true }).click();
  await expect(comparison.locator('.vertex')).toHaveCount(5);
  await comparison.getByRole('button', { name: '선별 후', exact: true }).click();
  await merge.check();
  await expect(comparison.locator('.vertex')).toHaveCount(2);
  await expect(comparison.locator('.link-hit')).toHaveCount(1);
  await button('제안 전체 해제').click();
  await expect(button('기록 0개에 적용')).toBeDisabled();
  await expect(comparison.locator('.vertex')).toHaveCount(5);
  await button('제안 전체 선택').click();
  await expect(comparison.locator('.vertex')).toHaveCount(2);
  if (process.env.SYNOTES_SCREENSHOTS) {
    await page.screenshot({ path: resolve(root, 'selection.png'), fullPage: true });
    await comparison.screenshot({ path: resolve(root, 'comparison.png') });
  }
  await button('기록 2개에 적용').click();
  await expect(comparison.getByText(/비교가 끝났습니다/)).toBeVisible();
  await comparison.close();
  await expect(page.getByLabel('개념 1')).toHaveValue('기억, 복습');
  await expect(page.getByLabel('기록 선택 2')).toBeDisabled();
  await expect(page.getByLabel('메모 1')).toHaveValue('잠들기 전 복습');
  await expect(page.getByText('저장 중…')).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel('기록 선택 2')).toBeDisabled();
  await history();
  await page.getByLabel('기억에는 복습이 중요하다. 복습은 회상을 돕는다. 선택').check();
  const archived = context.waitForEvent('page');
  await button('지도 보기').click();
  const pruned = await archived;
  await expect(pruned.locator('.vertex')).toHaveCount(2);
  await pruned.close();
  await button('선택한 자료 1개 열기').click();
  await page.locator('article').nth(1).getByRole('button', { name: '선별 전 복원', exact: true }).click();
  await button('복원하기').click();
  await expect(page.getByLabel('개념 2')).toHaveValue('복습, 회상');
  await expect(page.getByLabel('기록 선택 2')).toBeChecked();
  await button('직접 작성').click();
  await page.getByLabel('개념 3').fill('독서, 습관, 복습');
  await page.getByLabel('메모 3').fill('하루 한 장 읽기');
  await expect(page.getByText('저장 중…')).toHaveCount(0);
  await button('검토 닫기').click();
  await expect(page.getByLabel('개념 1')).toHaveCount(0);
  await history();
  await expect(page.locator('.history-item')).toHaveCount(2);
  if (process.env.SYNOTES_SCREENSHOTS) await page.screenshot({ path: resolve(root, 'history.png') });
  page = await start();
  await history();
  await expect(page.locator('.history-item')).toHaveCount(2);
  await page.getByLabel('분석 내역 검색').fill('잠들기');
  await expect(page.locator('.history-item')).toHaveCount(1);
  await page.getByLabel('분석 내역 검색').clear();
  await page.getByLabel('기억에는 복습이 중요하다. 복습은 회상을 돕는다. 선택').check();
  await page.getByLabel('독서, 습관, 복습 선택').check();
  if (process.env.SYNOTES_SCREENSHOTS)
    await page.screenshot({ path: resolve(root, 'history-selected.png') });
  const opened = context.waitForEvent('page');
  await button('지도 보기').click();
  const map = await opened;
  await expect(map).toHaveTitle('지식 지도 · Synotes');
  await expect(map.locator('.vertex')).toHaveCount(5);
  await map.setViewportSize({ width: 1140, height: 740 });
  await expect(map.locator('aside')).toBeVisible();
  const tool = (name) => map.getByRole('button', { name, exact: true });
  const tip = map.getByRole('tooltip');
  const node = tool('복습 개념 보기');
  await node.hover();
  await expect(tip).toContainText('기록 3개');
  await expect(tip).toContainText('잠들기 전 복습');
  await assertPreviewClear(tip);
  await expect(map.locator('.source-note')).toHaveCount(0);
  if (process.env.SYNOTES_SCREENSHOTS) await map.screenshot({ path: resolve(root, 'node-tip.png') });
  const plot = map.locator('.plot');
  async function leaveTarget() {
    await plot.hover({ position: { x: 12, y: 70 } });
    await expect(plot).toHaveCSS('cursor', 'default');
    await expect(tip).toHaveCount(0);
    await expect(map.locator('.vertex[data-tip],line[data-tip]')).toHaveCount(0);
    await expect
      .poll(() =>
        map
          .locator('.vertex')
          .evaluateAll((nodes) => nodes.every((n) => getComputedStyle(n).opacity === '1')),
      )
      .toBe(true);
    await expect(tool('독서 개념 보기').locator('.orb')).toHaveCSS('box-shadow', /0px 0px 0px 1\.25px/);
    await expect(node.locator('.orb')).toHaveCSS('outline-style', 'dashed');
  }
  await leaveTarget();
  if (process.env.SYNOTES_SCREENSHOTS) await map.screenshot({ path: resolve(root, 'map-idle.png') });
  await tool('분석 자료 닫기').click();
  await expect(map.locator('aside')).toBeHidden();
  await expect(map.locator('.canvas')).toHaveCSS('width', '1140px');
  await expect(tip).toHaveCount(0);
  const path = map.locator('.link-hit').filter({ hasText: '독서' }).filter({ hasText: '습관' });
  await expect(path).toHaveCount(1);
  const point = await path.evaluate((path) => {
    for (const ratio of [0.5, 0.3, 0.7, 0.4, 0.6, 0.2, 0.8]) {
      const p = path.getPointAtLength(path.getTotalLength() * ratio).matrixTransform(path.getScreenCTM());
      if (document.elementFromPoint(p.x, p.y) === path) return { x: p.x, y: p.y };
    }
    throw Error('No exposed point on the edge');
  });
  await map.mouse.move(point.x, point.y);
  await expect(tip).toContainText('하루 한 장 읽기');
  await expect(tip).not.toContainText('잠들기 전 복습');
  await expect(map.locator('.edge-selected')).toHaveCount(1);
  await expect(map.locator('.edge-related')).toHaveCount(2);
  await expect(map.locator('[data-edge=endpoint]')).toHaveCount(2);
  await assertPreviewClear(tip);
  if (process.env.SYNOTES_SCREENSHOTS) await map.screenshot({ path: resolve(root, 'edge-tip.png') });
  await leaveTarget();
  await map.mouse.move(point.x, point.y);
  await expect(tip).toContainText('하루 한 장 읽기');
  await map.mouse.click(point.x, point.y);
  await map.mouse.move(1, 1);
  await expect(map.getByRole('region', { name: '연결 원본 기록' })).toContainText('하루 한 장 읽기');
  await expect(map.locator('.edge-selected')).toHaveCount(1);
  await map.keyboard.press('Escape');
  await expect(map.locator('.map-details')).toHaveCount(0);
  await tool('확대').click();
  await node.hover();
  await expect(tip).toContainText('기록 3개');
  await assertPreviewClear(tip);
  await tool('지도 맞춤').click();
  await tool('분석 자료 열기').click();
  await expect(map.locator('aside')).toBeVisible();
  await map.getByRole('button', { name: '복습 · 2', exact: true }).click();
  await expect(map.locator('.source-note')).toHaveCount(3);
  assert.ok(
    await map
      .locator('.source-note')
      .evaluateAll((notes) => notes.every((n) => n.scrollWidth <= n.clientWidth)),
  );
  await expect(map.getByText('잠들기 전 복습')).toBeVisible();
  if (process.env.SYNOTES_SCREENSHOTS) await map.screenshot({ path: resolve(root, 'knowledge-map.png') });
  await map.getByLabel(/독서, 습관, 복습/).uncheck();
  await expect(map.locator('.vertex')).toHaveCount(3);
  await expect(map.locator('.link-hit')).toHaveCount(2);
  await tool('자료 목록 접기').click();
  await tool('분석 자료 열기').click();
  await expect(map.getByLabel(/독서, 습관, 복습/)).not.toBeChecked();
  await tool('전체화면').click();
  await expect(map.locator('aside')).toBeHidden();
  await tool('전체화면 종료').click();
  await expect(map.locator('aside')).toBeVisible();
  await expect(map.getByLabel(/독서, 습관, 복습/)).not.toBeChecked();
  await map.reload();
  await expect(map.locator('.vertex')).toHaveCount(5);
  await tool('분석 자료 닫기').click();
  await map.setViewportSize({ width: 360, height: 700 });
  await expect(map.getByLabel('지도 기간')).toBeVisible();
  await expect(map.locator('aside')).toBeHidden();
  const zoom = await map.locator('.zoom').boundingBox();
  const filters = await map.locator('.map-filters').boundingBox();
  assert.ok(zoom.y + zoom.height <= filters.y);
  assert.ok(await map.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (process.env.SYNOTES_SCREENSHOTS) await map.screenshot({ path: resolve(root, 'mobile-map.png') });
  await map.close();
  await button('선택한 자료 2개 열기').click();
  await expect(page.getByLabel('메모 1')).toHaveValue('잠들기 전 복습');
  await expect(page.getByLabel('메모 3')).toHaveValue('하루 한 장 읽기');
  const newTab = context.waitForEvent('page');
  await button('지도 보기').click();
  const reviewMap = await newTab;
  await expect(reviewMap.locator('.vertex')).toHaveCount(5);
  await expect(page.getByLabel('개념 1')).toBeVisible();
  await reviewMap.close();
  await button('기록 삭제 2').click();
  await button('삭제').click();
  await expect(page.getByLabel('메모 2')).toHaveValue('하루 한 장 읽기');
  await history();
  await button('독서, 습관, 복습 내역 삭제').click();
  await button('취소').click();
  await expect(page.locator('.history-item')).toHaveCount(2);
  const observer = await context.newPage();
  await observer.goto(url);
  await observer.getByRole('button', { name: /^분석 내역/ }).click();
  await expect(observer.locator('.history-item')).toHaveCount(2);
  await button('독서, 습관, 복습 내역 삭제').click();
  await button('내역 삭제').click();
  await expect(observer.locator('.history-item')).toHaveCount(1);
  page = await start();
  await history();
  await expect(page.locator('.history-item')).toHaveCount(1);
  await button('기억에는 복습이 중요하다. 복습은 회상을 돕는다. 열기').click();
  await expect(page.getByLabel('메모 1')).toHaveValue('잠들기 전 복습');
  await expect(page.getByLabel('메모 2')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
});
