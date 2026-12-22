'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const Presets = require('../js/presets.js');
const Packer = require('../js/packer.js');
const Svg = require('../js/svg.js');

test('calculateSingle packs standard manga in default 30x20x20 box with weight and courier tier', () => {
  const B = Presets.BOOK_PRESETS.std;
  const res = Packer.calculateSingle(B, [30, 20, 20], 0, 'mix');
  assert.equal(res.error, undefined);
  assert.ok(res.best.n > 30, `Expected >30 books, got ${res.best.n}`);
  assert.equal(res.courier.size, 80);
  assert.equal(res.weightInfo.grams, res.best.n * B.weightG);
  assert.ok(res.weightInfo.kg > 5);
  assert.ok(res.weightInfo.courierWarnings.some((w) => w.includes('ヤマト宅急便')));
});

test('multi-tier standing: tall box stacks bunko books 2 tiers upright', () => {
  const bunko = Presets.BOOK_PRESETS.bunko; // H=14.8, W=10.5, T=1.5
  const res = Packer.calculateSingle(bunko, [30, 20, 34], 0, 'stand');
  assert.equal(res.error, undefined);
  assert.ok(res.best.standLay >= 2, `Expected >=2 standing tiers, got ${res.best.standLay}`);
  // Single tier holds ~35 books; 2 tiers should hold >60
  assert.ok(res.best.n >= 60, `Expected >=60 books in 2 tiers, got ${res.best.n}`);
});

test('getPlacementTitle does not claim 平積み when only standing s+u are mixed', () => {
  const fake = {
    s: 10,
    u: 6,
    f: 0,
    top: 0,
    standLay: 1,
    rects: []
  };
  const title = Packer.getPlacementTitle(fake);
  assert.equal(title, '縦置き（上辺が上＋背表紙が上）');
  assert.ok(!title.includes('平積み'));
});

test('reduceOneSingle marks reducedLayer on multi-layer flat stack and recalculates clearance', () => {
  const B = { H: 15, W: 10, T: 2, weightG: 150 };
  // Box fits exactly 1 flat stack of 5 books (height 10.2 -> clearance 0.2 < 0.5)
  const E3 = [15.2, 10.2, 10.2];
  const loose = Packer.searchSingle(B, E3, 'flat', 0);
  assert.equal(loose.n, 5);
  assert.ok(loose.cl.h < 0.5);

  const reduced = Packer.reduceOneSingle(loose, E3, B);
  assert.equal(reduced.n, 4);
  assert.equal(reduced.reduced, true);
  assert.equal(reduced.rects[0].l, 4);
  assert.equal(reduced.rects[0].empty, undefined);
  assert.equal(reduced.rects[0].reducedLayer, true);
  // Height clearance should now be 10.2 - 8 = 2.2cm!
  assert.ok(Math.abs(reduced.cl.h - 2.2) < 1e-6, `Expected cl.h=2.2, got ${reduced.cl.h}`);
});

test('Tab B mixFill supports overhead flat stacking above standing books (parity with Tab A)', () => {
  const std = Presets.BOOK_PRESETS.std; // H=17.6, W=11.3, T=1.4
  const X = [30, 20, 26]; // 26 - 17.6 = 8.4cm above standing books -> room for flat layers!
  const resA = Packer.calculateSingle(std, X, 0, 'mix');
  assert.ok(resA.best.top > 0, 'Expected Page A to place flat books on top');

  const types = [{ H: std.H, W: std.W, T: std.T, weightG: std.weightG, c: 200, ch: 'A' }];
  const resB = Packer.planMultiBox([{ X, q: 1 }], types, 0, 'mix');
  assert.equal(resB.plan.length, 1);
  assert.ok(
    resB.plan[0].r.topRects.length > 0,
    'Expected Page B to also place flat books on top of standing books'
  );
  assert.ok(
    resB.plan[0].r.n >= resA.best.n - 5,
    `Expected Tab B count (${resB.plan[0].r.n}) to be close to Tab A (${resA.best.n})`
  );
});

test('Tab B planMultiBox prioritizes large books so they are not stranded in small boxes', () => {
  const a4 = { H: 29.7, W: 21.0, T: 1.0, weightG: 400, c: 10, ch: 'A' };
  const bunko = { H: 14.8, W: 10.5, T: 1.5, weightG: 150, c: 25, ch: 'B' };
  // Large box fits A4 (32x24x20), small box fits only bunko (20x18x18)
  const boxDefs = [
    { X: [32, 24, 20], q: 1 },
    { X: [20, 18, 18], q: 1 }
  ];
  const res = Packer.planMultiBox(boxDefs, [a4, bunko], 0, 'mix');
  assert.equal(res.left.length, 0, 'All A4 and bunko books should fit across the 2 boxes');
  assert.equal(res.done, 35);
});

test('Tab B combinedExtra estimates mixed leftover boxes', () => {
  const std = { ...Presets.BOOK_PRESETS.std, c: 60, ch: 'A' };
  const b6 = { ...Presets.BOOK_PRESETS.b6, c: 60, ch: 'B' };
  const res = Packer.planMultiBox([{ X: [30, 20, 20], q: 1 }], [std, b6], 0, 'mix');
  assert.ok(res.left.length >= 1);
  if (res.left.length > 1) {
    assert.ok(res.combinedExtra && res.combinedExtra.count >= 1);
  }
});

test('Performance guard: large box with thin books finishes well under 500ms', () => {
  const thin = { H: 21, W: 14.8, T: 0.5, weightG: 80 };
  const t0 = Date.now();
  const res = Packer.calculateSingle(thin, [150, 100, 60], 0, 'mix');
  const elapsed = Date.now() - t0;
  assert.equal(res.error, undefined);
  assert.ok(res.best.n > 500);
  assert.ok(elapsed < 500, `Took too long: ${elapsed}ms`);
});

test('evaluateWeight reports correct severity tiers', () => {
  const c100 = Packer.estimateCourierTier([38, 27, 29]);
  assert.equal(Packer.evaluateWeight(8000, c100).key, 'ok');
  assert.equal(Packer.evaluateWeight(16000, c100).key, 'caution');
  assert.equal(Packer.evaluateWeight(21000, c100).key, 'warn');
  assert.equal(Packer.evaluateWeight(27000, c100).key, 'ng');
});

test('SVG renderer outputs accessible SVG with title and handles reducedLayer & topRects', () => {
  const std = Presets.BOOK_PRESETS.std;
  const res = Packer.calculateSingle(std, [30, 20, 26], 0, 'mix');
  const top = Svg.renderTopSvg(res.best.rects, res.best.topRects, res.E3);
  const front = Svg.renderSideSvg(res.best.rects, res.best.topRects, res.E3, 'x', { book: std });
  assert.ok(top.includes('role="img"'));
  assert.ok(top.includes('<title>'));
  assert.ok(top.includes('幅 30cm'));
  assert.ok(front.includes('高さ 26cm'));
});
