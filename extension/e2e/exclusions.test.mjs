import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';

test('excluded words persist, migrate the archive and sync with editable maps', async (t) => {
  const dist = resolve(import.meta.dirname, '../dist');
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: ['--disable-extensions-except=' + dist, '--load-extension=' + dist],
    viewport: { width: 360, height: 800 },
  });
  t.after(() => context.close());
  context.setDefaultTimeout(7000);
  const errors = [];
  context.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)));
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const panel = await context.newPage();
  // Seed a v1 profile before loading the updated side panel.
  await panel.goto(new URL('icon.png', worker.url()).href);
  await panel.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('synotes-extension', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('analyses', { keyPath: 'id' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction('analyses', 'readwrite');
    tx.objectStore('analyses').put({
      id: 'old',
      createdAt: 1,
      kind: 'local',
      request: '이전 자료',
      revision: 'old',
      rows: [{ id: 'old-row', concepts: '독서, 토론, 발표', selected: true, memo: '원문 보존' }],
    });
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = reject;
    });
    db.close();
  });
  await panel.goto(new URL('index.html', worker.url()).href);
  const button = (name) => panel.getByRole('button', { name, exact: true });
  const words = button('제외 단어'),
    review = button('수집 · 검토');
  await panel.getByRole('button', { name: /^분석 내역/ }).click();
  await button('이전 자료 열기').click();
  await expect(panel.getByLabel('개념 1')).toHaveValue('독서, 토론, 발표');
  await words.click();
  await panel.getByLabel('제외할 단어').fill('발표, 간격 반복\n간격반복, API, api');
  await button('추가').click();
  await expect(panel.getByRole('heading', { name: '제외 단어 관리 3' })).toBeVisible();
  await panel.getByLabel('제외 단어 검색').fill('간격반');
  await expect(button('간격 반복 제외 해제')).toBeVisible();
  await expect(button('발표 제외 해제')).toHaveCount(0);
  await panel.getByLabel('제외 단어 검색').fill('');
  if (process.env.SYNOTES_SCREENSHOTS) await panel.screenshot({ path: 'test-results/exclusion-list.png' });
  await review.click();
  await expect(panel.getByLabel('개념 1')).toHaveValue('독서, 토론, 발표');
  await words.click();
  await button('기록 1개에 적용').click();
  await button('방금 적용한 기록 되돌리기').click();
  await expect(panel.getByText(/기록을 되돌렸습니다/)).toBeVisible();
  await button('기록 1개에 적용').click();
  await review.click();
  await expect(panel.getByLabel('개념 1')).toHaveValue('독서, 토론');
  await expect(panel.getByLabel('메모 1')).toHaveValue('원문 보존');
  await button('지도 편집 전 복원').click();
  await button('복원하기').click();
  await expect(panel.getByLabel('개념 1')).toHaveValue('독서, 토론, 발표');
  await panel.reload();
  await panel
    .getByLabel('원문 텍스트')
    .fill('도서관에서 학생이 독서와 토론, 발표를 했다. The API runs a model.');
  await panel.getByRole('button', { name: /명사 추출하기/ }).click();
  await expect(panel.getByLabel('개념 2')).toHaveValue('도서관, 학생, 독서, 토론');
  await expect(panel.locator('.review article')).toHaveCount(2);
  await expect(panel.getByLabel('메모 2')).toHaveValue('도서관에서 학생이 독서와 토론, 발표를 했다.');
  const opened = context.waitForEvent('page');
  await button('지도 보기').click();
  const map = await opened;
  const tool = (name) => map.getByRole('button', { name, exact: true });
  await map.setViewportSize({ width: 1150, height: 720 });
  await tool('도서관 개념 보기').click();
  await tool('병합·연결').click();
  await tool('학생 개념 보기').click();
  const dialog = map.getByRole('dialog');
  await tool('합성 단어 등록').click();
  await expect(dialog.getByLabel('합성 단어 이름')).toHaveValue('도서관 학생');
  await dialog.getByRole('button', { name: '합성 단어 등록' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(tool('도서관 개념 보기')).toBeVisible();
  await tool('제외 단어 등록').click();
  if (process.env.SYNOTES_SCREENSHOTS) await map.screenshot({ path: 'test-results/exclusion-map.png' });
  await dialog.getByRole('button', { name: '제외 단어 등록' }).click();
  await expect(panel.getByLabel('개념 2')).toHaveValue('독서, 토론');
  await expect(button('제외 단어 5개 적용 중')).toBeVisible();
  await tool('실행 취소').click();
  await expect(panel.getByLabel('개념 2')).toHaveValue('도서관, 학생, 독서, 토론');
  await tool('독서 개념 보기').click();
  await tool('제외 단어 등록').click();
  await dialog.getByLabel('현재 지도에 표시한 기록에도 적용').uncheck();
  await dialog.getByRole('button', { name: '제외 단어 등록' }).click();
  await expect(button('제외 단어 6개 적용 중')).toBeVisible();
  await expect(tool('독서 개념 보기')).toBeVisible();
  await words.click();
  await button('API 제외 해제').click();
  await expect(button('API 제외 해제')).toHaveCount(0);
  await button('전체 삭제').click();
  await button('취소').click();
  await expect(button('독서 제외 해제')).toBeVisible();
  await button('전체 삭제').click();
  await button('목록 비우기').click();
  await expect(panel.getByText(/등록한 단어가 없습니다/)).toBeVisible();
  await panel.reload();
  await panel.getByLabel('원문 텍스트').fill('The API runs a model.');
  await panel.getByRole('button', { name: /명사 추출하기/ }).click();
  await expect(panel.getByLabel('개념 3')).toHaveValue('API, model');
  await button('합성 단어').click();
  await expect(button('도서관 학생 합성 해제')).toBeVisible();
  await panel.getByLabel('등록할 합성 단어').fill('공공 기관, 공공기관, 기후 변화 대응');
  await button('추가').click();
  await expect(button('공공 기관 합성 해제')).toBeVisible();
  await button('간격 반복 합성 해제').click();
  await button('기본 합성 단어 1개 복원').click();
  await expect(button('간격 반복 합성 해제')).toBeVisible();
  if (process.env.SYNOTES_SCREENSHOTS) await panel.screenshot({ path: 'test-results/compound-list.png' });
  await panel.reload();
  await panel.getByLabel('원문 텍스트').fill('공공기관과 국회가 논의한다. 도서관 학생, 복습.');
  await panel.getByRole('button', { name: /명사 추출하기/ }).click();
  await expect(panel.getByLabel('개념 4')).toHaveValue('공공 기관, 국회, 논의');
  await expect(panel.getByLabel('개념 5')).toHaveValue('도서관 학생, 복습');
  assert.ok(await panel.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
});
