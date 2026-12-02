// Run: npm run test:sync   (or: npx tsx tests/talkAllowance.test.ts)
import assert from "node:assert/strict";
import { normalizeTalk, spendTalk, talkBalance, TALK_DEFAULTS, talkDocId, type TalkBalance } from "../talkAllowance";

let passed = 0;
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log("PASS  " + name); }
  catch (e: any) { console.log("FAIL  " + name + "   -> " + String(e.message).split("\n")[0]); process.exitCode = 1; }
}
const A = TALK_DEFAULTS;

test("the owner's numbers: 6 guests, 12 free, Premium 50 a day banking to 100 (Dec 2 2026)", () => {
  assert.deepEqual(TALK_DEFAULTS, { guest: 6, free: 12, premium: 50, premiumCap: 100 });
  assert.deepEqual(normalizeTalk(undefined), TALK_DEFAULTS);
  assert.deepEqual(normalizeTalk({ free: 20, guest: "x", premium: -1, premiumCap: 150 }), { guest: 6, free: 20, premium: 50, premiumCap: 150 });
});

test("free and guests: spent one at a time, fresh the next day, nothing carried over", () => {
  let b: TalkBalance = talkBalance(null, "free", A, "2026-11-30");
  for (let i = 0; i < 12; i++) { assert.equal(b.left, 12 - i); b = spendTalk(b); }
  assert.equal(b.left, 0);
  assert.equal(spendTalk(b).left, 0);
  assert.equal(talkBalance(b, "free", A, "2026-11-30").left, 0);
  assert.equal(talkBalance(b, "free", A, "2026-12-01").left, 12);
  assert.equal(talkBalance({ day: "2026-11-30", left: 5, plan: "guest" }, "guest", A, "2026-12-04").left, 6);
});

test("Premium banks: 50 a day added to what's left, per day passed, capped at 100", () => {
  let b = talkBalance(null, "premium", A, "2026-12-01");
  assert.equal(b.left, 50);
  for (let i = 0; i < 5; i++) b = spendTalk(b);
  assert.equal(talkBalance(b, "premium", A, "2026-12-02").left, 95);
  assert.equal(talkBalance(b, "premium", A, "2026-12-04").left, 100);
  assert.equal(talkBalance(b, "premium", A, "2026-12-10").left, 100);
  assert.equal(talkBalance({ day: "2026-12-01", left: 0, plan: "premium" }, "premium", A, "2026-12-02").left, 50);
});

test("plan changes the same day: up to Premium's day, down to the plan's day", () => {
  assert.equal(talkBalance({ day: "2026-12-01", left: 3, plan: "free" }, "premium", A, "2026-12-01").left, 50);
  assert.equal(talkBalance({ day: "2026-12-01", left: 60, plan: "premium" }, "free", A, "2026-12-01").left, 12);
  assert.equal(talkBalance({ day: "2026-12-01", left: 60, plan: "premium" }, "premium", A, "2026-12-01").left, 60);
});

test("older records ({ day, used }) read as that day's balance; a time-zone change never resets twice", () => {
  assert.equal(talkBalance({ day: "2026-12-01", used: 3 }, "free", A, "2026-12-01").left, 9);
  assert.equal(talkBalance({ day: "2026-12-01", used: 60 }, "premium", A, "2026-12-01").left, 0);
  assert.equal(talkBalance({ day: "2026-11-30", used: 12 }, "free", A, "2026-12-01").left, 12);
  const b = talkBalance({ day: "2026-12-02", left: 4, plan: "free" }, "free", A, "2026-12-01");
  assert.deepEqual([b.day, b.left], ["2026-12-02", 4]);
});

test("guests are kept by their guest id (one document each, never a path)", () => {
  assert.equal(talkDocId("guest_deck_ab12"), "guest_deck_ab12");
  assert.equal(talkDocId("guest/../x"), "guest_.._x");
  assert.equal(talkDocId("g".repeat(400)).length, 150);
});

console.log(`\n${passed} passed`);
process.exit(process.exitCode || 0);
