// Run: npm run test:sync   (or: npx tsx tests/webTalk.test.ts)
import assert from "node:assert/strict";
Object.defineProperty(globalThis, "navigator", { value: { userAgent: "node" }, configurable: true });
const { withTalk } = await import("../src/web/webCloud");

let passed = 0;
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log("PASS  " + name); }
  catch (e: any) { console.log("FAIL  " + name + "   -> " + String(e.message).split("\n")[0]); process.exitCode = 1; }
}

const game = { name: "Baldur's Gate 3", appId: 1086940 };
const m = (id: string, ts: number, role = "user") => ({ id, role, text: id, timestamp: ts });
const other = { id: "tab-other", name: "Elden Ring", messages: [m("e1", 10)], notes: "", createdAt: 1, lastActive: 10 };

test("web Talk goes into the game's space on the account, next to the desktop's, and leaves other games alone", () => {
  const bg3 = { id: "tab-bg3", name: "Baldur's Gate 3", messages: [m("a1", 100)], talk: [m("k1", 200)], notes: "", createdAt: 1, lastActive: 200 };
  const r = withTalk({ tabs: [bg3 as any, other as any], deleted: {} }, game, [m("k2", 300) as any, m("k3", 301, "assistant") as any], [], 400);
  const t = r.tabs.find((x) => x.id === "tab-bg3")!;
  assert.deepEqual(t.talk!.map((x) => x.id), ["k1", "k2", "k3"]);
  assert.deepEqual(t.messages.map((x) => x.id), ["a1"]);
  assert.deepEqual(r.tabs.find((x) => x.id === "tab-other")!.messages.map((x) => x.id), ["e1"]);
  assert.equal(r.changed, true);
});

test("no space for the game yet: one is made with the Talk in it", () => {
  const r = withTalk({ tabs: [other as any], deleted: {} }, game, [m("k1", 300) as any], [], 400);
  const t = r.tabs.find((x) => x.name === "Baldur's Gate 3")!;
  assert.deepEqual(t.talk!.map((x) => x.id), ["k1"]);
});

test("Clear removes the Talk everywhere and records it, so an old copy can't bring it back", () => {
  const bg3 = { id: "tab-bg3", name: "Baldur's Gate 3", messages: [], talk: [m("k1", 200), m("k2", 201)], notes: "", createdAt: 1, lastActive: 201 };
  const r = withTalk({ tabs: [bg3 as any], deleted: {} }, game, [], ["k1", "k2"], 500);
  assert.deepEqual(r.tabs[0].talk, []);
  assert.equal(r.deleted.k1, 500);
});

console.log(`\n${passed} passed`);
