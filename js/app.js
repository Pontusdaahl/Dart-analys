// Huvudprogram: kamera/video -> skelett -> kastdetektering -> resultat per runda.

import { createPoseLandmarker, detect } from './pose.js';
import { ThrowDetector } from './analysis/detector.js';
import { evaluateRound, buildReference } from './analysis/metrics.js';
import { buildFeedback } from './analysis/feedback.js';
import { drawSkeleton, drawTrail, THROW_COLORS } from './ui/draw.js';
import { renderRound, renderSession, renderKnowledge } from './ui/results.js';
import { BOARD } from './knowledge.js';

const $ = (s) => document.querySelector(s);
const DEBUG = new URLSearchParams(location.search).has('debug');

// ---------- Inställningar ----------
const SETTINGS_KEY = 'dartanalys.settings.v1';
const defaults = { hand: 'right', heightCm: 180, darts: 3, target: 't20', oche: 'steel', model: 'full' };
let settings = { ...defaults, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') };

function analysisSettings() {
  return {
    hand: settings.hand,
    heightCm: +settings.heightCm || 180,
    ocheM: BOARD.oche[settings.oche] || 2.37,
    targetHeightM: BOARD.bullHeight + (settings.target === 'bull' ? 0 : BOARD.t20Offset),
    target: settings.target,
  };
}

function bindSettings() {
  const map = { hand: '#set-hand', heightCm: '#set-height', darts: '#set-darts', target: '#set-target', oche: '#set-oche', model: '#set-model' };
  for (const [k, sel] of Object.entries(map)) {
    const el = $(sel);
    el.value = settings[k];
    el.addEventListener('change', () => {
      settings[k] = el.type === 'number' ? +el.value : el.value;
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
      detector?.setSettings(analysisSettings());
    });
  }
}

// ---------- Tillstånd ----------
let landmarker = null;
let detector = null;
let video = $('#video');
let overlay = $('#overlay');
let octx = overlay.getContext('2d');
let running = false;
let source = 'camera';
let stream = null;
let wakeLock = null;
let lastTs = 0;
let fpsEst = 0;
let lastFrameT = 0;
let lastLm = null;
let lastSide = null;

const session = { rounds: [], started: new Date().toISOString() };
let current = []; // kast i pågående runda
let shownRound = null;

// Ringbuffert med små bilder för miniatyrer (ca 1,8 s).
const SNAP_MAX = 64;
const snaps = [];
const snapPool = [];
let lastSnapT = -1;

// ---------- Start ----------
bindSettings();
$('#btn-camera').addEventListener('click', () => start('camera'));
$('#file-video').addEventListener('change', (e) => {
  const f = e.target.files?.[0];
  if (f) start('file', f);
});
$('#link-kb').addEventListener('click', (e) => { e.preventDefault(); openKnowledge(); });
$('#btn-stop').addEventListener('click', stop);
$('#btn-undo').addEventListener('click', undoThrow);
$('#btn-show').addEventListener('click', () => { if (session.rounds.length) showRound(session.rounds.at(-1)); else flash('Inga rundor än'); });
$('#btn-session').addEventListener('click', openSession);
if (DEBUG) $('#hud-debug').classList.remove('hidden');

function setStatus(msg) { $('#setup-status').textContent = msg; }

async function start(src, file) {
  source = src;
  try {
    if (!landmarker || landmarker.modelName !== settings.model) {
      landmarker?.close?.();
      landmarker = await createPoseLandmarker(settings.model, setStatus);
      landmarker.modelName = settings.model;
    }
    setStatus('Startar video…');
    if (src === 'camera') {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } },
      });
      video.srcObject = stream;
      video.loop = false;
    } else {
      video.srcObject = null;
      video.src = URL.createObjectURL(file);
      video.loop = false;
      video.playbackRate = 0.5; // långsammare uppspelning = fler analyserade bilder per sekund video
    }
    await video.play();
    await new Promise((r) => (video.readyState >= 2 ? r() : video.addEventListener('loadeddata', r, { once: true })));
    overlay.width = video.videoWidth;
    overlay.height = video.videoHeight;
    detector = new ThrowDetector(analysisSettings());
    current = [];
    snaps.length = 0;
    lastTs = 0;
    lastFrameT = -1;
    fpsEst = 0;
    showScreen('live');
    updateCount();
    running = true;
    requestWakeLock();
    scheduleFrame();
    setStatus('');
    if (src === 'file') video.addEventListener('ended', () => { flash('Videon är slut'); if (current.length) finishRound(); }, { once: true });
  } catch (err) {
    console.error(err);
    setStatus('Kunde inte starta: ' + (err?.message || err));
  }
}

