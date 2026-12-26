import { test, expect } from '@playwright/test';

const sample =
  '# 학습\n@source https://example.org/study\n## 복습\n학습, 인출 | 떠올리기\n인출, 연습\n인출, 연습';

test('appending an untitled clipboard block preserves edits and resets source and headings', async ({
  page,
}) => {
  await page.goto('./');
  await page.evaluate(() => {
    Object.defineProperty(navigator.clipboard, 'readText', {
      value: () =>
        new Promise((resolve) =>
          window.addEventListener('release-clipboard', () => resolve('자전거, 산책'), { once: true }),
        ),
    });
  });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('일괄 등록').click();
  const input = page.getByLabel('등록할 텍스트');
  await input.fill(sample);
  await button('이어서 붙여넣기').click();
  const edited = sample + '\n영어, 발음';
  await input.fill(edited);
  await page.evaluate(() => window.dispatchEvent(new Event('release-clipboard')));
  await expect(input).toHaveValue(edited + '\n#\n자전거, 산책');
  const last = page.locator('.transfer-item').last();
  await expect(last).toContainText('자전거');
  await expect(last).not.toContainText(/출처|학습|복습/);
});

test('preview text, skip duplicates, export, and undo the entire batch', async ({ page }) => {
  await page.goto('./');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.getByLabel('단어 입력').fill('작성 중');
  await button('일괄 등록').click();
  const input = page.getByLabel('등록할 텍스트');
  await input.fill(sample + '\n중복, 중복');
  await expect(page.getByRole('alert')).toContainText('7줄');
  await expect(button('2개 기록 등록')).toBeDisabled();
  await input.fill(sample);
  await expect(page.getByLabel('6줄 기록 선택')).not.toBeChecked();
  await expect(page.getByText('새 개념 3개')).toBeVisible();
  await button('지도').click();
  await expect(page.getByRole('img', { name: '선택한 기록의 지식 지도' })).toBeVisible();
  await button('목록').click();
  await page.getByLabel('4줄 기록 선택').uncheck();
  await expect(button('1개 기록 등록')).toBeEnabled();
  await page.getByLabel('4줄 기록 선택').check();
  await button('2개 기록 등록').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByLabel('단어 입력')).toHaveValue('작성 중');
  await expect(button('인출 개념 보기')).toBeVisible();
  await button('텍스트 내보내기').click();
  await page.getByLabel('내보낼 노트').selectOption({ label: '수집함' });
  await expect(page.getByLabel('내보낼 텍스트')).toHaveValue(sample.slice(0, sample.lastIndexOf('\n')));
  await button('닫기').click();
  await button('되돌리기').click();
  await expect(button('인출 개념 보기')).toHaveCount(0);
  await expect(button('되돌리기')).toHaveCount(0);
});

test('mobile notebook registration persists after reload', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('./');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('일괄 등록').click();
  await page.getByLabel('등록할 텍스트').fill(sample);
  await page.getByLabel('등록 위치').selectOption({ label: '내 노트' });
  const dialog = page.getByRole('dialog');
  expect(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  await button('2개 기록 등록').click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await button('일괄 등록').click();
  await page.getByLabel('등록할 텍스트').fill(sample);
  await expect(button('0개 기록 등록')).toBeDisabled();
  await dialog.getByRole('button', { name: '텍스트 내보내기' }).click();
  await page.getByLabel('내보낼 노트').selectOption({ label: '내 노트' });
  await expect(page.getByLabel('내보낼 텍스트')).toHaveValue(sample.slice(0, sample.lastIndexOf('\n')));
});
