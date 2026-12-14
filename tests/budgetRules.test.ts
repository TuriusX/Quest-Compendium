// Run: npm run test:sync   (or: npx tsx tests/budgetRules.test.ts)
import assert from "node:assert/strict";
import { stepCost, afterFailedTry, stopPage, worstCost, startNeed, rollingDayCap, coreDayCap, upkeepRoom, guideWalkCheck, BIG_STEP_MIN, RETRY_DAYS, TRANSLATE_SHARE, WALK_START, WALK_FAIL_STOP } from "../scripts/pipeline/budgetRules";
import { parseSteamAchievements } from "../scripts/guides/steamAchievements";
import { languageWeights, rankTranslations } from "../scripts/guides/translateBackfill";
import { namesToLookUp } from "../scripts/guides/officialNames";

let passed = 0;
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log("PASS  " + name); }
  catch (e: any) { console.log("FAIL  " + name + "   -> " + String(e.message).split("\n")[0]); process.exitCode = 1; }
}

test("a failed repair comes back a week later, and the second failure stops it", () => {
  const now = 1000;
  const first = afterFailedTry({ game: "Starfield" }, now);
  assert.equal(first.stopped, false);
  assert.equal(first.item.tries, 1);
  assert.equal(first.item.retryAfter, now + RETRY_DAYS * 86_400_000);
  assert.equal(afterFailedTry(first.item, now).stopped, true);
});

test("a page attempt stops at $0.75, and Dawnshore's $1.15 fits a re-verification's worst case", () => {
  assert.equal(stopPage(0.74), false);
  assert.equal(stopPage(0.75), true);
  assert.ok(worstCost("reverify") >= 1.15);
  assert.equal(stopPage(0.64, true), false);
  assert.equal(stopPage(0.65, true), true);
  assert.ok(worstCost("walkthrough") >= WALK_FAIL_STOP);
  assert.ok(worstCost("anything new") > 0);
});

test("the day's cap: what's left over the days left, so unused days roll over and the month ends at its cap", () => {
  assert.equal(rollingDayCap(60, 30, 15), 2);
  assert.equal(rollingDayCap(60, 0, 30), 2);
  assert.ok(rollingDayCap(60, 10, 25) > rollingDayCap(60, 10, 26));
  assert.equal(rollingDayCap(60, 70, 5), 0);
  // Spending each day's cap ends the month exactly at the cap.
  let spent = 8.3;
  for (let left = 29; left >= 1; left--) spent += rollingDayCap(60, spent, left);
  assert.ok(Math.abs(spent - 60) < 1e-9);
  assert.ok(BIG_STEP_MIN >= 2.79);
});

test("upkeep: 20% of the day, or what has built up so one re-verification can fit", () => {
  const u = { dayCap: 1.78, monthCap: 60, daysInMonth: 30 };
  assert.ok(Math.abs(upkeepRoom({ ...u, spentMonth: 50, spentToday: 0, dayOfMonth: 2 }) - 0.356) < 1e-9);
  assert.ok(Math.abs(upkeepRoom({ ...u, spentMonth: 1, spentToday: 0, dayOfMonth: 10 }) - 3) < 1e-9);
  assert.ok(upkeepRoom({ ...u, spentMonth: 50, spentToday: 0.4, dayOfMonth: 2 }) < 0);
});

test("a walkthrough starts at $0.20, above the dearest live page ($0.16): its worst case still fits the day's cap, with translations' share behind it", () => {
  assert.equal(WALK_START, 0.2);
  assert.equal(startNeed("walkthrough"), WALK_START);
  assert.ok(WALK_START + TRANSLATE_SHARE >= worstCost("walkthrough"));
  assert.equal(startNeed("reverify"), worstCost("reverify"));
  assert.equal(startNeed("place"), worstCost("place"));
});

const walk = (statuses: string[]) => statuses.map((status, i) => ({ status, at: i + 1, dollars: 0.3 }));
test("a guide's walkthroughs: fewer than 7 of 10 live pauses it; four not live settles it early", () => {
  assert.equal(guideWalkCheck(walk(Array(9).fill("live"))).verdict, "wait");
  assert.deepEqual(guideWalkCheck(walk([...Array(7).fill("live"), ...Array(3).fill("not live")])), { verdict: "ok", live: 7, tried: 10, through: 10 });
  assert.equal(guideWalkCheck(walk(["not live", "live", "not live", "not live"])).verdict, "wait");
  assert.deepEqual(guideWalkCheck(walk(["not live", "live", "not live", "not live", "not live"])), { verdict: "pause", live: 1, tried: 5, through: 5 });
  // A daily limit isn't the guide's fault.
  assert.equal(guideWalkCheck(Array.from({ length: 5 }, (_, i) => ({ status: "error", at: i, dollars: 0 }))).verdict, "wait");
  assert.equal(guideWalkCheck([{ status: "error", at: 1, dollars: 0.2 }]).tried, 1);
});

