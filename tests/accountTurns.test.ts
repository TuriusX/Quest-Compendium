// Run: npx tsx tests/accountTurns.test.ts   (the Deck's questions on the account, owner Dec 1 2026)
import assert from "node:assert/strict";
import { sharedTalk, sharedTurns, tabFor, withTalk, withTurn } from "../src/utils/accountTurns";

let passed = 0;
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log("PASS  " + name); }
  catch (e: any) { console.log("FAIL  " + name + "   -> " + String(e.message).split("\n")[0]); process.exitCode = 1; }
}

const desktop: any = {
  id: "tab-1", name: "FINAL FANTASY VI", notes: "", createdAt: 1, lastActive: 100,
  activeSteamGame: { name: "FINAL FANTASY VI", appId: 1173820 },
  messages: [
    { id: "m1", role: "user", text: "Where do I go after the Chocobo stables?", timestamp: 50 },
    { id: "m2", role: "assistant", text: "Grab the town loot, then meet Shadow.", timestamp: 51, modelUsed: "Gemini 4 Hydrogen (medium)", title: "South Figaro", steps: [{ kind: "step", text: "Meet Shadow" }], place: { name: "South Figaro", confirmed: false } },
    { id: "m3", role: "user", text: "Boss?", timestamp: 60 },
    { id: "m4", role: "assistant", text: "Daily limit reached.", timestamp: 61, modelUsed: "Limit Reached" },
  ],
};
const other: any = { id: "tab-2", name: "Elden Ring", notes: "", createdAt: 2, lastActive: 90, messages: [] };
const cloud = { tabs: [desktop, other], deleted: {} };
const deckTurn = { id: "1733-abc", q: "How do I beat Vargas?", at: 200, answer: "Use Sabin's Blitz.", sources: [{ url: "https://example.com/v", title: "Vargas", site: "wiki" }] };

test("a Deck answer lands in the desktop's space for that game, found by name or Steam app", () => {
  const r = withTurn(cloud, { name: "Final Fantasy VI", appId: 1173820 }, deckTurn, { name: "Mt. Kolts" }, 300, { prefix: "d", model: "Gemini 4 Hydrogen", steps: [{ kind: "step", text: "Use Blitz" }] as any });
  assert.equal(r.changed, true);
  assert.equal(r.id, "tab-1");
  const tab = r.tabs.find((t) => t.id === "tab-1")!;
  assert.deepEqual(tab.messages.slice(-2).map((m) => m.id), ["d1733-abc-q", "d1733-abc-a"]);
  assert.equal((tab.messages.at(-1) as any).steps[0].text, "Use Blitz");
  assert.equal(tab.place?.name, "Mt. Kolts");
  assert.ok(r.tabs.find((t) => t.id === "tab-2"), "other games stay");
  // By the Steam app alone (the Deck's name differs).
  assert.equal(withTurn(cloud, { name: "FF6 Pixel", appId: 1173820 }, deckTurn, null, 300, { prefix: "d" }).id, "tab-1");
});

test("a web answer keeps its picture's id, heading and steps for the desktop", () => {
  const webTurn = { id: "t9", q: "Where next?", at: 210, answer: "Go to Narshe.", visual: { kind: "picture" }, visualRef: "abc123" };
  const r = withTurn(cloud, { name: "FINAL FANTASY VI" }, webTurn, null, 310, { title: "To Narshe", steps: [{ kind: "step", text: "Go north" }] as any });
  const a: any = r.tabs.find((t) => t.id === "tab-1")!.messages.at(-1);
  assert.equal(a.id, "wt9-a");
  assert.equal(a.visualRef, "abc123");
  assert.equal(a.title, "To Narshe");
  assert.equal(a.steps[0].text, "Go north");
  // No picture: no id.
  const none: any = withTurn(cloud, { name: "FINAL FANTASY VI" }, { ...webTurn, id: "t10", visual: undefined }, null, 320).tabs.find((t) => t.id === "tab-1")!.messages.at(-1);
  assert.equal(none.visualRef, undefined);
});

test("saving the same answer twice adds it once", () => {
  const once = withTurn(cloud, { name: "FINAL FANTASY VI" }, deckTurn, null, 300, { prefix: "d" });
  const twice = withTurn({ tabs: once.tabs, deleted: once.deleted }, { name: "FINAL FANTASY VI" }, deckTurn, null, 400, { prefix: "d" });
  assert.equal(twice.tabs.find((t) => t.id === "tab-1")!.messages.filter((m) => m.id.startsWith("d1733")).length, 2);
});

test("a game with no space gets one; a deleted space isn't brought back", () => {
  const r = withTurn({ tabs: [desktop], deleted: { "tab-2": 999 } }, { name: "Elden Ring" }, deckTurn, null, 500, { prefix: "d" });
  assert.notEqual(r.id, "tab-2");
  assert.equal(r.tabs.length, 2);
});

test("a game's questions from any device, oldest first, without limit replies", () => {
  const r = withTurn(cloud, { name: "FINAL FANTASY VI" }, deckTurn, null, 300, { prefix: "d", model: "Gemini 4 Hydrogen" });
  const turns = sharedTurns(tabFor(r.tabs, { name: "FINAL FANTASY VI" }));
  assert.deepEqual(turns.map((t) => t.mid), ["m1", "d1733-abc-q"]);
  assert.equal(turns[0].place, "South Figaro");
  assert.equal(turns[0].title, "South Figaro");
  assert.equal(turns[1].sources?.[0].url, "https://example.com/v");
  assert.equal(sharedTurns(undefined).length, 0);
  assert.equal(sharedTurns(tabFor(r.tabs, { name: "FINAL FANTASY VI" }), 1).length, 1);
});

test("Talk from the Deck joins the game's Talk by id, once, oldest first", () => {
  const withOld = { tabs: [{ ...desktop, talk: [{ id: "k1-q", role: "user", text: "Hi", timestamp: 10 }, { id: "k1-a", role: "assistant", text: "Hello.", timestamp: 11 }] }, other], deleted: {} };
  const add: any[] = [{ id: "dk5-q", role: "user", text: "Vargas?", timestamp: 500 }, { id: "dk5-a", role: "assistant", text: "Blitz.", timestamp: 501 }];
  const r = withTalk(withOld as any, { name: "FINAL FANTASY VI" }, add, [], 600);
  assert.equal(r.changed, true);
  const again = withTalk({ tabs: r.tabs, deleted: r.deleted }, { name: "FINAL FANTASY VI" }, add, [], 700);
  const talk = sharedTalk(tabFor(again.tabs, { name: "FINAL FANTASY VI" }));
  assert.deepEqual(talk.map((m) => m.id), ["k1-q", "k1-a", "dk5-q", "dk5-a"]);
  assert.equal(sharedTalk(undefined).length, 0);
});

console.log(`\n${passed} tests passed`);
process.exit(process.exitCode || 0);
