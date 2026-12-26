import { expect, test } from '@playwright/test';

test('a stale tab cannot overwrite a newly saved entry', async ({ page, context }) => {
  const secondTab = await context.newPage();
  await Promise.all([page.goto('./'), secondTab.goto('./')]);

  const firstInput = page.getByRole('textbox', { name: '단어 입력' });
  const secondInput = secondTab.getByRole('textbox', { name: '단어 입력' });
  await secondInput.fill('빗방울, 무지개');
  await firstInput.fill('해바라기, 씨앗');
  await page.getByRole('button', { name: '연결하기', exact: true }).click();
  await expect(firstInput).toHaveValue('');

  await secondTab.getByRole('button', { name: '연결하기', exact: true }).click();
  await expect(secondTab.getByRole('alert')).toContainText('다른 탭');
  await expect(secondInput).toHaveValue('빗방울, 무지개');

  await secondTab.reload();
  await expect(secondTab.getByRole('button', { name: '해바라기 개념 보기', exact: true })).toBeVisible();
  await expect(secondTab.getByRole('button', { name: '빗방울 개념 보기', exact: true })).toHaveCount(0);
});
