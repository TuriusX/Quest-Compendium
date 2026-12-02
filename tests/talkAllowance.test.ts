// Run: npm run test:sync   (or: npx tsx tests/talkAllowance.test.ts)
import assert from "node:assert/strict";
import { normalizeTalk, spendTalk, talkLeft, TALK_DEFAULTS, talkDocId } from "../talkAllowance";

let passed = 0;
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log("PASS  " + name); }
  catch (e: any) { console.log("FAIL  " + name + "   -> " + String(e.message).split("\n")[0]); process.exitCode = 1; }
}

test("the owner's numbers: 6 guests, 12 free, 100 Premium", () => {
  assert.deepEqual(TALK_DEFAULTS, { guest: 6, free: 12, premium: 100 });
  assert.deepEqual(normalizeTalk(undefined), TALK_DEFAULTS);
  assert.deepEqual(normalizeTalk({ free: 20, guest: "x", premium: -1 }), { guest: 6, free: 20, premium: 100 });
});

test("a day's count: spent one at a time, fresh the next day, nothing carried over", () => {
  let u = {};
  for (let i = 0; i < 12; i++) { assert.equal(talkLeft(u, 12, "2026-11-30"), 12 - i); u = spendTalk(u, "2026-11-30"); }
  assert.equal(talkLeft(u, 12, "2026-11-30"), 0);
  assert.equal(talkLeft(u, 12, "2026-12-01"), 12);
  assert.deepEqual(spendTalk(u, "2026-12-01"), { day: "2026-12-01", used: 1 });
  assert.equal(talkLeft({ day: "2026-11-30", used: 3 }, 100, "2026-11-30"), 97);
  assert.equal(talkLeft(null, 6, "2026-11-30"), 6);
});

test("guests are kept by their guest id (one document each, never a path)", () => {
  assert.equal(talkDocId("guest_deck_ab12"), "guest_deck_ab12");
  assert.equal(talkDocId("guest/../x"), "guest_.._x");
  assert.equal(talkDocId("g".repeat(400)).length, 150);
});

console.log(`\n${passed} passed`);
