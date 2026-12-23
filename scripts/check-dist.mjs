/** Runs after every build: fails when something the offline app needs is missing from the service worker. */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';

const need = [
  'index.html',
  'manifest.webmanifest',
  'engine/stockfish-19-lite-single.js',
  'engine/stockfish-19-lite-single.wasm',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
  ...(existsSync('dist/wallpapers')
    ? readdirSync('dist/wallpapers', { withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => `wallpapers/${e.name}`)
    : []),
  ...(existsSync('dist/wallpapers/thumbs')
    ? readdirSync('dist/wallpapers/thumbs', { withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => `wallpapers/thumbs/${e.name}`)
    : []),
  ...['dubrovny', 'maestro', 'staunty', 'kosal', 'royal', 'neon'].flatMap((set) =>
    ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'].map((p) => `pieces/${set}/${p}.svg`),
  ),
  ...['move', 'capture', 'check', 'castle', 'promote', 'premove', 'illegal', 'gameStart', 'gameEnd', 'lowTimeTick', 'blunderAlert', 'puzzleCorrect', 'puzzleWrong'].map((s) => `sounds/${s}.mp3`),
];
const problems = [];
const sw = existsSync('dist/sw.js') ? readFileSync('dist/sw.js', 'utf8') : '';
if (!sw) problems.push('dist/sw.js is missing');
for (const file of need) {
  if (!existsSync(`dist/${file}`)) problems.push(`dist/${file} is missing`);
  else if (sw && !sw.includes(file)) problems.push(`${file} is not in the offline cache`);
}
for (const file of readdirSync('dist/assets')) if (/\.(js|css|woff2)$/.test(file) && !sw.includes(file)) problems.push(`assets/${file} is not in the offline cache`);

// The minifier silently drops the glass blur when the prefixed property is written after the standard one.
const css = readdirSync('dist/assets')
  .filter((f) => f.endsWith('.css'))
  .map((f) => readFileSync(`dist/assets/${f}`, 'utf8'))
  .join('');
if (!/[;{]backdrop-filter:var\(--glass\)/.test(css)) problems.push('css: the blur of the glass look is missing');

const manifest = JSON.parse(readFileSync('dist/manifest.webmanifest', 'utf8'));
if (manifest.display !== 'standalone') problems.push('manifest: display must be standalone');
if (manifest.dir !== 'rtl' || manifest.lang !== 'ar') problems.push('manifest: must be Arabic, right to left');
if (!manifest.icons.some((i) => i.purpose === 'maskable')) problems.push('manifest: a maskable icon is required');

if (problems.length) {
  console.error(`\nOffline check failed:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
const size = (dir) => readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(`${dir}/${e.name}`) : statSync(`${dir}/${e.name}`).size), 0);
console.log(`Offline check passed. Whole app: ${(size('dist') / 1_048_576).toFixed(1)} MB.`);