function stop() {
  running = false;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.pause();
  wakeLock?.release?.();
  hidePanels();
  showScreen('setup');
}

async function requestWakeLock() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* inte kritiskt */ }
}

function showScreen(id) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
}

// ---------- Bildloop ----------
function scheduleFrame() {
  if (!running) return;
  if ('requestVideoFrameCallback' in HTMLVideoElement.prototype) video.requestVideoFrameCallback(onFrame);
  else requestAnimationFrame(() => onFrame(performance.now(), { mediaTime: video.currentTime }));
}

function onFrame(now, meta) {
  if (!running) return;
  try {
    // Tid i sekunder: videons egen tid (stämmer även vid långsam uppspelning).
    // Kamera: bildens fångsttid om webbläsaren ger den, annars visningstid.
    const t = source === 'file' ? meta.mediaTime ?? video.currentTime : (meta.captureTime ?? meta.expectedDisplayTime ?? now) / 1000;
    if (t <= lastFrameT) { scheduleFrame(); return; }
    let ts = Math.round(performance.now());
    if (ts <= lastTs) ts = lastTs + 1;
    lastTs = ts;
    const lm = detect(landmarker, video, ts);
    const dt = t - lastFrameT;
    if (dt > 0 && dt < 1) fpsEst = fpsEst ? fpsEst * 0.9 + (1 / dt) * 0.1 : 1 / dt;
    lastFrameT = t;

    const res = detector.push({ t, lm, w: video.videoWidth, h: video.videoHeight });
    lastLm = lm;
    lastSide = detector.tracker.prev?.side || null;
    storeSnap(t, lm, lastSide);
    drawLive(res);
    updateHud(res);
    if (res.throw) onThrow(res.throw);
    if (DEBUG && res.rejected) console.log('avvisat kast:', res.rejected.reason);
  } catch (err) {
    console.error(err);
  }
  scheduleFrame();
}

function storeSnap(t, lm, side) {
  const fpsCap = 1 / 40;
  if (t - lastSnapT < fpsCap) return;
  lastSnapT = t;
  const maxDim = 420;
  const sc = maxDim / Math.max(video.videoWidth, video.videoHeight);
  let c = snapPool.pop();
  if (!c) c = document.createElement('canvas');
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
  // Handledens spår senaste 0,6 s.
  const fr = detector.frames;
  const tEnd = fr.at(-1)?.t ?? 0;
  const pts = fr.filter((f) => f.body && tEnd - f.t < 0.6).map((f) => f.body.W);
  drawTrail(octx, pts);
}

let lastHud = 0;
function updateHud(res) {
  const now = performance.now();
  if (now - lastHud < 150) return;
  lastHud = now;
  const s = res.status;
  const st = $('#hud-status');
  let cls = 'ok', txt = 'Redo – kasta!';
  if (!s.person) { cls = 'bad'; txt = 'Ingen person i bild'; }
  else if (!s.arm) { cls = 'warn'; txt = 'Kastarmen syns inte'; }
  else if (!Number.isFinite(s.cmPerPx)) { cls = 'warn'; txt = 'Visa hela kroppen'; }
  else if (s.busy) { cls = 'ok'; txt = 'Analyserar kast…'; }
  st.className = 'pill ' + cls;
  st.querySelector('.txt').textContent = txt;
  const checks = [
    [s.person, 'Person'],
    [s.arm, 'Kastarm'],
    [s.legs, 'Ben (skala)'],
    [fpsEst >= 25, `${Math.round(fpsEst)} bilder/s`],
  ];
  $('#hud-checks').innerHTML = checks.map(([ok, l]) => `<span class="${ok ? '' : 'no'}">${ok ? '✓' : '✗'} ${l}</span>`).join('') +
    (detector.direction ? `<span>Tavlan ${detector.direction > 0 ? '→' : '←'}</span>` : '');
  if (DEBUG) {
    $('#hud-debug').textContent = [
      `fart ${Number.isFinite(s.speed) ? (s.speed / 100).toFixed(2) : '–'} m/s`,
      `cm/px ${Number.isFinite(s.cmPerPx) ? s.cmPerPx.toFixed(3) : '–'} (${detector.scaleSource || '–'})`,
      `arm ${lastSide || '–'}${detector.tracker.swapped ? ' (bytt)' : ''}`,
      `modell ${landmarker.delegate}`,
      'avvisade: ' + detector.rejections.slice(-3).map((r) => r.reason).join(' | '),
    ].join('\n');
  }
}

