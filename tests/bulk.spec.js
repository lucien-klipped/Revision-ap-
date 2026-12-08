// Acceptance: 50 PDFs import in one go and all get thumbnails.
const {test, expect} = require('@playwright/test');
const fs = require('fs'), os = require('os'), path = require('path');
const {FIX, QP, GERMAN, LONG, start} = require('./helpers');

test('50 PDFs import at once, each with a thumbnail', async ({page}) => {
  test.setTimeout(180_000);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-bulk-'));
  const src = [QP, GERMAN, LONG];
  const files = Array.from({length: 50}, (_, i) => { const f = path.join(dir, `Paper ${String(i + 1).padStart(2, '0')}.pdf`); fs.copyFileSync(FIX(src[i % 3]), f); return f; });
  await start(page);
  await page.setInputFiles('#fileIn', files);
  await expect(page.locator('#count')).toHaveText(/^50 papers/, {timeout: 150_000});
  await expect(page.locator('.card')).toHaveCount(50);
  await expect(page.locator('.card .thumb img')).toHaveCount(50);
});
