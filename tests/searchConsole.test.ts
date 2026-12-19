// Run: npm run test:sync   (or: npx tsx tests/searchConsole.test.ts)
import assert from "node:assert/strict";
import { pageRefOf, summarise, isStriking, HIGH_IMPRESSIONS } from "../scripts/pipeline/searchConsole";
import { parseQueryFixLines, applyQueryFixes } from "../scripts/guides/queryRepair";
import { compactPageStats, statOf } from "../scripts/guides/pageStats";
import { isHeld, protectedStats } from "../scripts/guides/searchHold";
import { assessTraffic, trafficPages, trafficTimeline } from "../scripts/pipeline/searchTraffic";

let passed = 0;
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log("PASS  " + name); }
  catch (e: any) { console.log("FAIL  " + name + "   -> " + String(e.message).split("\n")[0]); process.exitCode = 1; }
}

test("site URLs as guide pages (any language), game pages and the rest", () => {
  assert.deepEqual(pageRefOf("https://questcompendium.com/guides/baldur-s-gate-3/ravaged-beach/"), { lang: "en", key: "baldur-s-gate-3", slug: "ravaged-beach" });
  assert.deepEqual(pageRefOf("https://questcompendium.com/es/guides/baldur-s-gate-3/ravaged-beach/index.html"), { lang: "es", key: "baldur-s-gate-3", slug: "ravaged-beach" });
  assert.deepEqual(pageRefOf("https://questcompendium.com/guides/baldur-s-gate-3/"), { lang: "en", key: "baldur-s-gate-3" });
  assert.deepEqual(pageRefOf("https://questcompendium.com/guides/baldur-s-gate-3/achievements/"), { lang: "en", key: "baldur-s-gate-3" });
  assert.equal(pageRefOf("https://questcompendium.com/"), null);
  assert.equal(pageRefOf("not a url"), null);
});

test("rows summed per page across languages, queries by impressions, weighted position", () => {
  const rows = [
    { query: "bg3 thieves tools location", page: "https://questcompendium.com/guides/baldur-s-gate-3/ravaged-beach/", clicks: 3, impressions: 100, ctr: 0.03, position: 8 },
    { query: "bg3 thieves tools location", page: "https://questcompendium.com/es/guides/baldur-s-gate-3/ravaged-beach/", clicks: 1, impressions: 100, ctr: 0.01, position: 12 },
    { query: "harper cache bg3", page: "https://questcompendium.com/guides/baldur-s-gate-3/ravaged-beach/", clicks: 5, impressions: 50, ctr: 0.1, position: 4 },
    { query: "hogwarts legacy guide", page: "https://questcompendium.com/", clicks: 0, impressions: 40, ctr: 0, position: 30 },
  ];
  const s = summarise(rows);
  assert.equal(s.totals.impressions, 290);
  assert.equal(s.totals.clicks, 9);
  assert.equal(s.pages.length, 1);
  const p = s.pages[0];
  assert.equal(p.impressions, 250);
  assert.equal(p.position, 8.8); // (8*100 + 12*100 + 4*50) / 250
  assert.deepEqual(p.queries.map((q) => [q.query, q.impressions, q.position]), [["bg3 thieves tools location", 200, 10], ["harper cache bg3", 50, 4]]);
  assert.equal(s.offGuide.length, 1); // the home page query: a game without a guide, maybe
  assert.equal(s.queries[0].query, "bg3 thieves tools location");
});

test("pages ranking 5-20 with high impressions go first", () => {
  assert.equal(isStriking({ position: 8.8, impressions: HIGH_IMPRESSIONS }), true);
  assert.equal(isStriking({ position: 3, impressions: 5000 }), false);
  assert.equal(isStriking({ position: 25, impressions: 5000 }), false);
  assert.equal(isStriking({ position: 12, impressions: HIGH_IMPRESSIONS - 1 }), false);
});

