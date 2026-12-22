// Run: npm run test:sync   (or: npx tsx tests/speechLimits.test.ts)
// Audit, Dec 21 2026: what /api/tts reads aloud: text only, one answer at a time, a day's amount for every caller.
import assert from 'node:assert/strict';
import express from 'express';
import type { AddressInfo } from 'node:net';
import { registerGuestGuard, type GuestGuardLimits } from '../guestGuard';
import { dayCounter, speechText, SPEECH_ACCOUNT_CHARS, SPEECH_MAX_CHARS } from '../speechLimits';
import { spokenAnswer, speechChunks } from '../src/utils/spokenAnswer';

let day = Date.UTC(2026, 11, 21, 12);
async function serve(limits: Partial<GuestGuardLimits> = {}) {
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  registerGuestGuard(app, { verifyIdToken: async (t) => (t.startsWith('ok-') ? t.slice(3) : false), limits, env: {}, now: () => day });
  let pieces = 0;
  app.post('/api/tts', (req, res) => { const n = speechChunks(spokenAnswer(req.body.text)).length; pieces += n; res.json({ n }); });
  const server = app.listen(0);
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/tts`;
  return {
    say: async (body: unknown, token = '', ip = '1.1.1.1') => (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })).status,
    pieces: () => pieces, close: () => server.close(),
  };
}
const sentence = 'Go up the stairs, open the door on the left and take the key from the table. ';
const answer = sentence.repeat(40); // about 3,000 characters, a full answer
const longest = sentence.repeat(150).slice(0, SPEECH_MAX_CHARS); // twice the longest answer read aloud so far

// Only text, for everyone: a list was read as text but counted as nothing.
{
  const s = await serve();
  for (const token of ['', 'guest_abc', 'ok-u1']) {
    for (const text of [[sentence.repeat(800)], { 0: 'a' }, 12, null, undefined, '', '   ']) assert.equal(await s.say({ text }, token), 400);
    assert.equal(await s.say({ text: 'a'.repeat(SPEECH_MAX_CHARS + 1) }, token), 413);
  }
  assert.equal(s.pieces(), 0, 'nothing refused was read');
  assert.equal(await s.say({ text: longest }), 200);
  assert.equal(await s.say({ text: longest }, 'ok-u1'), 200);
  s.close();
}
// Guests: every answer a network may ask for in a day can be read aloud; a script stops at the same amount.
{
  const s = await serve({ ttsPerIpPerMin: 1000 });
  for (let i = 0; i < 20; i++) assert.equal(await s.say({ text: answer }, 'guest_abc'), 200, `answer ${i + 1}`);
  let more = 0;
  while (await s.say({ text: answer }, 'junk-token') === 200) more++;
  assert.ok(more <= 2, `${more} more`);
  assert.equal(await s.say({ text: answer }, '', '2.2.2.2'), 200); // another network has its own
  day += 86_400_000;
  assert.equal(await s.say({ text: answer }), 200); // and tomorrow is a new day
  s.close();
}
// What a guest is counted for is what is made: never more pieces than counted (the first one is short).
for (const text of [answer, longest, 'Yes.', sentence]) assert.ok(speechChunks(spokenAnswer(text)).length <= Math.ceil(text.length / 600) * 1.4 + 1);
// An account has requests a minute here (its amount a day: tests/speechBudget.test.ts); other accounts aren't touched.
{
  const s = await serve({ ttsAccountPerMin: 5 });
  let n = 0;
  while (await s.say({ text: longest }, 'ok-u1') === 200) n++;
  assert.equal(n, 5);
  assert.equal(await s.say({ text: longest }, 'ok-u2'), 200);
  day += 60_000;
  assert.equal(await s.say({ text: longest }, 'ok-u1'), 200);
  s.close();
}
assert.ok(SPEECH_ACCOUNT_CHARS >= 12 * SPEECH_MAX_CHARS); // far more than anyone listens to
{
  const c = dayCounter(2, 3, () => day);
  assert.deepEqual([c.take('a'), c.take('a'), c.take('a'), c.take('b'), c.take('b')], [true, true, false, true, false]);
  day += 86_400_000;
  assert.equal(c.take('a', 2), true);
}
assert.deepEqual(speechText({ text: 'Hi' }), { text: 'Hi' });
console.log('PASS speech limits: text only, one answer at a time, a day per network and per account');
process.exit(0);
