// Task 1: Pencil and palm behaviour, checked with synthetic pointer events (real Pencil needs a device).
const {test, expect} = require('@playwright/test');
const {QP, LONG, start, importPdfs, openPaper, pointerStroke, inkCount} = require('./helpers');

test.beforeEach(async ({page}) => { await start(page); await importPdfs(page, [QP]); await openPaper(page, 'QP-JUN24'); });

test('Pencil draws; finger never draws while finger drawing is off', async ({page}) => {
  await pointerStroke(page, 0, [[0.2, 0.3], [0.3, 0.32], [0.4, 0.3]], {type: 'pen'});
  expect(await inkCount(page, 0)).toBe(1);
  await pointerStroke(page, 0, [[0.2, 0.5], [0.3, 0.52], [0.4, 0.5]], {type: 'touch', width: 12, height: 12});
  expect(await inkCount(page, 0)).toBe(1);
});

test('a stroke that runs onto the next page stays on the first page', async ({page}) => {
  // Start near the bottom of page 1 and drag down past its edge onto page 2.
  await pointerStroke(page, 0, [[0.5, 0.9], [0.5, 0.97], [0.5, 1.03], [0.5, 1.08]], {type: 'pen'});
  expect(await inkCount(page, 0)).toBe(1);
  expect(await inkCount(page, 1)).toBe(0);
  const ys = await page.evaluate(() => { const p = window.__pp.view.ink[0][0].p; return p.filter((_, i) => i % 3 === 1); });
  expect(Math.max(...ys)).toBeLessThanOrEqual(1.02); // clamped to just past the edge, not lost
});

test('with finger drawing on: palms, a second finger, resting fingers and touches right after the Pencil make no ink', async ({page}) => {
  await page.evaluate(() => { window.__pp.S.finger = true; });
  await pointerStroke(page, 0, [[0.2, 0.3], [0.3, 0.32], [0.4, 0.3]], {type: 'touch', width: 12, height: 12, id: 11});
  expect(await inkCount(page, 0)).toBe(1); // a normal finger stroke draws

  await pointerStroke(page, 0, [[0.2, 0.4], [0.3, 0.42], [0.4, 0.4]], {type: 'touch', width: 90, height: 70, id: 12});
  expect(await inkCount(page, 0)).toBe(1); // palm-sized contact
  await pointerStroke(page, 0, [[0.2, 0.45], [0.3, 0.47], [0.4, 0.45]], {type: 'touch', width: 12, height: 12, id: 13, primary: false});
  expect(await inkCount(page, 0)).toBe(1); // second finger
  await pointerStroke(page, 0, [[0.2, 0.5], [0.3, 0.52], [0.4, 0.5]], {type: 'touch', width: 12, height: 12, id: 14, holdMs: 600});
  expect(await inkCount(page, 0)).toBe(1); // resting before moving (long press)

  await pointerStroke(page, 0, [[0.2, 0.6], [0.3, 0.62]], {type: 'pen', id: 15});
  expect(await inkCount(page, 0)).toBe(2);
  await pointerStroke(page, 0, [[0.2, 0.7], [0.3, 0.72], [0.4, 0.7]], {type: 'touch', width: 12, height: 12, id: 16});
  expect(await inkCount(page, 0)).toBe(2); // hand touching right after the Pencil
});

test('a finger tap with finger drawing on makes no dot', async ({page}) => {
  await page.evaluate(() => { window.__pp.S.finger = true; });
  await pointerStroke(page, 0, [[0.5, 0.5]], {type: 'touch', width: 10, height: 10, id: 21});
  expect(await inkCount(page, 0)).toBe(0);
});

