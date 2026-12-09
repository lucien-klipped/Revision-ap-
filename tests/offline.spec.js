// The installed app keeps working offline and behind a web filter that answers with block pages.
const {test, expect} = require('@playwright/test');
const {QP, start, importPdfs, openPaper} = require('./helpers');

test.skip(({browserName}) => browserName !== 'chromium', 'service worker interception is tested in Chromium');

async function installed(page) {
  await start(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), {timeout: 15000}).toBe(true);
  // the cache holds the real page and the libraries
  await expect.poll(() => page.evaluate(async () => {
    const ks = await caches.keys(); if (!ks.length) return 0;
    const c = await caches.open(ks[0]); return (await c.keys()).length;
  }), {timeout: 20000}).toBeGreaterThanOrEqual(8);
}

test('a web filter answering with block pages never replaces the saved app', async ({page, context}) => {
  await installed(page);
  await importPdfs(page, [QP]);
  // the school filter: every request gets a block page (200, text/html), the CDN is refused
  await context.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith('http://localhost:8765/')) return route.fulfill({status: 200, contentType: 'text/html', body: '<html><title>Blocked</title>Access to this site is blocked by the web filter</html>'});
    return route.abort();
  });
  for (let i = 0; i < 2; i++) { // twice: the background refresh after the first load must not have saved the block page
    await page.reload();
    await expect(page).toHaveTitle('PaperPad');
    await expect(page.locator('#count')).toHaveText(/1 paper/);
  }
  await openPaper(page, 'QP-JUN24'); // PDF.js from the cache
  const cachedPage = await page.evaluate(async () => { const c = await caches.open((await caches.keys())[0]); const r = await c.match(new URL('./', location).href); return r && (await r.text()).includes('<title>PaperPad</title>'); });
  expect(cachedPage).toBe(true);
});

test('fully offline after the first visit', async ({page, context}) => {
  await installed(page);
  await importPdfs(page, [QP]);
  await context.setOffline(true);
  await page.reload();
  await expect(page).toHaveTitle('PaperPad');
  await openPaper(page, 'QP-JUN24');
});
