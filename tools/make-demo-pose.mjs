// Skapar demo/demo-pose.json: landmärken för en simulerad spelare (3 kast, 60 bilder/s).
// Kör: node tools/make-demo-pose.mjs  (därefter: python3 tools/render-demo.py)
import { writeFileSync } from 'node:fs';
import { simulateSession } from '../tests/sim.js';

const fps = 60;
const sim = simulateSession({
  nThrows: 3, seed: 21, fps, noisePx: 0.6,
  variation: { elbowMin: 4, elbowDriftCm: 1.5, speedScale: 0.05, headMoveCm: 0.8 },
});
// Jämna tidssteg för videon: ta närmaste simulerade bildruta för varje videobildruta.
const total = sim.frames.at(-1).t;
const frames = [];
let j = 0;
for (let i = 0; i * (1 / fps) <= total; i++) {
  const t = i / fps;
  while (j < sim.frames.length - 1 && Math.abs(sim.frames[j + 1].t - t) <= Math.abs(sim.frames[j].t - t)) j++;
  frames.push(sim.frames[j].lm.map((p) => [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10, +p.v.toFixed(2)]));
}
const releases = sim.throws.map((p) => +(p.tAcc + 0.6 * (p.tEnd - p.tAcc)).toFixed(3));
writeFileSync(new URL('../demo/demo-pose.json', import.meta.url), JSON.stringify({ fps, width: 720, height: 1280, releases, frames }));
console.log('bildrutor', frames.length, 'release', releases);
