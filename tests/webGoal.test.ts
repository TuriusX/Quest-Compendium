// Run: npx tsx tests/webGoal.test.ts   (the web app's Playthrough goal: Now, Next and Watch out, owner Dec 4 2026)
import assert from "node:assert/strict";
import { goalOf } from "../src/web/webGoal";

let passed = 0;
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log("PASS  " + name); }
  catch (e: any) { console.log("FAIL  " + name + "   -> " + String(e.message).split("\n")[0]); process.exitCode = 1; }
}

const steps: any[] = [
  { kind: "step", label: "Talk to Edgar", text: "Talk to Edgar in the throne room.", where: "Figaro Castle" },
  { kind: "warning", label: "Buy Tools now", text: "The Auto Crossbow is strong." },
  { kind: "step", text: "Head to the stable" },
  { kind: "step", text: "Fight the Magitek Armors" },
  { kind: "step", text: "Ride to South Figaro" },
  { kind: "step", text: "Find Locke" },
];
const goalTurn: any = { id: "t1", q: "How do I escape?", at: 1, answer: "…", title: "Escaping Figaro", steps };

test("no goal without an answer that has two things to do", () => {
  assert.equal(goalOf([]), null);
  assert.equal(goalOf([{ id: "a", q: "Who is Kefka?", at: 1, answer: "A clown.", steps: [{ kind: "step", text: "Read on" }] } as any]), null);
});

test("Now is the first step, Next the three after it, Watch out the warning", () => {
  const g = goalOf([goalTurn])!;
  assert.equal(g.id, "t1");
  assert.equal(g.title, "Escaping Figaro");
  assert.deepEqual(g.now, { text: "Talk to Edgar", sub: "Figaro Castle", detail: "Talk to Edgar in the throne room." });
  assert.deepEqual(g.next.map((s) => s.text), ["Head to the stable", "Fight the Magitek Armors", "Ride to South Figaro"]);
  assert.equal(g.watch?.text, "Buy Tools now");
  assert.equal(g.total, 5);
});

test("moving on: only for the same answer, and done after the last step", () => {
  assert.equal(goalOf([goalTurn], { id: "t1", at: 2 })!.now!.text, "Fight the Magitek Armors");
  assert.equal(goalOf([goalTurn], { id: "other", at: 2 })!.now!.text, "Talk to Edgar");
  const done = goalOf([goalTurn], { id: "t1", at: 9 })!;
  assert.equal(done.now, null);
  assert.equal(done.at, 5);
  assert.deepEqual(done.next, []);
});

test("a newer answer with steps becomes the goal; a later plain answer doesn't", () => {
  const newer: any = { id: "t2", q: "And then?", at: 2, answer: "…", steps: [{ kind: "step", text: "A" }, { kind: "step", text: "B" }] };
  const plain: any = { id: "t3", q: "Is Shadow good?", at: 3, answer: "Yes." };
  assert.equal(goalOf([goalTurn, newer, plain])!.id, "t2");
  assert.equal(goalOf([goalTurn, newer, plain])!.title, "And then?");
});

console.log(`\n${passed} passed`);
