import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { graphOf } from '@synotes/shared/graph';

const names =
  '정책 국회 정부 예산 지역 이전 공공기관 지방 도시 계획 발표 강원도 선거 후보 인터뷰 발언 언론 기사 취임 보도 사진 위원장 기자 설명 서울 지도부 반대 투표 공식 지사 국회의원 금융기관 현장 공개 회의 본질 자료 토론 정당 입장 공약 시장 대표 국민 본회의 국정 필요 이유 당시 질문 답변 연장 사업 공방 선거관리위원회 지원 위원회 검토 공청회 내용 시사 연합뉴스 정치 의장 연설 규정 여야 농촌 교통 주민 행정 결정 개발 청년 실무 부처 교육 고용 경제 논의 조직 사업비 대책 예비후보 개혁 기업 기관 시민 의회 행정안전부'.split(
    ' ',
  );
const records = [];
for (let i = 0; i < names.length; i += 5) {
  records.push({
    words: [...new Set([...names.slice(i, i + 5), names[i % 4], names[(i + 13) % names.length]])],
  });
}
for (let i = 0; i < 10; i++)
  records.push({ words: [names[0], names[1], names[2], ...names.slice(i * 6 + 4, i * 6 + 10)] });

async function metrics(page) {
  return page.locator('.plot').evaluate((plot) => {
    const els = [...plot.querySelectorAll('.node-label,.orb')]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width);
    const bounds = plot.getBoundingClientRect();
    const overlaps = els.filter((a, i) =>
      els
        .slice(i + 1)
        .some((b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top),
    ).length;
    const outside = els.filter(
      (a) =>
        a.left < bounds.left || a.top < bounds.top || a.right > bounds.right || a.bottom > bounds.bottom,
    ).length;
    return { overlaps, outside, labels: els.length - plot.querySelectorAll('.orb').length };
  });
}

test('dense maps keep the graph intact and reveal labels without collisions', async (t) => {
  const dist = resolve(import.meta.dirname, '../dist');
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: ['--disable-extensions-except=' + dist, '--load-extension=' + dist],
    viewport: { width: 1150, height: 730 },
  });
  t.after(() => context.close());
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const page = await context.newPage();
  await page.goto(new URL('index.html', worker.url()).href);
  await expect(page.getByLabel('원문 텍스트')).toBeVisible();
  await page.evaluate(async (records) => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('synotes-extension');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction('analyses', 'readwrite');
    tx.objectStore('analyses').put({
      id: 'dense',
      kind: 'local',
      createdAt: Date.now(),
      revision: 'test',
      request: '지역 정책과 공공기관 이전',
      rows: records.map(({ words }, i) => ({
        id: String(i),
        selected: true,
        concepts: words.join(', '),
        memo: '기록 ' + (i + 1),
      })),
    });
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = reject;
    });
    db.close();
  }, records);
  await page.goto(new URL('map.html#dense', worker.url()).href);
  const graph = graphOf(records);
  await expect(page.locator('.vertex')).toHaveCount(names.length);
  await expect(page.locator('.link-hit')).toHaveCount(graph.links.length);
  await expect.poll(async () => (await metrics(page)).outside).toBe(0);
  const overview = await metrics(page);
  t.diagnostic(JSON.stringify({ nodes: names.length, edges: graph.links.length, ...overview }));
  assert.equal(overview.overlaps, 0);
  assert.ok(overview.labels >= names.length * 0.9);
  if (process.env.SYNOTES_SCREENSHOTS) await page.screenshot({ path: 'test-results/dense-map.png' });
  const control = (name) => page.getByRole('button', { name, exact: true });
  const target = control('정책 개념 보기');
  await target.hover();
  await expect(page.getByRole('tooltip')).toContainText('정책');
  const anchor = await target.boundingBox();
  await page.mouse.wheel(0, -60);
  await expect.poll(async () => (await target.boundingBox()).width).toBeGreaterThan(anchor.width);
  const zoomed = await target.boundingBox();
  assert.ok(Math.abs(zoomed.x + zoomed.width / 2 - anchor.x - anchor.width / 2) < 1);
  assert.ok(Math.abs(zoomed.y + zoomed.height / 2 - anchor.y - anchor.height / 2) < 1);
  await control('지도 맞춤').click();
  await page.mouse.move(1, 1);
  await page.setViewportSize({ width: 390, height: 720 });
  await expect(page.locator('aside')).toBeHidden();
  await expect.poll(async () => (await metrics(page)).labels).toBeLessThan(overview.labels);
  const mobile = await metrics(page);
  t.diagnostic(JSON.stringify(mobile));
  assert.equal(mobile.overlaps, 0);
  assert.equal(mobile.outside, 0);
  for (const word of ['정책', '국회', '정부'])
    await expect(control(word + ' 개념 보기').locator('.node-label')).toBeVisible();
  if (process.env.SYNOTES_SCREENSHOTS) await page.screenshot({ path: 'test-results/dense-small.png' });
  const hidden = page
    .locator('.vertex')
    .filter({ hasNot: page.locator('.node-label:visible') })
    .first();
  const word = await hidden.locator('.node-label').textContent();
  await hidden.locator('.orb').hover();
  await expect(page.getByRole('tooltip')).toContainText(word);
  const revealed = control(word + ' 개념 보기');
  await expect(revealed.locator('.node-label')).toBeVisible();
  const orb = await revealed.locator('.orb').boundingBox();
  const tip = await page.getByRole('tooltip').boundingBox();
  assert.ok(
    tip.x + tip.width <= orb.x ||
      tip.y + tip.height <= orb.y ||
      tip.x >= orb.x + orb.width ||
      tip.y >= orb.y + orb.height,
  );
  await page.mouse.move(1, 1);
  await revealed.focus();
  await expect(revealed.locator('.node-label')).toBeVisible();
  const toggle = control('모든 이름 표시');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  const all = await metrics(page);
  t.diagnostic(JSON.stringify({ all }));
  assert.deepEqual(all, { overlaps: 0, outside: 0, labels: names.length });
  if (process.env.SYNOTES_SCREENSHOTS) await page.screenshot({ path: 'test-results/dense-all.png' });
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.node-label:visible')).toHaveCount(names.length);
  await toggle.click();
  await expect.poll(async () => (await metrics(page)).labels).toBe(mobile.labels);
  for (let i = 0; i < 4; i++) await control('확대').click();
  const closer = await metrics(page);
  assert.ok(closer.labels > mobile.labels);
  assert.equal(closer.overlaps, 0);
  await control('지도 맞춤').click();
  await expect.poll(async () => (await metrics(page)).labels).toBe(mobile.labels);
  await expect(page.locator('.vertex')).toHaveCount(names.length);
});
