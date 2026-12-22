/**
 * Puts the app's files for phones on the website, with a list of sizes and checksums. The Android
 * app compares itself to this list and brings what changed (src/lib/appUpdate.ts).
 * Usage: node scripts/make-update.mjs <built app> <target folder>, with VITE_APP_BUILD set.
 */
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const [from, to] = process.argv.slice(2);
const build = Number(process.env.VITE_APP_BUILD);
if (!from || !to || !existsSync(join(from, 'index.html'))) throw new Error('usage: make-update.mjs <built app> <target folder>');
if (!build) throw new Error('VITE_APP_BUILD is missing: phones could not tell which version is newer');

// The service worker is for browsers. Phones have every file already.
const skip = /^(sw\.js|workbox-[^/]+\.js|_redirects)$/;
const names = readdirSync(from, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => join(e.parentPath, e.name).slice(from.length).replaceAll('\\', '/').replace(/^\//, ''))
  .filter((name) => !skip.test(name))
  .sort();

const files = {};
for (const name of names) {
  const data = readFileSync(join(from, name));
  files[name] = [data.length, createHash('sha256').update(data).digest('hex')];
  mkdirSync(dirname(join(to, name)), { recursive: true });
  cpSync(join(from, name), join(to, name));
}

const html = readFileSync(join(from, 'index.html'), 'utf8');
const wanted = [...html.matchAll(/(?:src|href)="\/([^"]+)"/g)].map((m) => m[1]);
const missing = wanted.filter((name) => !files[name]);
if (!wanted.length || missing.length) throw new Error(`index.html asks for files that are not here: ${missing.join(', ') || 'none found, was it built for "/"?'}`);
// The minifier writes the number in whichever form is shorter.
const forms = [String(build), `0x${build.toString(16)}`];
if (!names.some((n) => /^assets\/.*\.js$/.test(n) && forms.some((f) => readFileSync(join(from, n), 'utf8').includes(f)))) throw new Error('the built app does not carry its own number');

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const { since } = JSON.parse(readFileSync('scripts/app-shell.json', 'utf8'));
writeFileSync(join(to, 'update.json'), JSON.stringify({ build, version, needsApp: since, files }));
console.log(`Phone update ${version} (${build}): ${names.length} files, ${(Object.values(files).reduce((n, [size]) => n + size, 0) / 1_048_576).toFixed(1)} MB, works in app ${since} and newer.`);
