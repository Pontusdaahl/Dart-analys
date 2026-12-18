// Gör om en utvärderad runda till ett fåtal prioriterade feedback-punkter.
// Varje punkt har evidensnivå och källor (se js/knowledge.js och docs/KUNSKAPSBAS.md).

import { FOCUS_TIP } from '../knowledge.js';

const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1).replace('.', ',') : '–');
const f0 = (x) => (Number.isFinite(x) ? Math.round(x).toString() : '–');

/** Returnerar {headline, items: [{title, text, evidence, sources, priority, tone}], focusTip} */
export function buildFeedback(evaluation, throws) {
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
