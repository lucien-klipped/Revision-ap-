// Task 3: lasso select, move, recolour and delete, each one undo step.
const {test, expect} = require('@playwright/test');
const {QP, start, importPdfs, openPaper, mouseStroke, inkCount} = require('./helpers');

const firstX = page => page.evaluate(() => window.__pp.view.ink[1].map(s => s.p[0]).sort());
const colours = page => page.evaluate(() => window.__pp.view.ink[1].map(s => s.c).sort());

async function setup(page) {
  await start(page); await importPdfs(page, [QP]); await openPaper(page, 'QP-JUN24');
  await mouseStroke(page, 1, [[0.2, 0.30], [0.3, 0.31], [0.4, 0.30]]);
  await mouseStroke(page, 1, [[0.2, 0.36], [0.3, 0.37], [0.4, 0.36]]);
  await mouseStroke(page, 1, [[0.6, 0.70], [0.7, 0.71], [0.8, 0.70]]); // outside the loop
  await page.locator('[data-tool="lasso"]').click();
  // Loop around the first two strokes.
  await mouseStroke(page, 1, [[0.15, 0.25], [0.45, 0.25], [0.45, 0.42], [0.15, 0.42], [0.15, 0.26]]);
  await expect(page.locator('#selbar')).toBeVisible();
  await expect(page.locator('#selcount')).toHaveText('2 items');
}

test('lasso selects strokes mostly inside the loop, and moves them in one undo step', async ({page}) => {
  await setup(page);
  const before = await firstX(page);
  await mouseStroke(page, 1, [[0.3, 0.33], [0.4, 0.33], [0.5, 0.33]]); // drag inside the selection
  const after = await firstX(page);
  expect(await inkCount(page, 1)).toBe(3);
  expect(after.filter(x => Math.abs(x - 0.4) < 0.02).length).toBe(2); // both moved right by 0.2 of the page (0.2 -> 0.4)
  await page.locator('#undo').click();
  expect(await firstX(page)).toEqual(before);
  await page.locator('#redo').click();
  expect(await firstX(page)).toEqual(after);
});

test('recolour and delete a selection, each undone in one step', async ({page}) => {
  await setup(page);
  await page.locator('#selbar [data-c="#d92d20"]').click();
  expect(await colours(page)).toEqual(['#111111', '#d92d20', '#d92d20']);
  await page.locator('#undo').click();
  expect(await colours(page)).toEqual(['#111111', '#111111', '#111111']);
  await expect(page.locator('#selbar')).toBeHidden(); // undo ends the selection

  await mouseStroke(page, 1, [[0.15, 0.25], [0.45, 0.25], [0.45, 0.42], [0.15, 0.42], [0.15, 0.26]]);
  await page.locator('#selbar [data-sel="delete"]').click();
  expect(await inkCount(page, 1)).toBe(1);
  await page.locator('#undo').click();
  expect(await inkCount(page, 1)).toBe(3);
});

test('a lasso loop is never saved as ink, and switching tools ends the selection', async ({page}) => {
  await setup(page);
  expect(await inkCount(page, 1)).toBe(3);
  await page.locator('[data-tool="pen"]').click();
  await expect(page.locator('#selbar')).toBeHidden();
});
