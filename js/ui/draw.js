// Ritning: skelett på video/bilder och kastbanor som SVG.

import { SKELETON_EDGES, SIDE } from '../analysis/landmarks.js?v=202612211320';

export const THROW_COLORS = ['#4cc2ff', '#f5b942', '#c77dff', '#3ecf8e', '#ff8fab', '#ffd166', '#9ad1d4', '#f28482', '#b8f2e6'];

export function drawSkeleton(ctx, lm, side, scale = 1, opts = {}) {
  if (!lm) return;
  const vis = (p) => p && (p.v === undefined || p.v > 0.35);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(2, 3 * scale);
  ctx.strokeStyle = opts.bodyColor || 'rgba(255,255,255,0.55)';
  for (const [a, b] of SKELETON_EDGES) {
    const p = lm[a], q = lm[b];
    if (!vis(p) || !vis(q)) continue;
    ctx.beginPath();
    ctx.moveTo(p.x * scale, p.y * scale);
    ctx.lineTo(q.x * scale, q.y * scale);
    ctx.stroke();
  }
  if (side) {
    const s = SIDE[side];
    const chain = [s.sh, s.el, s.wr, s.idx].map((i) => lm[i]);
    ctx.strokeStyle = opts.armColor || '#4cc2ff';
    ctx.lineWidth = Math.max(4, 7 * scale);
    ctx.beginPath();
    let started = false;
    for (const p of chain) {
      if (!vis(p)) continue;
      if (!started) { ctx.moveTo(p.x * scale, p.y * scale); started = true; } else ctx.lineTo(p.x * scale, p.y * scale);
    }
    ctx.stroke();
    ctx.fillStyle = '#fff';
    for (const p of chain.slice(0, 3)) {
      if (!vis(p)) continue;
      ctx.beginPath();
      ctx.arc(p.x * scale, p.y * scale, Math.max(3, 6 * scale), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Ritar en handledsbana i livevyn (pixlar). */
export function drawTrail(ctx, pts, color = '#4cc2ff') {
  if (pts.length < 2) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.globalAlpha = 0.8;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
  ctx.stroke();
  ctx.restore();
}

/**
 * SVG med kastbanor från sidan (cm, axeln i siktet = origo, framåt = höger).
 * throws: [{path, release, back, color, label, excluded}], refThrows: tidigare kast (grå).
 */
export function trajectorySVG(throws, refThrows = []) {
  const all = [...throws, ...refThrows].flatMap((t) => t.path.flatMap((p) => [p.w, p.e, p.s]));
  if (!all.length) return '<svg></svg>';
  let x0 = Math.min(...all.map((p) => p.x), -5), x1 = Math.max(...all.map((p) => p.x), 5);
  let y0 = Math.min(...all.map((p) => p.y), -5), y1 = Math.max(...all.map((p) => p.y), 5);
  const pad = 6;
  x0 -= pad; x1 += pad; y0 -= pad; y1 += pad;
  const W = x1 - x0, H = y1 - y0;
  const X = (x) => (x - x0).toFixed(2);
  const Y = (y) => (y1 - y).toFixed(2);
  const sw = Math.max(W, H) / 220;
  const grid = [];
  for (let g = Math.ceil(x0 / 10) * 10; g <= x1; g += 10) grid.push(`<line x1="${X(g)}" y1="0" x2="${X(g)}" y2="${H}" />`);
  for (let g = Math.ceil(y0 / 10) * 10; g <= y1; g += 10) grid.push(`<line x1="0" y1="${Y(g)}" x2="${W}" y2="${Y(g)}" />`);
  const poly = (pts) => pts.map((p) => `${X(p.x)},${Y(p.y)}`).join(' ');

  const ref = refThrows
    .map((t) => `<polyline points="${poly(t.path.map((p) => p.w))}" fill="none" stroke="#ffffff" stroke-opacity="0.12" stroke-width="${sw * 2}" />`)
    .join('');
  const cur = throws
    .filter((t) => !t.excluded)
    .map((t) => {
      const wr = poly(t.path.map((p) => p.w));
      const el = poly(t.path.map((p) => p.e));
      const r = t.release, b = t.back;
      const first = t.path[0];
      return `
        <polyline points="${el}" fill="none" stroke="${t.color}" stroke-opacity="0.55" stroke-width="${sw * 1.6}" stroke-dasharray="${sw * 3} ${sw * 2}" />
        <polyline points="${wr}" fill="none" stroke="${t.color}" stroke-width="${sw * 2.6}" stroke-linejoin="round" />
        <circle cx="${X(r.x)}" cy="${Y(r.y)}" r="${sw * 4}" fill="${t.color}" stroke="#000" stroke-width="${sw}" />
        <circle cx="${X(b.x)}" cy="${Y(b.y)}" r="${sw * 3.2}" fill="none" stroke="${t.color}" stroke-width="${sw * 1.5}" />
        <circle cx="${X(first.e.x)}" cy="${Y(first.e.y)}" r="${sw * 2.4}" fill="${t.color}" fill-opacity="0.6" />`;
    })
    .join('');
  return `<svg viewBox="0 0 ${W.toFixed(2)} ${H.toFixed(2)}" xmlns="http://www.w3.org/2000/svg">
    <g stroke="#ffffff" stroke-opacity="0.07" stroke-width="${sw}">${grid.join('')}</g>
    ${ref}
    <circle cx="${X(0)}" cy="${Y(0)}" r="${sw * 4}" fill="#fff" />
    <text x="${X(0) - 0 + sw * 6}" y="${Y(0) - 0 + sw * 14}" fill="#9aa3b2" font-size="${sw * 7}">axel</text>
    ${cur}
    <text x="${W - sw * 4}" y="${sw * 9}" text-anchor="end" fill="#9aa3b2" font-size="${sw * 7}">mot tavlan →</text>
    <text x="${sw * 4}" y="${H - sw * 4}" fill="#9aa3b2" font-size="${sw * 6}">rutor = 10 cm</text>
  </svg>`;
}

/** Liten linjegraf (SVG) för trender. */
export function sparkline(values, { color = '#4cc2ff', band = null } = {}) {
  const v = values.map((x) => (Number.isFinite(x) ? x : null));
  const f = v.filter((x) => x !== null);
  if (f.length < 2) return '<svg viewBox="0 0 100 40"></svg>';
  let lo = Math.min(...f), hi = Math.max(...f);
  if (band) { lo = Math.min(lo, band[0]); hi = Math.max(hi, band[1]); }
  if (hi - lo < 1e-9) { hi += 1; lo -= 1; }
  const X = (i) => ((i / (v.length - 1)) * 100).toFixed(2);
  const Y = (x) => (38 - ((x - lo) / (hi - lo)) * 36).toFixed(2);
  const pts = v.map((x, i) => (x === null ? null : `${X(i)},${Y(x)}`)).filter(Boolean).join(' ');
  const bandRect = band ? `<rect x="0" y="${Y(band[1])}" width="100" height="${(Y(band[0]) - Y(band[1])).toFixed(2)}" fill="#ffffff" fill-opacity="0.06" />` : '';
  return `<svg viewBox="0 0 100 40" preserveAspectRatio="none">${bandRect}<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="1.5" vector-effect="non-scaling-stroke" /></svg>`;
}