// As Steam's page has it now: JSON in a script string, with a quote inside a description.
const page = String.raw`<script>self.__next_f.push([1,"{\"language\":\"english\",\"groups\":[{\"id\":0,\"achievements\":[{\"internal_key\":256,\"api_name\":\"ACH00\",\"name\":\"Elden Ring\",\"description\":\"Obtained all achievements\",\"hidden\":false,\"archived\":false,\"icon_achieved\":\"a.jpg\"},{\"internal_key\":257,\"api_name\":\"ACH01\",\"name\":\"Elden Lord\",\"description\":\"Achieved the \\\"Elden Lord\\\" ending\",\"hidden\":true,\"archived\":false,\"icon_achieved\":\"b.jpg\"},{\"internal_key\":258,\"name\":\"Old one\",\"description\":\"\",\"hidden\":false,\"archived\":true}]}]},{\"percentages\":{\"256\":10.5,\"257\":23.899999618530273}}"])</script>`;

test("Steam's new page: names, descriptions, hidden flags and rarity from its data; archived ones left out", () => {
  const list = parseSteamAchievements(page, 1245620);
  assert.deepEqual(list.map((a) => a.name), ["Elden Ring", "Elden Lord"]);
  assert.equal(list[1].desc, 'Achieved the "Elden Lord" ending');
  assert.equal(list[1].hidden, true);
  assert.equal(list[1].rarity, 23.9);
  assert.match(list[0].icon, /apps\/1245620\/a\.jpg$/);
});

test("Steam's old markup is still read", () => {
  const list = parseSteamAchievements('<div class="achieveRow "><img src="i.jpg"><div class="achievePercent">12.5%</div><h3>Old &amp; Gold</h3><h5>Do it</h5></div>', 1);
  assert.deepEqual(list, [{ name: "Old & Gold", desc: "Do it", rarity: 12.5, icon: "i.jpg", hidden: false }]);
});

test("a page with no achievements is an empty list", () => {
  assert.deepEqual(parseSteamAchievements("<html></html>", 1), []);
});

test("translations: the most-visited guide and the most-used languages first; none left out", () => {
  const w = languageWeights({ questions: { "Brazilian Portuguese": 21, French: 13, English: 213 }, settings: { es: 4, en: 17 }, impressions: { de: 500 } });
  assert.equal(w.pt, 22);
  assert.equal(w.es, 5);
  assert.equal(w.de, 6);
  assert.equal(w.ko, 1);
  const r = rankTranslations([{ key: "small", game: "S", demand: 10, languages: [] }, { key: "big", game: "B", demand: 1000, languages: ["pt"] }], w);
  assert.deepEqual([r[0].key, r[0].lang], ["big", "fr"]);
  assert.equal(r.length, 15);
  assert.ok(!r.some((g) => g.key === "big" && g.lang === "pt"));
});

test("official names to look up: places first, then what's named most; no generic containers", () => {
  const names = namesToLookUp([{ name: "Port Hanshan", items: [{ name: "Storage Locker" }, { name: "Garage Pass" }, { name: "Garage Pass" }], fights: [{ name: "Benezia" }] }]);
  assert.deepEqual(names, ["Port Hanshan", "Garage Pass", "Benezia"]);
  assert.equal(namesToLookUp(Array.from({ length: 200 }, (_, i) => ({ name: `Place ${i}` }))).length, 60);
});

test("the core programme keeps its fixed cap through November, then rolls with unspent money carried forward", () => {
  const c = { fixed: 6, monthly: 30, spentToday: 0 };
  assert.equal(coreDayCap({ ...c, month: "2026-11", spentMonth: 0, dayOfMonth: 30, daysInMonth: 30 }), 6);
  assert.ok(Math.abs(coreDayCap({ ...c, month: "2026-12", spentMonth: 0, dayOfMonth: 1, daysInMonth: 31 }) - 30 / 31) < 1e-9);
  assert.equal(coreDayCap({ ...c, month: "2026-12", spentMonth: 5, dayOfMonth: 16, daysInMonth: 31 }), 25 / 16);
  assert.equal(coreDayCap({ ...c, month: "2026-12", spentMonth: 5, spentToday: 1, dayOfMonth: 16, daysInMonth: 31 }), 26 / 16);
  assert.equal(coreDayCap({ ...c, month: "2026-12", spentMonth: 30, dayOfMonth: 20, daysInMonth: 31 }), 0);
});

test("A2: a step stopped before its Usage line counts at the limit it was handed", () => {
  const base = { reportedSearches: 4, tokenGuess: 0.05, searchPrice: 0.014, limit: 2.5 };
  // Its own Usage line: what it says, stopped or not.
  assert.deepEqual(stepCost({ ...base, usage: { searches: 7, dollars: 0.42 }, stopped: true }), { searches: 7, dollars: 0.42, unknown: false });
  // Ended normally without one: its own estimate, as before.
  const est = stepCost({ ...base, usage: null, stopped: false });
  assert.equal(est.unknown, false);
  assert.ok(Math.abs(est.dollars - (0.05 + 4 * 0.014)) < 1e-9);
  // Stopped (45 minutes, or killed) without one: the whole limit, so the next step can't be handed the same room.
  assert.deepEqual(stepCost({ ...base, usage: null, stopped: true }), { searches: 4, dollars: 2.5, unknown: true });
  // No limit was set (no cap): its estimate, still marked unknown.
  const open = stepCost({ ...base, usage: null, stopped: true, limit: null });
  assert.equal(open.unknown, true);
  assert.ok(Math.abs(open.dollars - (0.05 + 4 * 0.014)) < 1e-9);
});

console.log(`\n${passed} tests passed`);