test('pointercancel from iOS keeps the stroke', async ({page}) => {
  const box = await page.locator('.page').first().locator('canvas.ink').boundingBox();
  await page.evaluate(({box}) => {
    const c = document.querySelector('.page canvas.ink');
    const ev = (k, x, y) => new PointerEvent(k, {bubbles: true, cancelable: true, pointerId: 31, pointerType: 'pen', clientX: box.x + x, clientY: box.y + y, pressure: 0.5, buttons: 1});
    c.dispatchEvent(ev('pointerdown', 50, 80)); c.dispatchEvent(ev('pointermove', 90, 85)); c.dispatchEvent(ev('pointermove', 130, 90));
    c.dispatchEvent(ev('pointercancel', 130, 90));
  }, {box});
  expect(await inkCount(page, 0)).toBe(1);
});

test('pages block long-press callouts and text selection', async ({page}) => {
  const css = await page.evaluate(() => { const s = getComputedStyle(document.querySelector('.page')); return {sel: s.userSelect || s.webkitUserSelect, callout: s.webkitTouchCallout}; });
  expect(css.sel).toBe('none');
  const blocked = await page.evaluate(() => { const e = new Event('contextmenu', {bubbles: true, cancelable: true}); document.querySelector('.page canvas.ink').dispatchEvent(e); return e.defaultPrevented; });
  expect(blocked).toBe(true);
});

test('40-page paper at 300% zoom stays inside the canvas memory budget while scrolling', async ({page}) => {
  await page.locator('#back').click();
  await importPdfs(page, [LONG]);
  await openPaper(page, 'Physics-long-40-pages');
  await page.evaluate(() => window.__pp.view.setZoom(3));
  const budget = await page.evaluate(() => window.__pp.budget);
  let peak = 0;
  for (let k = 0; k < 14; k++) {
    await page.evaluate(k => { const h = document.querySelector('#pane'); h.scrollTop = h.scrollHeight * k / 14; }, k);
    await page.waitForTimeout(350);
    peak = Math.max(peak, await page.evaluate(() => window.__pp.view.pixels()));
  }
  expect(peak).toBeGreaterThan(0);
  expect(peak).toBeLessThanOrEqual(budget + 8e6); // one page may be painted before the oldest is released
  // the page on screen is painted (released pages come back)
  await page.evaluate(() => { const h = document.querySelector('#pane'); h.scrollTop = 0; });
  await expect.poll(() => page.evaluate(() => window.__pp.view.pages[0].sc > 0)).toBe(true);
});

test('a stroke that ends over a toast or the toolbar still finishes, and the next stroke works', async ({page}) => {
  await page.evaluate(() => { const t = document.createElement('div'); t.className = 'toast'; t.textContent = 'covering'; t.style.cssText = 'pointer-events:auto;bottom:0;top:0;left:0;right:0;transform:none;max-width:none'; t.id = 'cover'; document.body.appendChild(t); });
  await pointerStroke(page, 1, [[0.3, 0.3], [0.4, 0.31], [0.5, 0.3]], {type: 'pen', id: 41}); // moves/up land on the cover
  await page.evaluate(() => document.querySelector('#cover').remove());
  expect(await page.evaluate(() => !!window.__pp.view.cur)).toBe(false);
  await pointerStroke(page, 1, [[0.3, 0.5], [0.4, 0.51], [0.5, 0.5]], {type: 'pen', id: 42});
  expect(await inkCount(page, 1)).toBeGreaterThanOrEqual(1);
});

test('with the Pencil: an up-and-down scribble over a word erases it, and undo brings it back', async ({page}) => {
  await pointerStroke(page, 1, Array.from({length: 25}, (_, i) => [0.25 + 0.2 * i / 24, 0.4 + 0.012 * Math.sin(i)]), {type: 'pen', id: 61});
  expect(await inkCount(page, 1)).toBe(1);
  const scribble = [];
  for (let k = 0; k <= 10; k++) { scribble.push([0.245 + 0.21 * k / 10, k % 2 ? 0.385 : 0.415]); }
  await pointerStroke(page, 1, scribble.flatMap((p, i) => i ? [[(p[0] + scribble[i - 1][0]) / 2, (p[1] + scribble[i - 1][1]) / 2], p] : [p]), {type: 'pen', id: 62});
  expect(await inkCount(page, 1)).toBe(0);
  await page.locator('#undo').click();
  expect(await inkCount(page, 1)).toBe(1);
});
