// Små matematik- och statistikhjälpare.

export const DEG = 180 / Math.PI;

export function mean(a) {
  const v = a.filter(Number.isFinite);
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : NaN;
}

export function sd(a) {
  const v = a.filter(Number.isFinite);
  if (v.length < 2) return NaN;
  const m = mean(v);
  return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1));
}

export function median(a) {
  const v = a.filter(Number.isFinite).sort((x, y) => x - y);
  if (!v.length) return NaN;
  const i = v.length >> 1;
  return v.length % 2 ? v[i] : (v[i - 1] + v[i]) / 2;
}

export function clamp(x, lo, hi) {
  return Math.max(lo, Math.min(hi, x));
}

export function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// Vinkel i punkten b (grader) mellan b->a och b->c.
export function jointAngle(a, b, c) {
  const ux = a.x - b.x, uy = a.y - b.y;
  const vx = c.x - b.x, vy = c.y - b.y;
  const nu = Math.hypot(ux, uy), nv = Math.hypot(vx, vy);
  if (!nu || !nv) return NaN;
  return Math.acos(clamp((ux * vx + uy * vy) / (nu * nv), -1, 1)) * DEG;
}

/**
 * Lokal andragradsanpassning (minsta kvadrat) kring index i, med verkliga tidsstämplar.
 * Ger utjämnat värde, första- och andraderivata vid tiden tq (standard: t[i]).
 * Detta är ett Savitzky–Golay-liknande filter som klarar ojämn bildfrekvens.
 */
export function localQuad(t, y, i, half = 2, tq = t[i]) {
  let n = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, sy = 0, sty = 0, st2y = 0;
  const lo = Math.max(0, i - half), hi = Math.min(t.length - 1, i + half);
  for (let k = lo; k <= hi; k++) {
    if (!Number.isFinite(y[k])) continue;
    const d = t[k] - t[i];
    const d2 = d * d;
    n++; s1 += d; s2 += d2; s3 += d2 * d; s4 += d2 * d2;
    sy += y[k]; sty += d * y[k]; st2y += d2 * y[k];
  }
  const dq = tq - t[i];
  if (n < 3) {
    if (n === 0) return { v: NaN, d1: NaN, d2: NaN };
    // För få punkter: linjär.
    const det = n * s2 - s1 * s1;
    if (!det) return { v: sy / n, d1: NaN, d2: NaN };
    const b = (n * sty - s1 * sy) / det;
    const a = (sy - b * s1) / n;
    return { v: a + b * dq, d1: b, d2: NaN };
  }
  // Lös [n s1 s2; s1 s2 s3; s2 s3 s4] [a b c] = [sy sty st2y]
  const M = [
    [n, s1, s2, sy],
    [s1, s2, s3, sty],
    [s2, s3, s4, st2y],
  ];
  for (let c = 0; c < 3; c++) {
    let p = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    if (Math.abs(M[c][c]) < 1e-12) return { v: sy / n, d1: NaN, d2: NaN };
    for (let r = 0; r < 3; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k];
    }
  }
  const a = M[0][3] / M[0][0], b = M[1][3] / M[1][1], c2 = M[2][3] / M[2][2];
  return { v: a + b * dq + c2 * dq * dq, d1: b + 2 * c2 * dq, d2: 2 * c2 };
}

// Linjär interpolation av NaN-luckor (högst maxGap i rad).
export function fillGaps(y, maxGap = 3) {
  const out = y.slice();
  let i = 0;
  while (i < out.length) {
    if (Number.isFinite(out[i])) { i++; continue; }
    let j = i;
    while (j < out.length && !Number.isFinite(out[j])) j++;
    const gap = j - i;
    if (i > 0 && j < out.length && gap <= maxGap) {
      const a = out[i - 1], b = out[j];
      for (let k = i; k < j; k++) out[k] = a + ((b - a) * (k - i + 1)) / (gap + 1);
    }
    i = j;
  }
  return out;
}
