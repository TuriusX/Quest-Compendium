// Run: npx tsx tests/talkStats.test.ts   (Talk on /stats, owner Dec 1 2026)
import assert from "node:assert/strict";
import { tallyTalk, talkLine } from "../ownerStats";

let passed = 0;
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log("PASS  " + name); }
  catch (e: any) { console.log("FAIL  " + name + "   -> " + String(e.message).split("\n")[0]); process.exitCode = 1; }
}

const hours = [
  { at: 1, p: {
    a1: { q: 2, g: false, a: { desktop: 2 } },                                          // asked only
    b2: { t: 3, tv: 2, tc: 0.012, ts: 1, g: false, ta: { desktop: 2, deck: 1 } },          // Talk only
    c3: { q: 1, t: 1, tc: 0.004, g: true, a: { web: 1 }, ta: { web: 1 } },               // both, a guest
    own: { t: 9, tc: 1, g: false, ta: { desktop: 9 } },                                    // the owner
  } },
  { at: 2, p: { b2: { t: 1, tv: 1, tc: 0.004, g: false, ta: { deck: 1 } } }, tl: { b2: { t: "free", n: 2 }, own: { t: "premium", n: 5 } } },
];

test("Talk replies, spoken, cost, players and platforms, without the owner", () => {
  const t = tallyTalk(hours, new Set(["own"]));
  assert.equal(t.replies, 5);
  assert.equal(t.spoken, 3);
  assert.equal(t.searched, 1);
  assert.ok(Math.abs(t.dollars - 0.02) < 1e-9);
  assert.equal(t.players, 1);
  assert.equal(t.guests, 1);
  assert.deepEqual(t.apps, { desktop: 2, deck: 2, web: 1 });
});

test("who also asked, and who ran out of Talk replies", () => {
  const t = tallyTalk(hours, new Set(["own"]));
  assert.equal(t.askedToo, 1);
  assert.deepEqual(t.limited, { players: 1, refused: 2 });
});

test("the Discord line", () => {
  assert.equal(talkLine(tallyTalk(hours, new Set(["own"]))), "Talk: 5 replies (60% spoken) from 2 players, $0.02 ($0.004 a reply) · 1 ran out");
  assert.equal(talkLine(tallyTalk([], new Set())), "Talk: no replies");
});

console.log(`\n${passed} tests passed`);
process.exit(process.exitCode || 0);
