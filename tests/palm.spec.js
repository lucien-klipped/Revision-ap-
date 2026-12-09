// Palm rejection: the app scrolls the paper itself, so a hand resting while writing never moves it.
// Synthetic TouchEvents with contact sizes (Chromium supports constructing them).
const {test, expect} = require('@playwright/test');
const {LONG, start, importPdfs, openPaper, pointerStroke} = require('./helpers');

test.skip(({browserName}) => browserName !== 'chromium', 'synthetic Touch objects with radius are built in Chromium');

/** A touch gesture on the paper: each step is a list of contacts [{id, x, y, r}] (r = contact radius, px). */
async function touch(page, steps, {gap = 16} = {}) {
  await page.evaluate(async ({steps, gap}) => {
    const host = document.querySelector('#pane'), box = host.getBoundingClientRect();
    const mk = c => new Touch({identifier: c.id, target: host, clientX: box.left + c.x, clientY: box.top + c.y, radiusX: c.r || 8, radiusY: c.r || 8, force: 0.5});
    const fire = (type, now, changed) => host.dispatchEvent(new TouchEvent(type, {touches: now.map(mk), targetTouches: now.map(mk), changedTouches: changed.map(mk), bubbles: true, cancelable: true}));
    let prev = [];
    for (const now of steps) {
      const started = now.filter(c => !prev.some(p => p.id === c.id)), ended = prev.filter(p => !now.some(c => c.id === p.id));
      if (ended.length) fire('touchend', now, ended);
      if (started.length) fire('touchstart', now, started);
      if (!started.length && !ended.length && now.length) fire('touchmove', now, now);
      prev = now; await new Promise(r => setTimeout(r, gap));
    }
    if (prev.length) fire('touchend', [], prev);
  }, {steps, gap});
}
const line = (id, x, y0, y1, n = 10, r = 8) => Array.from({length: n + 1}, (_, k) => [{id, x, y: y0 + (y1 - y0) * k / n, r}]);
const scrollTop = page => page.evaluate(() => document.querySelector('#pane').scrollTop);

test.beforeEach(async ({page}) => {
  await start(page); await importPdfs(page, [LONG]); await openPaper(page, 'Physics-long-40-pages');
  await page.evaluate(() => { document.querySelector('#pane').scrollTop = 3000; });
});

test('a fingertip scrolls, and a flick keeps going', async ({page}) => {
  const y0 = await scrollTop(page);
  await touch(page, line(1, 300, 500, 300, 10));
  const y1 = await scrollTop(page);
  expect(y1 - y0).toBeGreaterThan(150);
  await touch(page, line(2, 300, 500, 300, 4), {gap: 8}); // fast
  const right = await scrollTop(page);
  await page.waitForTimeout(400);
  expect(await scrollTop(page)).toBeGreaterThan(right + 20); // momentum
});

test('a resting hand that barely moves does not scroll', async ({page}) => {
  const y0 = await scrollTop(page);
  await touch(page, line(1, 300, 400, 406, 6));
  expect(await scrollTop(page)).toBe(y0);
});

test('palms and knuckles (large contacts) never scroll', async ({page}) => {
  const y0 = await scrollTop(page);
  await touch(page, line(1, 300, 500, 250, 10, 40));
  expect(await scrollTop(page)).toBe(y0);
  // a finger that grows into a palm mid-move stops scrolling
  await touch(page, [...line(2, 300, 500, 450, 4, 8), ...line(2, 300, 450, 250, 6, 45)]);
  const after = await scrollTop(page);
  expect(after - y0).toBeLessThan(80);
});

test('three contacts (a hand) never scroll', async ({page}) => {
  const y0 = await scrollTop(page);
  const steps = Array.from({length: 11}, (_, k) => [{id: 1, x: 200, y: 500 - k * 20}, {id: 2, x: 260, y: 520 - k * 20}, {id: 3, x: 320, y: 540 - k * 20}]);
  await touch(page, steps);
  expect(await scrollTop(page)).toBe(y0);
});

test('no finger scrolling just after the Pencil writes; normal again after a pause', async ({page}) => {
  await pointerStroke(page, 20, [[0.3, 0.3], [0.4, 0.31], [0.5, 0.3]], {type: 'pen'});
  const y0 = await scrollTop(page);
  await touch(page, line(1, 300, 500, 300, 10));
  expect(await scrollTop(page)).toBe(y0);
  await page.waitForTimeout(1300);
  await touch(page, line(2, 300, 500, 300, 10));
  expect(await scrollTop(page) - y0).toBeGreaterThan(150);
});

test('two fingers pinch to zoom', async ({page}) => {
  const steps = Array.from({length: 11}, (_, k) => [{id: 1, x: 300 - k * 10, y: 400}, {id: 2, x: 400 + k * 10, y: 400}]);
  await touch(page, steps);
  await expect(page.locator('#zlab')).not.toHaveText('100%');
  expect(await page.evaluate(() => window.__pp.view.zoom)).toBeGreaterThan(1.5);
});
