// Run: npx tsx tests/records.test.ts
import assert from "node:assert/strict";
import { weekOf, periodKey, totals, bestsOf, compare, alertText, welcomeText, when, type DayRow } from "../records";

let passed = 0;
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log("PASS  " + name); }
  catch (e: any) { console.log("FAIL  " + name + "   -> " + String(e.message).split("\n")[0]); process.exitCode = 1; }
}
const row = (q: number, t = 0, ids: string[] = [], s = 0, i = 0, tr = 0): DayRow => ({ q, t, ids: new Set(ids), s, i, tr });
const rows = (o: Record<string, DayRow>) => new Map(Object.entries(o));

test("records: weeks start on Monday, months by the calendar", () => {
  assert.equal(weekOf("2026-12-06"), "2026-11-30"); // a Sunday
  assert.equal(weekOf("2026-11-30"), "2026-11-30"); // a Monday
  assert.equal(weekOf("2026-12-01"), "2026-11-30");
  assert.equal(periodKey("month", "2026-12-06"), "2026-12");
});

test("records: players over a week are counted once each, the other counts add up", () => {
  const t = totals(rows({ "2026-11-30": row(5, 2, ["a", "b"], 1), "2026-12-01": row(3, 1, ["b", "c"]) }), "week");
  assert.deepEqual(t.get("2026-11-30"), { q: 8, t: 3, p: 3, s: 1, i: 0, tr: 0 });
});

test("records: the bests are the highest period, the earliest when tied, none as 0", () => {
  const b = bestsOf(rows({ "2026-11-20": row(9), "2026-11-21": row(9), "2026-11-30": row(4) }));
  assert.deepEqual(b["day.q"], { v: 9, key: "2026-11-20" });
  assert.deepEqual(b["week.q"], { v: 18, key: "2026-11-16" });
  assert.deepEqual(b["day.tr"], { v: 0, key: "" });
});

test("records: beating an earlier best is a record, once; growing the current one is quiet", () => {
  const best = bestsOf(rows({ "2026-12-05": row(10) }));
  const r1 = compare(best, "2026-12-06", rows({ "2026-12-05": row(10), "2026-12-06": row(11) }));
  assert.deepEqual(r1.broken.map((b) => `${b.period}.${b.metric}`), ["day.q"]);
  assert.deepEqual(r1.next["day.q"], { v: 11, key: "2026-12-06" });
  const r2 = compare(r1.next, "2026-12-06", rows({ "2026-12-05": row(10), "2026-12-06": row(15) }));
  assert.equal(r2.broken.length, 0);
  assert.deepEqual(r2.next["day.q"], { v: 15, key: "2026-12-06" });
  // The week (Nov 30–Dec 6) already held the best (it has Dec 5's 10), so it grows quietly too.
  assert.equal(r1.next["week.q"].key, "2026-11-30");
});

test("records: equalling a best isn't a record", () => {
  const best = bestsOf(rows({ "2026-12-05": row(10) }));
  assert.equal(compare(best, "2026-12-07", rows({ "2026-12-07": row(10) })).broken.filter((b) => b.period === "day").length, 0);
});

test("records: the email names the count, the period and the old best", () => {
  const m = alertText([
    { period: "day", metric: "t", v: 212, key: "2026-12-06", old: { v: 187, key: "2026-11-30" } },
    { period: "month", metric: "tr", v: 1, key: "2026-12", old: { v: 0, key: "" } },
  ]);
  assert.equal(m.subject, "🏆 New record: 212 quick answers today (+1 more)");
  assert.match(m.text, /quick answers: 212 today, old best 187 \(Mon, Nov 30\)/);
  assert.match(m.text, /free trials started: 1 this month, the first ever/);
  assert.equal(when("week", "2026-11-23"), "the week of Nov 23");
  assert.equal(when("month", "2026-11"), "November 2026");
  assert.match(welcomeText(bestsOf(rows({ "2026-12-05": row(10) }))).text, /full answers: best day 10 \(Sat, Dec 5\)/);
});

console.log(`\n${passed} passed`);