test("the repair: a vague entry rewritten, a missing answer added, a clearer title; unknown ids ignored", () => {
  const page = { name: "Ravaged Beach", items: [{ id: "x1", name: "Thieves' Tools", where: "On the beach", missable: false, sources: ["old"] }], secrets: [{ id: "s1", text: "A cache" }] };
  const parsed = parseQueryFixLines([
    "ITEM: x1 | Thieves' Tools | From the Ravaged Beach waypoint, walk south to the Nautiloid wreck; in the chest beside the dead mind flayer | open the chest | ",
    "ITEM: new | Harper's Map | From the Roadside Cliffs waypoint, west to the cliff edge; the Ornate Chest under the Scuffed Rock | drag the Scuffed Rock aside | lost once you leave for Act 2",
    "ITEM: x9 | Not on the page | anywhere | x |",
    "TITLE: Ravaged Beach – Baldur's Gate 3: Thieves' Tools, Harper Cache",
    "DESCRIPTION: Where to find Thieves' Tools and the Harper cache on the Ravaged Beach in Baldur's Gate 3, step by step.",
  ].join("\n"), new Set(["x1", "s1"]));
  assert.equal(parsed.changes.length, 2);
  const out = applyQueryFixes(page, parsed, ["bg3.wiki"]);
  assert.match(out.items[0].where, /^From the Ravaged Beach waypoint/);
  assert.equal(out.items[0].how, "open the chest");
  assert.equal(out.items[0].updatedFrom, "search queries");
  assert.equal(out.items[1].name, "Harper's Map");
  assert.equal(out.items[1].missable, true);
  assert.equal(out.items[1].lockout, "lost once you leave for Act 2");
  assert.ok(!["x1", "s1"].includes(out.items[1].id));
  assert.equal(out.seoTitle, "Ravaged Beach – Baldur's Gate 3: Thieves' Tools, Harper Cache");
  assert.match(out.seoDescription!, /step by step/);
});

test("every page's numbers kept compactly (only pages with impressions), read back per page", () => {
  const pages = [
    { key: "rdr2", slug: "lakay", impressions: 40, clicks: 2, position: 11.26 },
    { key: "rdr2", slug: "colter", impressions: 900, clicks: 30, position: 6.04 },
    { key: "rdr2", slug: "nobody", impressions: 0, clicks: 0, position: 0 },
  ];
  const map = compactPageStats(pages);
  assert.deepEqual(Object.keys(map), ["rdr2/colter", "rdr2/lakay"]);
  assert.deepEqual(map["rdr2/lakay"], [40, 2, 11.3]);
  assert.deepEqual(statOf(map, "rdr2", "colter"), { impressions: 900, clicks: 30, position: 6 });
  // A staged key reads the live page's numbers; a page with no impressions has none.
  assert.equal(statOf(map, "rdr2--next", "lakay")!.impressions, 40);
  assert.equal(statOf(map, "rdr2", "nobody"), null);
  assert.equal(statOf(null, "rdr2", "lakay"), null);
});

test("the page map stays under the size limit, dropping the pages with the fewest impressions", () => {
  const many = Array.from({ length: 5000 }, (_, i) => ({ key: "a-very-long-guide-key-for-the-size-test", slug: `page-number-${i}`, impressions: 5000 - i, clicks: 0, position: 10 }));
  const map = compactPageStats(many, 50_000);
  const n = Object.keys(map).length;
  assert.ok(n > 100 && n < 5000);
  assert.ok(JSON.stringify(map).length < 60_000);
  assert.ok(map["a-very-long-guide-key-for-the-size-test/page-number-0"]);
  assert.equal(map["a-very-long-guide-key-for-the-size-test/page-number-4999"], undefined);
  // The real limit holds every guide page with room to spare (the site has about 2,500 English pages).
  assert.equal(Object.keys(compactPageStats(many)).length, 5000);
});

