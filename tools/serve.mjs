/** Serves the ready-made app in ../dist on this computer only. Used by start-dojo.bat when Node is installed. */
import { exec } from 'node:child_process';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// The port must not change: the browser keeps the training data per address.
const PORT = 4180;
const URL_ = `http://localhost:${PORT}/`;
const ROOT = resolve(fileURLToPath(new URL('../dist', import.meta.url)));
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const openBrowser = () => {
  if (process.env.DOJO_NO_BROWSER) return;
  const command = process.platform === 'win32' ? `start "" "${URL_}"` : process.platform === 'darwin' ? `open "${URL_}"` : `xdg-open "${URL_}"`;
  exec(command, () => undefined);
};

if (!existsSync(join(ROOT, 'index.html'))) {
  console.error('The "dist" folder is missing. Run: npm install, then: npm run build');
  process.exit(1);
}

const server = createServer((request, response) => {
  let path = '/';
  try {
    path = decodeURIComponent(new URL(request.url ?? '/', URL_).pathname);
  } catch {
    /* A malformed address gets the start page. */
  }
  let file = resolve(join(ROOT, path));
  const inside = file === ROOT || file.startsWith(ROOT + sep);
  if (!inside || !existsSync(file) || !statSync(file).isFile()) {
    // Pages such as /play live inside the app; a missing real file is an error.
    if (extname(path)) {
      response.writeHead(404).end();
      return;
    }
    file = join(ROOT, 'index.html');
  }
  response.writeHead(200, { 'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', 'content-length': statSync(file).size, 'cache-control': 'no-cache' });
  if (request.method === 'HEAD') response.end();
  else createReadStream(file).pipe(response);
});

server.on('error', async (error) => {
  const mine = await fetch(`${URL_}manifest.webmanifest`).then((r) => r.ok, () => false);
  if (error.code === 'EADDRINUSE' && mine) {
    openBrowser(); // Already running in another window.
    process.exit(0);
  }
  console.error(`Could not start on port ${PORT}: ${error.message}`);
  process.exit(1);
});

server.listen(PORT, 'localhost', () => {
  console.log(`\n  Luffy Chess is running:  ${URL_}\n\n  Keep this window open while you train.\n  After installing the app from the browser, you can close it.\n`);
  openBrowser();
});
