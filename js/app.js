// Huvudprogram: välj video -> klicka ut träffar -> analysera varje bildruta -> resultat per runda.

import { createPoseLandmarker, createDemoLandmarker, detect } from './pose.js?v=202612211320';
import { ThrowDetector } from './analysis/detector.js?v=202612211320';
import { evaluateRound, buildReference } from './analysis/metrics.js?v=202612211320';
import { buildFeedback } from './analysis/feedback.js?v=202612211320';
import { enrichHit, computeInsights } from './analysis/insights.js?v=202612211320';
import { drawSkeleton, drawTrail, THROW_COLORS } from './ui/draw.js?v=202612211320';
import { BoardPicker } from './ui/board.js?v=202612211320';
import { renderRound, renderSession, renderKnowledge } from './ui/results.js?v=202612211320';
import { BOARD } from './knowledge.js?v=202612211320';

const $ = (s) => document.querySelector(s);
const DEBUG = new URLSearchParams(location.search).has('debug');

// ---------- Inställningar ----------
const SETTINGS_KEY = 'dartanalys.settings.v1';
const HISTORY_KEY = 'dartanalys.history.v1';
const defaults = { hand: 'right', heightCm: 180, darts: 3, target: 't20', oche: 'steel', model: 'full', slowmo: 1 };
const settings = { ...defaults, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };

let demoMode = false;

function analysisSettings() {
  if (demoMode) return { hand: 'right', heightCm: 180, ocheM: 2.37, targetHeightM: BOARD.bullHeight + BOARD.t20Offset, target: 't20' };
  return {
    hand: settings.hand,
    heightCm: +settings.heightCm || 180,
    ocheM: BOARD.oche[settings.oche] || 2.37,
    targetHeightM: BOARD.bullHeight + (settings.target === 'bull' ? 0 : BOARD.t20Offset),
    target: settings.target,
  };
}

function bindSettings() {
  const map = { hand: '#set-hand', heightCm: '#set-height', darts: '#set-darts', target: '#set-target', oche: '#set-oche', model: '#set-model', slowmo: '#set-slowmo' };
  for (const [k, sel] of Object.entries(map)) {
    const el = $(sel);
    el.value = String(settings[k]);
    el.addEventListener('change', () => {
      settings[k] = el.type === 'number' || k === 'slowmo' ? +el.value : el.value;
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    });
  }
}

// ---------- Historik ----------
const session = { rounds: loadHistory() };

function loadHistory() {
  try {
    const h = JSON.parse(localStorage.getItem(HISTORY_KEY) || '{}');
    return (h.rounds || []).map((r) => ({ ...r, throws: r.throws.map((t) => ({ ...t, thumbs: [] })) }));
  } catch {
    return [];
  }
}

function saveHistory() {
  const slim = session.rounds.filter((r) => !r.demo).map((r) => ({
    index: r.index, date: r.date, headline: r.headline, hits: r.hits, target: r.target, notes: r.notes,
    throws: r.throws.map((t) => ({
      tRelease: t.tRelease, direction: t.direction, metrics: t.metrics, path: t.path, release: t.release,
      back: t.back, phases: t.phases, quality: t.quality, excluded: !!t.excluded, hit: t.hit,
    })),
  }));
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify({ version: 1, rounds: slim }));
  } catch (e) {
    console.warn('Kunde inte spara historik', e);
  }
}

// ---------- Tillstånd ----------
let landmarker = null;
let currentModel = null;
let detector = null;
const video = $('#video');
const overlay = $('#overlay');
const octx = overlay.getContext('2d');
let running = false;
let cancelled = false;
let lastTs = 0;
let lastLm = null;
let lastSide = null;
let found = [];
let pendingFile = null;
let picker = null;
let editRound = null;

// Ringbuffert med små bilder för miniatyrer.
const SNAP_MAX = 64;
const snaps = [];
const snapPool = [];
let lastSnapT = -1;

