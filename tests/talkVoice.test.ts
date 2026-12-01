// Run: npm run test:sync   (or: npx tsx tests/talkVoice.test.ts)
import assert from "node:assert/strict";
import { nextSentences, speakable } from "../src/utils/talkVoice";

let passed = 0;
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log("PASS  " + name); }
  catch (e: any) { console.log("FAIL  " + name + "   -> " + String(e.message).split("\n")[0]); process.exitCode = 1; }
}

test("finished sentences go out as the reply grows; the unfinished one waits", () => {
  const r1 = nextSentences("Pull the Brake lever first. Then walk out", 0, false);
  assert.deepEqual(r1.sentences, ["Pull the Brake lever first."]);
  const r2 = nextSentences("Pull the Brake lever first. Then walk outside and untie him from the sail.", r1.upTo, false);
  assert.deepEqual(r2.sentences, []);
  const r3 = nextSentences("Pull the Brake lever first. Then walk outside and untie him from the sail.", r1.upTo, true);
  assert.deepEqual(r3.sentences, ["Then walk outside and untie him from the sail."]);
});

test("every word is said exactly once, however the reply arrives", () => {
  const full = "Yes, take it. It's one of the best weapons in Act 1, especially against undead! Just insert the Dawnmaster's Crest first?\nThat stops the trap.";
  for (const step of [1, 3, 7, 20]) {
    let upTo = 0; const said: string[] = [];
    for (let i = step; i < full.length; i += step) { const r = nextSentences(full.slice(0, i), upTo, false); said.push(...r.sentences); upTo = r.upTo; }
    const r = nextSentences(full, upTo, true); said.push(...r.sentences);
    assert.equal(said.join(" ").replace(/\s+/g, " "), full.replace(/\s+/g, " "), `step ${step}`);
  }
});

test("a very short opener waits to be said with the next sentence", () => {
  assert.deepEqual(nextSentences("Yes. ", 0, false).sentences, []);
  assert.deepEqual(nextSentences("Yes. Take it with Shadowheart. ", 0, false).sentences, ["Yes. Take it with Shadowheart."]);
  assert.deepEqual(nextSentences("Yes.", 0, true).sentences, ["Yes."]);
});

test("decimals and closing quotes don't break a sentence", () => {
  assert.deepEqual(nextSentences("It drops 1.5 times as often. Pull the \"Brake\" lever. ", 0, false).sentences, ["It drops 1.5 times as often.", "Pull the \"Brake\" lever."]);
});

test("what a voice shouldn't read comes out", () => {
  assert.equal(speakable("See **Havel** in [the tower](https://x.y) `now`"), "See Havel in the tower now");
});

console.log(`\n${passed} passed`);
