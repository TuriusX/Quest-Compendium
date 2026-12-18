// Voice from the quick menu ends by itself (src/utils/voiceEnd.ts): run with npx tsx tests/voiceEnd.test.ts
import assert from 'node:assert/strict';
import { voiceEnd, rmsOf, voiceRoute } from '../src/utils/voiceEnd';

// Both the orb and QC hold send tstart. One Ask tab changes the answer route, never the listening feedback.
assert.deepEqual(voiceRoute('tstart', true), { orb: true, auto: false, immersive: true, talkOnly: false });
assert.deepEqual(voiceRoute('tauto', true), { orb: true, auto: true, immersive: true, talkOnly: false });
assert.deepEqual(voiceRoute('tstart', false), { orb: true, auto: false, immersive: false, talkOnly: true });
assert.deepEqual(voiceRoute('start', true), { orb: false, auto: false, immersive: true, talkOnly: false });
assert.deepEqual(voiceRoute('auto', true), { orb: false, auto: true, immersive: true, talkOnly: false });
assert.deepEqual(voiceRoute('panel', true), { orb: false, auto: false, immersive: false, talkOnly: false });

/** Feeds levels every 50 ms (a function of time) until it says something other than 'listen'. */
function run(level: (t: number) => number, opts = {}) {
  const step = voiceEnd(opts);
  for (let t = 0; t <= 60000; t += 50) {
    const s = step(level(t), t);
    if (s !== 'listen') return { s, t };
  }
  return { s: 'listen', t: -1 };
}

// Quiet room, talks from 0.5 s to 2.5 s, then quiet: ends ~1.8 s after the last word.
let r = run((t) => (t >= 500 && t < 2500 ? 0.1 : 0.003));
assert.equal(r.s, 'end');
assert.ok(r.t >= 4200 && r.t <= 4400, `ended at ${r.t}`);

// A pause of 1.5 s mid-question doesn't end it (owner, Dec 4 2026).
r = run((t) => ((t >= 500 && t < 2000) || (t >= 3500 && t < 5000) ? 0.1 : 0.003));
assert.equal(r.s, 'end');
assert.ok(r.t > 5000, `ended in the pause at ${r.t}`);

// Talking from the very start, then softer: the soft words still count (the room isn't measured as the voice).
r = run((t) => (t >= 100 && t < 1500 ? 0.12 : t >= 1500 && t < 4000 ? 0.045 : 0.003));
assert.equal(r.s, 'end');
assert.ok(r.t > 4000, `cut off at ${r.t}`);

// Over game sound (0.03), softer words after the start still count; the game sound alone then ends it.
r = run((t) => (t >= 600 && t < 1500 ? 0.15 : t >= 1500 && t < 3500 ? 0.045 : 0.03));
assert.equal(r.s, 'end');
assert.ok(r.t > 3500, `cut off at ${r.t}`);

// Short pauses between words don't end it.
r = run((t) => (t >= 500 && t < 5000 && Math.floor(t / 700) % 2 === 0 ? 0.1 : 0.003));
assert.equal(r.s, 'end');
assert.ok(r.t > 5000, `ended mid-sentence at ${r.t}`);

// Nothing said: stops without sending after 8 s.
r = run(() => 0.004);
assert.deepEqual(r, { s: 'nothing', t: 8000 });

// A click (100 ms) isn't talking.
r = run((t) => (t >= 1000 && t < 1100 ? 0.3 : 0.003));
assert.equal(r.s, 'nothing');

// A noisy room (game sound at 0.03): the voice has to stand out; the noise alone is nothing.
r = run(() => 0.03);
assert.equal(r.s, 'nothing');
r = run((t) => (t >= 600 && t < 2000 ? 0.15 : 0.03));
assert.equal(r.s, 'end');

// Talking right from the start (the threshold is capped, so it still counts).
r = run((t) => (t < 3000 ? 0.12 : 0.003));
assert.equal(r.s, 'end');

// Talking non-stop: sent at the longest a question may be.
r = run(() => 0.2, { calibrateMs: 0 });
assert.equal(r.s, 'end');
assert.equal(r.t, 45000);

assert.equal(rmsOf(new Float32Array([0.5, -0.5, 0.5, -0.5])), 0.5);
assert.equal(rmsOf(new Float32Array([])), 0);
console.log('voiceEnd: all passed');

// Words heard? (Dec 6 2026: a question with no words isn't sent.) spoke() is what 'end' needs: loud for long enough.
{
  const quiet = voiceEnd();
  for (let t = 0; t <= 3000; t += 50) quiet(0.004, t);
  assert.equal(quiet.spoke(), false, 'silence: nothing heard');
  const cough = voiceEnd();
  for (let t = 0; t <= 3000; t += 50) cough(t >= 1000 && t < 1150 ? 0.2 : 0.004, t);
  assert.equal(cough.spoke(), false, 'a cough (150 ms) is not words');
  const words = voiceEnd();
  for (let t = 0; t <= 3000; t += 50) words(t >= 600 && t < 1600 ? 0.08 : 0.004, t);
  assert.equal(words.spoke(), true, 'a second of talking is words');
  console.log('spoke(): ok');
}