// ---------- Start ----------
bindSettings();
$('#file-video').addEventListener('change', (e) => {
  const f = e.target.files?.[0];
  e.target.value = '';
  if (!f) return;
  demoMode = false;
  pendingFile = f;
  openMarking(null);
  // Ladda modellen i bakgrunden medan träffarna markeras.
  ensureModel().catch((err) => console.error(err));
});
$('#btn-demo').addEventListener('click', () => {
  demoMode = true;
  pendingFile = 'demo/demo.mp4';
  openMarking(null, 3);
});
$('#link-kb').addEventListener('click', (e) => { e.preventDefault(); openKnowledge(); });
$('#btn-history').addEventListener('click', openSession);
$('#btn-cancel').addEventListener('click', () => { cancelled = true; });
$('#btn-mark-undo').addEventListener('click', () => picker?.undo());
$('#btn-mark-miss').addEventListener('click', () => picker?.miss());
$('#btn-mark-skip').addEventListener('click', () => finishMarking([]));
if (DEBUG) $('#hud-debug').classList.remove('hidden');

function showScreen(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  hidePanels();
}

function hidePanels() {
  ['#results', '#session', '#kb'].forEach((s) => $(s).classList.add('hidden'));
}

let modelPromise = null;
let demoLandmarker = null;
async function activeLandmarker() {
  if (demoMode) return (demoLandmarker ||= await createDemoLandmarker());
  return ensureModel();
}

function ensureModel() {
  if (landmarker && landmarker.modelName === settings.model) return Promise.resolve(landmarker);
  if (modelPromise && modelPromise.modelName === settings.model) return modelPromise;
  const p = createPoseLandmarker(settings.model, (msg) => { $('#home-status').textContent = msg; }).then((lm) => {
    landmarker?.close?.();
    landmarker = lm;
    landmarker.modelName = settings.model;
    $('#home-status').textContent = '';
    return lm;
  });
  p.modelName = settings.model;
  modelPromise = p;
  return p;
}

// ---------- Markera träffar ----------
function openMarking(round, forceCount) {
  editRound = round;
  const count = forceCount || (round ? round.throws.filter((t) => !t.excluded).length || settings.darts : settings.darts);
  showScreen('mark');
  picker = new BoardPicker($('#board-picker'), {
    count,
    colors: THROW_COLORS,
    onChange: (hits) => updateMarkUi(hits, count),
    onZoom: (z) => { $('#mark-help').textContent = z ? 'Tryck exakt där pilen satt (Ångra = zooma ut).' : 'Tryck nära pilen – tavlan zoomar in – tryck exakt där den satt.'; },
    onDone: (hits) => setTimeout(() => finishMarking(hits), 500),
  });
  $('#btn-mark-skip').textContent = round ? 'Avbryt' : 'Hoppa över';
  $('#mark-demo').classList.toggle('hidden', !demoMode || !!round);
  updateMarkUi([], count);
}

function updateMarkUi(hits, count) {
  const done = hits.length >= count;
  $('#mark-title').textContent = done ? 'Klart!' : `Var satt pil ${hits.length + 1}?`;
  $('#mark-list').innerHTML = hits
    .map((h, i) => `<span><i style="background:${THROW_COLORS[i % THROW_COLORS.length]}"></i>${i + 1}: ${enrichHit(h, settings.target).label}</span>`)
    .join('') + (hits.length ? `<span>Summa ${hits.reduce((a, h) => a + enrichHit(h, settings.target).score, 0)}</span>` : '');
}

function finishMarking(hits) {
  if (editRound) {
    const r = editRound;
    editRound = null;
    if (hits.length) { r.hits = hits; pairHits(r); saveHistory(); }
    showScreen('analyze');
    showRound(r);
    return;
  }
  analyzeVideo(pendingFile, hits);
}