function updateCount() {
  $('#hud-count').textContent = `Kast ${current.length}/${settings.darts}`;
}

let flashTimer = 0;
function flash(msg) {
  const el = $('#hud-flash');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => el.classList.remove('show'), 1200);
}

// ---------- Kast och rundor ----------
function onThrow(th) {
  // Ett nytt kast medan resultatet visas = ny runda: stäng resultatet.
  if (!$('#results').classList.contains('hidden')) hidePanels();
  const i = current.length;
  const color = THROW_COLORS[i % THROW_COLORS.length];
  th.thumbs = [
    thumbAt(th.tRelease + th.phases.takebackStart, color),
    thumbAt(th.tRelease + th.phases.back, color),
    thumbAt(th.tRelease, color),
  ];
  th.raw = detector.rawWindow(th.tRelease - 2.6, th.tRelease + 0.65);
  th.id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  current.push(th);
  updateCount();
  flash(`Kast ${current.length} ✓`);
  if (current.length >= settings.darts) setTimeout(finishRound, 350);
}

function undoThrow() {
  if (!current.length) { flash('Inget kast att ångra'); return; }
  current.pop();
  updateCount();
  flash('Kast borttaget');
}

function finishRound() {
  if (!current.length) return;
  const round = { index: session.rounds.length + 1, throws: current, excluded: [] };
  current = [];
  updateCount();
  session.rounds.push(round);
  showRound(round);
}

function previousThrows(round) {
  return session.rounds.filter((r) => r.index < round.index).flatMap((r) => r.throws.filter((t) => !t.excluded));
}

function showRound(round) {
  const prev = previousThrows(round);
  const reference = buildReference(prev);
  const included = round.throws.filter((t) => !t.excluded);
  if (!included.length) { flash('Alla kast är bortvalda'); return; }
  const evaluation = evaluateRound(included, reference, analysisSettings());
  const feedback = buildFeedback(evaluation, included);
  round.headline = feedback.headline;
  shownRound = round;
  const el = $('#results');
  renderRound(el, {
    round: { ...round, throws: included },
    evaluation,
    feedback,
    reference,
    refThrows: prev.slice(-12),
    settings,
    handlers: {
      close: hidePanels,
      session: openSession,
    },
  });
  // Lista över bortvalda/tillvalda kast.
  addExcludeControls(el, round);
  $('#session').classList.add('hidden');
  el.classList.remove('hidden');
  el.scrollTop = 0;
}

function addExcludeControls(el, round) {
  const box = document.createElement('div');
  box.className = 'res-actions';
  round.throws.forEach((t, i) => {
    const b = document.createElement('button');
    b.className = 'secondary';
    b.textContent = t.excluded ? `Ta med kast ${i + 1}` : `Ta bort kast ${i + 1} (feldetekterat)`;
    b.addEventListener('click', () => { t.excluded = !t.excluded; showRound(round); });
    box.appendChild(b);
  });
  el.appendChild(box);
}

function hidePanels() {
  ['#results', '#session', '#kb'].forEach((s) => $(s).classList.add('hidden'));
}

function openSession() {
  const el = $('#session');
  renderSession(el, {
    rounds: session.rounds,
    handlers: {
      close: () => el.classList.add('hidden'),
      export: exportSession,
      clear: () => {
        if (confirm('Rensa alla rundor i sessionen?')) { session.rounds = []; current = []; updateCount(); openSession(); }
      },
      openRound: (idx) => { const r = session.rounds.find((x) => x.index === idx); if (r) showRound(r); },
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
    version: 1,
    exported: new Date().toISOString(),
    settings,
    analysisSettings: analysisSettings(),
    video: { width: video.videoWidth, height: video.videoHeight, source },
    rounds: session.rounds.map((r) => ({
      index: r.index,
      headline: r.headline,
      throws: r.throws.map((t) => ({
        excluded: !!t.excluded,
        tRelease: t.tRelease,
        direction: t.direction,
        metrics: t.metrics,
        phases: t.phases,
        quality: t.quality,
        raw: t.raw,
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
window.dartApp = { session, get detector() { return detector; }, settings, showRound, finishRound };
