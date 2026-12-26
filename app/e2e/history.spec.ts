import { test, expect } from '@playwright/test';

test('legacy backup supports time comparison, new inbox, and undo after saving', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto('./');
  await button('백업 및 복원').click();
  const old = {
    version: 1,
    books: [{ id: 'paper', name: '과거', color: '#778899' }],
    entries: [
      {
        id: 'a',
        bookId: 'paper',
        words: ['일상', '기록'],
        memo: '낡은 노트',
        createdAt: '2024-01-01T00:00:00Z',
      },
    ],
  };
  await page.locator('input[type=file]').setInputFiles({
    name: 'old.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(old)),
  });
  await button('복원 확정').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(button('기록 개념 보기')).toBeVisible();
  await expect(button('수집함')).toHaveText('수집함0');
  const input = page.getByRole('textbox', { name: '단어 입력' });
  await input.fill('일상, 독서');
  await input.press('Enter');
  await expect(button('독서 개념 보기')).toBeVisible();
  await expect(button('수집함')).toHaveText('수집함1');
  await page.getByLabel('지도 기간').selectOption('today');
  await expect(button('기록 개념 보기')).toHaveCount(0);
  await page.getByLabel('지도 비교').selectOption('newWords');
  await expect(button('일상 개념 보기')).toHaveCount(0);
  await expect(button('독서 개념 보기')).toBeVisible();
  await page.getByLabel('지도 비교').selectOption('bridges');
  await expect(button('기록 개념 보기')).toBeVisible();
  await expect(button('일상 개념 보기')).toBeVisible();
  await button('되돌리기').click();
  await expect(button('수집함')).toHaveText('수집함0');
  await page.reload();
  await expect(button('기록 개념 보기')).toBeVisible();
  await expect(button('독서 개념 보기')).toHaveCount(0);
});

test('a legacy spelling is consistent in graph details and saved groups after reload', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto('./');
  await button('백업 및 복원').click();
  const old = {
    version: 1,
    books: [{ id: 'paper', name: '과거', color: '#778899' }],
    entries: [
      {
        id: 'a',
        bookId: 'paper',
        words: [' 기억 '.normalize('NFD'), '기록'],
        memo: '원래의 메모',
        createdAt: '2024-01-01T00:00:00Z',
      },
    ],
  };
  await page
    .locator('input[type=file]')
    .setInputFiles({
      name: 'old.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(old)),
    });
  await button('복원 확정').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await button('기억 개념 보기').click();
  await expect(page.getByText('원래의 메모')).toBeVisible();
  await button('닫기').click();
  await button('정리 추천').click();
  await button('묶음 저장').click();
  await page.getByLabel('묶음 이름').fill('내가 정한 묶음');
  await button('저장').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await button('정리 추천').click();
  const group = page.getByRole('article').filter({ hasText: '내가 정한 묶음' });
  await group.getByRole('button', { name: '지도 보기' }).click();
  await expect(button('기억 개념 보기')).toBeVisible();
  await button('정리 추천').click();
  await group.getByRole('button', { name: '묶음 삭제' }).click();
  await expect(group).toHaveCount(0);
  await button('되돌리기').click();
  await expect(group).toBeVisible();
});

test('restoring an extended backup preserves aliases, sessions, clusters and excluded links offline', async ({
  page,
  context,
}) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto('./');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await context.setOffline(true);
  await button('백업 및 복원').click();
  const data = {
    version: 2,
    books: [{ id: 'a', name: '기술', color: '#123456' }],
    entries: [
      {
        id: 'a',
        words: ['기술', '인공지능', '데이터'],
        bookId: 'a',
        memo: '',
        createdAt: '2025-01-01T00:00:00Z',
        sessionId: 'a',
        sessionName: '학습 세션',
        excludedLinks: [['기술', '데이터']],
      },
    ],
    aliases: [{ alias: 'AI', word: '인공지능' }],
    clusters: [{ name: '기술 모임', words: ['기술', '데이터'] }],
  };
  await page.locator('input[type=file]').setInputFiles({
    name: 'v2.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  });
  await button('복원 확정').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(button('인공지능 개념 보기')).toBeVisible();
  await expect(page.locator('.origin line')).toHaveCount(2);
  const input = page.getByRole('textbox', { name: '단어 입력' });
  await input.fill('AI');
  await expect(page.getByRole('option', { name: '인공지능', exact: true })).toBeVisible();
  await input.fill('AI, 모델');
  await input.press('Enter');
  await expect(button('모델 개념 보기')).toBeVisible();
  await expect(button('AI 개념 보기')).toHaveCount(0);
  await button('기록 모아보기').click();
  await expect(page.getByRole('heading', { name: '학습 세션' })).toBeVisible();
  await button('정리 추천').click();
  await expect(page.getByText('기술 모임', { exact: true }).first()).toBeVisible();
});
