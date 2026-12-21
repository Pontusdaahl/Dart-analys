// Beskrivning av alla mätvärden + utvärdering av en runda mot din referens.

import { mean, sd } from './mathutil.js?v=202612211320';
import { Z_TIERS, MIN_REFERENCE_THROWS } from '../knowledge.js?v=202612211320';
import { operatingPoint } from './physics.js?v=202612211320';

// tol: startvärde för "normal" variation (±) innan egen referens finns (tränarpraxis/uppskattning).
// noise: ungefärlig mätosäkerhet per kast vid ~30 bilder/s – golv för standardavvikelsen i z-beräkningen.
// lowerBetter + limit: mått där mindre är bättre, med en startgräns.
export const METRICS = [
  { key: 'releaseAngle', group: 'Release', label: 'Utgångsvinkel', unit: '°', dec: 1, tol: 3, noise: 2.5, evidence: 'physics', sources: ['physics'], info: 'Riktningen på handledens rörelse vid release, i grader över horisontalen.' },
  { key: 'releaseSpeed', group: 'Release', label: 'Handledsfart vid release', unit: 'm/s', dec: 2, tol: 0.3, noise: 0.25, evidence: 'research', sources: ['chen2026', 'tran2019'], info: 'Högsta handledsfarten (= release enligt Chen m.fl. 2026). Pilens fart är högre p.g.a. handledsknäppen.' },
  { key: 'releaseHeight', group: 'Release', label: 'Releasehöjd', unit: 'cm', dec: 1, tol: 3, noise: 1.5, evidence: 'physics', sources: ['physics'], info: 'Handledens höjd över golvet vid release.' },
  { key: 'releaseForward', group: 'Release', label: 'Release framför främre fot', unit: 'cm', dec: 1, tol: 4, noise: 2, evidence: 'physics', sources: ['physics'], info: 'Hur långt fram handen är när pilen släpps.' },
  { key: 'timingSensitivity', group: 'Release', label: 'Tidskänslighet', unit: 'cm/10 ms', dec: 1, tol: 1.5, noise: 1.5, lowerBetter: true, evidence: 'research', sources: ['nasu2014', 'tran2019', 'smeets2002'], info: 'Uppskattat hur många cm träffen flyttas om pilen släpps 10 ms för tidigt/sent. Lägre = mer förlåtande kast.' },

  { key: 'elbowDrift', group: 'Armbåge', label: 'Armbågens rörelse före release', unit: 'cm', dec: 1, tol: 2, noise: 1.2, lowerBetter: true, limit: 4, evidence: 'coaching', sources: ['chen2026'], info: 'Hur mycket armbågen flyttar sig från sikte till release. Proffs håller den relativt stilla i uppdraget.' },
  { key: 'elbowAngleAim', group: 'Armbåge', label: 'Armbågsvinkel i sikte', unit: '°', dec: 0, tol: 5, noise: 3, evidence: 'coaching', sources: [], info: '180° = rak arm.' },
  { key: 'elbowAngleMin', group: 'Armbåge', label: 'Armbågsvinkel längst bak', unit: '°', dec: 0, tol: 6, noise: 3, evidence: 'coaching', sources: [], info: 'Hur mycket armen böjs i uppdraget.' },
  { key: 'elbowAngleRelease', group: 'Armbåge', label: 'Armbågsvinkel vid release', unit: '°', dec: 0, tol: 6, noise: 4, evidence: 'coaching', sources: [], info: '' },
  { key: 'elbowAngleFollow', group: 'Armbåge', label: 'Armsträckning i följ-igenom', unit: '°', dec: 0, tol: 6, noise: 3, evidence: 'coaching', sources: [], info: 'Största armbågsvinkel efter release.' },
  { key: 'upperArmAngle', group: 'Armbåge', label: 'Överarmens vinkel i sikte', unit: '°', dec: 0, tol: 4, noise: 2.5, evidence: 'coaching', sources: [], info: '0° = vågrät överarm, positivt = armbågen högre än axeln.' },
  { key: 'elbowLift', group: 'Armbåge', label: 'Armbågslyft efter release', unit: 'cm', dec: 1, tol: 3, noise: 1.5, evidence: 'coaching', sources: [], info: 'Normalt att armbågen lyfter i följ-igenom.' },
  { key: 'followAngle', group: 'Armbåge', label: 'Underarmens riktning i följ-igenom', unit: '°', dec: 0, tol: 6, noise: 4, evidence: 'coaching', sources: [], info: 'Vinkel över horisontalen när armen är som mest utsträckt.' },

  { key: 'takebackDepth', group: 'Rörelse', label: 'Uppdragets längd', unit: 'cm', dec: 1, tol: 3, noise: 1.5, evidence: 'coaching', sources: [], info: 'Hur långt bakåt handen dras.' },
  { key: 'aimTime', group: 'Rytm', label: 'Sikttid', unit: 's', dec: 2, tol: 0.4, noise: 0.07, evidence: 'coaching', sources: ['nasu2014'], info: 'Hur länge handen är stilla innan uppdraget.' },
  { key: 'takebackTime', group: 'Rytm', label: 'Uppdragstid', unit: 'ms', dec: 0, tol: 60, noise: 35, evidence: 'coaching', sources: ['nasu2014'], info: '' },
  { key: 'forwardTime', group: 'Rytm', label: 'Accelerationstid', unit: 'ms', dec: 0, tol: 30, noise: 25, evidence: 'coaching', sources: ['nasu2014'], info: 'Från längst bak till release.' },

  { key: 'headMove', group: 'Kropp', label: 'Huvudrörelse', unit: 'cm', dec: 1, tol: 1.5, noise: 1, lowerBetter: true, limit: 3, evidence: 'coaching', sources: ['chen2026'], info: 'Största förflyttning av huvudet under kastet.' },
  { key: 'trunkStability', group: 'Kropp', label: 'Bålens rörelse vid release', unit: 'mm/bild', dec: 1, tol: 2, noise: 1.5, lowerBetter: true, evidence: 'research', sources: ['chen2026'], info: 'Samma mått som Chen m.fl. 2026 (proffs 1,3–2,9; övriga 4,3–7,7 mm med Kinect). Mobilkamera i 2D ger högre brus – jämför främst med dig själv.' },
  { key: 'trunkLeanChange', group: 'Kropp', label: 'Ändrad framåtlutning', unit: '°', dec: 1, tol: 3, noise: 1.5, evidence: 'coaching', sources: [], info: 'Positivt = lutar mer framåt vid release än i siktet.' },
];

