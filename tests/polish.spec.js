// Task 7: page jump, flags, remembered place, eraser options, first-run hint.
const {test, expect} = require('@playwright/test');
const {QP, LONG, start, importPdfs, openPaper, mouseStroke, inkCount} = require('./helpers');

test('go to a page, flag it, and find it again from the page sheet and Finish', async ({page}) => {
  await start(page); await importPdfs(page, [QP]); await openPaper(page, 'QP-JUN24');
  await expect(page.locator('#pageBtn')).toHaveText('1/6');
  await page.locator('#pageBtn').click();
  await page.locator('#gp').fill('4');
  await page.locator('[data-go]').click();
  await expect(page.locator('#pageBtn')).toHaveText('4/6');

  await page.locator('#flagBtn').click();
  await expect(page.locator('#flagBtn')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#pane .page').nth(3)).toHaveClass(/flagged/);
  await page.evaluate(() => window.__pp.view.goTo(0));
  await expect(page.locator('#pageBtn')).toHaveText('1/6');
  await page.locator('#pageBtn').click();
  await page.locator('.sheet [data-p="3"]').click();
  await expect(page.locator('#pageBtn')).toHaveText('4/6');

  await page.locator('#finish').click();
  await expect(page.locator('.sheet')).toContainText('Flagged: page 4');
});

test('a paper reopens at the same zoom and place, and keeps its flags', async ({page}) => {
  await start(page); await importPdfs(page, [LONG]); await openPaper(page, 'Physics-long-40-pages');
  await page.evaluate(() => { window.__pp.view.setZoom(2); });
  await page.locator('#pageBtn').click(); await page.locator('#gp').fill('17'); await page.locator('[data-go]').click();
  await expect(page.locator('#pageBtn')).toHaveText('17/40');
  await page.locator('#flagBtn').click();
  await page.locator('#back').click(); await expect(page.locator('#lib')).toBeVisible();
  await page.reload(); await start(page);
  await openPaper(page, 'Physics-long-40-pages').catch(() => {}); // page 1 isn't on screen any more
  await expect(page.locator('#zlab')).toHaveText('200%');
  await expect(page.locator('#pageBtn')).toHaveText('17/40');
  await expect(page.locator('#flagBtn')).toHaveAttribute('aria-pressed', 'true');
});

test('eraser options: partial erasing splits a stroke in one undo step; a large whole-stroke eraser removes it', async ({page}) => {
  await start(page); await importPdfs(page, [QP]); await openPaper(page, 'QP-JUN24');
  await mouseStroke(page, 1, [[0.1, 0.5], [0.3, 0.5], [0.5, 0.5], [0.7, 0.5], [0.9, 0.5]]);
  expect(await inkCount(page, 1)).toBe(1);
  await page.locator('[data-tool="er"]').click();
  await page.locator('[data-tool="er"]').click(); // again: options
  await page.locator('[data-em="pixel"]').click();
  await page.locator('[data-es="0"]').click();
  await page.locator('.sheet [data-x]').click();
  await mouseStroke(page, 1, [[0.5, 0.48], [0.5, 0.52]]); // cut through the middle
  expect(await inkCount(page, 1)).toBe(2);
  await page.locator('#undo').click();
  expect(await inkCount(page, 1)).toBe(1);

  await page.locator('[data-tool="er"]').click();
  await page.locator('[data-em="stroke"]').click();
  await page.locator('[data-es="2"]').click();
  await page.locator('.sheet [data-x]').click();
  await mouseStroke(page, 1, [[0.5, 0.487], [0.51, 0.488]]); // about 15 px off the stroke: only the large eraser reaches it
  expect(await inkCount(page, 1)).toBe(0);
});

test('the first-run hint shows once', async ({page}) => {
  await start(page, {hint: true}); await importPdfs(page, [QP]); await openPaper(page, 'QP-JUN24');
  await expect(page.locator('.hint')).toContainText('Pencil writes · finger scrolls · scribble to erase');
  await page.locator('.hint').click();
  await expect(page.locator('.hint')).toHaveCount(0);
  await page.locator('#back').click(); await expect(page.locator('#lib')).toBeVisible();
  await openPaper(page, 'QP-JUN24');
  await page.waitForTimeout(300);
  await expect(page.locator('.hint')).toHaveCount(0);
});

test('subjects come from GCSE specification codes in file names', async ({page}) => {
  await start(page); await importPdfs(page, [QP, require('./helpers').GERMAN]);
  await expect(page.locator('.card', {hasText: 'QP-JUN24'}).locator('.cmeta')).toContainText('Physics');
  await expect(page.locator('.card', {hasText: '1GN1'}).locator('.cmeta')).toContainText('German');
});

test('the toolbar fits an iPad in portrait without scrolling sideways', async ({page}) => {
  await page.setViewportSize({width: 834, height: 1194});
  await start(page); await importPdfs(page, [QP]); await openPaper(page, 'QP-JUN24');
  const fits = await page.evaluate(() => { const tb = document.querySelector('#tb'); return tb.scrollWidth <= tb.clientWidth + 1; });
  expect(fits).toBe(true);
  await expect(page.locator('#back')).toBeInViewport();
  await expect(page.locator('#exportBtn')).toBeInViewport();
});
