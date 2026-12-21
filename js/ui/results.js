// Resultatvy för en runda, sessionsöversikt och kunskapsbas.

import { METRICS, METRIC_BY_KEY } from '../analysis/metrics.js?v=202612211320';
import { fmt } from '../analysis/feedback.js?v=202612211320';
import { EVIDENCE, SOURCES, MIN_REFERENCE_THROWS } from '../knowledge.js?v=202612211320';
import { trajectorySVG, sparkline, THROW_COLORS } from './draw.js?v=202612211320';
import { boardSVG } from './board.js?v=202612211320';
import { insightText } from '../analysis/insights.js?v=202612211320';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1).replace('.', ',') : '–');

function evidenceBadge(key) {
  const e = EVIDENCE[key];
  return e ? `<span class="ev ${e.cls}">${e.label}</span>` : '';
}

function sourceLinks(keys = []) {
  return keys
    .map((k) => SOURCES[k])
    .filter(Boolean)
    .map((s) => (s.url ? `<a class="src" href="${s.url}" target="_blank" rel="noopener" title="${esc(s.full)}">${esc(s.short)}</a>` : `<span class="src" title="${esc(s.full)}">${esc(s.short)}</span>`))
    .join(' · ');
}

// Mått som visas i tabellen (i denna ordning).
const TABLE_KEYS = [
  'releaseAngle', 'releaseSpeed', 'releaseHeight', 'releaseForward', 'timingSensitivity',
  'elbowDrift', 'elbowAngleAim', 'elbowAngleMin', 'elbowAngleRelease', 'elbowAngleFollow', 'upperArmAngle', 'elbowLift',
  'takebackDepth', 'aimTime', 'takebackTime', 'forwardTime',
  'headMove', 'trunkStability', 'trunkLeanChange',
];

/**
 * Renderar resultat för en runda.
 * round: {index, throws:[{metrics, path, release, back, quality, thumbs:[canvas], excluded}]}
 */
