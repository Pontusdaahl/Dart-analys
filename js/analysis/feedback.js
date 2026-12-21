// Gör om en utvärderad runda till ett fåtal prioriterade feedback-punkter.
// Varje punkt har evidensnivå och källor (se js/knowledge.js och docs/KUNSKAPSBAS.md).

import { FOCUS_TIP } from '../knowledge.js?v=202612211320';
import { insightText } from './insights.js?v=202612211320';

const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1).replace('.', ',') : '–');
const f0 = (x) => (Number.isFinite(x) ? Math.round(x).toString() : '–');

/** Returnerar {headline, items: [{title, text, evidence, sources, priority, tone}], focusTip} */
export function buildFeedback(evaluation, throws, insights = null) {
  const { byKey, board, usingReference } = evaluation;
  const items = [];
  const n = throws.length;
  const sens = board.op.sens;

  // 1) Release-spridning uttryckt i cm på tavlan (fysik).
  const parts = [
    { key: 'releaseAngle', cm: board.angleCm, name: 'utgångsvinkeln', detail: `±${f1(board.sdAngle)}°`, per: `1° ≈ ${f1(Math.abs(sens.perDeg))} cm på tavlan` },
    { key: 'releaseSpeed', cm: board.speedCm, name: 'farten', detail: `±${f1(board.sdSpeedPct)} %`, per: `1 % ≈ ${f1(Math.abs(sens.perPct))} cm på tavlan` },
    { key: 'releaseHeight', cm: board.heightCm, name: 'releasehöjden', detail: `±${f1(board.sdHeight)} cm`, per: '1 cm ≈ 1 cm på tavlan' },
  ].filter((p) => Number.isFinite(p.cm));
  parts.sort((a, b) => b.cm - a.cm);
  if (n >= 2 && parts.length && parts[0].cm >= 2) {
    const p = parts[0];
    items.push({
      title: `Störst release-variation: ${p.name}`,
      text: `Spridningen i ${p.name} (${p.detail}) motsvarar ungefär ±${f1(p.cm)} cm i höjdled på tavlan (${p.per}). ` +
        `Ett trippelfält är bara 8 mm brett. (Uppskattat mätbrus är avdraget. Med ${throws[0].quality.fps.toFixed(0)} bilder/s är enskilda releasevärden osäkra – titta på trenden över flera rundor.)`,
      evidence: 'physics',
      sources: ['physics', p.key === 'releaseSpeed' ? 'tran2019' : 'nasu2014'],
      priority: 10 + p.cm,
      tone: p.cm > 5 ? 'warn' : 'info',
    });
  }

  // 2) Armbågen före release.
  const ed = byKey.elbowDrift;
  if (Number.isFinite(ed.mean) && (ed.tier === 'slight' || ed.tier === 'big' || ed.overLimit)) {
    const worst = ed.vals.indexOf(Math.max(...ed.vals.filter(Number.isFinite)));
    items.push({
      title: 'Armbågen flyttar sig före release',
      text: `Armbågen rörde sig i snitt ${f1(ed.mean)} cm mellan sikte och release (mest i kast ${worst + 1}: ${f1(ed.vals[worst])} cm). ` +
        'Hos proffs är armbågen relativt stilla i uppdraget och fungerar som gångjärn – det är först efter release den lyfter.',
      evidence: 'coaching',
      sources: ['chen2026'],
      priority: 8 + ed.mean,
      tone: 'warn',
    });
  }

  // 3) Huvud/bål.
  const hm = byKey.headMove;
  if (Number.isFinite(hm.mean) && (hm.overLimit || hm.tier === 'big')) {
    items.push({
      title: 'Huvudet rör sig under kastet',
      text: `Huvudet flyttade sig upp till ${f1(Math.max(...hm.vals.filter(Number.isFinite)))} cm. Försök låta bara armen röra sig – kroppen och huvudet stilla.`,
      evidence: 'coaching',
      sources: ['chen2026'],
      priority: 7 + hm.mean,
      tone: 'warn',
    });
  }
  const tl = byKey.trunkLeanChange;
  if (Number.isFinite(tl.mean) && Math.abs(tl.mean) > 4) {
    items.push({
      title: tl.mean > 0 ? 'Du lutar dig framåt i kastet' : 'Du lutar dig bakåt i kastet',
      text: `Överkroppen ändrar lutning ${f1(Math.abs(tl.mean))}° mellan sikte och release. Mer kroppsrörelse = fler delar som måste upprepas exakt.`,
      evidence: 'coaching',
      sources: ['chen2026'],
      priority: 6 + Math.abs(tl.mean) / 2,
      tone: 'info',
    });
  }

  // 4) Rytm.
  const ft = byKey.forwardTime, tt = byKey.takebackTime;
  const rhythmVar = Math.max(ft.tier === 'big' ? 2 : ft.tier === 'slight' ? 1 : 0, tt.tier === 'big' ? 2 : tt.tier === 'slight' ? 1 : 0);
  if (rhythmVar >= 1) {
    items.push({
      title: 'Rytmen varierar',
      text: `Uppdrag ${f0(tt.mean)} ms (±${f0(tt.sd)}) och acceleration ${f0(ft.mean)} ms (±${f0(ft.sd)}). ` +
        'Kastet går för fort för att korrigeras under rörelsen – en upprepbar rytm är grunden för en upprepbar release.',
      evidence: 'research',
      sources: ['nasu2014'],
      priority: 5 + rhythmVar,
      tone: 'info',
    });
  }

  // 5) Enskilda kast som avvek tydligt från din referens.
  if (usingReference) {
    const outliers = [];
    for (const row of evaluation.rows) {
      row.z.forEach((z, i) => {
        if (Number.isFinite(z) && Math.abs(z) > 2) outliers.push({ i, row, z });
      });
    }
    outliers.sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
    for (const o of outliers.slice(0, 2)) {
      const m = o.row.metric;
      const v = o.row.vals[o.i];
      const diff = v - o.row.refMean;
      items.push({
        title: `Kast ${o.i + 1}: ${m.label.toLowerCase()} avvek`,
        text: `${fmt(v, m)} jämfört med ditt snitt ${fmt(o.row.refMean, m)} (${diff > 0 ? '+' : ''}${fmt(diff, m)}, z = ${f1(o.z)}).`,
        evidence: 'research',
        sources: ['chen2026'],
        priority: 4 + Math.abs(o.z),
        tone: 'info',
      });
    }
  }

  // 6) Träffbild: förklara kastet som hamnade längst ifrån de andra i höjdled med release-fysiken.
  const hits = throws.map((t) => t.hit).filter((h) => h && !h.miss && Number.isFinite(h.dy));
  if (hits.length >= 2 && hits.length === throws.filter((t) => t.hit && !t.hit.miss).length) {
    const withHit = throws.filter((t) => t.hit && !t.hit.miss);
    const meanDy = withHit.reduce((a, t) => a + t.hit.dy, 0) / withHit.length;
    let odd = withHit[0];
    for (const t of withHit) if (Math.abs(t.hit.dy - meanDy) > Math.abs(odd.hit.dy - meanDy)) odd = t;
    const off = odd.hit.dy - meanDy; // mm
    const idx = throws.indexOf(odd);
    if (Math.abs(off) >= 25) {
      // Vilken release-parameter avvek mest åt "rätt" håll, omräknat till mm på tavlan?
      const others = withHit.filter((t) => t !== odd);
      const avg = (k) => others.reduce((a, t) => a + t.metrics[k], 0) / others.length;
      const cand = [
        { k: 'releaseAngle', name: 'utgångsvinkel', unit: '°', mm: (odd.metrics.releaseAngle - avg('releaseAngle')) * sens.perDeg * 10 },
        { k: 'releaseSpeed', name: 'fart', unit: 'm/s', mm: ((odd.metrics.releaseSpeed - avg('releaseSpeed')) / avg('releaseSpeed')) * 100 * sens.perPct * 10 },
        { k: 'releaseHeight', name: 'releasehöjd', unit: 'cm', mm: (odd.metrics.releaseHeight - avg('releaseHeight')) * 10 },
      ].filter((c) => Number.isFinite(c.mm) && Math.sign(c.mm) === Math.sign(off) && Math.abs(c.mm) >= 10);
      cand.sort((a, b) => Math.abs(b.mm) - Math.abs(a.mm));
      const dir = off > 0 ? 'högre' : 'lägre';
      let text = `Pil ${idx + 1} satt ${f0(Math.abs(off) / 10)} cm ${dir} än snittet av de andra.`;
      if (cand.length) {
        const c = cand[0];
        const diff = odd.metrics[c.k] - avg(c.k);
        text += ` Det stämmer med att ${c.name}en var ${diff > 0 ? 'högre' : 'lägre'} (${diff > 0 ? '+' : ''}${c.k === 'releaseSpeed' ? diff.toFixed(2).replace('.', ',') : f1(diff)} ${c.unit}), vilket enligt kastbanefysiken ensamt skulle flytta träffen ca ${f0(Math.abs(c.mm) / 10)} cm ${dir}. (Skillnaden i storlek beror på mätosäkerhet och att andra delar av kastet kompenserar.)`;
      } else {
        text += ' Inget release-värde förklarar skillnaden tydligt – det kan vara handledsknäppen (syns inte i 2D) eller mätosäkerhet.';
      }
      items.push({
        title: `Pil ${idx + 1} hamnade ${dir}`,
        text,
        evidence: cand.length ? 'physics' : 'data',
        sources: ['physics'],
        priority: 9 + Math.abs(off) / 20,
        tone: 'info',
      });
    }
  }

  // 7) Samband från din historik (kräver många kast med träffar).
  if (insights?.items?.length) {
    const it = insights.items[0];
    items.push({
      title: 'Från din historik',
      text: insightText(it) + (it.physics ? ' Det är vad fysiken förutsäger – den här parametern är värd att hålla jämn.' : ' Ett samband i dina data, inte bevisad orsak.'),
      evidence: it.physics ? 'physics' : 'data',
      sources: it.physics ? ['physics'] : [],
      priority: 6 + Math.abs(it.r) * 4,
      tone: 'info',
    });
  }

  items.sort((a, b) => b.priority - a.priority);
  const top = items.slice(0, 3);

  let headline;
  const bigRows = evaluation.rows.filter((r) => r.tier === 'big');
  if (!top.length || (top.every((i) => i.tone !== 'warn') && !bigRows.length)) {
    headline = usingReference ? 'Jämn runda – i linje med din referens' : 'Jämn runda';
    if (!top.length) {
      top.push({
        title: 'Bra konsekvens',
        text: 'Inga tydliga avvikelser den här rundan. Fortsätt likadant.',
        evidence: 'research',
        sources: ['nasu2014', 'chen2026'],
        priority: 0,
        tone: 'good',
      });
    }
  } else {
    headline = top[0].title;
  }

  return { headline, items: top, focusTip: FOCUS_TIP };
}

export function fmt(v, m) {
  if (!Number.isFinite(v)) return '–';
  const s = v.toFixed(m.dec).replace('.', ',');
  return `${s} ${m.unit}`;
}
