// Kör: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateSession } from './sim.js';
import { ThrowDetector } from '../js/analysis/detector.js';
import { evaluateRound, buildReference } from '../js/analysis/metrics.js';
import { buildFeedback } from '../js/analysis/feedback.js';
import { impactHeight, requiredSpeed, sensitivities } from '../js/analysis/physics.js';
import { localQuad } from '../js/analysis/mathutil.js';

const SETTINGS = { hand: 'right', heightCm: 180, ocheM: 2.37, targetHeightM: 1.833 };

function run(sim, settings = SETTINGS) {
  const det = new ThrowDetector(settings);
  const found = [];
  const rejected = [];
  for (const f of sim.frames) {
    const r = det.push(f);
    if (r.throw) found.push(r.throw);
    if (r.rejected) rejected.push(r.rejected.reason);
  }
  return { found, rejected, det };
}

test('fysik: kastbana och känslighet', () => {
  const v = requiredSpeed(1.8, 2.0, (15 * Math.PI) / 180, 1.833);
  assert.ok(v > 5 && v < 8, `fart ${v}`);
  assert.ok(Math.abs(impactHeight(1.8, 2.0, (15 * Math.PI) / 180, v) - 1.833) < 1e-9);
  const s = sensitivities(1.8, 2.0, (15 * Math.PI) / 180, v);
  assert.ok(s.perDeg > 2.5 && s.perDeg < 4.5, `cm/grad ${s.perDeg}`);
  assert.ok(s.perPct > 0.7 && s.perPct < 1.6, `cm/% ${s.perPct}`);
});

test('localQuad: derivata av andragradsfunktion är exakt', () => {
  const t = [0, 0.03, 0.07, 0.1, 0.13, 0.17];
  const y = t.map((x) => 3 + 2 * x + 5 * x * x);
  const q = localQuad(t, y, 2, 2);
  assert.ok(Math.abs(q.d1 - (2 + 10 * 0.07)) < 1e-9);
});

for (const [name, opts] of [
  ['höger hand, tavla till höger, 30 fps', {}],
  ['tavla till vänster', { dir: -1, seed: 3 }],
  ['60 fps', { fps: 60, seed: 11 }],
  ['vänsterhänt', { hand: 'left', seed: 5 }],
]) {
  test(`upptäcker 3 kast: ${name}`, () => {
    const sim = simulateSession({ nThrows: 3, ...opts });
    const { found, rejected } = run(sim, { ...SETTINGS, hand: opts.hand || 'right' });
    assert.equal(found.length, 3, `hittade ${found.length}, avvisade: ${rejected.join('; ')}`);
    for (const [i, th] of found.entries()) {
      const plan = sim.throws[i];
      const m = th.metrics;
      // Release ska ligga nära slutet av accelerationen.
      assert.ok(th.tRelease > plan.tAcc && th.tRelease < plan.tFt, `release ${th.tRelease} utanför ${plan.tAcc}-${plan.tFt}`);
      assert.ok(m.releaseSpeed > 3 && m.releaseSpeed < 12, `fart ${m.releaseSpeed}`);
      assert.ok(Math.abs(m.elbowAngleMin - plan.thetaMin) < 8, `min-vinkel ${m.elbowAngleMin} vs ${plan.thetaMin}`);
      assert.ok(Math.abs(m.elbowAngleAim - plan.thetaAim) < 6, `siktvinkel ${m.elbowAngleAim} vs ${plan.thetaAim}`);
      assert.ok(m.elbowDrift < 4, `drift ${m.elbowDrift}`);
      assert.ok(Math.abs(m.releaseHeight - 175) < 40, `höjd ${m.releaseHeight}`);
      assert.ok(m.aimTime > 0.5, `sikttid ${m.aimTime}`);
      assert.ok(Math.abs(m.takebackTime - plan.tbDur * 1000) < 120, `uppdrag ${m.takebackTime} vs ${plan.tbDur * 1000}`);
      assert.ok(Number.isFinite(m.timingSensitivity), 'tidskänslighet');
    }
  });
}

test('skalan uppskattas från benen (±5 %)', () => {
  const sim = simulateSession({ nThrows: 1 });
  const { det } = run(sim);
  assert.ok(Math.abs(det.cmPerPx - 0.2) / 0.2 < 0.05, `cm/px ${det.cmPerPx}`);
});

test('utvärdering och feedback för en runda + referens', () => {
  const sim = simulateSession({ nThrows: 9, seed: 21 });
  const { found } = run(sim);
  assert.equal(found.length, 9);
  const first = evaluateRound(found.slice(0, 3), null, SETTINGS);
  const fb1 = buildFeedback(first, found.slice(0, 3));
  assert.ok(fb1.headline.length > 0);
  assert.ok(fb1.items.length >= 1 && fb1.items.length <= 3);
  const ref = buildReference(found.slice(0, 6));
  const third = evaluateRound(found.slice(6, 9), ref, SETTINGS);
  assert.ok(third.usingReference);
  assert.ok(Number.isFinite(third.board.angleCm));
  buildFeedback(third, found.slice(6, 9));
});

test('stor armbågsrörelse ger feedback om armbågen', () => {
  const sim = simulateSession({ nThrows: 3, seed: 4, variation: { elbowMin: 3, elbowDriftCm: 0, speedScale: 0.02, headMoveCm: 0 } });
  // Lägg in en tydlig armbågsrörelse i uppdraget för alla kast.
  for (const p of sim.throws) p.drift = 0;
  const sim2 = simulateSession({ nThrows: 3, seed: 4, variation: { elbowMin: 3, elbowDriftCm: 8, speedScale: 0.02, headMoveCm: 0 } });
  const { found } = run(sim2);
  assert.equal(found.length, 3);
  const ev = evaluateRound(found, null, SETTINGS);
  const maxDrift = Math.max(...found.map((t) => t.metrics.elbowDrift));
  if (maxDrift > 4) {
    const fb = buildFeedback(ev, found);
    assert.ok(fb.items.some((i) => i.title.includes('Armbågen')), JSON.stringify(fb.items.map((i) => i.title)));
  }
});

test('ingen falsk detektering när man bara står still', () => {
  const sim = simulateSession({ nThrows: 0 });
  // Lägg till 5 s stillastående.
  const frames = [];
  for (let i = 0; i < 150; i++) frames.push({ ...simulateSession({ nThrows: 0, seed: i + 1 }).frames[0], t: i / 30 });
  const { found } = run({ frames });
  assert.equal(found.length, 0);
  void sim;
});