export function renderRound(el, { round, evaluation, feedback, reference, refThrows, settings, handlers, notes: extraNotes = [] }) {
  const throws = round.throws;
  const colored = throws.map((t, i) => ({ ...t, color: THROW_COLORS[i % THROW_COLORS.length], label: `Kast ${i + 1}` }));
  const b = evaluation.board;
  const maxBoard = Math.max(4, b.angleCm || 0, b.speedCm || 0, b.heightCm || 0);
  const notes = [...extraNotes, ...new Set(throws.flatMap((t) => t.quality.notes))];
  if (b.op.assumedAngle) notes.push('Uppmätt handledsvinkel låg utanför 3–35°; fysikberäkningen använder 15° som arbetspunkt.');
  if (b.op.assumedSpeed) notes.push('Kunde inte räkna ut nödvändig pilfart; 6 m/s används som arbetspunkt.');

  const refChip = reference
    ? `<span class="chip">Jämförs med ${reference.kind === 'best' ? `dina ${reference.n} bästa kast (närmast målet)` : `dina ${reference.n} tidigare kast`}</span>`
    : `<span class="chip">Startvärden – din egen referens används efter ${MIN_REFERENCE_THROWS} kast</span>`;

  const rows = [];
  let lastGroup = '';
  for (const key of TABLE_KEYS) {
    const r = evaluation.byKey[key];
    if (!r) continue;
    const m = r.metric;
    if (m.group !== lastGroup) {
      rows.push(`<tr class="group"><td colspan="${throws.length + 3}">${m.group}</td></tr>`);
      lastGroup = m.group;
    }
    const cells = r.vals.map((v, i) => `<td class="${throws[i].excluded ? '' : r.tiers[i] || ''}">${fmtNum(v, m)}</td>`).join('');
    rows.push(`<tr>
      <td class="lbl" title="${esc(m.info || '')}"><span class="tier-dot ${r.tier}"></span>${esc(m.label)} <span class="muted small">${esc(m.unit)}</span></td>
      ${cells}
      <td>${fmtNum(r.mean, m)}</td>
      <td class="muted">${r.refMean !== undefined ? fmtNum(r.refMean, m) : '±' + fmtNum(r.sd, m)}</td>
    </tr>`);
  }

  el.innerHTML = `
    <div class="panel-head">
      <div>
        <h2>Runda ${round.index} · ${throws.length} kast</h2>
        <div class="headline">${esc(feedback.headline)}</div>
      </div>
      <button data-act="close" class="secondary">Stäng</button>
    </div>
    <div class="chips">${refChip}<span class="chip">${throws[0] ? Math.round(throws[0].quality.fps) : '–'} bilder/s</span><span class="chip">Mål: ${settings.target === 'bull' ? 'Bull' : 'T20'}</span></div>

    <div class="res-grid">
      <div>
        <div class="box">
          <h3>Feedback</h3>
          ${feedback.items.map((it) => `
            <div class="fb ${it.tone}">
              <h4>${esc(it.title)}</h4>
              <p>${esc(it.text)}</p>
              <div class="meta">${evidenceBadge(it.evidence)} ${sourceLinks(it.sources)}</div>
            </div>`).join('')}
          <div class="focus"><b>${esc(feedback.focusTip.title)}.</b> ${esc(feedback.focusTip.text)} ${evidenceBadge(feedback.focusTip.evidence)} ${sourceLinks(feedback.focusTip.sources)}</div>
        </div>

        <div class="box" style="margin-top:14px">
          <h3>Kasten från sidan</h3>
          <div class="traj">${trajectorySVG(colored, refThrows)}</div>
          <div class="legend">
            ${colored.map((t) => `<span><i style="background:${t.color}"></i>${t.label}</span>`).join('')}
            <span>● release ○ längst bak - - armbåge</span>
          </div>
        </div>
      </div>

      <div>
        ${hitBox(colored, settings)}
        <div class="box" style="margin-top:14px">
          <h3>Bilder: sikte · längst bak · release</h3>
          <div id="thumb-rows"></div>
        </div>

        <div class="box board-bars" style="margin-top:14px">
          <h3>Release-variation omräknat till tavlan (höjdled)</h3>
          ${boardRow('Vinkel', b.angleCm, maxBoard)}
          ${boardRow('Fart', b.speedCm, maxBoard)}
          ${boardRow('Höjd', b.heightCm, maxBoard)}
          <div class="muted small">±1 standardavvikelse, mätbrus avdraget. 1° ≈ ${f1(Math.abs(b.op.sens.perDeg))} cm · 1 % fart ≈ ${f1(Math.abs(b.op.sens.perPct))} cm · 1 cm höjd ≈ 1 cm. ${evidenceBadge('physics')}</div>
        </div>
      </div>
    </div>

    <div class="box" style="margin-top:14px; overflow-x:auto">
      <h3>Alla mätvärden</h3>
      <table class="metrics">
        <thead><tr><th></th>${throws.map((t, i) => `<th style="color:${THROW_COLORS[i % THROW_COLORS.length]}">Kast ${i + 1}</th>`).join('')}<th>Snitt</th><th>${reference ? 'Ditt snitt' : 'Spridn.'}</th></tr></thead>
        <tbody>${rows.join('')}</tbody>
      </table>
      <p class="muted small">Grön = inom ditt normala (|z| ≤ 1), gul = lätt avvikelse (≤ 2), röd = tydlig avvikelse (> 2). Håll fingret/musen över ett mått för förklaring.</p>
    </div>

    ${notes.length ? `<p class="notes">${notes.map(esc).join('<br>')}</p>` : ''}

    <div class="res-actions">
      <button data-act="newVideo" class="primary">🎥 Nästa video</button>
      <button data-act="editHits" class="secondary">Ändra träffar</button>
      <button data-act="session" class="secondary">Historik och trender</button>
    </div>
  `;

  // Miniatyrer.
  const thumbRows = el.querySelector('#thumb-rows');
  throws.forEach((t, i) => {
    const row = document.createElement('div');
    row.className = 'thumbs';
    row.style.marginBottom = '8px';
    (t.thumbs || []).forEach((c, j) => {
      const box = document.createElement('div');
      box.className = 'thumb' + (t.excluded ? ' excluded' : '');
      box.style.borderColor = THROW_COLORS[i % THROW_COLORS.length];
      if (c) box.appendChild(c);
      const lbl = document.createElement('div');
      lbl.className = 'lbl';
      lbl.textContent = j === 0 ? `${i + 1}` : '';
      box.appendChild(lbl);
      row.appendChild(box);
    });
    if (!t.thumbs?.length) row.innerHTML = '<span class="muted small">Inga bilder</span>';
    thumbRows.appendChild(row);
  });

  el.querySelectorAll('[data-act]').forEach((btn) => {
    btn.addEventListener('click', () => handlers[btn.dataset.act]?.());
  });
}

