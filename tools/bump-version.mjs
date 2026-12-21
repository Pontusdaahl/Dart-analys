// Sätter ?v=<version> på alla lokala importer och på css/js i index.html,
// så att webbläsaren inte blandar gamla och nya filer ur cachen efter en uppdatering.
// Kör: node tools/bump-version.mjs   (före varje commit som ändrar appen)
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const v = new Date().toISOString().replace(/\D/g, '').slice(0, 12);

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.js') ? [p] : [];
  });
}

for (const file of walk(join(root, 'js'))) {
  const src = readFileSync(file, 'utf8');
  const out = src.replace(/(from\s+['"])(\.{1,2}\/[^'"?]+\.js)(\?v=\w+)?(['"])/g, `$1$2?v=${v}$4`);
  if (out !== src) writeFileSync(file, out);
}
const idx = join(root, 'index.html');
writeFileSync(idx, readFileSync(idx, 'utf8').replace(/(href="css\/app\.css|src="js\/app\.js)(\?v=\w+)?"/g, `$1?v=${v}"`));
console.log('version', v);
