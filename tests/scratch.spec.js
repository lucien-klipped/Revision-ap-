// Scribble to erase: any fast back-and-forth over writing erases what it covers, and nothing else.
const {test, expect} = require('@playwright/test');
const {start} = require('./helpers');

// Page of 800 x 1131 px; shapes in pixels, turned into page fractions with pressure 0.5.
const W = 800, H = 1131;
const stroke = pts => ({t: 'p', c: '#111', w: 0.0022, p: pts.flatMap(([x, y]) => [x / W, y / H, 0.5])});
const sample = (f, n = 80) => Array.from({length: n + 1}, (_, i) => f(i / n));
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
const jitter = (pts, j = 2) => pts.map(([x, y]) => [x + rnd() * j, y + rnd() * j]);

// The word being scratched out: x 200..320, y 300..330.
const word = stroke(sample(t => [200 + 120 * t, 315 + 12 * Math.sin(t * 30)]));
// The same word as three letters.
const letters = [0, 1, 2].map(k => stroke(sample(t => [200 + 40 * k + 36 * t, 315 + 12 * Math.sin(t * 10)], 30)));

/** A zigzag of `n` sweeps between two points a and b (the sweep), progressing from p0 to p1. */
function zig(n, sweep, p0, p1, steps = 12) {
  const pts = [];
  for (let k = 0; k < n; k++) for (let i = 0; i <= steps; i++) {
    const f = i / steps, s = k % 2 ? 1 - f : f, prog = (k + f) / n;
    pts.push([p0[0] + (p1[0] - p0[0]) * prog + sweep[0] * (s - 0.5), p0[1] + (p1[1] - p0[1]) * prog + sweep[1] * (s - 0.5)]);
  }
  return pts;
}
const scribbles = {
  'side to side': stroke(jitter(zig(7, [130, 0], [260, 300], [260, 332]))),
  'up and down along the word': stroke(jitter(zig(12, [0, 40], [196, 315], [324, 315]))),
  'diagonal': stroke(jitter(zig(9, [30, -34], [198, 320], [322, 312]))),
  'loopy': stroke(jitter(sample(t => { const k = t * 7 * 2 * Math.PI; return [200 + 120 * t + 16 * Math.cos(k), 315 + 17 * Math.sin(k)]; }, 220))),
  'messy and uneven': stroke(jitter(zig(8, [118, 0], [258, 298], [262, 333]).map(([x, y], i) => [x + 10 * Math.sin(i / 7), y]), 4)),
};
const notScribbles = {
  'a strike-through': stroke(jitter(sample(t => [190 + 140 * t, 316]))),
  'a double strike-through': stroke(jitter([...sample(t => [190 + 140 * t, 312], 40), ...sample(t => [330 - 140 * t, 320], 40)])),
  'an underline': stroke(jitter(sample(t => [195 + 130 * t, 338]))),
  'a circle round it': stroke(jitter(sample(t => [260 + 72 * Math.cos(t * 2 * Math.PI), 315 + 26 * Math.sin(t * 2 * Math.PI)]))),
  'a tick': stroke(jitter([...sample(t => [230 + 20 * t, 305 + 20 * t], 20), ...sample(t => [250 + 60 * t, 325 - 50 * t], 30)])),
};
// handwriting beside the word (x 350..470, same line)
const beside = {
  mmm: stroke(sample(t => [350 + 120 * t, 330 - 26 * Math.abs(Math.sin(Math.PI * t * 6))], 140)),
  www: stroke(sample(t => [350 + 120 * t, 304 + 26 * Math.abs(Math.sin(Math.PI * t * 6))], 140)),
  eee: stroke(sample(t => { const k = t * 6 * Math.PI; return [350 + 120 * t + 9 * Math.cos(k + Math.PI), 316 - 9 * Math.sin(k)]; }, 160)),
};

async function erased(page, list, s, dur = 700) {
  return page.evaluate(({list, s, W, H, dur}) => {
    const hits = window.__pp.scratchTargets(list, s, W, H, dur);
    return hits ? hits.map(h => list.indexOf(list.find(x => JSON.stringify(x) === JSON.stringify(h)))) : [];
  }, {list, s, W, H, dur});
}

test.beforeEach(async ({page}) => { await start(page); });

for (const [name, s] of Object.entries(scribbles)) {
  test(`scribbling ${name} over a word erases it`, async ({page}) => {
    expect(await erased(page, [word], s)).toEqual([0]);
  });
}

for (const [name, s] of Object.entries(notScribbles)) {
  test(`${name} over a word never erases`, async ({page}) => {
    expect(await erased(page, [word], s)).toEqual([]);
  });
}

for (const [name, s] of Object.entries(beside)) {
  test(`writing "${name}" beside a word or on empty space never erases`, async ({page}) => {
    expect(await erased(page, [word], s)).toEqual([]);
    expect(await erased(page, [], s)).toEqual([]);
  });
}

test('a scribble over empty space stays as ink', async ({page}) => {
  expect(await erased(page, [], scribbles['side to side'])).toEqual([]);
});

test('a slow back-and-forth is writing, not a scribble', async ({page}) => {
  expect(await erased(page, [word], scribbles['side to side'], 3000)).toEqual([]);
});

test('scribbling over two letters of a word erases just those two', async ({page}) => {
  const s = stroke(jitter(zig(9, [0, 40], [196, 315], [278, 315])));
  expect((await erased(page, letters, s)).sort()).toEqual([0, 1]);
});

test('text boxes are never scribble targets', async ({page}) => {
  const box = {t: 'x', x: 0.25, y: 0.27, text: 'Hello', size: 0.02, c: '#111'};
  expect(await erased(page, [box, word], scribbles['side to side'])).toEqual([1]);
});