// ---------- Videoanalys ----------
async function analyzeVideo(file, hits) {
  showScreen('analyze');
  setHud('Laddar skelettmodell…', 'warn');
  $('#progress-bar').style.width = '0%';
  cancelled = false;
  found = [];
  snaps.length = 0;
  lastSnapT = -1;
  lastTs = 0;
  updateCount();
  let model;
  try {
    model = await activeLandmarker();
    video.srcObject = null;
    video.src = typeof file === 'string' ? file : URL.createObjectURL(file);
    video.muted = true;
    await new Promise((res, rej) => {
      if (video.readyState >= 1) return res();
      video.addEventListener('loadedmetadata', res, { once: true });
      video.addEventListener('error', () => rej(new Error('Videon kunde inte läsas (format?)')), { once: true });
    });
    overlay.width = video.videoWidth;
    overlay.height = video.videoHeight;
    currentModel = model;
    detector = new ThrowDetector(analysisSettings());
    setHud('Analyserar…', 'ok');
    running = true;
    if ('requestVideoFrameCallback' in HTMLVideoElement.prototype) await runPlayback();
    else await runSeeking();
    running = false;
    if (cancelled) { showScreen('home'); return; }
    const last = detector.flush();
    if (last) addThrow(last);
    finishRound(hits);
  } catch (err) {
    console.error(err);
    running = false;
    showScreen('home');
    $('#home-status').textContent = 'Kunde inte analysera: ' + (err?.message || err);
  }
}

/** Spelar upp videon långsamt och analyserar varje visad bildruta. Sänker farten om bildrutor hoppas över. */
function runPlayback() {
  return new Promise((resolve) => {
    let rate = 0.35;
    let lastPresented = -1;
    let seen = 0, dropped = 0;
    video.playbackRate = rate;
    video.currentTime = 0;
    const done = () => { video.pause(); resolve(); };
    video.addEventListener('ended', done, { once: true });
    const step = (now, meta) => {
      if (cancelled) { done(); return; }
      if (lastPresented >= 0 && meta.presentedFrames > lastPresented + 1) dropped += meta.presentedFrames - lastPresented - 1;
      lastPresented = meta.presentedFrames;
      seen++;
      processFrame(meta.mediaTime);
      if (seen % 15 === 0) {
        const dropRate = dropped / (seen + dropped);
        if (dropRate > 0.05 && rate > 0.06) { rate *= 0.7; video.playbackRate = rate; }
        else if (dropRate === 0 && rate < 1) { rate = Math.min(1, rate * 1.15); video.playbackRate = rate; }
        seen = 0; dropped = 0;
      }
      if (!video.ended) video.requestVideoFrameCallback(step);
    };
    video.requestVideoFrameCallback(step);
    video.play().catch(() => done());
  });
}

/** Reserv: stega genom videon med sökningar (1/60 s). */
async function runSeeking() {
  const dt = 1 / 60;
  for (let t = 0; t < video.duration && !cancelled; t += dt) {
    video.currentTime = t;
    await new Promise((r) => video.addEventListener('seeked', r, { once: true }));
    processFrame(t);
    await new Promise((r) => setTimeout(r, 0));
  }
}

function processFrame(mediaTime) {
  // Tid i verkliga sekunder (slow motion-videor spelas upp långsammare än verkligheten).
  const t = mediaTime / (demoMode ? 1 : settings.slowmo || 1);
  let ts = Math.round(performance.now());
  if (ts <= lastTs) ts = lastTs + 1;
  lastTs = ts;
  const lm = detect(currentModel, video, ts, mediaTime);
  const res = detector.push({ t, lm, w: video.videoWidth, h: video.videoHeight });
  lastLm = lm;
  lastSide = detector.tracker.prev?.side || null;
  storeSnap(t, lm, lastSide);
  drawLive(res);
  updateHud(res);
  if (video.duration) $('#progress-bar').style.width = `${Math.min(100, (100 * mediaTime) / video.duration).toFixed(1)}%`;
  if (res.throw) addThrow(res.throw);
  if (DEBUG && res.rejected) console.log('avvisat kast:', res.rejected.reason);
}

function storeSnap(t, lm, side) {
  if (t - lastSnapT < 1 / 45) return;
  lastSnapT = t;
  const sc = 420 / Math.max(video.videoWidth, video.videoHeight);
  const c = snapPool.pop() || document.createElement('canvas');
  c.width = Math.round(video.videoWidth * sc);
  c.height = Math.round(video.videoHeight * sc);
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
  snaps.push({ t, canvas: c, lm, side, sc });
  while (snaps.length > SNAP_MAX) snapPool.push(snaps.shift().canvas);
}

