import { execSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';

const PKG = 'com.mox997.tarqia';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (c) => execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64e6 }).trim();
const soft = (c) => { try { return sh(c); } catch (e) { return `(${String(e.stderr || e.message).trim().split('\n')[0]})`; } };
mkdirSync('shots', { recursive: true });
const lines = [];
const say = (t) => { lines.push(t); console.log(t); };
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; say(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail === '' ? '' : `  [${detail}]`}`); };
let n = 0;
const shot = (name) => { const f = `shots/${String(++n).padStart(2, '0')}-${name}.png`; execSync(`adb exec-out screencap -p > ${f}`, { shell: '/bin/bash' }); };

/* The website */
let site = 'dist-a'; const hits = [];
createServer((q, r) => {
  let name = decodeURIComponent(q.url.split('?')[0]); if (name === '/') name = '/index.html';
  if (!site) return q.socket.destroy();
  hits.push(name); r.setHeader('Access-Control-Allow-Origin', '*');
  const f = `${site}${name}`; if (!existsSync(f)) return r.writeHead(404).end('no');
  const type = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', wasm: 'application/wasm', json: 'application/json' }[f.split('.').at(-1)]; if (type) r.setHeader('Content-Type', type); createReadStream(f).pipe(r);
}).listen(8080);

/* The page inside the app */
class Page {
  constructor(ws) { this.ws = ws; this.id = 0; this.wait = new Map(); this.log = []; ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) { this.wait.get(d.id)?.(d); this.wait.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') this.log.push('exception: ' + (d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text).slice(0, 300)); else if (d.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(d.params.type)) this.log.push(`${d.params.type}: ` + d.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300)); }; }
  send(method, params = {}) { const id = ++this.id; return new Promise((ok, no) => { const t = setTimeout(() => { this.wait.delete(id); no(new Error(`${method}: no answer`)); }, 30000); this.wait.set(id, (d) => { clearTimeout(t); d.error ? no(new Error(d.error.message)) : ok(d.result); }); this.ws.send(JSON.stringify({ id, method, params })); }); }
  async eval(expression) { const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; }
  async until(expression, ms = 30000) { const end = Date.now() + ms; let last; while (Date.now() < end) { try { last = await this.eval(expression); if (last) return last; } catch (e) { last = e.message; } await sleep(300); } return false; }
  click(text) { return this.eval(`(() => { const e = [...document.querySelectorAll('button,a,[role=radio]')].filter((x) => x.getClientRects().length && x.innerText.trim().includes(${JSON.stringify(text)})).at(-1); if (!e) return false; e.scrollIntoView({ block: 'center' }); e.click(); return true; })()`); }
  go(path) { return this.eval(`history.pushState({}, '', ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent('popstate')); true`).then(() => sleep(1200)); }
  text() { return this.eval('document.body.innerText'); }
  async tap(x, y) { await this.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(60); await this.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(150); }
}
let page;
async function connect(ms = 60000) {
  page?.ws.close(); page = undefined;
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const pid = soft(`adb shell pidof ${PKG}`);
    if (/^\d+$/.test(pid)) {
      soft(`adb forward tcp:9222 localabstract:webview_devtools_remote_${pid}`);
      try {
        const list = await (await fetch('http://127.0.0.1:9222/json', { signal: AbortSignal.timeout(3000) })).json();
        const t = list.find((p) => p.type === 'page' && p.url.startsWith('https://localhost'));
        if (t) { const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; }); page = new Page(ws); await page.send('Runtime.enable'); return page; }
      } catch { /* not up yet */ }
    }
    await sleep(500);
  }
  throw new Error('the app page did not appear');
}
const start = async () => { sh(`adb shell am start -W -n ${PKG}/.MainActivity`); await connect(); };
const stop = () => { page?.ws.close(); page = undefined; sh(`adb shell am force-stop ${PKG}`); };
const restart = async () => { stop(); await sleep(800); await start(); };
const mainOf = (dist) => readFileSync(`${dist}/index.html`, 'utf8').match(/assets\/index-[^"]*\.js/)[0];
const main = () => page.eval(`document.querySelector('script[type=module]')?.getAttribute('src')?.replace(/^\\//, '') ?? ''`);
const saved = () => page.eval(`localStorage.getItem('app-update')`);
const DRAWN = `document.querySelector('nav') !== null`;
const inStore = () => soft(`adb shell run-as ${PKG} ls files/updates`).replace(/\s+/g, ' ');
const kept = () => soft(`adb shell run-as ${PKG} cat shared_prefs/CapWebViewSettings.xml`).match(/serverBasePath">([^<]*)</)?.[1] ?? '';

const top = () => (soft('adb shell dumpsys activity activities').match(/(?:topResumedActivity|mResumedActivity|ResumedActivity)[=:].*?u0 ([\w.]+\/[\w.$]+)/) ?? [])[1] ?? '?';
const status = `[...document.querySelectorAll('[role=status]')].map((e) => e.innerText).join(' ')`;
const pending = () => page.eval(`Object.keys(localStorage).filter((k) => k.startsWith('dojo-google')).join()`);
const CHROME = 'com.android.chrome';
try {
  say(`Chrome on the phone: ${soft(`adb shell dumpsys package ${CHROME} | grep -m1 versionName`)}`);
  soft(`adb shell am set-debug-app --persistent ${CHROME}`); soft(`adb shell "echo 'chrome --disable-fre --no-default-browser-check --no-first-run' > /data/local/tmp/chrome-command-line"`);
  sh('adb install out/L.apk'); sh('adb logcat -c'); soft('adb reverse tcp:8080 tcp:8080');
  await start();
  check('first screen is the sign-in page', await page.until(`document.body.innerText.includes('أهلًا بعودتك')`, 60000)); await sleep(1200); shot('sign-in');
  check('the app knows its version', (await page.eval(`window.Capacitor.Plugins.App.getInfo().then((i) => i.version)`)) === '2.8.0');
  await page.click('الدخول بحساب Google'); await sleep(7000); const out = top(); shot('google-opened');
  check('Google opens outside the app', !out.startsWith(PKG) && out !== '?', out);
  const pid = soft(`adb shell pidof ${PKG}`); check('the app waits for its answer', (await pending()).includes('code-verifier'), await pending());
  sh(`adb shell am start -W -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d 'com.mox997.tarqia://login?code=00000000-0000-0000-0000-000000000000'`); await sleep(1500);
  check('the link brings the app back', top().startsWith(PKG), top()); check('the same running app, not a second one', soft(`adb shell pidof ${PKG}`) === pid);
  check('it used the code (a made-up one, so the server says no)', /انتهت محاولة/.test(String(await page.until(`${status}.includes('انتهت') && ${status}`, 20000))), await page.eval(status)); shot('back-in-app');
  check('nothing left waiting', (await pending()) === '', await pending());
  // Android may close the app while the browser is in front.
  await page.click('الدخول بحساب Google'); await sleep(4000); stop(); await sleep(800);
  sh(`adb shell am start -W -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d 'com.mox997.tarqia://login?code=00000000-0000-0000-0000-000000000001'`); await connect();
  check('started again by the link, it still uses the code', Boolean(await page.until(`${status}.includes('انتهت')`, 25000)), await page.eval(status));
  // The website's page in the phone's browser, and its button.
  await page.click('الدخول بحساب Google'); await sleep(3500);
  if (soft(`adb shell pm path ${CHROME}`).startsWith('package:')) {
    sh(`adb shell am force-stop ${CHROME}`); sh(`adb shell am start -W -a android.intent.action.VIEW -d 'http://localhost:8080/?code=00000000-0000-0000-0000-000000000002' ${CHROME}`); await sleep(9000); shot('website-page'); say(`      in front: ${top()}`);
    if (!top().startsWith(PKG)) {
      soft('adb forward tcp:9333 localabstract:chrome_devtools_remote'); const list = await (await fetch('http://127.0.0.1:9333/json')).json(); const t = list.find((p) => p.type === 'page' && p.url.includes('code=')); say(`      ${t?.url} ${t?.title}`);
      const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; }); const web = new Page(ws); say(`      ${(await web.text()).replace(/\n+/g, ' | ')}`);
      const at = await web.eval(`(() => { const r = [...document.querySelectorAll('a')].find((a) => a.innerText.includes('افتح التطبيق')).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`); await web.tap(at.x, at.y); await sleep(4000); ws.close();
    }
    check('its button opens the app', top().startsWith(PKG), top()); shot('after-button'); check('and the code arrives', Boolean(await page.until(`${status}.includes('انتهت')`, 20000)), await page.eval(status));
  } else say('      no Chrome on this phone');
  // Past the first screen.
  await page.click('جرّب بدون حساب'); await page.until(`document.body.innerText.includes('ما مستواك الآن')`); await sleep(600); shot('level'); await page.click('1500'); await sleep(400); await page.click('ابدأ التدريب'); check('home page', await page.until(DRAWN)); await sleep(1500); shot('home');
  say(`      page messages: ${[...new Set(page.log)].slice(0, 6).join(' | ') || 'none'}`);
} catch (error) {
  failed++; say(`STOPPED  ${error.stack ?? error}`); try { shot('stopped'); say((await page.text()).slice(0, 600)); say(page.log.slice(-8).join('\n')); } catch { /* no page */ }
}

say(`\n${failed ? `${failed} problem(s)` : 'ALL PASSED'}`);
writeFileSync('shots/report.txt', lines.join('\n') + '\n');
writeFileSync('shots/logcat.txt', soft('adb logcat -d -t 4000').split('\n').filter((l) => /capacitor|chromium|AndroidRuntime|mox997/i.test(l)).slice(-400).join('\n'));
process.exit(failed ? 1 : 0);
