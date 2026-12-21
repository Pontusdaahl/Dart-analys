// Upptäcker kast i en ström av skelettbildrutor och delar upp varje kast i faser.
//
// Faser (se docs/KUNSKAPSBAS.md):
//   sikte  -> uppdrag (handen går bakåt) -> längst bak -> acceleration -> release -> följ-igenom
// Release = ögonblicket med högst handledshastighet (samma definition som Chen m.fl. 2026).

import { ArmTracker, extractBody } from './landmarks.js?v=202612211320';
import { localQuad, fillGaps, median, mean, jointAngle, DEG } from './mathutil.js?v=202612211320';
import { ANTHRO } from '../knowledge.js?v=202612211320';
import { operatingPoint, impactHeight } from './physics.js?v=202612211320';

const PRE = 2.6; // s före release som sparas för analys
const POST = 0.65; // s efter release som väntas in innan analys
const REFRACTORY = 0.8; // s minsta tid mellan två kast
const SPEED_TRIGGER = 150; // cm/s – handledsfart som kan vara ett kast
const STILL = 25; // cm/s – under detta räknas handen som stilla (sikte)

export class ThrowDetector {
  constructor(settings) {
    this.settings = settings;
    this.tracker = new ArmTracker(settings.hand);
    this.frames = []; // {t, body|null, raw}
    this.lastThrowT = -Infinity;
    this.pending = null;
    this.direction = 0; // +1: tavlan till höger i bilden, -1: till vänster, 0: okänt
    this.dirVotes = 0;
    this.cmPerPx = NaN;
    this.rejections = [];
  }

  setSettings(settings) {
    this.settings = settings;
    this.tracker.hand = settings.hand;
  }

  /** Lägg till en bildruta. frame = {t (s), lm: [{x,y,v}] i pixlar | null}. Returnerar {status, throw?}. */
  push(frame) {
    const body = frame.lm ? extractBody(frame.lm, this.tracker) : null;
    const rec = { t: frame.t, body, lm: frame.lm, w: frame.w, h: frame.h };
    this.frames.push(rec);
    while (this.frames.length && frame.t - this.frames[0].t > PRE + POST + 1.5) this.frames.shift();

    this.updateScale();
    this.updateFacing(body);
    const n = this.frames.length;
    // Fart vid en bildruta med minst ~2 bildrutor efter (för centrerad derivata).
    const k = n - 3;
    if (k >= 2) this.frames[k].speed = this.wristSpeedAt(k);

    let result = null;
    this.checkCandidate();
    if (this.pending && frame.t >= this.pending.t + POST) {
      result = this.finalize(this.pending);
      this.pending = null;
    }
    return {
      status: {
        person: !!frame.lm,
        arm: !!body,
        legs: Number.isFinite(body?.legPx),
        cmPerPx: this.cmPerPx,
        direction: this.direction,
        speed: n > 3 ? this.frames[n - 3].speed : NaN,
        busy: !!this.pending,
      },
      throw: result?.ok ? result.throw : null,
      rejected: result && !result.ok ? result : null,
    };
  }

  updateScale() {
    const H = this.settings.heightCm;
    const recent = this.frames.slice(-90).map((f) => f.body).filter(Boolean);
    const legs = recent.map((b) => b.legPx).filter(Number.isFinite);
    if (legs.length >= 5) {
      this.cmPerPx = ((ANTHRO.thigh + ANTHRO.shank) * H) / median(legs);
      this.scaleSource = 'ben';
    } else {
      const tr = recent.map((b) => b.trunkPx).filter(Number.isFinite);
      if (tr.length >= 5) {
        this.cmPerPx = (ANTHRO.trunkShoulderHip * H) / median(tr);
        this.scaleSource = 'bål';
      }
    }
  }

  updateFacing(body) {
    // Innan första kastet: gissa riktning från näsa framför örat.
    if (this.dirVotes >= 2 || !body?.nose || !body?.ear) return;
    const s = Math.sign(body.nose.x - body.ear.x);
    if (s) this.facing = (this.facing || 0) * 0.95 + s * 0.05;
  }

  dir() {
    if (this.direction) return this.direction;
    if (this.facing) return Math.sign(this.facing);
    return 1;
  }

