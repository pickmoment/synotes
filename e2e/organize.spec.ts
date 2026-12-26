import { expect, test, type Page } from '@playwright/test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function add(page: Page, words: string) {
  const input = page.getByRole('textbox', { name: '단어 입력' });
  await input.fill(words);
  await button(page, '연결하기').click();
  await expect(input).toHaveValue('');
}

test('capture to the inbox, group records, move them together and reload', async ({ page }) => {
  await page.goto('./');
  await add(page, '기획, 아이디어');
  await add(page, '책, 문장');
  await button(page, '수집함').click();
  await expect(button(page, '아이디어')).toBeVisible();
  await expect(button(page, '문장')).toBeVisible();
  await page.getByRole('checkbox', { name: '보이는 기록 모두 선택' }).check();
  await button(page, '그룹 지정').click();
  await page.getByRole('textbox', { name: '그룹 이름' }).fill('주말');
  await button(page, '그룹 저장').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('combobox', { name: '그룹 필터' }).selectOption({ label: '주말' });
  await expect(button(page, '아이디어')).toBeVisible();
  await page.getByRole('checkbox', { name: '보이는 기록 모두 선택' }).check();
  await button(page, '노트로 이동').click();
  await button(page, '이동').click();
  await expect(button(page, '아이디어')).toHaveCount(0);
  await page.reload();
  await button(page, '기록 모아보기').click();
  await expect(button(page, '아이디어')).toBeVisible();
  await expect(button(page, '문장')).toBeVisible();
  await expect(page.getByRole('button', { name: '기록 수정', exact: true })).toHaveCount(2);
});

test('recent records use a 30-minute session boundary and remember session names', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 26, 10) });
  await page.goto('./');
  await add(page, '서울, 지도');
  await page.clock.setSystemTime(new Date(2026, 11, 26, 10, 10));
  await add(page, '부산, 여행');
  await page.clock.setSystemTime(new Date(2026, 11, 26, 10, 41));
  await add(page, '점심, 계획');
  await button(page, '기록 모아보기').click();
  await button(page, '최근 세션').click();
  await expect(button(page, '점심')).toBeVisible();
  await expect(button(page, '서울')).toHaveCount(0);
  await button(page, '세션 이름 지정').click();
  await page.getByRole('textbox', { name: '세션 이름' }).fill('점심시간');
  await button(page, '이름 저장').click();
  await expect(page.getByRole('heading', { name: '점심시간' })).toBeVisible();
  await page.reload();
  await button(page, '기록 모아보기').click();
  await expect(page.getByRole('heading', { name: '점심시간' })).toBeVisible();
  await button(page, '오늘').click();
  await expect(button(page, '서울')).toBeVisible();
});

test('a session move includes entries outside the current notebook filter and can be undone', async ({
  page,
}) => {
  await page.goto('./');
  await add(page, '입구, 수집 기록');
  await button(page, '새 노트').click();
  await page.getByLabel('노트 이름').fill('여행 노트');
  await button(page, '만들기').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await add(page, '출구, 노트 기록');
  await button(page, '기록 모아보기').click();
  await expect(button(page, '노트 기록')).toBeVisible();
  await expect(button(page, '수집 기록')).toHaveCount(0);
  await button(page, '세션 전체 선택').click();
  await expect(page.getByText('2개 선택', { exact: true })).toBeVisible();
  await button(page, '노트로 이동').click();
  await page.getByLabel('이동할 노트').selectOption({ label: '여행 노트' });
  await button(page, '이동').click();
  await expect(button(page, '수집 기록')).toBeVisible();
  await button(page, '되돌리기').click();
  await button(page, '수집함').click();
  await expect(button(page, '수집 기록')).toBeVisible();
  await expect(button(page, '노트 기록')).toHaveCount(0);
});

test('a named session shows only its own map and compares with earlier knowledge', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 26, 12) });
  await page.goto('./');
  await add(page, '노트, 개념');
  await page.clock.setSystemTime(new Date(2026, 11, 26, 14));
  await add(page, '개념, 기억');
  await add(page, '개념, 연결');
  await button(page, '기록 모아보기').click();
  await expect(button(page, '세션 지도')).toHaveCount(2);
  await expect(page.getByRole('heading', { name: /14:00–14:00/ })).toHaveCount(0);
  await button(page, '세션 지도').first().click();
  await expect(button(page, '기억 개념 보기')).toBeVisible();
  await expect(button(page, '노트 개념 보기')).toHaveCount(0);
  await page.getByLabel('지도 비교').selectOption('bridges');
  await expect(button(page, '노트 개념 보기')).toBeVisible();
  await expect(page.locator('.shared-word')).toHaveText('개념');
  await button(page, '전체 지도로 돌아가기').click();
  await expect(page.locator('.vertex')).toHaveCount(4);
});
