const path = require('path');
const {expect} = require('@playwright/test');

const FIX = name => path.join(__dirname, 'fixtures', name);
const QP = 'AQA-84631H-QP-JUN24.pdf', INS = 'AQA-84631H-INS-JUN24.pdf', MS = 'AQA-84631H-MS-JUN24.pdf';
const GERMAN = 'Edexcel-German-1GN1-2H-que-20260520.pdf', LONG = 'Physics-long-40-pages.pdf';

async function start(page, {hint = false} = {}) {
  await page.goto('/');
  await expect(page.locator('#count')).not.toHaveText('Loading your papers…');
  // the first-run hint is tested on its own; elsewhere mark it as seen so it never covers the page
  await page.evaluate(hint => { if (hint) localStorage.removeItem('pp-hint'); else localStorage.setItem('pp-hint', '1'); }, hint);
}

/** Imports PDFs through the real file input and waits for every card. */
async function importPdfs(page, names, {dismissSets = true} = {}) {
  const before = await page.locator('.card').count();
  await page.setInputFiles('#fileIn', names.map(FIX));
  await expect(page.locator('#ip')).toHaveCount(0, {timeout: 30000}); // the import progress sheet has closed
  await expect.poll(async () => page.locator('.card').count(), {timeout: 20000}).not.toBe(before);
  await page.waitForTimeout(300); // Task 4 may now offer to group the papers into a set
  if (dismissSets && await page.locator('[data-setno]').count()) await page.locator('[data-setno]').click();
  if (dismissSets) await expect(page.locator('.scrim')).toHaveCount(0);
}

async function openPaper(page, title) {
  await page.locator('.card', {hasText: title}).locator('[data-open]').click();
  await expect(page.locator('#viewer')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__pp.view && window.__pp.view.pages[0].sc > 0)).toBe(true);
}

/** Scrolls the paper so a point on a page (in page fractions) is in the middle of the screen. */
async function reveal(page, pageIdx, fx, fy) {
  await page.evaluate(({pageIdx, fx, fy}) => {
    const host = document.querySelector('#pane'), el = document.querySelectorAll('#pane .page')[pageIdx];
    const r = el.getBoundingClientRect(), h = host.getBoundingClientRect();
    host.scrollTop += r.top + r.height * fy - (h.top + h.height / 2);
    host.scrollLeft += r.left + r.width * fx - (h.left + h.width / 2);
  }, {pageIdx, fx, fy});
  await page.waitForTimeout(60);
}

/** Point on a page's ink canvas, from fractions of its width and height. */
async function at(page, pageIdx, fx, fy) {
  const box = await page.locator('#pane .page').nth(pageIdx).locator('canvas.ink').boundingBox();
  return {x: box.x + box.width * fx, y: box.y + box.height * fy, box};
}

async function mouseStroke(page, pageIdx, pts) {
  await reveal(page, pageIdx, pts[0][0], pts[0][1]);
  const p0 = await at(page, pageIdx, pts[0][0], pts[0][1]);
  await page.mouse.move(p0.x, p0.y); await page.mouse.down();
  for (const [fx, fy] of pts.slice(1)) {
    const p = await at(page, pageIdx, fx, fy);
    await page.mouse.move(p.x, p.y, {steps: 4});
  }
  await page.mouse.up();
}

/** Synthetic pointer stroke (pen or touch) dispatched like a browser would: down on the canvas,
 *  moves and up on whatever is under the pointer. Lets us test Pencil and palm logic off-device. */
async function pointerStroke(page, pageIdx, pts, {type = 'pen', width = 1, height = 1, id = 7, holdMs = 0, primary = true} = {}) {
  await reveal(page, pageIdx, pts[0][0], pts[0][1]);
  const abs = [];
  for (const [fx, fy] of pts) abs.push(await at(page, pageIdx, fx, fy));
  await page.evaluate(async ({abs, pageIdx, type, width, height, id, holdMs, primary}) => {
    const canvas = document.querySelectorAll('.page')[pageIdx].querySelector('canvas.ink');
    const ev = (kind, p) => new PointerEvent(kind, {bubbles: true, cancelable: true, composed: true, pointerId: id, pointerType: type,
      isPrimary: primary, clientX: p.x, clientY: p.y, pressure: kind === 'pointerup' ? 0 : 0.6, width, height, buttons: kind === 'pointerup' ? 0 : 1});
    canvas.dispatchEvent(ev('pointerdown', abs[0]));
    if (holdMs) await new Promise(r => setTimeout(r, holdMs));
    for (const p of abs.slice(1)) { (document.elementFromPoint(p.x, p.y) || canvas).dispatchEvent(ev('pointermove', p)); await new Promise(r => setTimeout(r, 8)); }
    const last = abs[abs.length - 1];
    (document.elementFromPoint(last.x, last.y) || canvas).dispatchEvent(ev('pointerup', last));
  }, {abs: abs.map(({x, y}) => ({x, y})), pageIdx, type, width, height, id, holdMs, primary});
}

/** Clicks a control, opening the "more" menu or the colour popover first if it lives there. */
async function act(page, sel) {
  const el = page.locator(sel);
  if (!(await el.isVisible())) {
    if (await page.locator('#morePop').locator(sel).count()) await page.locator('#moreBtn').click();
    else if (await page.locator('#inkPop').locator(sel).count()) await page.locator('#inkBtn').click();
  }
  await el.click();
}

const inkCount = (page, i) => page.evaluate(i => (window.__pp.view.ink[i] || []).length, i);

/** A horizontal zigzag (scratch-out) across a box, in page fractions. */
function zigzag(x0, x1, y, h, n = 7) {
  const pts = [];
  for (let k = 0; k <= n; k++) pts.push([k % 2 ? x1 : x0, y - h / 2 + (h * k) / n]);
  return pts;
}

module.exports = {act, reveal, FIX, QP, INS, MS, GERMAN, LONG, start, importPdfs, openPaper, at, mouseStroke, pointerStroke, inkCount, zigzag};
