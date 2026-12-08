// Task 2: the main journey, end to end.
const {test, expect} = require('@playwright/test');
const {QP, INS, MS, start, importPdfs, openPaper, mouseStroke, inkCount, zigzag} = require('./helpers');

test('import, write, scratch out, undo, zoom, finish, export, and ink survives a reload', async ({page}) => {
  // Force the download path for export (the share sheet can't be driven in tests).
  await page.addInitScript(() => { Object.defineProperty(navigator, 'canShare', {value: undefined, configurable: true}); });
  await start(page);
  await importPdfs(page, [QP, INS, MS]);
  await expect(page.locator('#count')).toContainText('3 papers');
  await expect(page.locator('.card img')).toHaveCount(3); // thumbnails

  await openPaper(page, 'QP-JUN24');
  await mouseStroke(page, 1, [[0.15, 0.3], [0.3, 0.32], [0.45, 0.3]]);
  await mouseStroke(page, 1, [[0.15, 0.45], [0.3, 0.47], [0.45, 0.45]]);
  expect(await inkCount(page, 1)).toBe(2);

  // Scratch out the first stroke with a quick zigzag over it.
  await mouseStroke(page, 1, zigzag(0.14, 0.46, 0.31, 0.03));
  expect(await inkCount(page, 1)).toBe(1);
  await page.locator('#undo').click();
  expect(await inkCount(page, 1)).toBe(2);

  await page.locator('#zin').click();
  await expect(page.locator('#zlab')).toHaveText('125%');
  await page.locator('#zlab').click();
  await expect(page.locator('#zlab')).toHaveText('100%');

  await page.locator('#finish').click();
  await expect(page.locator('.sheet h2')).toContainText(/no answers|Every question page/);
  await expect(page.locator('.sheet')).toContainText('Go to page'); // the question pages without ink are listed
  await page.locator('.sheet [data-x]').click();

  await page.locator('#exportBtn').click();
  await expect(page.locator('#ep')).toContainText('Ready', {timeout: 30000});
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-go]').click()]);
  const bytes = require('fs').readFileSync(await download.path());
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
  expect(download.suggestedFilename()).toContain('completed.pdf');
  await page.locator('.sheet [data-x]').click();

  // Leave the paper (flushes the save), reload the app, reopen: the ink is still there.
  await page.locator('#back').click();
  await expect(page.locator('#lib')).toBeVisible(); // closing the paper has finished saving
  await page.reload();
  await start(page);
  await openPaper(page, 'QP-JUN24');
  expect(await inkCount(page, 1)).toBe(2);
});

test('an encrypted AQA paper opens and takes ink that stays aligned at every zoom', async ({page}) => {
  await start(page);
  await importPdfs(page, [QP]);
  await openPaper(page, 'QP-JUN24');
  for (const z of [0.6, 1, 2, 4]) {
    await page.evaluate(z => window.__pp.view.setZoom(z), z);
    await page.locator('.page').nth(1).scrollIntoViewIfNeeded();
    await mouseStroke(page, 1, [[0.6, 0.2 + z * 0.1], [0.7, 0.2 + z * 0.1]]);
  }
  // Ink is stored in page fractions, so the same marks land at the same place whatever the zoom.
  const xs = await page.evaluate(() => window.__pp.view.ink[1].map(s => s.p[0]));
  expect(xs.length).toBe(4);
  for (const x of xs) expect(Math.abs(x - 0.6)).toBeLessThan(0.01);
});