function thumbAt(t, color) {
  if (!snaps.length) return null;
  let best = snaps[0];
  for (const s of snaps) if (Math.abs(s.t - t) < Math.abs(best.t - t)) best = s;
  if (Math.abs(best.t - t) > 0.12) return null;
  const c = document.createElement('canvas');
  c.width = best.canvas.width;
  c.height = best.canvas.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(best.canvas, 0, 0);
  drawSkeleton(ctx, best.lm, best.side, best.sc, { armColor: color });
  return c;
}

function drawLive(res) {
  octx.clearRect(0, 0, overlay.width, overlay.height);
  if (lastLm) drawSkeleton(octx, lastLm, lastSide, 1, { armColor: res.status.busy ? '#f5b942' : '#4cc2ff' });
  const fr = detector.frames;
  const tEnd = fr.at(-1)?.t ?? 0;
  drawTrail(octx, fr.filter((f) => f.body && tEnd - f.t < 0.6).map((f) => f.body.W));
}

function setHud(txt, cls) {
  const st = $('#hud-status');
  st.className = 'pill ' + cls;
  st.querySelector('.txt').textContent = txt;
}

let lastHud = 0;
function updateHud(res) {
  const now = performance.now();
  if (now - lastHud < 150) return;
  lastHud = now;
  const s = res.status;
  if (!s.person) setHud('Ingen person i bild', 'bad');
  else if (!s.arm) setHud('Kastarmen syns inte', 'warn');
  else if (!Number.isFinite(s.cmPerPx)) setHud('Fötterna syns inte', 'warn');
  else setHud(s.busy ? 'Kast hittat – analyserar…' : 'Analyserar…', 'ok');
  $('#hud-checks').innerHTML = [[s.person, 'Person'], [s.arm, 'Kastarm'], [s.legs, 'Ben (skala)']]
    .map(([ok, l]) => `<span class="${ok ? '' : 'no'}">${ok ? '✓' : '✗'} ${l}</span>`).join('');
  if (DEBUG) {
    $('#hud-debug').textContent = [
      `t ${detector.frames.at(-1)?.t.toFixed(2)} s · rate ${video.playbackRate.toFixed(2)}`,
      `fart ${Number.isFinite(s.speed) ? (s.speed / 100).toFixed(2) : '–'} m/s`,
      `cm/px ${Number.isFinite(s.cmPerPx) ? s.cmPerPx.toFixed(3) : '–'} (${detector.scaleSource || '–'})`,
      `arm ${lastSide || '–'}${detector.tracker.swapped ? ' (bytt)' : ''} · ${currentModel?.delegate}`,
      'avvisade: ' + detector.rejections.slice(-3).map((r) => r.reason).join(' | '),
    ].join('\n');
  }
}

function updateCount() {
  $('#hud-count').textContent = `Kast ${found.length}/${demoMode ? 3 : settings.darts}`;
}

let flashTimer = 0;
function flash(msg) {
  const el = $('#hud-flash');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => el.classList.remove('show'), 1000);
}

function addThrow(th) {
  const color = THROW_COLORS[found.length % THROW_COLORS.length];
  th.thumbs = [
    thumbAt(th.tRelease + th.phases.takebackStart, color),
    thumbAt(th.tRelease + th.phases.back, color),
    thumbAt(th.tRelease, color),
  ];
  th.raw = detector.rawWindow(th.tRelease - 2.6, th.tRelease + 0.65);
  found.push(th);
  updateCount();
  flash(`Kast ${found.length} ✓`);
}

// ---------- Rundor ----------
function pairHits(round) {
  const included = round.throws.filter((t) => !t.excluded);
  round.throws.forEach((t) => { t.hit = null; });
  included.forEach((t, i) => { t.hit = enrichHit(round.hits?.[i], round.target); });
  const nh = round.hits?.length || 0;
  round.notes = [];
  if (nh && nh !== included.length) {
    round.notes.push(`${included.length} kast hittades i videon men ${nh} träffar markerades – träffarna kopplas i ordning. Ta bort feldetekterade kast eller ändra träffarna.`);
  }
}

