/**
 * The built Windows app, tried on a real Windows machine (.github/workflows/windows-release.yml):
 *   1. a new player: install, open, and they're in as a guest, the same one after a restart
 *   2. nothing the public version has is missing from this build
 *   3. an update: the public version installed, updated by its own updater to this build, and opened again
 * Our server's address is pointed at this machine and the app gets no other addresses, so nothing here is counted as a
 * player. For a throwaway machine only: it installs, uninstalls and deletes the app's settings.
 *
 *   node scripts/windows/smoke.mjs <version>     (after npm run desktop:build, with the release files in out/)
 */
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { appendFileSync, createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';

if (process.platform !== 'win32' || !process.env.GITHUB_ACTIONS) throw new Error('Only on a GitHub Windows machine: this deletes the app and its settings.');
const VERSION = process.argv[2];
const OUT = path.resolve('out'), SHOTS = path.resolve('smoke');
mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  ${JSON.stringify(detail)}`}`); };
const until = async (what, ms, fn) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(1000)) { const v = await fn(); if (v) return v; }
  throw new Error(`Gave up waiting for: ${what}`);
};

const SERVER = 'quest-compendium-890629309063.us-east1.run.app';
appendFileSync('C:\\Windows\\System32\\drivers\\etc\\hosts', `\r\n127.0.0.1 ${SERVER}\r\n`);

