import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreAt, targetPoint } from '../js/ui/board.js';
import { enrichHit, computeInsights, pearson } from '../js/analysis/insights.js';
import { buildReference } from '../js/analysis/metrics.js';

test('poäng på tavlan', () => {
  assert.equal(scoreAt(0, 0).label, 'Bull');
  assert.equal(scoreAt(0, 12).label, '25');
  assert.equal(scoreAt(0, 103).label, 'T20');
  assert.equal(scoreAt(0, 166).label, 'D20');
  assert.equal(scoreAt(0, 140).label, '20');
  assert.equal(scoreAt(103, 0).label, 'T6');
  assert.equal(scoreAt(0, -103).label, 'T3');
  assert.equal(scoreAt(-103, 0).label, 'T11');
  assert.equal(scoreAt(0, 180).label, 'Miss');
  // Gräns mellan 20 och 1 ligger 9° åt höger.
  const a = (8 * Math.PI) / 180, b = (10 * Math.PI) / 180;
  assert.equal(scoreAt(140 * Math.sin(a), 140 * Math.cos(a)).label, '20');
  assert.equal(scoreAt(140 * Math.sin(b), 140 * Math.cos(b)).label, '1');
});

test('träff relativt målet', () => {
  const h = enrichHit({ x: 0, y: 123 }, 't20');
  assert.equal(h.label, '20');
  assert.ok(Math.abs(h.dy - 20) < 1e-9);
  assert.equal(enrichHit({ miss: true }, 't20').score, 0);
  assert.deepEqual(targetPoint('bull'), { x: 0, y: 0 });
});

test('samband mellan teknik och träffhöjd', () => {
  const throws = [];
  for (let i = 0; i < 12; i++) {
    const angle = 10 + i * 0.5;
    const metrics = { releaseAngle: angle, releaseSpeed: 5 + (i % 3) * 0.01 };
    throws.push({ metrics, hit: enrichHit({ x: 0, y: 103 + (angle - 12) * 30 + (i % 2 ? 3 : -3) }, 't20') });
  }
  const ins = computeInsights(throws);
  assert.ok(ins.items.length >= 1);
  assert.equal(ins.items[0].metric.key, 'releaseAngle');
  assert.ok(ins.items[0].r > 0.9 && ins.items[0].physics);
  assert.ok(Math.abs(pearson([1, 2, 3], [2, 4, 6]).r - 1) < 1e-12);
});

test('referens = bästa hälften när träffar finns', () => {
  const throws = [];
  for (let i = 0; i < 12; i++) throws.push({ metrics: { releaseAngle: i }, hit: enrichHit({ x: 0, y: 103 + i * 5 }, 't20') });
  const ref = buildReference(throws);
  assert.equal(ref.kind, 'best');
  assert.equal(ref.n, 6);
  assert.ok(Math.abs(ref.stats.releaseAngle.mean - 2.5) < 1e-9);
});
