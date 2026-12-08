// Task 4: paper sets (question paper + insert + mark scheme).
const {test, expect} = require('@playwright/test');
const {QP, INS, MS, GERMAN, start, importPdfs, openPaper} = require('./helpers');

test('file names give each paper a role and a shared set key', async ({page}) => {
  await start(page);
  const r = await page.evaluate(() => {
    const {setKey, roleOf} = window.__pp;
    const names = ['AQA-84631H-QP-JUN24', 'AQA-84631H-INS-JUN24', 'AQA-84631H-MS-JUN24', '1gn0-1h-que-20240511', '1gn0-1h-rms-20240822',
      'Physics_P1_J24', 'Physics_P1_INS_J24', 'Physics mark scheme', 'German Listening Higher'];
    return names.map(n => [n, setKey(n), roleOf(n)]);
  });
  const key = n => r.find(x => x[0] === n)[1], role = n => r.find(x => x[0] === n)[2];
  expect(key('AQA-84631H-QP-JUN24')).toBe(key('AQA-84631H-INS-JUN24'));
  expect(key('AQA-84631H-QP-JUN24')).toBe(key('AQA-84631H-MS-JUN24'));
  expect(key('1gn0-1h-que-20240511')).toBe(key('1gn0-1h-rms-20240822')); // mark scheme published later: same year
  expect(key('Physics_P1_J24')).toBe(key('Physics_P1_INS_J24'));
  expect(key('Physics mark scheme')).toBeNull(); // no code or session: never auto-grouped
  expect([role('AQA-84631H-QP-JUN24'), role('AQA-84631H-INS-JUN24'), role('AQA-84631H-MS-JUN24'), role('1gn0-1h-rms-20240822')]).toEqual(['qp', 'ins', 'ms', 'ms']);
});

test('import suggests a set; the set is one stacked card that opens the paper with its insert beside it', async ({page}) => {
  await start(page);
  await importPdfs(page, [QP, INS, MS], {dismissSets: false});
  await expect(page.locator('.sheet h2')).toHaveText('Group into a set?');
  await expect(page.locator('.sugg small')).toHaveText('Question paper · Insert · Mark scheme');
  await page.locator('[data-setyes]').click();
  await expect(page.locator('.card')).toHaveCount(1);
  await expect(page.locator('.card.set .badge')).toHaveText('3 papers');
  await expect(page.locator('.card .ctitle')).toHaveText('AQA 84631H JUN24');

  await openPaper(page, 'AQA 84631H JUN24');
  await expect(page.locator('#vtitle')).toHaveText('AQA-84631H-QP-JUN24');
  await page.locator('#split').click();
  await expect(page.locator('#side')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__pp.side && window.__pp.side.paper.title)).toBe('AQA-84631H-INS-JUN24');
  await page.locator('#sidepick').selectOption({label: 'Mark scheme: AQA-84631H-MS-JUN24'});
  await expect.poll(() => page.evaluate(() => window.__pp.side && window.__pp.side.paper.title)).toBe('AQA-84631H-MS-JUN24');
});

test('ungroup a set, then group papers by hand', async ({page}) => {
  await start(page);
  await importPdfs(page, [QP, INS, MS], {dismissSets: false});
  await page.locator('[data-setyes]').click();
  await page.locator('.card.set [data-more]').click();
  await page.locator('[data-a="ungroup"]').click();
  await expect(page.locator('.card')).toHaveCount(3);

  await page.locator('.card', {hasText: 'QP-JUN24'}).locator('[data-more]').click();
  await page.locator('[data-a="group"]').click();
  // the matching insert and mark scheme are pre-ticked
  await expect(page.locator('.checks input:checked')).toHaveCount(2);
  await page.locator('.checks label', {hasText: 'MS-JUN24'}).locator('input').uncheck();
  await page.locator('[data-ok]').click();
  await expect(page.locator('.card')).toHaveCount(2);
  await expect(page.locator('.card.set .badge')).toHaveText('2 papers');
});

test('papers with nothing in common are not suggested as a set', async ({page}) => {
  await start(page);
  await importPdfs(page, [QP, GERMAN], {dismissSets: false});
  await expect(page.locator('.card')).toHaveCount(2);
  await expect(page.locator('[data-setyes]')).toHaveCount(0);
});

test('a library saved by the prototype (database v1) upgrades without losing papers', async ({page}) => {
  await page.goto('/manifest.webmanifest'); // same origin, without the app holding the database open
  await page.evaluate(() => new Promise((res, rej) => {
    const del = indexedDB.deleteDatabase('paperpad');
    del.onsuccess = del.onerror = del.onblocked = () => {
      const r = indexedDB.open('paperpad', 1);
      r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('papers', {keyPath: 'id'}); d.createObjectStore('files'); d.createObjectStore('ink'); };
      r.onsuccess = () => {
        const d = r.result, t = d.transaction('papers', 'readwrite');
        t.objectStore('papers').put({id: 'old1', fileId: 'f1', title: 'Old paper', subject: 'Physics', pages: 3, blank: 0, inked: [], added: 1});
        t.oncomplete = () => { d.close(); res(); }; t.onerror = () => rej(t.error);
      };
      r.onerror = () => rej(r.error);
    };
  }));
  await page.goto('/');
  await expect(page.locator('#count')).toHaveText(/1 paper/);
  await expect(page.locator('.card .ctitle')).toHaveText('Old paper');
  const stores = await page.evaluate(() => new Promise(res => { const r = indexedDB.open('paperpad'); r.onsuccess = () => { res([...r.result.objectStoreNames]); r.result.close(); }; }));
  expect(stores).toContain('sets');
});