function hitBox(throws, settings) {
  const hits = throws.map((t) => t.hit);
  if (!hits.some(Boolean)) {
    return `<div class="box"><h3>Träffbild</h3><p class="muted">Inga träffar markerade. Tryck på "Ändra träffar" för att klicka ut var pilarna satt – då kan appen koppla tekniken till resultatet.</p></div>`;
  }
  const total = hits.reduce((a, h) => a + (h?.score || 0), 0);
  const cells = throws.map((t, i) => {
    const h = t.hit;
    const v = h && !h.miss ? `${h.dy >= 0 ? '+' : ''}${Math.round(h.dy / 10)} cm` : '';
    return `<span style="border-left:4px solid ${t.color}">${i + 1}: <b>${esc(h?.label ?? '–')}</b> ${v ? `<span class="muted small">höjd ${v}</span>` : ''}</span>`;
  }).join('');
  return `<div class="box board-res">
    <h3>Träffbild · summa ${total}</h3>
    ${boardSVG(hits.map((h) => (h && !h.miss ? h : null)), throws.map((t) => t.color), { target: settings.target })}
    <div class="score-row">${cells}</div>
    <p class="muted small" style="text-align:center">Höjd = över (+) eller under (−) ${settings.target === 'bull' ? 'bull' : 'trippel 20'}.</p>
  </div>`;
}

function boardRow(label, cm, max) {
  const w = Number.isFinite(cm) ? Math.min(100, (cm / max) * 100) : 0;
  return `<div class="row"><span>${label}</span><div class="bar"><span style="width:${w.toFixed(0)}%"></span></div><b>${Number.isFinite(cm) ? '±' + f1(cm) + ' cm' : '–'}</b></div>`;
}

function fmtNum(v, m) {
  if (!Number.isFinite(v)) return '–';
  return v.toFixed(m.dec).replace('.', ',');
}

const TREND_KEYS = ['releaseAngle', 'releaseSpeed', 'releaseHeight', 'elbowDrift', 'elbowAngleRelease', 'forwardTime', 'headMove', 'timingSensitivity'];

