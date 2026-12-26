import { expect, test, type Page, type Locator } from '@playwright/test';

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const node = (p: Page, word: string) => btn(p, word + ' 개념 보기');
const input = (p: Page) => p.getByRole('textbox', { name: '단어 입력' });
async function centered(p: Page, word: string) {
  await expect(p.getByRole('dialog')).toHaveCount(0);
  await expect(node(p, word)).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(async () => {
      const a = await p.locator('.plot').boundingBox(),
        b = await node(p, word).boundingBox();
      if (!a || !b) return 1000;
      return Math.hypot(a.x + a.width / 2 - b.x - b.width / 2, a.y + a.height / 2 - b.y - b.height / 2);
    })
    .toBeLessThan(3);
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  for (const words of ['독서, 습관, 읽기', '책읽기, 집중', '산책, 운동']) {
    await input(page).fill(words);
    await input(page).press('Enter');
    await expect(input(page)).toHaveValue('');
  }
});
test('search from another view or outside a notebook centers the result, then record chips navigate the map', async ({
  page,
}) => {
  await btn(page, '기록 모아보기').click();
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder('개념 검색').fill('독서');
  await page.keyboard.press('Enter');
  await centered(page, '독서');
  await btn(page, '습관').click();
  await centered(page, '습관');
  await page.keyboard.press('Escape');
  await expect(input(page)).toBeVisible();
  await btn(page, '새 노트').click();
  await page.getByLabel('노트 이름').fill('빈 노트');
  await btn(page, '만들기').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(node(page, '독서')).toHaveCount(0);
  await btn(page, '개념 검색').click();
  await btn(page, '산책 검색 결과').click();
  await centered(page, '산책');
});
test('touch-friendly node selection previews the merge, focuses the chosen term and undoes in one step', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await btn(page, '다중 선택').click();
  for (const word of ['읽기', '책읽기', '독서']) await node(page, word).click();
  await btn(page, '병합').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: '독서', exact: true }).check();
  await expect(dialog).toContainText('기록 2개');
  await btn(page, '취소').click();
  await expect(node(page, '읽기')).toHaveAttribute('aria-pressed', 'true');
  await btn(page, '병합').click();
  await dialog.getByRole('radio', { name: '독서', exact: true }).check();
  await btn(page, '병합 확정').click();
  await centered(page, '독서');
  await expect(node(page, '읽기')).toHaveCount(0);
  await expect(node(page, '책읽기')).toHaveCount(0);
  await expect(page.getByText('연결된 기록 2개')).toBeVisible();
  await btn(page, '개념 검색').click();
  await page.getByPlaceholder('개념 검색').fill('책읽기');
  await btn(page, '독서 검색 결과').click();
  await centered(page, '독서');
  await btn(page, '되돌리기').click();
  await expect(node(page, '읽기')).toBeVisible();
  await expect(node(page, '책읽기')).toBeVisible();
  await page.reload();
  await expect(node(page, '책읽기')).toBeVisible();
});
test('Shift selection connects a pair, line click unlinks it, and leaving focus preserves a draft', async ({
  page,
}) => {
  await input(page).fill('작업 중');
  await node(page, '집중').click({ modifiers: ['Shift'] });
  await node(page, '산책').click();
  await btn(page, '연결 추가').click();
  await btn(page, '변경 확정').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await btn(page, '지도 맞춤').click();
  const edge = page.locator('.link-hit').filter({ hasText: '산책' }).filter({ hasText: '집중' });
  await expect(edge).toHaveCount(1);
  await edge.click();
  await btn(page, '연결 해제').click();
  await btn(page, '변경 확정').click();
  await expect(edge).toHaveCount(0);
  await page.keyboard.press('/');
  await expect(input(page)).toBeFocused();
  await expect(input(page)).toHaveValue('작업 중');
});

