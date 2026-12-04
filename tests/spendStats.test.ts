// Run: npx tsx tests/spendStats.test.ts
import assert from "node:assert/strict";
import { areaForPath } from "../spendLedger";
import { classify, spendFrom } from "../spendStats";

let passed = 0;
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log("PASS  " + name); }
  catch (e: any) { console.log("FAIL  " + name + "   -> " + String(e.message).split("\n")[0]); process.exitCode = 1; }
}

test("a request's area is its path after /api/ (two parts for the website, admin and Live)", () => {
  assert.equal(areaForPath("/api/chat"), "chat");
  assert.equal(areaForPath("/api/site/ask?x=1"), "site/ask");
  assert.equal(areaForPath("/api/live/lookup"), "live/lookup");
  assert.equal(areaForPath("/api/admin/images/123"), "admin/images");
  assert.equal(areaForPath("/api/guides/abc/def"), "guides");
  assert.equal(areaForPath("/somepage"), "other");
});

test("areas land in the right group", () => {
  assert.equal(classify("server", "chat").group, "apps");
  assert.equal(classify("server", "talk").line, "Talk");
  assert.equal(classify("server", "site_ask").group, "website");
  assert.equal(classify("server", "guide-check").group, "guides");
  assert.equal(classify("pipeline", "build").line, "Nightly guide pipeline");
  assert.equal(classify("local", "check").group, "local");
  assert.equal(classify("server", "something-new").group, "other");
});

const days = ["2026-12-03", "2026-12-04"];
const base = { days, prevDays: ["2026-12-01", "2026-12-02"], seriesDays: ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"], monthDays: ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"], localMonth: 0, startedDay: "2026-12-04" };
const docs = [
  { day: "2026-12-04", source: "server", areas: { chat: { d: 1, n: 10, s: 2 }, talk: { d: 0.5, n: 5, s: 0 }, live_lookup: { d: 0.2, n: 2, s: 2 } }, models: { "gemini-3_8-flash": { d: 1.7, n: 17 } } },
  { day: "2026-12-03", source: "pipeline", areas: { build: { d: 2, n: 20, s: 4 } } },
  { day: "2026-12-02", source: "server", areas: { chat: { d: 3, n: 30, s: 0 } } },
];

test("totals add every source, and Live comes from its own count (its lookups aren't counted twice)", () => {
  const r = spendFrom({ ...base, docs, live: { "2026-12-04": 0.3 } });
  assert.equal(r.total.toFixed(2), "3.80"); // 1 + 0.5 + 2 + live 0.3 (not the 0.2 lookup)
  assert.equal(r.prev.toFixed(2), "3.00");
  assert.deepEqual(r.groups.map((g) => g.id), ["guides", "apps", "live"]); // biggest first
  assert.equal(r.groups[1].lines[0].label, "Answers (Ask)");
  assert.equal(r.searches, 6); // the Live lookup's 2 are in Live's own count
  const d4 = r.series.find((x) => x.day === "2026-12-04")!;
  assert.equal(d4.total.toFixed(2), "1.80");
  assert.equal(r.month.total.toFixed(2), "6.80");
  assert.equal(r.month.daysInMonth, 31);
});

test("scripts on a computer before the record began are added to the month, not to the days", () => {
  const r = spendFrom({ ...base, docs: [...docs, { day: "2026-12-04", source: "local", areas: { check: { d: 1, n: 1, s: 0 } } }], live: {}, localMonth: 5 });
  assert.equal(r.month.localBefore.toFixed(2), "4.00");
  assert.equal(r.total.toFixed(2), "4.50");
  assert.ok(r.beforeStart);
});

console.log(`\n${passed} passed`);
