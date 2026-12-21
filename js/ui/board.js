// Darttavla: geometri (WDF-mått), poängberäkning och en interaktiv vy för att klicka ut träffar.
// Koordinater i mm med bullseye i origo, y uppåt (i SVG vänds y).

export const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
export const R = { bull: 6.35, outerBull: 15.9, tripleIn: 99, tripleOut: 107, doubleIn: 162, doubleOut: 170 };

/** Poäng för en träff i mm (y uppåt). Returnerar {label, score, ring, number}. */
export function scoreAt(x, y) {
  const r = Math.hypot(x, y);
  if (r <= R.bull) return { label: 'Bull', score: 50, ring: 'bull', number: 50 };
  if (r <= R.outerBull) return { label: '25', score: 25, ring: 'outerBull', number: 25 };
  if (r > R.doubleOut) return { label: 'Miss', score: 0, ring: 'miss', number: 0 };
  const ang = ((Math.atan2(x, y) * 180) / Math.PI + 360 + 9) % 360; // 0 = uppåt, medurs
  const number = ORDER[Math.floor(ang / 18)];
  if (r >= R.tripleIn && r <= R.tripleOut) return { label: `T${number}`, score: 3 * number, ring: 'triple', number };
  if (r >= R.doubleIn) return { label: `D${number}`, score: 2 * number, ring: 'double', number };
  return { label: `${number}`, score: number, ring: 'single', number };
}

/** Målpunkt i mm. */
export function targetPoint(target) {
  return target === 'bull' ? { x: 0, y: 0 } : { x: 0, y: (R.tripleIn + R.tripleOut) / 2 };
}

function sector(r1, r2, a1, a2) {
  // Vinklar i grader, 0 = uppåt, medurs. SVG: x = r sin a, y = -r cos a.
  const p = (r, a) => {
    const t = (a * Math.PI) / 180;
    return `${(r * Math.sin(t)).toFixed(2)} ${(-r * Math.cos(t)).toFixed(2)}`;
  };
  return `M ${p(r1, a1)} L ${p(r2, a1)} A ${r2} ${r2} 0 0 1 ${p(r2, a2)} L ${p(r1, a2)} A ${r1} ${r1} 0 0 0 ${p(r1, a1)} Z`;
}

/** SVG-innehåll för tavlan (utan yttre <svg>). */
export function boardMarkup({ showNumbers = true } = {}) {
  const parts = ['<circle r="228" fill="#111" />'];
  ORDER.forEach((n, i) => {
    const a1 = i * 18 - 9, a2 = i * 18 + 9;
    const dark = i % 2 === 0;
    const single = dark ? '#1b1b1b' : '#efe3c2';
    const ring = dark ? '#d1342f' : '#1d8a4c';
    parts.push(`<path d="${sector(R.outerBull, R.tripleIn, a1, a2)}" fill="${single}" />`);
    parts.push(`<path d="${sector(R.tripleIn, R.tripleOut, a1, a2)}" fill="${ring}" />`);
    parts.push(`<path d="${sector(R.tripleOut, R.doubleIn, a1, a2)}" fill="${single}" />`);
    parts.push(`<path d="${sector(R.doubleIn, R.doubleOut, a1, a2)}" fill="${ring}" />`);
    if (showNumbers) {
      const t = (i * 18 * Math.PI) / 180;
      parts.push(`<text x="${(198 * Math.sin(t)).toFixed(1)}" y="${(-198 * Math.cos(t) + 7).toFixed(1)}" fill="#fff" font-size="20" font-weight="700" text-anchor="middle">${n}</text>`);
    }
  });
  parts.push(`<circle r="${R.outerBull}" fill="#1d8a4c" />`);
  parts.push(`<circle r="${R.bull}" fill="#d1342f" />`);
  // Tunna trådar.
  parts.push(`<g fill="none" stroke="#c8c8c8" stroke-opacity="0.45" stroke-width="0.7">${[R.bull, R.outerBull, R.tripleIn, R.tripleOut, R.doubleIn, R.doubleOut].map((r) => `<circle r="${r}" />`).join('')}</g>`);
  return parts.join('');
}

function markerMarkup(hits, colors, size = 7) {
  return hits
    .map((h, i) => (h && !h.miss
      ? `<g transform="translate(${h.x.toFixed(1)} ${(-h.y).toFixed(1)})">
          <circle r="${size}" fill="${colors[i % colors.length]}" stroke="#000" stroke-width="${size / 5}" />
          <text y="${size * 0.42}" font-size="${size * 1.25}" font-weight="800" text-anchor="middle" fill="#000">${i + 1}</text>
        </g>`
      : ''))
    .join('');
}

/** Statisk tavla med träffar (för resultatvyn). */
export function boardSVG(hits, colors, { target = 't20' } = {}) {
  const tp = targetPoint(target);
  return `<svg viewBox="-230 -230 460 460" xmlns="http://www.w3.org/2000/svg">
    ${boardMarkup()}
    <circle cx="${tp.x}" cy="${-tp.y}" r="5" fill="none" stroke="#fff" stroke-width="1.5" stroke-dasharray="3 2" />
    ${markerMarkup(hits, colors, 9)}
  </svg>`;
}

/**
 * Interaktiv tavla. Tryck en gång = zooma in där du tryckte, tryck igen = placera pilen.
 * opts: {count, colors, onChange(hits), onDone(hits)}
 */
export class BoardPicker {
  constructor(container, opts) {
    this.el = container;
    this.opts = opts;
    this.hits = [];
    this.zoom = null; // {x, y} i mm när inzoomat
    this.el.innerHTML = `<svg class="board-picker" viewBox="-230 -230 460 460" xmlns="http://www.w3.org/2000/svg">
      <g class="board">${boardMarkup()}</g><g class="markers"></g></svg>`;
    this.svg = this.el.querySelector('svg');
    this.svg.addEventListener('pointerup', (e) => this.onTap(e));
  }

  setHits(hits) {
    this.hits = hits.slice();
    this.redraw();
  }

  toMm(e) {
    const pt = this.svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(this.svg.getScreenCTM().inverse());
    return { x: p.x, y: -p.y };
  }

  onTap(e) {
    if (this.hits.length >= this.opts.count) return;
    const p = this.toMm(e);
    if (!this.zoom) {
      // Första trycket: zooma in runt punkten (ca 4x).
      this.zoom = p;
      const w = 115;
      this.svg.setAttribute('viewBox', `${(p.x - w / 2).toFixed(1)} ${(-p.y - w / 2).toFixed(1)} ${w} ${w}`);
      this.svg.classList.add('zoomed');
      this.opts.onZoom?.(true);
      return;
    }
    this.place({ x: p.x, y: p.y });
  }

  place(hit) {
    this.hits.push(hit.miss ? { miss: true, x: NaN, y: NaN } : { x: hit.x, y: hit.y });
    this.unzoom();
    this.redraw();
    this.opts.onChange?.(this.hits);
    if (this.hits.length >= this.opts.count) this.opts.onDone?.(this.hits);
  }

  miss() {
    if (this.hits.length < this.opts.count) this.place({ miss: true });
  }

  unzoom() {
    this.zoom = null;
    this.svg.setAttribute('viewBox', '-230 -230 460 460');
    this.svg.classList.remove('zoomed');
    this.opts.onZoom?.(false);
  }

  undo() {
    if (this.zoom) { this.unzoom(); return; }
    this.hits.pop();
    this.redraw();
    this.opts.onChange?.(this.hits);
  }

  redraw() {
    this.svg.querySelector('.markers').innerHTML = markerMarkup(this.hits, this.opts.colors, this.zoom ? 3 : 8);
  }
}
