// Task 5: typed text boxes.
const {test, expect} = require('@playwright/test');
const {QP, start, importPdfs, openPaper, mouseStroke, at, reveal} = require('./helpers');

const texts = page => page.evaluate(() => (window.__pp.view.ink[1] || []).filter(s => s.t === 'x').map(s => ({text: s.text, x: +s.x.toFixed(2), y: +s.y.toFixed(2)})));

async function tap(page, pageIdx, fx, fy) {
  await reveal(page, pageIdx, fx, fy);
  const p = await at(page, pageIdx, fx, fy);
  await page.mouse.click(p.x, p.y);
}

test.beforeEach(async ({page}) => {
  await start(page); await importPdfs(page, [QP]); await openPaper(page, 'QP-JUN24');
  await page.locator('[data-tool="text"]').click();
});

test('tap to add a text box, tap it to edit, clear it to delete; each is one undo step', async ({page}) => {
  await tap(page, 1, 0.3, 0.4);
  await page.locator('#tbox').fill('Answer: 42 N');
  await page.locator('[data-ok]').click();
  expect(await texts(page)).toEqual([{text: 'Answer: 42 N', x: 0.3, y: 0.4}]);

  await tap(page, 1, 0.32, 0.405); // on the box
  await expect(page.locator('#tbox')).toHaveValue('Answer: 42 N');
  await page.locator('#tbox').fill('Answer: 43 N\nshown in working');
  await page.locator('[data-ok]').click();
  expect((await texts(page))[0].text).toBe('Answer: 43 N\nshown in working');
  await page.locator('#undo').click();
  expect((await texts(page))[0].text).toBe('Answer: 42 N');

  await tap(page, 1, 0.32, 0.405);
  await page.locator('[data-del]').click();
  expect(await texts(page)).toEqual([]);
  await page.locator('#undo').click();
  expect(await texts(page)).toHaveLength(1);
});

test('drag a text box to move it; cancel adds nothing', async ({page}) => {
  await tap(page, 1, 0.2, 0.3);
  await page.locator('#tbox').fill('Label');
  await page.locator('[data-ok]').click();
  await mouseStroke(page, 1, [[0.21, 0.305], [0.3, 0.4], [0.41, 0.505]]);
  expect(await texts(page)).toEqual([{text: 'Label', x: 0.4, y: 0.5}]);
  await expect(page.locator('#selbar')).toBeHidden();

  await tap(page, 1, 0.7, 0.8);
  await page.locator('[data-x]').click();
  expect(await texts(page)).toHaveLength(1);
});

test('text is drawn on the page, saved, and picked up by the lasso', async ({page}) => {
  await tap(page, 1, 0.2, 0.3);
  await page.locator('#tbox').fill('WWWWWW');
  await page.locator('[data-ok]').click();
  // dark pixels where the text sits on the ink canvas
  const dark = await page.evaluate(() => {
    const c = document.querySelectorAll('#pane .page')[1].querySelector('canvas.ink'), ctx = c.getContext('2d');
    const d = ctx.getImageData(Math.round(c.width * 0.2), Math.round(c.height * 0.3), Math.round(c.width * 0.1), Math.round(c.height * 0.02)).data;
    let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 128) n++; return n;
  });
  expect(dark).toBeGreaterThan(50);

  await page.locator('[data-tool="lasso"]').click();
  await mouseStroke(page, 1, [[0.15, 0.27], [0.5, 0.27], [0.5, 0.36], [0.15, 0.36], [0.15, 0.28]]);
  await expect(page.locator('#selcount')).toHaveText('1 item');

  await page.locator('#back').click();
  await expect(page.locator('#lib')).toBeVisible(); // closing the paper has finished saving
  await page.reload(); await start(page); await openPaper(page, 'QP-JUN24');
  expect(await texts(page)).toEqual([{text: 'WWWWWW', x: 0.2, y: 0.3}]);
});