test("Daily traffic protects low-volume clicks and anonymous searches without double counting", () => {
  const row = (path: string, clicks: number, impressions: number) =>
    ({ keys: ["https://questcompendium.com/" + path], clicks, impressions, position: 9 });
  const daily = trafficPages([row("guides/g/a/", 1, 1), row("guides/g/b/", 0, 7), row("es/guides/g/b/", 0, 3),
    row("guides/g/c/", 0, 9), row("guides/g/", 10, 100)]);
  assert.deepEqual(daily, { "g/a": [1, 1, 9], "g/b": [10, 0, 9] });
  const stats = protectedStats({ "g/a": [1, 1, 9], "g/d": [3, 1, 8] }, daily);
  assert.equal(stats["g/a"][1], 1);
  const old = Date.UTC(2026, 8, 1), now = Date.UTC(2026, 11, 17);
  const state = { firstSeen: { "g/a": old, "g/b": old, "g/c": old, "g/d": old, "g/new": now },
    windowStart: Date.UTC(2026, 10, 15), stats };
  for (const slug of ["a", "b", "d", "new"]) assert.equal(isHeld(state, "g", slug, false, now), false);
  assert.equal(isHeld(state, "g", "c", false, now), true);
  assert.equal(isHeld(state, "g", "c", true, now), false);
});

const baseline = Array.from({ length: 8 }, (_, i) => ({ date: "2026-12-" + (10+i), clicks: 100, impressions: 21000, position: 8 }));
test("A fresh day without a metadata marker cannot replace Google's final counts", () => {
  const fresh = {date:"2026-12-18",clicks:1,impressions:304,position:19.29};
  const complete = [...baseline.slice(0,7),{date:"2026-12-17",clicks:12,impressions:3203,position:9.49}];
  const {days,incomplete} = trafficTimeline(complete,[fresh,...baseline]);
  assert.equal(days.length,9);
  assert.equal(incomplete, fresh.date);
  const report = assessTraffic(days, fresh.date, incomplete);
  assert.equal(report.latest.clicks,12);
  assert.match(report.line,/2026-12-18 \(preliminary\)/);
  assert.equal(report.warning,true);
  assert.equal(trafficTimeline(days,[fresh]).incomplete,undefined);
  assert.throws(()=>trafficTimeline([],baseline));
});
test("A provisional collapse is marked separately from completed days", () => {
  const days = [...baseline, { date: "2026-12-18", clicks: 0, impressions: 243, position: 17.6 }];
  const result = assessTraffic(days, "2026-12-18", "2026-12-18");
  assert.equal(result.latest.date, "2026-12-17");
  assert.equal(result.warning, true);
  assert.match(result.line, /preliminary/);
  assert.equal(assessTraffic(days, "2026-12-18").warning, true);
  assert.equal(assessTraffic(baseline, "2026-12-17").warning, false);
});
test("A delayed or missing date does not turn into a zero-click day", () => {
  const result = assessTraffic(baseline, "2026-12-21");
  assert.equal(result.warning, true);
  assert.doesNotMatch(result.line, /\b0 clicks/);
  assert.throws(() => assessTraffic([], "2026-12-21"));
});
test("Clicks and impressions alert independently against seven completed days", () => {
  for (const drop of [{ clicks: 50 }, { impressions: 10500 }]) {
    const days = [...baseline, { ...baseline[0], date: "2026-12-18", ...drop }];
    assert.ok(assessTraffic(days, "2026-12-18").warning);
  }
});

test("A week of losses cannot reset the comparison to zero and report a false recovery", () => {
  const low = baseline.map(day => ({ ...day, clicks: 0, impressions: 243 }));
  const prior = { clicks: 100, impressions: 21000 };
  const result = assessTraffic(low, "2026-12-17", undefined, prior);
  assert.ok(result.warning);
  assert.deepEqual(result.incident, prior);
  assert.equal(assessTraffic(baseline, "2026-12-17", undefined, prior).incident, null);
});

console.log(`\n${passed} tests passed`);
