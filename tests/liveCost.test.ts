// Run: npx tsx tests/liveCost.test.ts
// Live mode's cost from Live's usage reports, and the server's config and instructions.
import assert from 'node:assert/strict';
import { liveCostOf, clock } from '../src/utils/liveCost';
import { parseLiveConfig, liveInstructions, liveVoice, LIVE_DEFAULTS, LIVE_TOOLS, lookupPrompt } from '../liveMode';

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

// look_up (Dec 3 2026: 25 replies, no searches, wrong pickups): on by default; Live is told facts come from it, that
// what's written on screen wins, that loot can't be named from a glow, and to record the place the player gives.
{
  assert.equal(LIVE_DEFAULTS.lookup, true);
  assert.equal(parseLiveConfig({ lookup: false }).lookup, false);
  assert.equal(parseLiveConfig({ lookupModel: 'drop table' }).lookupModel, LIVE_DEFAULTS.lookupModel);
  assert.deepEqual(LIVE_TOOLS.map((t) => t.name), ['look_up', 'set_place']);
  const s = liveInstructions({ game: 'Elden Ring', search: true, lookup: true });
  assert.match(s, /call it before you name or explain an item/);
  assert.match(s, /call set_place/);
  assert.match(s, /can't be identified from the screen until it is picked up/);
  assert.match(s, /read an item pop-up, a menu, a shop list/);
  assert.doesNotMatch(s, /Google Search first/);
  // Second Elden Ring video: answers said twice, gear guessed "from the equipment menu", a voice switch forgot.
  assert.match(s, /never give an answer or a guess first/);
  assert.match(s, /never say the same answer twice/);
  assert.match(s, /can't be told apart from how they look/);
  assert.match(s, /chosen by the player in the Live panel/);
  assert.doesNotMatch(s, /Earlier in this play session/);
  const e = liveInstructions({ game: 'Elden Ring', search: true, lookup: true, earlier: 'Player: this is the Astrologer\'s Staff' });
  assert.match(e, /Earlier in this play session[^\n]*\nPlayer: this is the Astrologer's Staff/);
  const p = lookupPrompt({ game: 'Elden Ring', place: 'Church of Elleh', question: 'What does Kale sell?', facts: '- Kalé (npc): a merchant' });
  assert.match(p, /now at Church of Elleh/);
  assert.match(p, /CHECKED FACTS/);
  assert.doesNotMatch(lookupPrompt({ game: 'Elden Ring', place: '', question: 'q', facts: '' }), /CHECKED FACTS|now at/);
}
console.log('liveCost: all passed');
