import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import { extract } from '../src/collect.ts';

test('the packaged MV3 panel produces text accepted by the production web app', async (t) => {
  const dist = resolve(import.meta.dirname, '../dist');
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: ['--disable-extensions-except=' + dist, '--load-extension=' + dist],
  });
  t.after(() => context.close());
  context.setDefaultTimeout(8000);
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const article = await context.newPage();
  await article.setContent(
    '<title>학습 방법</title><article><h1>학습 방법</h1><p>간격 반복은 시간을 두고 복습하는 방법이다.</p><p>스스로 떠올리는 활동은 기억을 돕는다.</p><form>제외할 텍스트</form><p hidden>숨겨진 문장</p></article>',
  );
  await article.addScriptTag({ path: resolve(dist, 'Readability.js') });
  const content = await article.evaluate(extract, false);
  assert.match(content.text, /방법이다\.\n스스로/);
  assert.doesNotMatch(content.text, /제외할|숨겨진/);
  await article.evaluate(() => window.getSelection().selectAllChildren(document.querySelector('p')));
  assert.equal((await article.evaluate(extract, true)).text, '간격 반복은 시간을 두고 복습하는 방법이다.');
  await article.close();
  const panel = await context.newPage();
  const errors = [];
  panel.on('pageerror', (e) => errors.push(e.message));
  panel.on('console', (msg) => {
    if (msg.text().includes('Unsupported LanguageModel API languages')) errors.push(msg.text());
  });
  await panel.setViewportSize({ width: 360, height: 800 });
  // Exercise the real bundled analyzer without any Chrome AI API or network.
  await context.setOffline(true);
  await panel.addInitScript(() => {
    window.aiAccesses = [];
    for (const api of ['LanguageModel', 'LanguageDetector', 'Translator']) {
      Object.defineProperty(window, api, {
        get() {
          window.aiAccesses.push(api);
          return undefined;
        },
      });
    }
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          window.copied = text;
        },
      },
    });
  });
  await panel.goto(new URL('index.html', worker.url()).href);
  await expect(panel.getByLabel('원문 텍스트')).toBeVisible();
  assert.equal(await panel.evaluate(() => chrome.runtime.getManifest().manifest_version), 3);
  await expect(panel.getByText(/정리 수준|간단히|표준|상세히/)).toHaveCount(0);
  await panel.getByLabel('원문 텍스트').fill('간격 반복.');
  await panel.getByRole('button', { name: '목록에 담기' }).click();
  await panel
    .getByLabel('원문 텍스트')
    .fill('장기기억에는 간격 반복이 좋다. 간격 반복은 시간을 두고 복습한다.');
  await panel.getByRole('button', { name: '목록에 담기' }).click();
  await expect(panel.getByText('기기 내 분석')).toBeVisible();
  await panel.getByRole('button', { name: /명사 추출하기/ }).click();
  await expect(panel.getByText('등록할 문장 없음')).toBeVisible();
  await expect(panel.locator('.review article')).toHaveCount(2);
  await expect(panel.getByRole('button', { name: /^분석 내역/ })).toHaveText(/분석 내역\s*1/);
  await expect(panel.getByText('문장 1', { exact: true })).toBeVisible();
  await expect(panel.getByText('문장 2', { exact: true })).toBeVisible();
  await expect(panel.getByLabel('개념 1')).toHaveValue('장기기억, 간격 반복');
  await expect(panel.getByLabel('개념 2')).toHaveValue('간격 반복, 시간, 복습');
  await expect(panel.getByLabel('메모 1')).toHaveValue('장기기억에는 간격 반복이 좋다.');
  await expect(panel.getByLabel('메모 2')).toHaveValue('간격 반복은 시간을 두고 복습한다.');
  assert.deepEqual(await panel.evaluate(() => window.aiAccesses), []);
  await panel.getByRole('button', { name: 'AI로 개념 선별하기' }).click();
  await expect(panel.getByText(/로컬 AI를 사용할 수 없습니다/)).toBeVisible();
  await expect(panel.getByLabel('개념 2')).toHaveValue('간격 반복, 시간, 복습');
  await context.setOffline(false);
  await panel.getByLabel('메모 1').fill('기억 | 반복\n다음 날 복습');
  await panel.getByLabel('개념 1').press('Alt+2');
  await expect(
    panel.locator('.polarity-control').first().getByRole('button', { name: '반', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  const mode = (name) => panel.getByRole('button', { name, exact: true });
  async function openReviewMap() {
    const opened = context.waitForEvent('page');
    await mode('지도 보기').click();
    const tab = await opened;
    tab.on('pageerror', (e) => errors.push(e.message));
    await tab.setViewportSize({ width: 1180, height: 760 });
    await expect(tab).toHaveTitle('지식 지도 · Synotes');
    assert.ok(tab.url().includes('#review/'));
    return tab;
  }
  await panel.getByLabel('기록 선택 2').uncheck();
  const map = await openReviewMap();
  const graph = map.getByRole('group', { name: '선택한 기록의 지식 지도' });
  const tool = (name) => map.getByRole('button', { name, exact: true });
  await expect(graph.getByRole('button')).toHaveCount(2);
  await tool('장기기억 개념 보기').press('Enter');
  await expect(map.locator('.source-note')).toHaveCount(1);
  await expect(map.locator('.source-note')).toContainText('다음 날 복습');
  await map.keyboard.press('Escape');
  await panel.getByLabel('기록 선택 2').check();
  await expect(graph.getByRole('button')).toHaveCount(4);
  await expect(graph.locator('line')).toHaveCount(4);
  await tool('정 관계만 보기').click();
  await expect(graph.getByText('해당하는 개념이 없어요')).toBeVisible();
  await tool('반 관계만 보기').click();
  await expect(graph.getByRole('button')).toHaveCount(2);
  await expect(graph.locator('line[data-relation=negative]')).toHaveCount(1);
  await tool('전체 관계 보기').click();
  await expect(graph.locator('line')).toHaveCount(4);
  const origin = map.locator('.origin');
  await tool('확대').click();
  await expect(origin).toHaveAttribute('style', /scale\(1\.25\)/);
  await tool('지도 맞춤').click();
  await expect(origin).toHaveAttribute('style', /scale\(1\)/);
  const box = await graph.boundingBox();
  await map.mouse.move(box.x + 20, box.y + 50);
  await map.mouse.down();
  await expect(graph).toHaveCSS('cursor', 'move');
  await map.mouse.move(box.x + 75, box.y + 75);
  await map.mouse.up();
  await expect(graph).toHaveCSS('cursor', 'default');
  await expect(origin).toHaveAttribute('style', /translate\(55px, 25px\)/);
  await map.mouse.wheel(0, -60);
  await expect(origin).toHaveAttribute('style', /scale\(1\.12\)/);
  await tool('지도 맞춤').click();
  await tool('다중 선택').click();
  await tool('복습 개념 보기').click();
  await tool('간격 반복 개념 보기').click();
  await expect(map.getByRole('region', { name: '연결 원본 기록' })).toContainText(
    '간격 반복은 시간을 두고 복습한다.',
  );
  await map.keyboard.press('Escape');
  await map.getByLabel('개념 검색').fill('ㄱㄱ ㅂㅂ');
  await map.getByLabel('개념 검색').press('Enter');
  await expect(tool('간격 반복 개념 보기')).toHaveAttribute('aria-pressed', 'true');
  await expect(map.locator('.source-note')).toHaveCount(2);
  await tool('선택 해제').click();
  await tool('활성화 확산 설정').click();
  await map.getByLabel('활성화 확산 사용').check();
  await tool('확산 설정 닫기').click();
  await tool('간격 반복 개념 보기').hover();
  await expect(tool('복습 개념 보기')).toHaveAttribute('data-activation', '70%');
  await map.getByLabel('지도 기간').selectOption('today');
  await expect(graph.locator('line')).toHaveCount(4);
  await map.close();
  await panel.getByRole('button', { name: /Synotes 형식으로 복사/ }).click();
  const text = await panel.evaluate(() => window.copied);
  assert.equal(
    text,
    '-장기기억, 간격 반복 | 기억 | 반복\\n다음 날 복습\n@neutral 간격 반복, 시간, 복습 | 간격 반복은 시간을 두고 복습한다.',
  );
  assert.ok(await panel.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  if (process.env.SYNOTES_SCREENSHOTS)
    await panel.screenshot({ path: 'test-results/panel.png', fullPage: true });
  await panel.reload();
  await expect(panel.getByLabel('메모 1')).toHaveValue('기억 | 반복\n다음 날 복습');
  await panel.getByRole('button', { name: '직접 작성', exact: true }).click();
  await panel.getByLabel('개념 3').fill('학습, 학습');
  const invalid = await openReviewMap();
  await expect(invalid.locator('.vertex')).toHaveCount(4);
  await expect(invalid.getByText(/입력 오류가 있는 기록/)).toBeVisible();
  await invalid.close();
  await mode('전체 해제').click();
  await expect(mode('지도 보기')).toBeDisabled();
  await mode('전체 선택').click();
  await expect(panel.getByRole('button', { name: /Synotes 형식으로 복사/ })).toBeDisabled();
  await panel.getByLabel('기록 선택 3').uncheck();
  await expect(panel.getByRole('button', { name: /Synotes 형식으로 복사/ })).toBeEnabled();
  await mode('직접 작성').click();
  await expect(panel.getByLabel('개념 4')).toBeFocused();
  await panel.getByLabel('개념 4').fill('장기기억, 인출 연습, 능동적 회상');
  await panel.getByLabel('메모 4').fill('배운 내용을 스스로 떠올려 본다.');
  await mode('직접 작성').click();
  await panel.getByLabel('개념 5').fill('복습, 간격 반복, 망각곡선');
  const detail = await openReviewMap();
  await expect(detail.locator('.vertex')).toHaveCount(7);
  await expect(detail.locator('.link-hit')).toHaveCount(9);
  await detail.getByRole('button', { name: '장기기억 개념 보기' }).click();
  await expect(detail.locator('.source-note')).toHaveCount(2);
  assert.ok(await detail.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  if (process.env.SYNOTES_SCREENSHOTS)
    await detail.screenshot({ path: 'test-results/extension-map-detail.png' });
  await detail.close();

  await context.setOffline(true);
  await mode('검토 닫기').click();
  await panel.getByLabel('원문 텍스트').fill('The API runs a model.');
  await panel.getByRole('button', { name: /명사 추출하기/ }).click();
  await expect(panel.getByLabel('개념 1')).toHaveValue('API, model');
  assert.deepEqual(await panel.evaluate(() => window.aiAccesses), []);
  await context.setOffline(false);

  const server = await preview({
    root: resolve(import.meta.dirname, '../../app'),
    configFile: false,
    preview: { host: '127.0.0.1', port: 0 },
  });
  t.after(() => server.close());
  const app = await context.newPage();
  await app.addInitScript((value) => {
    Object.defineProperty(navigator, 'clipboard', { value: { readText: async () => value } });
  }, text);
  await app.goto(server.resolvedUrls.local[0]);
  const button = (name) => app.getByRole('button', { name, exact: true });
  await button('일괄 등록').click();
  await button('붙여넣기').click();
  await expect(app.getByLabel('등록할 텍스트')).toHaveValue(text);
  if (process.env.SYNOTES_SCREENSHOTS) await app.screenshot({ path: 'test-results/app.png' });
  await button('2개 기록 등록').click();
  await expect(button('장기기억 개념 보기')).toBeVisible();
  await expect(app.locator('line[data-relation=negative]')).toHaveCount(1);
  await expect(app.locator('line[data-relation=together]')).toHaveCount(3);
  await button('텍스트 내보내기').click();
  await expect(app.getByLabel('내보낼 텍스트')).toHaveValue(text);
});
