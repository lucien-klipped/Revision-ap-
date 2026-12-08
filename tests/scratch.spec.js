// Task 2: scribble-to-erase must erase a real scratch-out over ink, and nothing else.
const {test, expect} = require('@playwright/test');
const {start} = require('./helpers');

// Page of 800 x 1131 px; shapes in pixels, converted to page fractions with pressure 0.5.
const W = 800, H = 1131;
const stroke = pts => ({t: 'p', c: '#111', w: 0.0022, p: pts.flatMap(([x, y]) => [x / W, y / H, 0.5])});
const sample = (f, n = 80) => Array.from({length: n + 1}, (_, i) => f(i / n));

// Existing ink: the word under the gesture, around x 200..320, y 300..330.
const word = stroke(sample(t => [200 + 120 * t, 315 + 12 * Math.sin(t * 30)]));

const shapes = {
  zigzag: stroke(sample(t => { const k = t * 6; const f = k % 1, up = Math.floor(k) % 2; return [195 + 130 * (up ? 1 - f : f), 300 + 30 * t]; })),
  straight: stroke(sample(t => [190 + 140 * t, 316])),
  mmm: stroke(sample(t => { const k = t * 3; return [200 + 120 * t, 330 - 26 * Math.abs(Math.sin(Math.PI * k * 2))]; }, 120)),
  www: stroke(sample(t => { const k = t * 3; return [200 + 120 * t, 304 + 26 * Math.abs(Math.sin(Math.PI * k * 2))]; }, 120)),
  eee: stroke(sample(t => { const k = t * 3 * 2 * Math.PI; return [200 + 120 * t + 9 * Math.cos(k + Math.PI), 316 - 9 * Math.sin(k)]; }, 150)),
  circle: stroke(sample(t => [260 + 60 * Math.cos(t * 2 * Math.PI), 316 + 25 * Math.sin(t * 2 * Math.PI)])),
  tick: stroke([...sample(t => [220 + 25 * t, 310 + 20 * t], 20), ...sample(t => [245 + 60 * t, 330 - 50 * t], 30)]),
};

async function targets(page, list, s, dur = 600) {
  return page.evaluate(({list, s, W, H, dur}) => {
    const hits = window.__pp.scratchTargets(list, s, W, H, dur);
    return hits ? hits.length : 0;
  }, {list, s, W, H, dur});
}

test.beforeEach(async ({page}) => { await start(page); });

test('a zigzag over ink erases it', async ({page}) => {
  expect(await targets(page, [word], shapes.zigzag)).toBe(1);
});

for (const name of ['straight', 'mmm', 'www', 'eee', 'circle', 'tick']) {
  test(`writing "${name}" over ink never erases`, async ({page}) => {
    expect(await targets(page, [word], shapes[name])).toBe(0);
  });
}

test('a zigzag over empty space is kept as ink', async ({page}) => {
  expect(await targets(page, [], shapes.zigzag)).toBe(0);
});

test('a slow zigzag (over 2.5 s) is writing, not a scratch-out', async ({page}) => {
  expect(await targets(page, [word], shapes.zigzag, 3000)).toBe(0);
});

test('text boxes and other non-stroke items are never scratch targets', async ({page}) => {
  const box = {t: 'x', x: 0.25, y: 0.27, text: 'Hello', size: 0.02, c: '#111'};
  expect(await targets(page, [box, word], shapes.zigzag)).toBe(1);
});