test('single selection anchors repeated input and Escape clears only the graph selection', async ({
  page,
}) => {
  await node(page, '독서').click();
  await expect(btn(page, '독서 선택 해제')).toBeVisible();
  await page.keyboard.press('/');
  await expect(input(page)).toBeFocused();
  for (const name of ['독서, 도서관', '열람실']) {
    await input(page).fill(name);
    await page.keyboard.press('Enter');
    await expect(input(page)).toHaveValue('');
    await expect(input(page)).toBeFocused();
    await expect(node(page, '독서')).toHaveAttribute('aria-pressed', 'true');
  }
  await expect(page.getByText('연결된 기록 3개')).toBeVisible();
  await input(page).fill('산');
  await expect(page.getByRole('option', { name: '산책' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(node(page, '독서')).toHaveAttribute('aria-pressed', 'false');
  await expect(input(page)).toHaveValue('산');
  await expect(input(page)).toBeFocused();
  await input(page).fill('단독 기록');
  await page.keyboard.press('Enter');
  await expect(input(page)).toHaveValue('');
  await page.reload();
  await node(page, '독서').click();
  await expect(page.getByText('연결된 기록 3개')).toBeVisible();
  await expect(btn(page, '도서관')).toBeVisible();
  await expect(btn(page, '열람실')).toBeVisible();
});
test('multiple anchors join the new entry on mobile and can be removed separately or together', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await btn(page, '다중 선택').click();
  for (const w of ['습관', '운동', '집중']) await node(page, w).click();
  await btn(page, '집중 선택 해제').click();
  await input(page).fill('루틴');
  await input(page).press('Enter');
  await expect(input(page)).toHaveValue('');
  await expect(input(page)).toBeFocused();
  for (const w of ['습관', '운동']) await expect(node(page, w)).toHaveAttribute('aria-pressed', 'true');
  await btn(page, '메모').click();
  const memo = page.getByRole('textbox', { name: '메모' });
  await memo.fill('남길 내용');
  await memo.press('Escape');
  await expect(memo).toHaveValue('남길 내용');
  await expect(btn(page, '다중 선택')).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await node(page, '루틴').click();
  await expect(btn(page, '습관')).toBeVisible();
  await expect(btn(page, '운동')).toBeVisible();
  await expect(btn(page, '집중')).toHaveCount(0);
});
test('search adds to a selection in multi mode and dialog Escape leaves the selection intact', async ({
  page,
}) => {
  await node(page, '독서').click();
  await btn(page, '병합·연결').click();
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('선택에 추가');
  await expect(btn(page, '독서 검색 결과')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(btn(page, '독서 선택 해제')).toBeVisible();
  await btn(page, '개념 검색').click();
  await page.getByPlaceholder('개념 검색').fill('ㅅㅊ');
  await page.keyboard.press('Enter');
  await expect(btn(page, '독서 선택 해제')).toBeVisible();
  await expect(btn(page, '산책 선택 해제')).toBeVisible();
  await centered(page, '산책');
  await expect(node(page, '산책')).toBeFocused();
  await expect(btn(page, '병합')).toBeVisible();
  await page.keyboard.press('/');
  await input(page).fill('모임');
  await page.keyboard.press('Enter');
  await expect(input(page)).toHaveValue('');
  await page.keyboard.press('Escape');
  await node(page, '모임').click();
  await expect(btn(page, '독서')).toBeVisible();
  await expect(btn(page, '산책')).toBeVisible();
});
test('delete only the chosen node, preview a memo-only loss, cancel and undo', async ({ page }) => {
  await input(page).fill('독서');
  await btn(page, '메모').click();
  await page.getByRole('textbox', { name: '메모' }).fill('남은 단어가 없는 기록');
  await input(page).press('Enter');
  await expect(input(page)).toHaveValue('');
  await input(page).fill('보존할 초안');
  await node(page, '독서').click();
  await btn(page, '노드 삭제').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('radio', { name: '선택한 단어만 삭제' })).toBeChecked();
  await expect(dialog).toContainText('기록 1개 삭제');
  await expect(dialog).toContainText('기록 1개 수정');
  await expect(dialog).toContainText('남은 단어가 없는 기록');
  await btn(page, '취소').click();
  await centered(page, '독서');
  await btn(page, '노드 삭제').click();
  await btn(page, '삭제 확정').click();
  await expect(node(page, '독서')).toHaveCount(0);
  await expect(input(page)).toHaveValue('보존할 초안');
  await node(page, '습관').click();
  await expect(btn(page, '읽기')).toBeVisible();
  await btn(page, '되돌리기').click();
  await node(page, '독서').click();
  await expect(page.getByText('연결된 기록 2개')).toBeVisible();
  await expect(page.getByText('남은 단어가 없는 기록')).toBeVisible();
});
test('multi-select deletes entire matching records once and persists other records', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await btn(page, '다중 선택').click();
  for (const word of ['독서', '습관', '집중']) await node(page, word).click();
  await btn(page, '노드 삭제').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: '포함된 기록 전체 삭제' }).check();
  await expect(dialog).toContainText('기록 2개 삭제');
  await expect(dialog).toContainText('함께 사라지는 다른 개념 2개');
  await btn(page, '삭제 확정').click();
  await expect(dialog).toHaveCount(0);
  await expect(btn(page, '다중 선택')).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await expect(node(page, '산책')).toBeVisible();
  await expect(page.locator('.vertex')).toHaveCount(2);
  await expect(node(page, '운동')).toBeVisible();
});
test('select an edge to see other edges from its records, narrow by input and switch edges', async ({
  page,
}) => {
  for (const text of ['독서, 습관, 집중', '읽기, 집중']) {
    await input(page).fill(text);
    await input(page).press('Enter');
    await expect(input(page)).toHaveValue('');
  }
  const edge = (a: string, b: string) =>
    page.locator('.link-hit').filter({ hasText: a }).filter({ hasText: b });
  await input(page).fill('남길 초안');
  await edge('독서', '습관').hover();
  await expect(page.locator('line.edge-selected')).toHaveCount(1);
  await expect(page.locator('line.edge-related')).toHaveCount(4);
  await expect(page.locator('.vertex[aria-pressed=true]')).toHaveCount(0);
  await expect(input(page)).toHaveValue('남길 초안');
  await input(page).hover();
  await expect(page.locator('line.edge-related')).toHaveCount(0);
  await edge('독서', '습관').click();
  await expect(page.locator('line.edge-selected')).toHaveCount(1);
  await expect(page.locator('line.edge-related')).toHaveCount(4);
  await expect(page.getByText('함께 입력된 연결 4개')).toBeVisible();
  const records = page.getByLabel('함께 입력된 기록', { exact: true });
  await expect(records.locator('option')).toHaveCount(3);
  await records.selectOption({ index: 1 });
  await expect(page.locator('line.edge-related')).toHaveCount(2);
  await expect(page.getByText('함께 입력된 연결 2개')).toBeVisible();
  await expect(node(page, '읽기')).not.toHaveAttribute('aria-pressed', 'true');
  await edge('산책', '운동').click();
  await expect(page.getByText('함께 입력된 다른 연결이 없어요.')).toBeVisible();
  await expect(page.locator('line.edge-related')).toHaveCount(0);
  await expect(btn(page, '연결 해제')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('line.edge-selected')).toHaveCount(0);
});
// A node can cover the midpoint. Use an exposed part of the stroke, as a user would.
async function hoverStroke(page: Page, link: Locator) {
  await expect(link).toBeVisible();
  const point = await link.evaluate((element) => {
    const path = element as SVGPathElement;
    for (const fraction of [0.5, 0.25, 0.75, 0.35, 0.65, 0.15, 0.85]) {
      const p = path
        .getPointAtLength(path.getTotalLength() * fraction)
        .matrixTransform(path.getScreenCTM()!);
      if (document.elementFromPoint(p.x, p.y) === path) return { x: p.x, y: p.y };
    }
    throw Error('No exposed point on the edge');
  });
  await page.mouse.move(point.x, point.y);
}
test('edge memo preview and original-record editing stay scoped to the selected input', async ({
  page,
}) => {
  const link = page.locator('.link-hit').filter({ hasText: '산책' }).filter({ hasText: '운동' });
  const tip = page.getByRole('tooltip');
  const list = page.getByRole('region', { name: '연결 원본 기록' });
  const dialog = page.getByRole('dialog');
  await hoverStroke(page, link);
  await expect(tip).toContainText('메모 없음');
  await page.mouse.down();
  await page.mouse.up();
  await expect(tip).toHaveCount(0);
  await list.getByRole('button', { name: '기록 수정' }).click();
  await expect(dialog.getByLabel('기록 단어')).toHaveValue('산책, 운동');
  await dialog.getByLabel('메모').fill('아침 공원에서');
  await btn(page, '수정 저장').click();
  await expect(list).toContainText('아침 공원에서');
  await page.keyboard.press('Escape');
  await input(page).fill('산책, 운동, 음악');
  await btn(page, '메모').click();
  await page.getByRole('textbox', { name: '메모' }).fill('저녁 산책길');
  await input(page).press('Enter');
  await expect(input(page)).toHaveValue('');
  await input(page).fill('입력 중');
  await hoverStroke(page, link);
  await expect(tip).toContainText('저녁 산책길');
  await expect(tip).toContainText('아침 공원에서');
  await expect(input(page)).toHaveValue('입력 중');
  await input(page).hover();
  await expect(tip).toHaveCount(0);
  await hoverStroke(page, link);
  await page.mouse.down();
  await page.mouse.up();
  const selector = page.getByLabel('함께 입력된 기록', { exact: true });
  await selector.selectOption({ index: 2 });
  await expect(list).toContainText('아침 공원에서');
  await expect(list).not.toContainText('저녁 산책길');
  await list.getByRole('button', { name: '기록 수정' }).click();
  await dialog.getByLabel('기록 단어').fill('산책, 정원');
  await btn(page, '수정 저장').click();
  await expect(list).toContainText('저녁 산책길');
  await expect(list).not.toContainText('아침 공원에서');
  await expect(input(page)).toHaveValue('입력 중');
  await list.getByRole('button', { name: '기록 수정' }).click();
  await dialog.getByLabel('기록 단어').fill('산책, 음악');
  await btn(page, '수정 저장').click();
  await expect(link).toHaveCount(0);
  await expect(page.locator('.vertex[aria-pressed=true]')).toHaveCount(0);
  await expect(input(page)).toHaveValue('입력 중');
  await page.reload();
  await expect(node(page, '정원')).toBeVisible();
  await expect(node(page, '운동')).toHaveCount(0);
  await hoverStroke(page, page.locator('.link-hit').filter({ hasText: '정원' }));
  await expect(tip).toContainText('아침 공원에서');
});