function finishRound(hits) {
  const round = {
    index: (session.rounds.at(-1)?.index || 0) + 1,
    date: new Date().toISOString(),
    throws: found,
    hits,
    target: demoMode ? 't20' : settings.target,
    demo: demoMode,
  };
  found = [];
  if (!round.throws.length) {
    showScreen('home');
    $('#home-status').textContent = 'Inga kast hittades i videon. Kontrollera att hela kroppen syns från sidan och att du valt rätt kasthand. Prova gärna ?debug=1 i adressen.';
    return;
  }
  pairHits(round);
  session.rounds.push(round);
  saveHistory();
  showRound(round);
}

function previousThrows(round) {
  return session.rounds.filter((r) => r.index < round.index && !!r.demo === !!round.demo).flatMap((r) => r.throws.filter((t) => !t.excluded));
}

function showRound(round) {
  const prev = previousThrows(round);
  const reference = buildReference(prev);
  const included = round.throws.filter((t) => !t.excluded);
  const el = $('#results');
  if (!included.length) { el.innerHTML = '<p>Alla kast är bortvalda.</p>'; }
  const evaluation = evaluateRound(included, reference, analysisSettings());
  const insights = computeInsights([...prev, ...included]);
  const feedback = buildFeedback(evaluation, included, insights);
  round.headline = feedback.headline;
  renderRound(el, {
    round: { ...round, throws: included },
    evaluation,
    feedback,
    reference,
    refThrows: prev.slice(-12),
    settings: { ...settings, target: round.target || settings.target },
    notes: round.notes || [],
    handlers: {
      close: () => { hidePanels(); showScreen('home'); },
      session: openSession,
      editHits: () => openMarking(round),
      newVideo: () => { hidePanels(); showScreen('home'); $('#file-video').click(); },
    },
  });
  addExcludeControls(el, round);
  $('#session').classList.add('hidden');
  el.classList.remove('hidden');
  el.scrollTop = 0;
  saveHistory();
}

function addExcludeControls(el, round) {
  const box = document.createElement('div');
  box.className = 'res-actions';
  round.throws.forEach((t, i) => {
    const b = document.createElement('button');
    b.className = 'secondary';
    b.textContent = t.excluded ? `Ta med kast ${i + 1}` : `Ta bort kast ${i + 1} (feldetekterat)`;
    b.addEventListener('click', () => { t.excluded = !t.excluded; pairHits(round); showRound(round); });
    box.appendChild(b);
  });
  el.appendChild(box);
}

function openSession() {
  const el = $('#session');
  const all = session.rounds.flatMap((r) => r.throws.filter((t) => !t.excluded));
  renderSession(el, {
    rounds: session.rounds,
    insights: computeInsights(all),
    handlers: {
      close: () => el.classList.add('hidden'),
      export: exportSession,
      clear: () => {
        if (confirm('Radera all historik?')) { session.rounds = []; saveHistory(); openSession(); }
      },
      openRound: (idx) => { const r = session.rounds.find((x) => x.index === idx); if (r) { showScreen('analyze'); showRound(r); } },
    },
  });
  $('#results').classList.add('hidden');
  el.classList.remove('hidden');
  el.scrollTop = 0;
}

function openKnowledge() {
  const el = $('#kb');
  renderKnowledge(el, () => el.classList.add('hidden'));
  el.classList.remove('hidden');
}

function exportSession() {
  const data = {
    app: 'dart-analys',
    version: 2,
    exported: new Date().toISOString(),
    settings,
    analysisSettings: analysisSettings(),
    rounds: session.rounds.map((r) => ({
      index: r.index, date: r.date, headline: r.headline, hits: r.hits, target: r.target,
      throws: r.throws.map((t) => ({
        excluded: !!t.excluded, tRelease: t.tRelease, direction: t.direction, metrics: t.metrics,
        phases: t.phases, quality: t.quality, hit: t.hit, raw: t.raw,
      })),
    })),
  };
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `dart-session-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// Exponera för felsökning/test.
window.dartApp = { session, settings, showRound, analyzeVideo, get detector() { return detector; }, get running() { return running; } };
