import { resolve } from 'node:path';
import { test, expect, type Page } from '@playwright/test';

const korean = '도서관에서 학생이 독서와 토론을 했다.';
const english = 'The API runs a model.';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function open(page: Page) {
  await button(page, '일괄 등록').click();
  await button(page, '문장 분석').click();
  return page.getByLabel('분석할 원문');
}
async function capture(page: Page, name: string) {
  if (process.env.SYNOTES_SCREENSHOTS)
    await page.screenshot({ path: resolve(import.meta.dirname, '../../test-results/' + name + '.png') });
}

test('offline Korean and English analysis, selection, editing, map and import', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => Object.defineProperty(window, 'LanguageModel', { value: undefined }));
  await page.goto('./');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise<void>((done) =>
        navigator.serviceWorker.addEventListener('controllerchange', () => done(), { once: true }),
      );
  });
  await context.setOffline(true);
  await page.reload();
  const input = await open(page);
  const source = korean + ' 휴식. ' + english + '\n' + english;
  await input.fill(source);
  await button(page, '명사 추출하기').click();
  const rows = page.locator('.transfer-item');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0).locator('.chip')).toHaveText(['도서관', '학생', '독서', '토론']);
  await expect(rows.nth(1).locator('.chip')).toHaveText(['API', 'model']);
  await expect(rows.nth(1)).toContainText('문장 3');
  await expect(rows.nth(2).getByRole('checkbox')).not.toBeChecked();
  await capture(page, 'sentences');
  await button(page, 'AI로 개념 선별하기').click();
  await expect(page.getByRole('alert')).toContainText('로컬 AI를 사용할 수 없습니다');
  await button(page, '1번 기록 수정').click();
  const concepts = page.getByRole('textbox', { name: '개념', exact: true });
  await concepts.fill('독서');
  await button(page, '수정 적용').click();
  await expect(page.getByRole('alert')).toContainText('2개 이상');
  await concepts.fill('독서, 토론');
  await page.getByRole('textbox', { name: '메모', exact: true }).fill('독서 모임');
  await button(page, '수정 적용').click();
  await expect(rows.first().locator('.chip')).toHaveText(['독서', '토론']);
  await input.fill('휴식.');
  await expect(button(page, '0개 기록 등록')).toBeDisabled();
  await button(page, '원문 복원').click();
  await input.fill('휴식.');
  await button(page, '다시 분석').click();
  await expect(page.getByText('서로 다른 개념이 2개 이상인 문장이 없습니다.')).toBeVisible();
  await button(page, '변경 전 복원').click();
  await expect(rows.first().locator('.chip')).toHaveText(['독서', '토론']);
  await button(page, 'Synotes 형식').click();
  await expect(page.getByLabel('등록할 텍스트')).toHaveValue('');
  await button(page, '문장 분석').click();
  await expect(input).toHaveValue(source);
  await rows.first().getByRole('checkbox').uncheck();
  await button(page, '지도').click();
  await expect(page.getByRole('img', { name: '선택한 기록의 지식 지도' }).locator('text')).toHaveCount(2);
  await button(page, '목록').click();
  await rows.first().getByRole('checkbox').check();
  await button(page, '2개 기록 등록').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await button(page, '텍스트 내보내기').click();
  await expect(page.getByLabel('내보낼 텍스트')).toHaveValue(
    '@neutral 독서, 토론 | 독서 모임\n@neutral API, model | ' + english,
  );
  await button(page, '닫기').click();
  await button(page, '되돌리기').click();
  await expect(button(page, '독서 개념 보기')).toHaveCount(0);
});

test('mobile dictionary survives reload and applies before import to a notebook', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('./');
  await open(page);
  await button(page, '단어 사전').click();
  await page.getByLabel('제외 단어').fill('논의, MODEL');
  await page.getByLabel('합성 단어').fill('공공 기관');
  await button(page, '사전 저장').click();
  await page.reload();
  const input = await open(page);
  await input.fill('공공기관과 국회가 논의한다. ' + english);
  await button(page, '명사 추출하기').click();
  await expect(page.locator('.transfer-item .chip')).toHaveText(['공공 기관', '국회']);
  const dialog = page.getByRole('dialog');
  expect(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  await capture(page, 'sentences-mobile');
  await page.getByLabel('등록 위치').selectOption({ label: '내 노트' });
  await button(page, '1개 기록 등록').click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await button(page, '일괄 등록').click();
  await dialog.getByRole('button', { name: '텍스트 내보내기' }).click();
  await page.getByLabel('내보낼 노트').selectOption({ label: '내 노트' });
  await expect(page.getByLabel('내보낼 텍스트')).toHaveValue(
    '@neutral 공공 기관, 국회 | 공공기관과 국회가 논의한다.',
  );
});

test('optional local AI requires review and can be undone even when the record is excluded', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'LanguageDetector', { value: undefined });
    Object.defineProperty(window, 'LanguageModel', {
      value: {
        availability: async () => 'available',
        create: async () => ({
          destroy() {},
          clone: async () => ({
            destroy() {},
            prompt: async () => JSON.stringify({ r1: { w1: 'core', w2: 'exclude' } }),
          }),
        }),
      },
    });
  });
  await page.goto('./');
  const input = await open(page);
  await input.fill(english);
  await button(page, '명사 추출하기').click();
  await button(page, 'AI로 개념 선별하기').click();
  const remove = page.getByLabel('model 제외');
  await expect(remove).toBeChecked();
  await expect(button(page, '1개 기록 등록')).toBeDisabled();
  await remove.uncheck();
  await expect(button(page, '기록 0개에 적용')).toBeDisabled();
  await remove.check();
  await button(page, '기록 1개에 적용').click();
  await expect(button(page, '0개 기록 등록')).toBeDisabled();
  await button(page, '변경 전 복원').click();
  await expect(button(page, '1개 기록 등록')).toBeEnabled();
  await expect(page.locator('.transfer-item .chip')).toHaveText(['API', 'model']);
});