  wristSpeedAt(k) {
    const fr = this.frames;
    const lo = Math.max(0, k - 2), hi = Math.min(fr.length - 1, k + 2);
    const t = [], x = [], y = [];
    for (let i = lo; i <= hi; i++) {
      t.push(fr[i].t);
      x.push(fr[i].body ? fr[i].body.W.x : NaN);
      y.push(fr[i].body ? fr[i].body.W.y : NaN);
    }
    const j = k - lo;
    const vx = localQuad(t, x, j, 2).d1, vy = localQuad(t, y, j, 2).d1;
    return Math.hypot(vx, vy) * (this.cmPerPx || NaN);
  }

  checkCandidate() {
    const fr = this.frames;
    const n = fr.length;
    // Kandidat: lokalt maximum i fart, minst 0,1 s gammalt.
    for (let c = n - 4; c >= 2; c--) {
      const tc = fr[c].t;
      if (fr[n - 1].t - tc < 0.1) continue;
      if (fr[n - 1].t - tc > 0.3) break;
      const sp = fr[c].speed;
      if (!(sp > SPEED_TRIGGER) || tc - this.lastThrowT < REFRACTORY) continue;
      let isMax = true;
      for (let j = c - 6; j <= c + 6; j++) {
        if (j < 0 || j >= n || j === c) continue;
        if (Math.abs(fr[j].t - tc) <= 0.15 && fr[j].speed > sp) { isMax = false; break; }
      }
      if (isMax) {
        // Ett högre fartmaximum strax efter en tidigare kandidat ersätter den (t.ex. uppdrag följt av kast).
        if (!this.pending) this.pending = { t: tc, speed: sp };
        else if (tc > this.pending.t && tc - this.pending.t < POST && sp > this.pending.speed) this.pending = { t: tc, speed: sp };
        return;
      }
    }
  }

  finalize(cand) {
    const win = this.frames.filter((f) => f.t >= cand.t - PRE && f.t <= cand.t + POST);
    const res = analyzeThrow(win, cand.t, {
      ...this.settings,
      cmPerPx: this.cmPerPx,
      direction: this.direction,
      dirGuess: this.dir(),
    });
    if (res.ok) {
      this.lastThrowT = res.throw.tRelease;
      if (!this.direction || this.dirVotes < 3) {
        this.direction = res.throw.direction;
        this.dirVotes++;
      }
    } else {
      this.rejections.push({ t: cand.t, reason: res.reason });
      if (this.rejections.length > 20) this.rejections.shift();
      this.lastThrowT = Math.max(this.lastThrowT, cand.t - REFRACTORY + 0.25);
    }
    return res;
  }

  /** Avslutar en ev. väntande kandidat (t.ex. när videon tar slut). */
  flush() {
    if (!this.pending) return null;
    const res = this.finalize(this.pending);
    this.pending = null;
    return res?.ok ? res.throw : null;
  }

  /** Råa skelettdata för ett tidsintervall (för export/felsökning). */
  rawWindow(t0, t1) {
    return this.frames
      .filter((f) => f.t >= t0 && f.t <= t1)
      .map((f) => ({ t: +f.t.toFixed(4), lm: f.lm ? f.lm.map((p) => [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10, +(p.v ?? 1).toFixed(2)]) : null }));
  }
}

/**
 * Analyserar ett kast. frames: bildrutor runt kastet; tPeak: ungefärlig tid för max fart.
 * Returnerar {ok:true, throw} eller {ok:false, reason}.
 */