export const METRIC_BY_KEY = Object.fromEntries(METRICS.map((m) => [m.key, m]));

/**
 * Bygger referens (medel, sd) från tidigare kast.
 * Om det finns minst 10 kast med markerad träff används den bästa hälften (närmast målet) –
 * samma idé som Chen m.fl. 2026, som jämför med spelarens bästa kast. Annars alla kast.
 */
export function buildReference(throws) {
  if (throws.length < MIN_REFERENCE_THROWS) return null;
  const withHit = throws.filter((t) => t.hit && Number.isFinite(t.hit.dist));
  let base = throws;
  let kind = 'all';
  if (withHit.length >= 10) {
    base = withHit.slice().sort((a, b) => a.hit.dist - b.hit.dist).slice(0, Math.max(5, Math.floor(withHit.length / 2)));
    kind = 'best';
  }
  const ref = { n: base.length, kind, stats: {} };
  for (const m of METRICS) {
    const v = base.map((t) => t.metrics[m.key]);
    ref.stats[m.key] = { mean: mean(v), sd: sd(v) };
  }
  return ref;
}

function tierFromZ(z) {
  const a = Math.abs(z);
  if (!Number.isFinite(a)) return 'na';
  return a <= Z_TIERS.ok ? 'ok' : a <= Z_TIERS.slight ? 'slight' : 'big';
}

/**
 * Utvärderar en runda.
 * - Med referens: z per kast mot din referens (sd med golv = mätosäkerhet).
 * - Utan referens: rundans egen spridning jämfört med startvärdena.
 */
export function evaluateRound(throws, reference, settings) {
  const rows = METRICS.map((m) => {
    const vals = throws.map((t) => t.metrics[m.key]);
    const mu = mean(vals);
    const s = sd(vals);
    const row = { metric: m, vals, mean: mu, sd: s, z: [], tiers: [], tier: 'na' };
    if (reference && Number.isFinite(reference.stats[m.key]?.mean)) {
      const rs = reference.stats[m.key];
      const sdFloor = Math.max(rs.sd || 0, m.noise);
      row.refMean = rs.mean;
      row.refSd = rs.sd;
      row.z = vals.map((v) => (v - rs.mean) / sdFloor);
      if (m.lowerBetter) row.z = row.z.map((z) => Math.max(0, z));
      row.tiers = row.z.map(tierFromZ);
      const worst = row.z.reduce((a, z) => (Number.isFinite(z) && Math.abs(z) > Math.abs(a) ? z : a), 0);
      row.tier = tierFromZ(worst);
    } else if (Number.isFinite(mu)) {
      // Startläge: hur mycket varje kast avviker från rundans medel, i förhållande till startvärdet.
      const tol = Math.max(m.tol, m.noise);
      row.z = vals.map((v) => (v - mu) / tol);
      row.tiers = row.z.map(tierFromZ);
      const spreadTier = tierFromZ(Number.isFinite(s) ? s / tol : NaN);
      row.tier = spreadTier;
    }
    if (m.lowerBetter && m.limit && Number.isFinite(mu) && mu > m.limit) {
      row.tier = mu > 2 * m.limit ? 'big' : row.tier === 'big' ? 'big' : 'slight';
      row.overLimit = true;
    }
    return row;
  });

  // Fysik: hur mycket rundans spridning i release motsvarar på tavlan.
  const byKey = Object.fromEntries(rows.map((r) => [r.metric.key, r]));
  const op = operatingPoint(
    {
      releaseHeightCm: byKey.releaseHeight.mean,
      releaseForwardCm: byKey.releaseForward.mean,
      releaseAngleDeg: byKey.releaseAngle.mean,
    },
    settings,
  );
  // Spridningen korrigeras för uppskattat mätbrus: sd_verklig ≈ √(sd² − brus²).
  const trueSd = (key) => {
    const r = byKey[key];
    if (!Number.isFinite(r.sd)) return NaN;
    return Math.sqrt(Math.max(0, r.sd ** 2 - r.metric.noise ** 2));
  };
  const board = {
    op,
    angleCm: Math.abs(op.sens.perDeg) * trueSd('releaseAngle'),
    speedCm: (Math.abs(op.sens.perPct) * 100 * trueSd('releaseSpeed')) / byKey.releaseSpeed.mean,
    heightCm: trueSd('releaseHeight') * op.sens.perCmH,
    sdAngle: trueSd('releaseAngle'),
    sdSpeedPct: (100 * trueSd('releaseSpeed')) / byKey.releaseSpeed.mean,
    sdHeight: trueSd('releaseHeight'),
  };

  return { rows, byKey, board, usingReference: !!reference };
}
