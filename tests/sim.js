// Syntetisk dartspelare sedd från sidan – används för att testa analysen utan kamera.
// Ger MediaPipe-liknande landmärken (pixlar) för en serie kast.

import { LM } from '../js/analysis/landmarks.js';

export function makeRng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function gauss(rng) {
  const u = Math.max(1e-9, rng()), v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)));

/**
 * opts: heightCm, cmPerPx, fps, nThrows, dir (+1 tavla till höger), noisePx, seed,
 *       variation: {elbowMin, elbowDriftCm, speedScale, headMoveCm} – spridning mellan kast
 */
export function simulateSession(opts = {}) {
  const o = {
    heightCm: 180, cmPerPx: 0.2, fps: 30, nThrows: 3, dir: 1, noisePx: 1.0, seed: 7,
    W: 720, H: 1280, hand: 'right',
    variation: { elbowMin: 3, elbowDriftCm: 0.5, speedScale: 0.03, headMoveCm: 0.3 },
    ...opts,
  };
  const rng = makeRng(o.seed);
  const H = o.heightCm;
  const px = (cm) => cm / o.cmPerPx;
  const floorY = 1200;
  const ankleY = floorY - px(0.039 * H);
  const hipH = ankleY - px((0.245 + 0.246) * H);
  const shH = hipH - px(0.288 * H);
  const baseX = 300;
  const upper = px(0.186 * H), fore = px(0.146 * H);

  // Kastplan per kast.
  const throws = [];
  let t = 1.0;
  for (let i = 0; i < o.nThrows; i++) {
    const v = o.variation;
    const plan = {
      tAim: t,
      aimDur: 1.0 + 0.2 * rng(),
      tbDur: 0.28 + 0.04 * gauss(rng) * 0.5,
      pause: 0.04,
      accDur: 0.15 / (1 + v.speedScale * gauss(rng)),
      ftDur: 0.3,
      thetaAim: 92 + 2 * gauss(rng),
      thetaMin: 55 + v.elbowMin * gauss(rng),
      thetaEnd: 168,
      phi: 8 + 1 * gauss(rng),
      drift: v.elbowDriftCm * gauss(rng),
      head: v.headMoveCm * gauss(rng),
    };
    plan.tTb = plan.tAim + plan.aimDur;
    plan.tBack = plan.tTb + plan.tbDur;
    plan.tAcc = plan.tBack + plan.pause;
    plan.tEnd = plan.tAcc + plan.accDur;
    plan.tFt = plan.tEnd + plan.ftDur;
    plan.tDone = plan.tFt + 1.6; // hämta pil / återgå
    throws.push(plan);
    t = plan.tDone;
  }
  const total = t + 0.5;

  function armState(time) {
    // Returnerar {theta, phi, liftPx, driftPx, headPx}
    for (const p of throws) {
      if (time < p.tAim - 0.6 || time > p.tDone) continue;
      if (time < p.tAim) {
        // Höj armen till sikte.
        const a = ease((time - (p.tAim - 0.6)) / 0.6);
        return { theta: 160 + (p.thetaAim - 160) * a, phi: -70 + (p.phi + 70) * a, lift: 0, drift: 0, head: 0 };
      }
      if (time < p.tTb) return { theta: p.thetaAim, phi: p.phi, lift: 0, drift: 0, head: 0 };
      if (time < p.tBack) {
        const a = ease((time - p.tTb) / p.tbDur);
        return { theta: p.thetaAim + (p.thetaMin - p.thetaAim) * a, phi: p.phi, lift: 0, drift: p.drift * a, head: p.head * a };
      }
      if (time < p.tAcc) return { theta: p.thetaMin, phi: p.phi, lift: 0, drift: p.drift, head: p.head };
      if (time < p.tFt) {
        // Acceleration och följ-igenom: armbågsvinkel som accelererar, sedan bromsar.
        const a = (time - p.tAcc) / (p.tFt - p.tAcc);
        const k = (p.tEnd - p.tAcc) / (p.tFt - p.tAcc);
        // Snabb sträckning fram till tEnd, långsam därefter.
        // Vinkelhastigheten toppar mitt i accelerationen (handen nära sin högsta punkt), sedan inbromsning.
        const th = a < k
          ? p.thetaMin + (p.thetaEnd - 15 - p.thetaMin) * ease(a / k)
          : p.thetaEnd - 15 + 15 * ease((a - k) / (1 - k));
        const lift = px(6) * ease(a);
        return { theta: th, phi: p.phi + (a < k ? 0 : 10 * ease((a - k) / (1 - k))), lift, drift: p.drift, head: p.head };
      }
      // Sänk armen.
      const a = ease((time - p.tFt) / 0.8);
      return { theta: p.thetaEnd + (160 - p.thetaEnd) * a, phi: p.phi + 10 + (-80 - p.phi - 10) * a, lift: 0, drift: 0, head: 0 };
    }
    return { theta: 165, phi: -80, lift: 0, drift: 0, head: 0 };
  }

  const frames = [];
  const dt = 1 / o.fps;
  for (let time = 0; time < total; time += dt * (1 + 0.05 * (rng() - 0.5))) {
    const s = armState(time);
    const d = o.dir;
    const X = (cmForward) => baseX + d * cmForward; // pixlar
    const S = { x: baseX, y: shH };
    const phiR = (s.phi * Math.PI) / 180;
    const E = { x: S.x + d * upper * Math.cos(phiR) + d * px(s.drift), y: S.y - upper * Math.sin(phiR) - s.lift };
    const fa = phiR + ((180 - s.theta) * Math.PI) / 180;
    const Wr = { x: E.x + d * fore * Math.cos(fa), y: E.y - fore * Math.sin(fa) };
    const head = { x: baseX + d * px(8) + d * px(s.head), y: shH - px(0.12 * H) };
    const lm = new Array(33).fill(null).map(() => ({ x: baseX, y: shH, v: 0.2 }));
    const set = (i, p, v = 0.95) => { lm[i] = { x: p.x + o.noisePx * gauss(rng), y: p.y + o.noisePx * gauss(rng), v }; };
    const R = o.hand === 'right';
    const side = R ? { sh: LM.R_SH, el: LM.R_EL, wr: LM.R_WR, idx: LM.R_INDEX, ear: LM.R_EAR, hip: LM.R_HIP, knee: LM.R_KNEE, ank: LM.R_ANK, heel: LM.R_HEEL, foot: LM.R_FOOT }
      : { sh: LM.L_SH, el: LM.L_EL, wr: LM.L_WR, idx: LM.L_INDEX, ear: LM.L_EAR, hip: LM.L_HIP, knee: LM.L_KNEE, ank: LM.L_ANK, heel: LM.L_HEEL, foot: LM.L_FOOT };
    const other = R ? { sh: LM.L_SH, el: LM.L_EL, wr: LM.L_WR, hip: LM.L_HIP, knee: LM.L_KNEE, ank: LM.L_ANK, heel: LM.L_HEEL, foot: LM.L_FOOT }
      : { sh: LM.R_SH, el: LM.R_EL, wr: LM.R_WR, hip: LM.R_HIP, knee: LM.R_KNEE, ank: LM.R_ANK, heel: LM.R_HEEL, foot: LM.R_FOOT };
    set(side.sh, S); set(side.el, E); set(side.wr, Wr);
    set(side.idx, { x: Wr.x + d * px(8) * Math.cos(fa), y: Wr.y - px(8) * Math.sin(fa) }, 0.8);
    set(LM.NOSE, head); set(side.ear, { x: head.x - d * px(10), y: head.y + px(2) }, 0.9);
    const hip = { x: baseX - d * px(2), y: hipH };
    set(side.hip, hip); set(side.knee, { x: hip.x + d * px(10), y: hipH + px(0.245 * H) });
    set(side.ank, { x: hip.x + d * px(14), y: ankleY }); set(side.heel, { x: hip.x + d * px(8), y: floorY - 2 });
    set(side.foot, { x: hip.x + d * px(32), y: floorY - 3 });
    // Andra sidan: bakre ben och hängande arm, delvis skymd.
    set(other.sh, { x: S.x - d * px(6), y: S.y + 4 }, 0.6);
    set(other.el, { x: S.x - d * px(8), y: S.y + upper }, 0.5);
    set(other.wr, { x: S.x - d * px(8), y: S.y + upper + fore }, 0.5);
    set(other.hip, { x: hip.x - d * px(6), y: hipH }, 0.6);
    set(other.knee, { x: hip.x - d * px(18), y: hipH + px(0.24 * H) }, 0.6);
    set(other.ank, { x: hip.x - d * px(28), y: ankleY }, 0.6);
    set(other.heel, { x: hip.x - d * px(34), y: floorY - 2 }, 0.6);
    set(other.foot, { x: hip.x - d * px(12), y: floorY - 3 }, 0.6);
    frames.push({ t: time, lm, w: o.W, h: o.H });
  }
  return { frames, throws, opts: o };
}
