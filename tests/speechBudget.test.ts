// Run: npm run test:sync   (or: npx tsx tests/speechBudget.test.ts)
// Review, Dec 21 2026: a signed-in account's paid speech is one amount a day, however many copies of the server run. The
// real guard and the real /api/tts route, twice, with one made-up database and a made-up voice. Nothing leaves the PC.
import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { registerGuestGuard, type GuestGuardLimits } from '../guestGuard';
import { speechBudget } from '../speechBudget';
import { registerSpeech } from '../speechRoute';
import { SPEECH_ACCOUNT_CHARS, SPEECH_MAX_CHARS } from '../speechLimits';
import { spokenAnswer, speechChunks } from '../src/utils/spokenAnswer';

console.warn = () => {};
const pause = (ms = 1) => new Promise((r) => setTimeout(r, ms));
/** Waits for something that happens after the reply (a busy computer takes its time). */
const until = async (yes: () => boolean) => { for (let i = 0; i < 300 && !yes(); i++) await pause(10); };

/** Firestore as far as this needs it: a transaction whose record changed since it was read runs again. */
class Store {
  docs = new Map<string, any>(); rev = new Map<string, number>(); runs = 0; commits = 0; inside = 0;
  down = false; slow = 0; loseReply = 0;
  collection = (a: string) => ({ doc: (b: string) => ({ path: `${a}/${b}`, collection: (c: string) => this.collection(`${a}/${b}/${c}`) }) }) as any;
  async runTransaction(fn: any) {
    for (;;) {
      this.runs++;
      await pause(this.slow || 1);
      if (this.down) throw new Error('14 UNAVAILABLE');
      const seen: [string, number][] = [], writes: [string, any][] = [];
      this.inside++;
      const out = await fn({
        get: async (ref: any) => { await pause(); seen.push([ref.path, this.rev.get(ref.path) || 0]); const d = this.docs.get(ref.path); return { data: () => structuredClone(d) }; },
        set: (ref: any, d: any) => writes.push([ref.path, structuredClone(d)]),
      }).finally(() => this.inside--);
      await pause();
      if (seen.some(([p, r]) => (this.rev.get(p) || 0) !== r)) continue;
      for (const [p, d] of writes) { this.docs.set(p, d); this.rev.set(p, (this.rev.get(p) || 0) + 1); this.commits++; }
      if (writes.length && this.loseReply > 0) { this.loseReply--; continue; } // committed, but the reply never came: it runs again
      return out;
    }
  }
  used = (uid: string, day = '2026-12-21') => this.docs.get(`speechDays/${day}/accounts/${uid}`)?.chars || 0;
  start = (uid: string, chars: number, day = '2026-12-21') => this.docs.set(`speechDays/${day}/accounts/${uid}`, { chars, recent: [] });
}
let clock = Date.UTC(2026, 11, 21, 12);
/** The voice: what it was asked to say, and whether it works. */
const newVoice = (store: Store) => {
  const v = { said: [] as string[], broken: '' as string, asked: 0,
    models: { generateContent: async (r: any) => {
      v.asked++;
      assert.equal(store.inside, 0, 'the voice is never called from inside a transaction');
      await pause();
      if (v.broken) throw new Error(v.broken);
      v.said.push(r.contents);
      return { candidates: [{ content: { parts: [{ inlineData: { data: Buffer.alloc(200, 1).toString('base64'), mimeType: 'audio/L16;rate=24000' } }] } }] };
    } } };
  return v;
};
const servers: any[] = [];
/** One running copy of the server. */
function copy(store: Store, voice: ReturnType<typeof newVoice>, { limits = {}, free = true, waitMs = 5000 }: { limits?: Partial<GuestGuardLimits>; free?: boolean; waitMs?: number } = {}) {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  const account = (t: string) => (t.startsWith('ok-') ? t.slice(3) : false);
  const guard = registerGuestGuard(app, { verifyIdToken: async (t) => account(t), limits, env: {}, now: () => clock });
  registerSpeech(app, {
    optionalAuth: (req, _res, next) => { const uid = account(String(req.headers.authorization || '').slice(7)); if (uid) (req as any).user = { uid }; next(); },
    BETA_ALL_ACCESS: free, getFirestoreDocREST: async (_t, uid) => ({ isPremium: uid.startsWith('premium') }),
    gameNarrator: async () => null, faceProfileFor: async () => null, getGeminiClient: () => voice,
    budget: speechBudget(guard.limits.ttsAccountChars, { db: () => store as any, now: () => clock, waitMs }),
  });
  const server = app.listen(0);
  servers.push(server);
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/tts`;
  return async (text: string, uid = 'u1', body: any = {}) => {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(uid ? { Authorization: `Bearer ok-${uid}` } : {}) }, body: JSON.stringify({ text, ...body }) });
    const lines = (await r.text()).split('\n').filter(Boolean).map((l) => JSON.parse(l));
    return { status: r.status, sound: lines.some((l) => l.audioBase64), cached: lines.some((l) => l.cached) };
  };
}
/** Text of exactly this many characters, different for each `n`. */
const words = (chars: number, n = 0) => { const s = `Number ${n} goes up the stairs and takes the key from the table `; const t = s.repeat(Math.ceil(chars / s.length)).slice(0, chars - 1).trimEnd(); return t + 'x'.repeat(chars - 1 - t.length) + '.'; };
assert.equal(spokenAnswer(words(6000)).length, 6000);

let passed = 0;
async function test(name: string, fn: () => Promise<void>) {
  try { await fn(); passed++; console.log('PASS  ' + name); }
  catch (e: any) { console.log('FAIL  ' + name + '   -> ' + String(e.stack || e.message).split('\n').slice(0, 9).join('\n')); process.exitCode = 1; }
  for (const s of servers.splice(0)) s.close();
}
const world = () => { const store = new Store(), voice = newVoice(store); return { store, voice }; };

await test('144,000 used, two different texts of 6,000 at once on two copies: exactly one is spoken', async () => {
  for (let i = 0; i < 10; i++) {
    const { store, voice } = world(), one = copy(store, voice), two = copy(store, voice);
    store.start('u1', 144_000);
    const r = await Promise.all([one(words(6000, 1)), two(words(6000, 2))]);
    assert.deepEqual(r.map((x) => x.status).sort(), [200, 429]);
    assert.equal(store.used('u1'), 150_000);
    assert.equal(new Set(voice.said.map((t) => /Number (\d)/.exec(t)?.[1]).filter(Boolean)).size, 1, 'only one of them reached the voice');
    assert.equal(voice.said.length, speechChunks(words(6000, 1)).length, 'and each of its pieces once');
  }
});
await test('a day on several copies, all at once, adds up to one allowance', async () => {
  const { store, voice } = world(), all = [0, 1, 2, 3].map(() => copy(store, voice));
  const r = await Promise.all(Array.from({ length: 40 }, (_, i) => all[i % 4](words(SPEECH_MAX_CHARS, i))));
  assert.equal(r.filter((x) => x.sound).length, Math.floor(SPEECH_ACCOUNT_CHARS / SPEECH_MAX_CHARS));
  assert.ok(store.used('u1') <= SPEECH_ACCOUNT_CHARS);
});
await test('a restarted copy goes on from the same count', async () => {
  const { store, voice } = world();
  assert.equal((await copy(store, voice)(words(9000))).status, 200);
  store.docs.get('speechDays/2026-12-21/accounts/u1').chars += 135_000; // the rest of a long day
  assert.equal((await copy(store, voice)(words(9000, 1))).status, 429);
  assert.equal((await copy(store, voice)(words(6000, 2))).status, 200);
});
await test('a new day in UTC, and other accounts, have their own', async () => {
  const { store, voice } = world(), say = copy(store, voice);
  store.start('u1', SPEECH_ACCOUNT_CHARS);
  assert.equal((await say(words(500))).status, 429);
  assert.equal((await say(words(500), 'u2')).status, 200);
  const noon = clock;
  clock = Date.UTC(2026, 11, 21, 23, 59, 59); assert.equal((await say(words(500, 2))).status, 429);
  clock = Date.UTC(2026, 11, 22); assert.equal((await say(words(500, 1))).status, 200);
  clock = noon;
  assert.deepEqual([store.used('u1'), store.used('u1', '2026-12-22'), store.used('u2')], [SPEECH_ACCOUNT_CHARS, 500, 500]);
});
await test('a transaction that runs again, even after it was saved, takes the amount once and speaks once', async () => {
  const { store, voice } = world(), say = copy(store, voice);
  store.loseReply = 2;
  assert.equal((await say(words(500))).status, 200);
  assert.ok(store.runs > 1);
  assert.equal(store.used('u1'), 500);
  assert.equal(voice.said.length, speechChunks(words(500)).length);
  // With nothing left over either: the repeat is not refused for the amount it took itself.
  store.start('u1', SPEECH_ACCOUNT_CHARS - 500); store.loseReply = 1;
  assert.equal((await say(words(500, 1))).status, 200);
});
await test('a replay from memory takes nothing, also when the day is used up or the count is unavailable', async () => {
  const { store, voice } = world(), say = copy(store, voice);
  assert.equal((await say(words(500))).status, 200);
  const said = voice.said.length;
  store.start('u1', SPEECH_ACCOUNT_CHARS);
  let r = await say(words(500));
  assert.deepEqual([r.status, r.cached], [200, true]);
  store.down = true;
  r = await say(words(500), 'u1', { stream: false });
  assert.deepEqual([r.status, r.cached], [200, true]);
  assert.deepEqual([store.used('u1'), voice.said.length], [SPEECH_ACCOUNT_CHARS, said]);
});
await test('a refused request takes nothing: too long, empty, nothing to read, or no Premium', async () => {
  const { store, voice } = world(), say = copy(store, voice, { free: false });
  assert.equal((await say(words(500), 'free')).status, 403);
  assert.equal((await say('', 'premium1')).status, 400);
  assert.equal((await say('x'.repeat(SPEECH_MAX_CHARS + 1), 'premium1')).status, 413);
  assert.deepEqual([store.runs, voice.asked], [0, 0]);
  assert.equal((await say(words(500), 'premium1')).status, 200);
  assert.equal(store.used('premium1'), 500);
});
await test('no count, no paid speech: the app is told at once and reads with the device\'s voice', async () => {
  const { store, voice } = world(), say = copy(store, voice, { waitMs: 40 });
  store.down = true;
  assert.equal((await say(words(500))).status, 503);
  store.down = false; store.docs.set('speechDays/2026-12-21/accounts/u1', { chars: 'lots' });
  assert.equal((await say(words(500))).status, 503);
  // One that's only slow: refused in time, and what it took afterwards is given back.
  store.docs.clear(); store.slow = 90;
  assert.equal((await say(words(500))).status, 503);
  await until(() => store.commits === 2);
  assert.deepEqual([store.commits, store.used('u1'), voice.asked], [2, 0, 0]);
});
await test('a voice that makes nothing gives the amount back; one that made some of it does not', async () => {
  const { store, voice } = world(), say = copy(store, voice);
  for (const [broken, status, body] of [['429 RESOURCE_EXHAUSTED', 429, {}], ['500 no', 500, { stream: false }], ['500 no', 200, {}]] as const) {
    voice.broken = broken;
    const r = await say(words(3000), 'u1', body);
    assert.deepEqual([r.status, r.sound], [status, false]);
    await until(() => store.used('u1') === 0);
    assert.equal(store.used('u1'), 0, broken);
  }
  voice.broken = '';
  const speak = voice.models.generateContent;
  voice.models.generateContent = async (r: any) => (voice.said.length ? Promise.reject(new Error('500 no')) : speak(r));
  assert.equal((await say(words(3000))).sound, true);
  await pause(100);
  assert.equal(store.used('u1'), 3000);
});
await test('a spoken reply asks for its sentences all at once: one transaction or two, not one each', async () => {
  const { store, voice } = world(), say = copy(store, voice);
  const r = await Promise.all(Array.from({ length: 30 }, (_, i) => say(words(80, i))));
  assert.ok(r.every((x) => x.status === 200));
  assert.equal(store.used('u1'), 2400);
  assert.ok(store.commits <= 15, `${store.commits} transactions`);
});
await test('requests a minute are their own limit, and guests are counted as before', async () => {
  const { store, voice } = world(), say = copy(store, voice, { limits: { ttsAccountPerMin: 3 } });
  for (let i = 0; i < 3; i++) assert.equal((await say(words(100))).status, 200);
  assert.equal((await say(words(100))).status, 429);
  assert.equal((await say(words(100), 'u2')).status, 200);
  clock += 60_000;
  assert.equal((await say(words(100))).status, 200);
  assert.equal(store.used('u1'), 100);
  const runs = store.runs;
  assert.equal((await say(words(700), '')).status, 200);
  assert.equal(store.runs, runs, 'a guest has no account to count on');
});

console.log(`\n${passed} tests passed` + (process.exitCode ? ' (WITH FAILURES)' : ''));
process.exit();
