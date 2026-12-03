// Run: npx tsx tests/liveCost.test.ts
// Live mode's cost from Live's usage reports, and the server's config and instructions.
import assert from 'node:assert/strict';
import { liveCostOf, clock } from '../src/utils/liveCost';
import { parseLiveConfig, liveInstructions, liveVoice, LIVE_DEFAULTS } from '../liveMode';

// A reply from the Dec 3 test: 10,794 prompt tokens (mostly screen frames), a spoken answer.
{
  const c = liveCostOf({
    promptTokenCount: 10794,
    promptTokensDetails: [{ modality: 'TEXT', tokenCount: 900 }, { modality: 'IMAGE', tokenCount: 9500 }, { modality: 'AUDIO', tokenCount: 394 }],
    responseTokensDetails: [{ modality: 'AUDIO', tokenCount: 250 }],
  });
  const want = (900 * 0.75 + 9500 * 1 + 394 * 3) / 1e6 + (250 * 12) / 1e6;
  assert.ok(Math.abs(c - want) < 1e-12);
}
// No breakdown: priced as audio, never under.
assert.equal(liveCostOf({ promptTokenCount: 1000, responseTokenCount: 100 }), (1000 * 3 + 100 * 12) / 1e6);
assert.equal(liveCostOf(null), 0);
// An unknown kind costs as much as audio.
assert.equal(liveCostOf({ promptTokensDetails: [{ modality: 'HOLOGRAM', tokenCount: 1e6 }] }), 3);

assert.equal(clock(245), '4:05');
assert.equal(clock(-3), '0:00');

// Config: defaults, bad values ignored, limits kept.
assert.deepEqual(parseLiveConfig(undefined), LIVE_DEFAULTS);
assert.deepEqual(parseLiveConfig({ dailyUsd: 'lots', sessionMinutes: 0, model: 'rm -rf', fps: 9 }), LIVE_DEFAULTS);
assert.equal(parseLiveConfig({ enabled: false }).enabled, false);
assert.equal(parseLiveConfig({ dailyUsd: 2, sessionMinutes: 10, model: 'gemini-3.8-live' }).model, 'gemini-3.8-live');

// Voices: only Google's speech voices; anything else falls back.
assert.equal(liveVoice('Charon'), 'Charon');
assert.equal(liveVoice('device'), 'Puck');
assert.equal(liveVoice(undefined, 'Kore'), 'Kore');
assert.equal(liveVoice('charon'), 'Charon'); // the app keeps its voice ids in lower case

// Instructions: the game, the place, search only when on, the narrator when immersive, the language.
{
  const s = liveInstructions({ game: 'Baldur\'s Gate 3', place: 'Rivington', language: 'es', narrator: 'A weary bard', search: true });
  assert.match(s, /Baldur's Gate 3/);
  assert.match(s, /Rivington/);
  assert.match(s, /Google Search/);
  assert.match(s, /A weary bard/);
  assert.match(s, /Always speak Spanish/);
  const plain = liveInstructions({ game: '', search: false });
  assert.doesNotMatch(plain, /Google Search/);
  assert.doesNotMatch(plain, /Where they are/);
  assert.match(plain, /the game the player is playing/);
  assert.match(plain, /Always speak English/);
}
console.log('liveCost: all passed');
