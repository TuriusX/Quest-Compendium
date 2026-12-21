// Run: npm run test:sync   (or: npx tsx tests/safeRoutes.test.ts)
// Audit, Dec 21 2026: an error in one request is answered and stays there; the server keeps going (safeRoutes.ts).
import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { readFileSync } from 'node:fs';
import { answerRouteErrors, logLostErrors } from '../safeRoutes';

// Without the fix, the first of these requests ends this process (Node's default for a lost error).
const app = express();
answerRouteErrors(app);
app.use(express.json());
const signedIn = async (req: any, _res: any, next: any) => { req.who = 'me'; next(); };
app.use('/broken-guard', async () => { throw new Error('guard'); });
app.post('/chat', signedIn, async (req, res) => { res.json({ game: String(req.body.name) }); });
app.get(['/a', '/b'], [signedIn], async (req: any, res: any) => { await null; if (req.path === '/b') throw new Error('store down'); res.json({ who: req.who }); });
app.get('/plain', () => { throw new Error('plain'); });
app.get('/stream', async (_req, res) => { res.write('{"t":"text"}\n'); await null; throw new Error('halfway'); });
app.get('/done', async (_req, res) => { res.json({ ok: 1 }); throw new Error('after the answer'); });
const router = express.Router();
router.get('/in', (_req, res) => { res.json({ router: true }); });
app.use('/r', router);
app.set('trust proxy', 1);
assert.equal(app.get('trust proxy'), 1); // reading a setting still works
app.use((err: any, _req: any, res: any, _next: any) => { res.status(500).json({ error: 'handler: ' + err.message }); });

const quiet = console.error; const logged: string[] = [];
console.error = (...a: any[]) => { logged.push(a.map(String).join(' ')); };
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const get = async (path: string, init?: RequestInit) => { const r = await fetch(base + path, init); return { status: r.status, text: await r.text() }; };
const post = (body: string) => get('/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
try {
  assert.deepEqual(await post('{"name":"Hades"}'), { status: 200, text: '{"game":"Hades"}' });
  const bad = await post('{"name":{"toString":1,"valueOf":1}}'); // String() of this throws
  assert.equal(bad.status, 500);
  assert.match(bad.text, /try again/);
  assert.doesNotMatch(bad.text, /primitive/); // our own words, not the error's
  assert.equal((await get('/broken-guard')).status, 500);
  assert.deepEqual(await get('/a'), { status: 200, text: '{"who":"me"}' });
  assert.equal((await get('/b')).status, 500);
  assert.deepEqual(await get('/plain'), { status: 500, text: '{"error":"handler: plain"}' });
  assert.deepEqual(await get('/stream'), { status: 200, text: '{"t":"text"}\n' }); // ended, not left hanging
  assert.deepEqual(await get('/done'), { status: 200, text: '{"ok":1}' });
  assert.deepEqual(await get('/r/in'), { status: 200, text: '{"router":true}' });
  assert.ok(logged.some((l) => /POST \/chat failed/.test(l)), 'the error is in the log');

  // A background job nobody waits for.
  logLostErrors();
  void Promise.reject(new Error('lost job'));
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(logged.some((l) => /\[lost error\].*lost job/s.test(l)));
  assert.equal((await get('/a')).status, 200);
} finally { console.error = quiet; server.close(); }

// The server uses it before its first route, and answers a question even when the claim on it can't be made.
const src = readFileSync(new URL('../server.ts', import.meta.url), 'utf8');
assert.ok(src.indexOf('answerRouteErrors(app)') > 0 && src.indexOf('answerRouteErrors(app)') < src.search(/\bapp\.(use|get|post)\(/));
assert.match(src, /\.claim\(req\.body\)\s*\.catch\(/);
// The net is there before anything starts reading (a failed read while starting stopped a new server), and a start that
// itself fails still ends it.
assert.match(src, /\nlogLostErrors\(\);\s*startServer\(\)\.catch\(/);
console.log('PASS route errors: answered, logged, and the server keeps going');
process.exit(0);