export function renderSession(el, { rounds, insights, handlers }) {
  const all = rounds.flatMap((r) => r.throws.filter((t) => !t.excluded));
  const trends = TREND_KEYS.map((key) => {
    const m = METRIC_BY_KEY[key];
    const vals = all.map((t) => t.metrics[key]);
    const f = vals.filter(Number.isFinite);
    const mu = f.reduce((a, b) => a + b, 0) / (f.length || 1);
    const sdv = f.length > 1 ? Math.sqrt(f.reduce((a, b) => a + (b - mu) ** 2, 0) / (f.length - 1)) : NaN;
    return `<div class="spark"><span>${esc(m.label)}</span>${sparkline(vals, { band: Number.isFinite(sdv) ? [mu - sdv, mu + sdv] : null })}<b>${fmt(mu, m)}</b></div>`;
  }).join('');

  el.innerHTML = `
    <div class="panel-head">
      <div><h2>Historik</h2><div class="headline">${rounds.length} rundor · ${all.length} kast</div></div>
      <button data-act="close" class="secondary">Stäng</button>
    </div>
    <div class="box">
      <h3>Trender (varje punkt = ett kast, grått band = ±1 SD)</h3>
      ${all.length >= 2 ? trends : '<p class="muted">Kasta minst två kast för att se trender.</p>'}
    </div>
    <div class="box" style="margin-top:14px">
      <h3>Teknik ↔ träff (samband i dina data)</h3>
      ${insightsHtml(insights)}
    </div>
    <div class="box" style="margin-top:14px">
      <h3>Rundor</h3>
      ${rounds.slice().reverse().map((r) => `<p><a href="#" data-round="${r.index}">Runda ${r.index}</a> <span class="muted small">${r.date ? new Date(r.date).toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' }) : ''}</span> · ${roundScore(r)} – ${esc(r.headline || '')}</p>`).join('') || '<p class="muted">Inga rundor än.</p>'}
    </div>
    <div class="res-actions">
      <button data-act="export" class="secondary">Exportera data (JSON)</button>
      <button data-act="clear" class="secondary">Radera historik</button>
      <button data-act="close" class="primary">Tillbaka</button>
    </div>
    <p class="muted small">Exporten innehåller alla mätvärden och skelettdata för varje kast – bra underlag för att finjustera analysen.</p>
  `;
  el.querySelectorAll('[data-act]').forEach((btn) => btn.addEventListener('click', () => handlers[btn.dataset.act]?.()));
  el.querySelectorAll('[data-round]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); handlers.openRound?.(+a.dataset.round); }));
}

function roundScore(r) {
  const hs = r.throws.filter((t) => !t.excluded && t.hit).map((t) => t.hit);
  return hs.length ? `${hs.map((h) => h.label).join(' ')} = ${hs.reduce((a, h) => a + (h.score || 0), 0)}` : 'inga träffar';
}

function insightsHtml(ins) {
  if (!ins) return '';
  if (ins.n < ins.minN) {
    return `<p class="muted">Behöver minst ${ins.minN} kast med markerade träffar för att leta samband (du har ${ins.n}). Fortsätt markera träffar efter varje video.</p>`;
  }
  if (!ins.items.length) return `<p class="muted">Inga tydliga samband (|r| ≥ 0,4) bland ${ins.n} kast än. Det kan betyda att variationen är liten – bra – eller att det behövs fler kast.</p>`;
  return ins.items.slice(0, 6).map((it) => `<div class="fb"><p>${esc(insightText(it))}</p><div class="meta">${evidenceBadge(it.physics ? 'physics' : 'data')}</div></div>`).join('') +
    '<p class="muted small">r = korrelation (−1 till 1). Samband i dina egna data, inte bevisade orsaker. Säkrare ju fler kast.</p>';
}

export function renderKnowledge(el, onClose) {
  const metricList = METRICS.map((m) => `<li><b>${esc(m.label)}</b> (${esc(m.unit)}) ${evidenceBadge(m.evidence)} – ${esc(m.info || '')} ${sourceLinks(m.sources)}</li>`).join('');
  el.innerHTML = `
    <div class="kb-body">
      <div class="panel-head"><div><h2>Kunskapsbas</h2><div class="headline">Vad analysen bygger på</div></div><button class="secondary" data-act="close">Stäng</button></div>
      <div class="box">
        <h3>Grundprincip</h3>
        <p>Forskningen visar att det inte finns <i>ett</i> perfekt kast: elitspelare använder olika strategier som är lika träffsäkra (Nasu m.fl. 2014; Tran m.fl. 2019). Det som skiljer är att de <b>upprepar sitt eget kast</b> mycket exakt. Därför jämför appen i första hand varje kast med <b>dina egna</b> kast (z-poäng, samma nivåer som Chen m.fl. 2026), och översätter release-variation till centimeter på tavlan med kastbanefysik.</p>
        <p>Kastet går för fort för att korrigeras medan det pågår (Nasu m.fl. 2014) – det måste vara inövat. Och när du kastar: fokusera på målet, inte på armen (Lohse m.fl. 2010). Därför visas analysen mellan rundorna.</p>
        <p>Märkningar: ${evidenceBadge('research')} publicerade studier (små, 4–16 personer) · ${evidenceBadge('physics')} följer av mekanik · ${evidenceBadge('coaching')} tränarpraxis, inte vetenskapligt prövat.</p>
      </div>
      <div class="box" style="margin-top:14px"><h3>Mätvärden</h3><ul>${metricList}</ul></div>
      <div class="box" style="margin-top:14px"><h3>Begränsningar</h3><ul>
        <li>Sidokameran ser bara höjd- och djupled, inte vänster/höger på tavlan.</li>
        <li>Mobilkameran ger oftast 30 bilder/s – release-värden för enskilda kast är uppskattningar. Medelvärden och trender över många kast är säkrare.</li>
        <li>Appen mäter handleden, inte pilen. Pilens fart och vinkel påverkas också av handledsknäppen.</li>
        <li>cm räknas fram från din längd och benens längd i bild (Drillis & Contini 1966), ca ±5 %.</li>
      </ul></div>
      <div class="box" style="margin-top:14px"><h3>Källor</h3><ul>${Object.values(SOURCES).map((s) => `<li>${esc(s.full)} ${s.url ? `<a href="${s.url}" target="_blank" rel="noopener">länk</a>` : ''}</li>`).join('')}</ul></div>
    </div>`;
  el.querySelector('[data-act=close]').addEventListener('click', onClose);
}
