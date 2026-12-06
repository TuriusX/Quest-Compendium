// Run: npx tsx tests/eraseGame.test.ts   (Delete this playthrough, owner Dec 6 2026)
import assert from "node:assert/strict";
import { eraseGame, erasedAt, eraseKeys, liveTabs, withTurn } from "../src/utils/accountTurns";

let passed = 0;
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log("PASS  " + name); }
  catch (e: any) { console.log("FAIL  " + name + "   -> " + String(e.message).split("\n")[0]); process.exitCode = 1; }
}

const ff: any = { id: "tab-1", name: "FF6 run", memoryKey: "FINAL FANTASY VI", lastActive: 100, activeSteamGame: { name: "FINAL FANTASY VI", appId: 1173820 }, messages: [{ id: "m1", role: "user", text: "Hi", timestamp: 50 }] };
const er: any = { id: "tab-2", name: "Elden Ring", lastActive: 90, messages: [] };
const cloud = { tabs: [ff, er], deleted: { old: 5 } };

test("the space goes, tombstoned, and the game is recorded as erased under each name and the Steam app", () => {
  const r = eraseGame(cloud, { name: "FF6 run" }, { tabId: "tab-1", now: 1000 });
  assert.deepEqual(r.tabs.map((t) => t.id), ["tab-2"]);
  assert.equal(r.deleted["tab-1"], 1000);
  assert.equal(r.deleted.old, 5);
  assert.equal(r.shared, false);
  assert.deepEqual(r.removed, ["tab-1"]);
  assert.deepEqual(r.names.sort(), ["FF6 run", "FINAL FANTASY VI"].sort());
  assert.equal(r.erased["app:1173820"], 1000);
  assert.equal(erasedAt(r.erased, { name: "Final Fantasy VI" }), 1000);
  assert.equal(erasedAt(r.erased, { name: "FF6 Pixel", appId: 1173820 }), 1000, "by the Steam app");
  assert.equal(erasedAt(r.erased, { name: "Elden Ring" }), 0, "other games aren't");
});

test("found by game when the device gives no space id (web app, Deck)", () => {
  const r = eraseGame(cloud, { name: "Final Fantasy VI", appId: 1173820 }, { now: 1000 });
  assert.deepEqual(r.removed, ["tab-1"]);
});

test("a second space of the same game keeps the game's shared record and story (nothing recorded as erased)", () => {
  const twin: any = { ...ff, id: "tab-3", name: "FF6 second run" };
  const r = eraseGame({ tabs: [ff, er, twin], deleted: {} }, { name: "FF6 run" }, { tabId: "tab-1", erased: { x: 7 }, now: 1000 });
  assert.equal(r.shared, true);
  assert.deepEqual(r.erased, { x: 7 });
  assert.ok(r.tabs.find((t) => t.id === "tab-3"));
});

test("a space the device already deleted still erases the game's records (names come from the device)", () => {
  const r = eraseGame({ tabs: [er], deleted: { "tab-1": 900 } }, { name: "FF6 run" }, { tabId: "tab-1", names: ["FINAL FANTASY VI"], now: 1000 });
  assert.equal(r.shared, false);
  assert.ok(r.names.includes("FINAL FANTASY VI"));
  assert.equal(r.deleted["tab-1"], 1000);
});

test("a stale device's copy of the deleted space can't come back, and a new question makes a new space", () => {
  const r = eraseGame(cloud, { name: "FF6 run" }, { tabId: "tab-1", now: 1000 });
  assert.equal(liveTabs({ tabs: [...r.tabs, ff], deleted: r.deleted }).some((t) => t.id === "tab-1"), false);
  const w = withTurn({ tabs: r.tabs, deleted: r.deleted }, { name: "FINAL FANTASY VI" }, { id: "t1", q: "New run!", at: 2000, answer: "Welcome back." }, null, 2000);
  assert.notEqual(w.id, "tab-1");
});

test("erase keys: names normalised, app 0 left out, at most 200 kept (newest)", () => {
  assert.deepEqual(eraseKeys(["Baldur's Gate 3", "", null], 0), ["baldurs gate 3"]);
  const many = Object.fromEntries(Array.from({ length: 250 }, (_, i) => [`g${i}`, i + 1]));
  const r = eraseGame(cloud, { name: "Elden Ring" }, { erased: many, now: 5000 });
  assert.equal(Object.keys(r.erased).length, 200);
  assert.equal(r.erased["elden ring"], 5000);
  assert.equal(r.erased.g0, undefined, "the oldest dropped");
});

console.log(`\n${passed} tests passed`);
process.exit(process.exitCode || 0);