export function analyzeThrow(frames, tPeak, cfg) {
  const k = cfg.cmPerPx;
  if (!Number.isFinite(k)) return { ok: false, reason: 'skala saknas (syns benen?)' };
  const valid = frames.filter((f) => f.body);
  if (valid.length < 10) return { ok: false, reason: 'för få bildrutor med armen synlig' };

  const t = frames.map((f) => f.t);
  const n = t.length;
  const H = cfg.heightCm;

  // Golv och främre fot (pixlar).
  const floorPx = median(valid.map((f) => f.body.floorY));
  const anklePx = median(valid.map((f) => f.body.ankleY));
  const floorY = Number.isFinite(floorPx) ? floorPx : anklePx + (ANTHRO.ankleHeight * H) / k;

  // Serier i pixlar.
  const ser = (fn) => fillGaps(frames.map((f) => (f.body ? fn(f.body) : NaN)), 4);
  const px = {
    Sx: ser((b) => b.S.x), Sy: ser((b) => b.S.y),
    Ex: ser((b) => b.E.x), Ey: ser((b) => b.E.y),
    Wx: ser((b) => b.W.x), Wy: ser((b) => b.W.y),
    Hx: ser((b) => (b.head ? b.head.x : NaN)), Hy: ser((b) => (b.head ? b.head.y : NaN)),
    Tx: ser((b) => (b.hip ? (b.S.x + b.hip.x) / 2 : NaN)), Ty: ser((b) => (b.hip ? (b.S.y + b.hip.y) / 2 : NaN)),
    Px: ser((b) => (b.hip ? b.hip.x : NaN)), Py: ser((b) => (b.hip ? b.hip.y : NaN)),
  };

  // Utjämnade positioner och hastigheter (andragradsanpassning, ±2 bildrutor).
  const sm = {};
  const vel = {};
  for (const key of Object.keys(px)) {
    sm[key] = new Array(n);
    vel[key] = new Array(n);
    for (let i = 0; i < n; i++) {
      const q = localQuad(t, px[key], i, 2);
      const qv = localQuad(t, px[key], i, 1);
      sm[key][i] = q.v;
      vel[key][i] = qv.d1;
    }
  }

  const speed = (i) => Math.hypot(vel.Wx[i], vel.Wy[i]) * k; // cm/s

  // Release: max handledsfart nära kandidaten.
  let r = -1, best = -1;
  for (let i = 0; i < n; i++) {
    if (Math.abs(t[i] - tPeak) > 0.15) continue;
    const s = speed(i);
    if (s > best) { best = s; r = i; }
  }
  if (r < 3 || r > n - 3) return { ok: false, reason: 'release nära kanten av fönstret' };

  // Riktning mot tavlan utifrån handledens rörelse vid release.
  const vxr = vel.Wx[r];
  const dir = Math.sign(vxr) || cfg.dirGuess || 1;
  if (cfg.direction && dir !== cfg.direction) return { ok: false, reason: 'rörelse bort från tavlan' };
  if (Math.abs(vxr) * k < 0.45 * best) return { ok: false, reason: 'rörelsen var inte framåt' };

  // Koordinater i cm: X framåt mot tavlan, Y uppåt från golvet.
  const X = (key, i) => dir * sm[key + 'x'][i] * k;
  const Y = (key, i) => (floorY - sm[key + 'y'][i]) * k;
  const VX = (key, i) => dir * vel[key + 'x'][i] * k;
  const VY = (key, i) => -vel[key + 'y'][i] * k;
  const P = (key, i) => ({ x: X(key, i), y: Y(key, i) });
  const elbowAngle = (i) => jointAngle(P('S', i), P('E', i), P('W', i));
  const wristRel = (i) => X('W', i) - X('S', i);

  // Exakt release-tid via parabel genom farten runt toppen.
  const s0 = speed(r - 1), s1 = speed(r), s2 = speed(r + 1);
  const denom = s0 - 2 * s1 + s2;
  let frac = denom < 0 ? (0.5 * (s0 - s2)) / denom : 0;
  frac = Math.max(-0.5, Math.min(0.5, frac));
  const tr = frac >= 0 ? t[r] + frac * (t[r + 1] - t[r]) : t[r] + frac * (t[r] - t[r - 1]);

  // Tillstånd vid valfri tid (via lokal andragradsanpassning).
  const stateAt = (tq) => {
    let i = 0;
    while (i < n - 1 && Math.abs(t[i + 1] - tq) < Math.abs(t[i] - tq)) i++;
    const g = (key) => localQuad(t, px[key], i, 1, tq);
    const wx = g('Wx'), wy = g('Wy');
    return {
      x: dir * wx.v * k,
      y: (floorY - wy.v) * k,
      vx: dir * wx.d1 * k,
      vy: -wy.d1 * k,
    };
  };
  const rel = stateAt(tr);
  const relSpeed = Math.hypot(rel.vx, rel.vy);

  // Längst bak i uppdraget: handleden närmast kroppen (minst framåt relativt axeln) före release.
  let b = r;
  for (let i = r; i >= 0 && t[r] - t[i] <= 1.0; i--) if (wristRel(i) < wristRel(b)) b = i;
  if (b === r) return { ok: false, reason: 'inget uppdrag hittat' };

  // Slutet av siktet: sista stilla bildrutan före uppdraget.
  // Slutet av siktet: gå bakåt från "längst bak" förbi ev. paus och förbi själva uppdraget
  // (handen ska vara minst 3 cm framför bakläget) till första stilla bildrutan.
  let s = -1;
  {
    let i = b;
    while (i > 0 && t[b] - t[i] <= 0.3 && speed(i) < STILL) i--;
    while (i > 0 && t[b] - t[i] <= 1.5 && (speed(i) >= STILL || wristRel(i) - wristRel(b) < 3)) i--;
    if (speed(i) < STILL && t[b] - t[i] <= 1.5) s = i;
  }
  const noAim = s < 0;
  if (noAim) {
    s = b;
    while (s > 0 && t[b] - t[s - 1] <= 0.35) s--;
  }
  // Sikttid: hur länge handen var stilla före uppdraget.
  let a0 = s;
  const W0 = P('W', s);
  while (a0 > 0 && speed(a0 - 1) < STILL * 1.6 && Math.hypot(X('W', a0 - 1) - W0.x, Y('W', a0 - 1) - W0.y) < 4) a0--;

  // Följ-igenom: max armbågsvinkel inom 0,5 s efter release, och när handen bromsat in.
  let fMax = r;
  for (let i = r; i < n && t[i] - tr <= 0.5; i++) if (elbowAngle(i) > elbowAngle(fMax)) fMax = i;
  let f = fMax;
  for (let i = r + 1; i < n && t[i] - tr <= 0.6; i++) {
    f = i;
    if (speed(i) < 40 && i >= fMax) break;
  }

  // Giltighetskontroller.
  const thetaMin = Math.min(...range(b - 3, r).map(elbowAngle).filter(Number.isFinite));
  const thetaFollow = elbowAngle(fMax);
  if (!(thetaFollow - thetaMin >= 20)) return { ok: false, reason: 'armbågen sträcktes inte ut' };
  if (rel.y < Y('S', r) - 30) return { ok: false, reason: 'handen för lågt vid release' };
  if (wristRel(s) - wristRel(b) < 2) return { ok: false, reason: 'för litet uppdrag' };

  // Främre fot (X i cm, störst framåt).
  const feet = valid.flatMap((fr) => fr.body.feetX).filter(Number.isFinite).map((x) => dir * x * k);
  feet.sort((p, q) => p - q);
  const toeX = feet.length ? feet[Math.floor(feet.length * 0.9)] : NaN;

  const releaseAngle = Math.atan2(rel.vy, rel.vx) * DEG;
  const releaseForward = Number.isFinite(toeX) ? rel.x - toeX : NaN;

  // Armbåge.
  const E_s = P('E', s);
  let elbowDrift = 0;
  for (let i = s; i <= r; i++) elbowDrift = Math.max(elbowDrift, Math.hypot(X('E', i) - E_s.x, Y('E', i) - E_s.y));
  let elbowLift = 0;
  for (let i = r; i <= f; i++) elbowLift = Math.max(elbowLift, Y('E', i) - Y('E', r));
  const upperArmAngle = Math.atan2(Y('E', s) - Y('S', s), X('E', s) - X('S', s)) * DEG;
  const followAngle = Math.atan2(Y('W', fMax) - Y('E', fMax), X('W', fMax) - X('E', fMax)) * DEG;

  // Huvud och bål.
  let headMove = NaN;
  if (px.Hx.some(Number.isFinite)) {
    headMove = 0;
    const H_s = P('H', s);
    for (let i = s; i <= f; i++) {
      const d = Math.hypot(X('H', i) - H_s.x, Y('H', i) - H_s.y);
      if (Number.isFinite(d)) headMove = Math.max(headMove, d);
    }
  }
  // Bålstabilitet enligt Chen m.fl. 2026: medelförflyttning per bildruta (normerat till 30 bilder/s), ±5 bildrutor (≈ ±0,167 s).
  let trunkStability = NaN;
  if (px.Tx.some(Number.isFinite)) {
    const vs = [];
    for (let i = 0; i < n; i++) if (Math.abs(t[i] - tr) <= 0.167) vs.push(Math.hypot(VX('T', i), VY('T', i)));
    trunkStability = (mean(vs) / 30) * 10; // mm per 1/30 s
  }
  let trunkLeanChange = NaN;
  if (px.Px.some(Number.isFinite)) {
    const lean = (i) => Math.atan2(X('S', i) - X('P', i), Y('S', i) - Y('P', i)) * DEG;
    trunkLeanChange = lean(r) - lean(s);
  }

  // Tidskänslighet: hur mycket träffhöjden ändras om release sker 10 ms tidigare/senare (Nasu 2014, Tran 2019).
  const op = operatingPoint(
    { releaseHeightCm: rel.y, releaseForwardCm: releaseForward, releaseAngleDeg: releaseAngle },
    cfg,
  );
  const scale = op.v / (relSpeed / 100); // pilens fart / handledens fart
  const impactAt = (tq) => {
    const st = stateAt(tq);
    const x = Math.max(1.2, cfg.ocheM - (Number.isFinite(toeX) ? (st.x - toeX) / 100 : 0.3));
    return impactHeight(st.y / 100, x, Math.atan2(st.vy, st.vx), (Math.hypot(st.vx, st.vy) / 100) * scale);
  };
  const timingSensitivity = (Math.abs(impactAt(tr + 0.01) - impactAt(tr - 0.01)) / 2) * 100;

  // Bana att rita: handled och armbåge relativt axeln i siktet.
  const S0 = P('S', s);
  const from = Math.max(0, s - 2);
  const path = range(from, f).map((i) => ({
    t: t[i] - tr,
    w: { x: X('W', i) - S0.x, y: Y('W', i) - S0.y },
    e: { x: X('E', i) - S0.x, y: Y('E', i) - S0.y },
    s: { x: X('S', i) - S0.x, y: Y('S', i) - S0.y },
  }));

  const dts = [];
  for (let i = 1; i < n; i++) dts.push(t[i] - t[i - 1]);
  const fps = 1 / median(dts);
  const coverage = valid.length / frames.length;

  const metrics = {
    releaseSpeed: relSpeed / 100,
    releaseAngle,
    releaseHeight: rel.y,
    releaseForward,
    elbowAngleAim: elbowAngle(s),
    elbowAngleMin: thetaMin,
    elbowAngleRelease: elbowAngle(r),
    elbowAngleFollow: thetaFollow,
    upperArmAngle,
    followAngle,
    elbowDrift,
    elbowLift,
    takebackDepth: wristRel(s) - wristRel(b),
    aimTime: noAim ? NaN : t[s] - t[a0],
    takebackTime: (t[b] - t[s]) * 1000,
    forwardTime: (tr - t[b]) * 1000,
    headMove,
    trunkStability,
    trunkLeanChange,
    timingSensitivity,
  };

  return {
    ok: true,
    throw: {
      tRelease: tr,
      direction: dir,
      metrics,
      path,
      release: { x: rel.x - S0.x, y: rel.y - S0.y },
      back: { x: X('W', b) - S0.x, y: Y('W', b) - S0.y },
      phases: { aimStart: t[a0] - tr, takebackStart: t[s] - tr, back: t[b] - tr, release: 0, follow: t[f] - tr },
      quality: {
        fps,
        coverage,
        noAim,
        cmPerPx: k,
        assumedSpeed: op.assumedSpeed,
        notes: [
          fps < 25 ? `Låg bildfrekvens (${fps.toFixed(0)} bilder/s) – release-värden osäkra.` : null,
          coverage < 0.8 ? 'Armen syntes inte i alla bildrutor.' : null,
          noAim ? 'Ingen tydlig siktfas hittades före kastet.' : null,
        ].filter(Boolean),
      },
    },
  };
}

function range(a, b) {
  const out = [];
  for (let i = Math.max(0, a); i <= b; i++) out.push(i);
  return out;
}
