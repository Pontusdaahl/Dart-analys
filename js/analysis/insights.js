// Kopplar teknik till träffbild: träffdata per kast och samband mellan mätvärden och var pilen landade.

import { scoreAt, targetPoint } from '../ui/board.js?v=202612211320';
import { METRICS } from './metrics.js?v=202612211320';
import { mean } from './mathutil.js?v=202612211320';

/** Lägger till poäng och avvikelse från målet (mm) på en markerad träff. */
export function enrichHit(hit, target) {
  if (!hit) return null;
  if (hit.miss) return { miss: true, label: 'Miss', score: 0 };
  const tp = targetPoint(target);
  const sc = scoreAt(hit.x, hit.y);
  const dx = hit.x - tp.x, dy = hit.y - tp.y;
  return { x: hit.x, y: hit.y, label: sc.label, score: sc.score, dx, dy, dist: Math.hypot(dx, dy) };
}

export function pearson(xs, ys) {
  const pts = xs.map((x, i) => [x, ys[i]]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  const n = pts.length;
  if (n < 3) return { r: NaN, n, slope: NaN };
  const mx = mean(pts.map((p) => p[0])), my = mean(pts.map((p) => p[1]));
  let sxy = 0, sxx = 0, syy = 0;
  for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
  if (!sxx || !syy) return { r: NaN, n, slope: NaN };
  return { r: sxy / Math.sqrt(sxx * syy), n, slope: sxy / sxx };
}

// Mått där fysiken säger att ett högre värde ger högre träff (allt annat lika).
const PHYSICS_UP = new Set(['releaseAngle', 'releaseSpeed', 'releaseHeight']);

/**
 * Samband mellan varje mätvärde och träffens höjd (dy) respektive avstånd till målet.
 * Kräver minst minN kast med träff på tavlan. Returnerar sorterad lista.
 */
export function computeInsights(throws, minN = 8) {
  const withHit = throws.filter((t) => t.hit && !t.hit.miss && Number.isFinite(t.hit.dy));
  if (withHit.length < minN) return { n: withHit.length, minN, items: [] };
  const items = [];
  for (const m of METRICS) {
    const xs = withHit.map((t) => t.metrics[m.key]);
    const v = pearson(xs, withHit.map((t) => t.hit.dy));
    const d = pearson(xs, withHit.map((t) => t.hit.dist));
    if (Number.isFinite(v.r) && Math.abs(v.r) >= 0.4) {
      items.push({
        metric: m, kind: 'height', r: v.r, n: v.n, slope: v.slope,
        physics: PHYSICS_UP.has(m.key) && v.r > 0,
      });
    }
    if (Number.isFinite(d.r) && d.r >= 0.4) {
      items.push({ metric: m, kind: 'dist', r: d.r, n: d.n, slope: d.slope, physics: false });
    }
  }
  items.sort((a, b) => Math.abs(b.r) - Math.abs(a.r));
  return { n: withHit.length, minN, items };
}

/** Kort text för ett samband. */
export function insightText(it) {
  const m = it.metric;
  const unit = m.unit;
  const per = Math.abs(it.slope);
  const perTxt = Number.isFinite(per) ? `${per >= 10 ? Math.round(per) : per.toFixed(1).replace('.', ',')} mm per ${unit === '%' ? '%' : '1 ' + unit}` : '';
  if (it.kind === 'height') {
    const dir = it.r > 0 ? 'högre' : 'lägre';
    return `När ${m.label.toLowerCase()} ökar hamnar pilen ${dir} (r = ${it.r.toFixed(2).replace('.', ',')}, ${perTxt}, ${it.n} kast).`;
  }
  return `Ju högre ${m.label.toLowerCase()}, desto längre från målet (r = ${it.r.toFixed(2).replace('.', ',')}, ${it.n} kast).`;
}
