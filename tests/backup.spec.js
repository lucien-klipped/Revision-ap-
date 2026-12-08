// Task 6: library backup and restore.
const {test, expect} = require('@playwright/test');
const {execFileSync} = require('child_process');
const {QP, INS, MS, start, importPdfs, openPaper, mouseStroke} = require('./helpers');

test('zip writer and reader round-trip exactly', async ({page}) => {
  await start(page);
  const ok = await page.evaluate(async () => {
    const {makeZip, readZip} = window.__pp;
    const a = new Uint8Array(70000).map((_, i) => (i * 31) % 256), b = new TextEncoder().encode('{"hello":"wörld"}');
    const back = readZip(await makeZip([{name: 'files/a.pdf', data: a}, {name: 'paperpad-backup.json', data: b}]).arrayBuffer());
    const same = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]);
    return [...back.keys()].join(',') === 'files/a.pdf,paperpad-backup.json' && same(back.get('files/a.pdf'), a) && same(back.get('paperpad-backup.json'), b);
  });
  expect(ok).toBe(true);
});

test('export a backup, wipe the library, restore it: papers, sets, ink and text come back once', async ({page}) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, 'canShare', {value: undefined, configurable: true}); });
  await start(page);
  await importPdfs(page, [QP, INS, MS], {dismissSets: false});
  await page.locator('[data-setyes]').click();
  await openPaper(page, 'AQA 84631H JUN24');
  await mouseStroke(page, 1, [[0.2, 0.3], [0.4, 0.32]]);
  await page.evaluate(() => { const v = window.__pp.view; v.ink[1].push({t: 'x', x: 0.5, y: 0.5, text: 'kept', size: 0.02, c: '#111111'}); v.commit({pg: 1, added: [], removed: []}); });
  await page.locator('#back').click();
  await expect(page.locator('#lib')).toBeVisible();

  await page.locator('#libSettings').click();
  await page.locator('[data-bk="export"]').click();
  await expect(page.locator('#bp')).toContainText('Ready: 3 papers');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-go]').click()]);
  const zipPath = await dl.path();
  expect(dl.suggestedFilename()).toMatch(/^PaperPad backup \d{4}-\d{2}-\d{2}\.zip$/);
  // a standard zip: Python's zipfile reads it and every CRC checks out
  const check = execFileSync('python3', ['-c', 'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); print(z.testzip()); print(len(z.namelist()))', zipPath]).toString().trim().split('\n');
  expect(check).toEqual(['None', '4']); // the json + 3 PDFs
  await page.locator('.sheet [data-x]').click();

  // wipe everything
  await page.evaluate(() => new Promise(res => { const r = indexedDB.deleteDatabase('paperpad'); r.onsuccess = r.onerror = r.onblocked = () => res(); }));
  await page.reload(); await start(page);
  await expect(page.locator('#count')).toHaveText('No papers yet');

  await page.setInputFiles('#backupIn', zipPath);
  await expect(page.locator('.toast')).toContainText('3 papers restored');
  await expect(page.locator('.card.set .badge')).toHaveText('3 papers');
  await openPaper(page, 'AQA 84631H JUN24');
  const kinds = await page.evaluate(() => window.__pp.view.ink[1].map(s => s.t).sort());
  expect(kinds).toEqual(['p', 'x']);
  await page.locator('#back').click();
  await expect(page.locator('#lib')).toBeVisible();

  // importing the same backup again adds nothing
  await page.setInputFiles('#backupIn', zipPath);
  await expect(page.locator('.toast').last()).toContainText('0 papers restored · 3 already here');
  await expect(page.locator('#count')).toContainText('3 papers');
});

test('a zip that is not a PaperPad backup is refused', async ({page}) => {
  await start(page);
  const path = require('path').join(require('os').tmpdir(), 'not-paperpad-' + process.pid + '.zip');
  execFileSync('python3', ['-c', 'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1],"w"); z.writestr("hello.txt","hi"); z.close()', path]);
  await page.setInputFiles('#backupIn', path);
  await expect(page.locator('.toast')).toContainText('isn’t a PaperPad backup');
  const deflated = path.replace('.zip', '-deflated.zip');
  execFileSync('python3', ['-c', 'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1],"w",zipfile.ZIP_DEFLATED); z.writestr("paperpad-backup.json","{}"); z.close()', deflated]);
  await page.setInputFiles('#backupIn', deflated);
  await expect(page.locator('.toast').last()).toContainText('isn’t a PaperPad backup');
});
