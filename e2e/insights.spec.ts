import { expect, test, type Page } from '@playwright/test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function add(page: Page, words: string) {
  const input = page.getByRole('textbox', { name: '단어 입력' });
  await input.fill(words);
  await button(page, '연결하기').click();
  await expect(input).toHaveValue('');
}

test('save a proposed concept group and preview a notebook move with undo', async ({ page }) => {
  await page.goto('./');
  await add(page, '독서, 기록, 질문');
  await add(page, '복리, 투자, 누적');
  await add(page, '기록, 복리');
  await add(page, '홀로');
  await button(page, '정리 추천').click();
  await expect(page.getByText('미분류 기록 4개')).toBeVisible();
  await page.getByText('고립된 개념 1개', { exact: true }).click();
  await expect(button(page, '홀로')).toBeVisible();
  const reading = page
    .getByRole('region', { name: '자동으로 찾은 묶음' })
    .getByRole('article')
    .filter({ has: button(page, '독서') });
  await reading.getByRole('button', { name: '묶음 저장', exact: true }).click();
  const saveGroup = page.getByRole('dialog', { name: '개념 묶음 저장' });
  await saveGroup.getByRole('textbox', { name: '묶음 이름' }).fill('읽고 쓰기');
  await saveGroup.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByRole('heading', { name: '읽고 쓰기' })).toBeVisible();
  await reading.getByRole('button', { name: '노트 만들기', exact: true }).click();
  const createBook = page.getByRole('dialog', { name: '추천 노트 만들기' });
  await expect(createBook.getByText('이동할 기록 1개')).toBeVisible();
  await expect(createBook.getByText('독서 · 기록 · 질문')).toBeVisible();
  await expect(createBook.getByText('기록 · 복리')).toHaveCount(0);
  await createBook.getByRole('textbox', { name: '노트 이름' }).fill('독서 노트');
  await createBook.getByRole('button', { name: '노트 만들고 이동', exact: true }).click();
  await expect(page.getByText('미분류 기록 3개')).toBeVisible();
  await button(page, '되돌리기').click();
  await expect(page.getByText('미분류 기록 4개')).toBeVisible();
  await page.reload();
  await button(page, '정리 추천').click();
  await expect(page.getByRole('heading', { name: '읽고 쓰기' })).toBeVisible();
});