const EXE = 'Quest Compendium.exe';
const PROGRAMS = path.join(process.env.LOCALAPPDATA, 'Programs');
const findExe = () => {
  for (const base of [PROGRAMS, process.env.ProgramFiles]) for (const d of existsSync(base) ? readdirSync(base) : []) {
    const f = path.join(base, d, EXE);
    if (existsSync(f)) return f;
  }
  return null;
};
const installed = () => { const f = findExe(); return f ? execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Item '${f}').VersionInfo.ProductVersion`]).toString().trim() : ''; };
const stop = async () => { spawnSync('taskkill', ['/F', '/T', '/IM', EXE]); await sleep(2000); };
const install = (file) => { const r = spawnSync(file, ['/S', '/currentuser'], { timeout: 180000 }); if (r.status !== 0) throw new Error(`${file} ended with ${r.status} ${r.error || ''}`); };
// (Windows holds on to a folder for a few seconds after what ran in it has ended.)
const GONE = { recursive: true, force: true, maxRetries: 20, retryDelay: 500 };
const wipe = async () => {
  await stop();
  const f = findExe();
  if (f) { spawnSync(path.join(path.dirname(f), 'Uninstall Quest Compendium.exe'), ['/S', '/currentuser', `_?=${path.dirname(f)}`], { timeout: 120000 }); rmSync(path.dirname(f), GONE); }
  for (const d of readdirSync(process.env.APPDATA)) if (/^quest.compendium$/i.test(d)) rmSync(path.join(process.env.APPDATA, d), GONE);
};

/** Every file of the installed app, those inside app.asar too, without the built files' changing hashes. */
function files() {
  const root = path.dirname(findExe()), out = new Set();
  const add = (f) => out.add(f.replaceAll('\\', '/').replace(/-[\w-]{8}(\.(?:js|css|woff2?|webp|png|svg|wasm)(?:\.map)?)$/, '-*$1').replace(/workbox-\w+/, 'workbox-*'));
  for (const f of readdirSync(root, { recursive: true, withFileTypes: true })) if (f.isFile()) add(path.relative(root, path.join(f.parentPath, f.name)));
  const asar = readFileSync(path.join(root, 'resources', 'app.asar'));
  const walk = (dir, at) => { for (const [name, x] of Object.entries(dir.files)) if (x.files) walk(x, `${at}/${name}`); else add(`${at}/${name}`); };
  walk(JSON.parse(asar.subarray(16, 16 + asar.readUInt32LE(12)).toString()), 'app.asar');
  return out;
}

/** Opens the app and connects to its panel. */
async function open(env = {}) {
  const log = [];
  const app = spawn(findExe(), ['--remote-debugging-port=9333', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'], { env: { ...process.env, ELECTRON_ENABLE_LOGGING: '1', ...env } });
  for (const s of [app.stdout, app.stderr]) s.on('data', (b) => log.push(String(b)));
  let ws;
  const page = async () => {
    const list = await fetch('http://127.0.0.1:9333/json').then((r) => r.json()).catch(() => []);
    return list.find((t) => t.type === 'page' && /dist\/index\.html$/.test(t.url.split('#')[0]) && !/#/.test(t.url));
  };
  const target = await until('the panel', 60000, page).catch((e) => { console.log(log.join('').slice(-3000)); throw e; });
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let n = 0; const waiting = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); waiting.get(d.id)?.(d.result); waiting.delete(d.id); };
  const send = (method, params = {}) => new Promise((ok) => { waiting.set(++n, ok); ws.send(JSON.stringify({ id: n, method, params })); });
  const look = async () => (await send('Runtime.evaluate', { returnByValue: true, expression: `({
    wall: !!document.querySelector('.folio-auth'), guest: localStorage.getItem('quest_guest_session'),
    signIn: [...document.querySelectorAll('button')].some((b) => /sign up/i.test(b.innerText)),
    text: document.body.innerText.replace(/\\s+/g, ' ').slice(0, 400), ready: document.querySelectorAll('button').length > 5 })` }))?.result?.value;
  const shot = async (name) => { const r = await Promise.race([send('Page.captureScreenshot'), sleep(8000)]); if (r?.data) writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(r.data, 'base64')); };
  await until('the first screen', 60000, async () => (await look())?.ready);
  await sleep(4000); // signed out or not is known a moment later
  return { look, shot, log };
}

// 1. A new player.
install(path.join(OUT, `Quest-Compendium-Setup-${VERSION}.exe`));
check('installs', installed().startsWith(VERSION), installed());
const built = files();
let app = await open();
const first = await app.look();
await app.shot('new-player');
console.log('On screen:', first.text);
check('a new player is in the app as a guest, no sign-in window', !first.wall && /^guest_/.test(first.guest || ''), first);
check('Sign up / Sign in is at the top', first.signIn, first);
await stop();
app = await open();
const again = await app.look();
check('the same guest after a restart', !again.wall && again.guest === first.guest, again);

// 2 and 3. The public version: what it has, then its update to this one.
await wipe();
check('uninstalled', !findExe(), findExe());
const pub = await fetch('https://github.com/TuriusX/Quest-Compendium/releases/latest/download/latest.yml').then((r) => r.text());
const old = /^version: (.+)$/m.exec(pub)[1].trim();
const setup = path.resolve('public-version.exe');
writeFileSync(setup, Buffer.from(await fetch('https://github.com/TuriusX/Quest-Compendium/releases/latest/download/Quest-Compendium-Setup.exe').then((r) => r.arrayBuffer())));
install(setup);
check(`the public version (${old}) installs`, installed().startsWith(old), installed());
const had = files();
const gone = [...had].filter((f) => !built.has(f)), added = [...built].filter((f) => !had.has(f));
console.log(`Files: ${built.size} built, ${had.size} public; new: ${added.slice(0, 20).join(', ') || 'none'}`);
check('nothing the public version has is missing', !gone.length, gone.slice(0, 30));
const feed = http.createServer((q, r) => {
  const f = path.join(OUT, path.basename(decodeURIComponent(q.url.split('?')[0])));
  if (!existsSync(f)) { r.writeHead(404); return r.end(); }
  const size = statSync(f).size, m = /^bytes=(\d+)-(\d+)$/.exec(q.headers.range || '');
  if (m) { r.writeHead(206, { 'content-range': `bytes ${m[1]}-${m[2]}/${size}`, 'content-length': m[2] - m[1] + 1 }); return createReadStream(f, { start: +m[1], end: +m[2] }).pipe(r); }
  r.writeHead(200, { 'content-length': size }); createReadStream(f).pipe(r);
}).listen(8093);
if (old !== VERSION) {
  app = await open({ QC_UPDATE_FEED: 'http://127.0.0.1:8093/', QC_UPDATE_DELAY_MS: '15000', QC_UPDATE_TEST_INSTALL: '1' });
  await app.shot('public-version');
  await until('the update', 180000, () => { try { return installed().startsWith(VERSION); } catch { return false; } })
    .catch(() => console.log(app.log.join('').split('\n').filter((l) => l.includes('[update]')).join('\n')));
  await sleep(8000); // the installer finishes, and starts the app again
  check(`${old} updates itself to ${VERSION}`, installed().startsWith(VERSION), installed());
  await stop();
  app = await open();
  const after = await app.look();
  await app.shot('after-update');
  check('and opens as a guest where nobody had signed in', !after.wall && /^guest_/.test(after.guest || ''), after);
}
await stop();
feed.close();
console.log(failed ? `${failed} failed` : 'All passed');
process.exit(failed ? 1 : 0);
