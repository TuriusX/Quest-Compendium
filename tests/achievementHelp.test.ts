import assert from "node:assert/strict";
import { batchState, helpStatus, firstBatches, batchOf, readTips, batchPrompt, asGuide, forApp, achKey, type HelpDoc } from "../achievementHelp";
import { achievementRecords } from "../scripts/guides/records";
import { parseAchLine } from "../scripts/guides/achievementPrompt";
import { POPULAR_STEAM_GAMES } from "../src/data/mockGames";

// Steam may return no data for a new player. The picker must not seed a sample save.
assert(POPULAR_STEAM_GAMES.length >= 4);
for (const game of POPULAR_STEAM_GAMES) {
  assert(game.appId && game.name);
  for (const field of ["achievements", "totalAchievements", "unlockedAchievements", "patchNotes"])
    assert(!(field in game), game.name + " supplies " + field);
}

const ach = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `Ach ${i + 1}`, desc: `Do thing ${i + 1}`, rarity: 50, icon: "", hidden: false }));
const now = Date.parse("2026-12-03T12:00:00Z");

// 1. Batches: never tried, running (until stale), done, failed (one retry, then given up).
assert.equal(batchState(undefined, now), "missing");
assert.equal(batchState({ status: "running", startedAt: now - 60_000, attempts: 1 }, now), "running");
assert.equal(batchState({ status: "running", startedAt: now - 10 * 60_000, attempts: 1 }, now), "missing");
assert.equal(batchState({ status: "failed", attempts: 1 }, now), "missing");
assert.equal(batchState({ status: "failed", attempts: 2 }, now), "failed");
assert.equal(batchState({ status: "done" }, now), "done");

// 2. The first open looks up at most 150 (6 batches of 25); an achievement's batch by its place in Steam's list.
assert.deepEqual(firstBatches(40), [0, 1]);
assert.deepEqual(firstBatches(1000), [0, 1, 2, 3, 4, 5]);
assert.equal(batchOf(ach(400), "Ach 26"), 1);
assert.equal(batchOf(ach(400), "ach 300"), 11);
assert.equal(batchOf(ach(10), "Nope"), -1);

// 3. The game's status: a guide's own tips win; ready when its first batches are done (or given up); a later batch on request.
const doc = (n: number, batches: HelpDoc["batches"] = {}, guide = false): HelpDoc => ({ appId: 1, game: "G", key: "g", guide, list: ach(n), listAt: now, batches });
assert.equal(helpStatus(null, [], now), "missing");
assert.equal(helpStatus(doc(30, {}, true), [], now), "guide");
assert.equal(helpStatus(doc(0), [], now), "none");
assert.equal(helpStatus(doc(30), [], now), "missing");
assert.equal(helpStatus(doc(30, { 0: { status: "done" }, 1: { status: "running", startedAt: now } }), [], now), "running");
assert.equal(helpStatus(doc(30, { 0: { status: "done" }, 1: { status: "failed", attempts: 2 } }), [], now), "ready");
assert.equal(helpStatus(doc(400, Object.fromEntries([0, 1, 2, 3, 4, 5].map((i) => [i, { status: "done" as const }]))), [], now), "ready");
assert.equal(helpStatus(doc(400, Object.fromEntries([0, 1, 2, 3, 4, 5].map((i) => [i, { status: "done" as const }]))), [11], now), "missing");

// 4. Replies: only the batch's own achievements, real how-tos, vague places dropped, labels kept.
{
  const batch = ach(3);
  const text = [
    "ACH: Ach 1 | missable: no | Forgotten Crossroads | labels: collectible | Find all 5 grubs in the Forgotten Crossroads.",
    "ACH: Ach 2 | missable: yes | anywhere | labels: none | Spare the merchant before the bridge collapses.",
    "ACH: Ach 9 | missable: no | Somewhere | labels: none | Not in this batch so it is dropped.",
    "ACH: Ach 3 | missable: no | | labels: none | ok",
    "Some chatter the model added.",
  ].join("\n");
  const tips = readTips(text, batch);
  assert.deepEqual(tips.map((t) => t.name), ["Ach 1", "Ach 2"]);
  assert.equal(tips[0].place, "Forgotten Crossroads");
  assert.deepEqual(tips[0].labels, ["collectible"]);
  assert.equal(tips[1].place, undefined);
  assert.equal(tips[1].missable, true);
}

// 5. The question names every achievement, the game's places, and the missable rule; it must search.
{
  const p = batchPrompt("Hollow Knight", ach(2), { guided: false, names: ["Dirtmouth", "Greenpath"] });
  assert.ok(p.includes('"Hollow Knight"') && p.includes("- Ach 2: Do thing 2") && p.includes("Dirtmouth | Greenpath"));
  assert.ok(p.includes("Search the web") && p.includes("Missable means only this"));
}

// 6. Records: looked-up achievements become unconfirmed achievement records in their area; another key's area isn't linked.
{
  const d: HelpDoc = {
    ...doc(3), key: "hollow-knight",
    tips: {
      [achKey("Ach 1")]: { name: "Ach 1", how: "Find all grubs.", missable: false, place: "Forgotten Crossroads", slug: "forgotten-crossroads", placeKey: "hollow-knight", at: now },
      [achKey("Ach 2")]: { name: "Ach 2", how: "Spare him.", missable: true, place: "City", slug: "city", placeKey: "other-key", at: now },
    },
  };
  const recs = achievementRecords(d.key, asGuide(d, true)).filter((r) => r.type === "achievement");
  assert.equal(recs.length, 2);
  assert.equal(recs[0].place, "forgotten-crossroads");
  assert.equal(recs[0].status, "unconfirmed");
  assert.equal(recs[1].place, undefined);
  assert.equal(recs[1].missable, true);
  // What the app gets: the tips (an area slug only in this game's own key), what's still to look up, and the list on request.
  const a: any = forApp(d, { list: true });
  assert.equal(a.tips[achKey("Ach 1")].slug, "forgotten-crossroads");
  assert.equal(a.tips[achKey("Ach 2")].slug, undefined);
  assert.deepEqual(a.batches, [0]);
  assert.equal(a.list.length, 3);
  assert.equal((forApp(d) as any).list, undefined);
}

// 7. The shared reply format still reads the achievement guide's older lines (no labels).
assert.deepEqual(parseAchLine("ACH: Old One | missable: no | Area | How it's done."), { name: "Old One", missable: false, area: "Area", labels: [], how: "How it's done." });

console.log("achievementHelp tests passed");
