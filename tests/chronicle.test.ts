import assert from "node:assert/strict";
import {
  chronicleLines, chronicleNow, playDays, planChronicle, chroniclePrompt, parseEntries, toChapter, sortChapters, entryWords,
  normalizeChronicleConfig, soften, localDay, validTz, MAX_DAYS_AT_ONCE, type Chapter,
} from "../chronicle";

const TZ = "America/Chicago";
// Noon Chicago time on Dec 1, 2 and 4 (18:00 UTC).
const d1 = Date.UTC(2026, 11, 1, 18);
const d2 = Date.UTC(2026, 11, 2, 18);
const d4 = Date.UTC(2026, 11, 4, 18);
const tab: any = {
  name: "FINAL FANTASY VI",
  place: { name: "Figaro Castle", story: "Locke introduces Terra to King Edgar" },
  messages: [
    { role: "user", text: "Which rage actually heals?", timestamp: d1 + 1000 },
    { role: "model", text: "None of Gau's early rages heal. <b>Stray Cat</b> is a good pick.", timestamp: d1 + 2000 },
    { role: "user", text: "🎤 Voice question", timestamp: d2 + 5000 },
    { role: "model", text: "Narshe's treasure house has six chests.", timestamp: d2 + 6000 },
  ],
  talk: [
    { role: "user", text: "Yeah, shut up.", timestamp: d1 + 3000 },
    { role: "assistant", text: "Fair enough!", timestamp: d1 + 3500 },
    { role: "user", text: "This fucking boss again", timestamp: d4 + 7000 },
  ],
  questLog: { passed: [{ text: "Board the Serpent Trench", place: "Crescent Mountain", at: d2 + 4000 }] },
};
const play: any = { state: { who: "", party: "Locke, Edgar, Sabin", story: "Terra fled west", open: ["Track Terra to Zozo"] }, entries: [{ kind: "found", text: "Genji Glove", at: d2 + 4500 }] };

// 1. Lines: questions with answer gists, Talk, steps, finds; oldest first. Rude remarks stay; strong swearing is blanked.
const lines = chronicleLines(tab, play);
const all = lines.map((l) => l.s).join("\n");
assert.ok(all.includes('ASKED "Which rage actually heals?" -> answer gist: None of Gau\'s early rages heal. Stray Cat'), "answer gist without markup");
assert.ok(all.includes("ASKED (by voice)"), "voice placeholders aren't quoted");
assert.ok(all.includes("STEP DONE: Board the Serpent Trench (Crescent Mountain)"));
assert.ok(all.includes("FOUND: Genji Glove"));
assert.ok(/shut up/.test(all), "a rude remark stays (told tastefully)");
assert.ok(all.includes("f******") && !/fucking/.test(all), "strong swearing blanked");
assert.ok(all.indexOf("heals") < all.indexOf("Serpent Trench") && all.indexOf("Serpent Trench") < all.indexOf("boss again"), "oldest first");
assert.equal(lines.filter((l) => l.counts).length, 6, "the companion's line doesn't count");
assert.equal(soften("Shut the gate"), "Shut the gate");
assert.equal(soften("Oh shit, Kefka."), "Oh s***, Kefka.");

// 2. Days: the player's local date, numbered from 1, only days with something the player did.
assert.equal(localDay(Date.UTC(2026, 11, 2, 3), TZ), "2026-12-01", "9pm in Chicago is still Dec 1");
assert.equal(validTz("Not/AZone"), TZ);
assert.equal(validTz("Europe/Berlin"), "Europe/Berlin");
const days = playDays(lines, TZ);
assert.deepEqual(days.map((d) => [d.day, d.n, d.count]), [["2026-12-01", 1, 2], ["2026-12-02", 2, 3], ["2026-12-04", 3, 1]]);

// 3. The plan: nothing written yet means every day, one entry each, oldest first.
const fresh = planChronicle(days, [], TZ);
assert.deepEqual(fresh.map((e) => [e.days.map((d) => d.n), e.fold]), [[[1], false], [[2], false], [[3], false]]);
// Written days are skipped; a day that went on after it was written (2+ new things) is written again.
const ch = (d: (typeof days)[number], to = d.to, extra: Partial<Chapter> = {}): Chapter => ({ id: `c${d.n}`, n: d.n, title: "T", text: "x", previously: "", at: 0, from: d.from, to, day: d.day, ...extra });
assert.equal(planChronicle(days, days.map((d) => ch(d)), TZ).length, 0, "all written");
const again = planChronicle(days, [ch(days[0]), ch(days[1], days[1].from)], TZ);
assert.deepEqual(again.map((e) => [e.days[0].n, e.replaces]), [[2, "c2"], [3, undefined]], "day 2 went on: written again; day 3 new");
assert.equal(planChronicle(days, [ch(days[0]), ch(days[1], days[1].to - 100), ch(days[2])], TZ).length, 0, "one new thing isn't enough to rewrite");
// An old entry (before days) covers its time span: chapter 1 "the story so far" up to Dec 2.
const old: Chapter = { id: "old", n: 1, title: "So far", text: "x", previously: "Then Terra fled.", at: 0, from: d1, to: d2 + 9000 };
assert.deepEqual(planChronicle(days, [old], TZ).map((e) => e.days[0].n), [3]);
// A long backlog: the oldest days fold into one entry, the newest MAX-1 stay one per day.
const many = Array.from({ length: 10 }, (_, i) => ({ at: Date.UTC(2026, 10, 10 + i, 18), s: `STEP DONE: step ${i}`, counts: true }));
const big = planChronicle(playDays(many, TZ), [], TZ);
assert.equal(big.length, MAX_DAYS_AT_ONCE);
assert.ok(big[0].fold && big[0].days.length === 10 - (MAX_DAYS_AT_ONCE - 1));
assert.ok(big.slice(1).every((e) => !e.fold && e.days.length === 1));

// 4. Length follows the day: a light day gets a few lines.
assert.deepEqual(entryWords(fresh[2]), [40, 80]);
assert.deepEqual(entryWords(big[0]), [160, 240]);

// 5. The prompt: the voice, the entry before, where things stand now, each day's material with its words.
const p = chroniclePrompt({ entries: fresh, now: chronicleNow(tab, play), narrator: { who: "a resourceful Figaro airship mechanic", delivery: "practical" }, last: old });
assert.ok(p.includes("Figaro airship mechanic") && p.includes("Then Terra fled") === false && p.includes('"So far"'));
assert.ok(p.includes("WHERE THINGS STAND NOW") && p.includes("PARTY NOW: Locke, Edgar, Sabin") && p.includes("WHERE THEY ARE NOW: Figaro Castle"));
assert.ok(p.includes("=== ENTRY 1: DAY 1 (Dec 1), 40-80 words ===") && p.includes("=== ENTRY 3: DAY 3 (Dec 4)"));
assert.ok(p.indexOf("rage actually heals") < p.indexOf("=== ENTRY 2") && p.indexOf("Genji Glove") > p.indexOf("=== ENTRY 2"), "each day's lines under its entry");
assert.ok(/endearingly/.test(p) && /girlfriend/.test(p) && /shut up is fine/.test(p), "teasing and tasteful rudeness are in the rules");
assert.ok(chroniclePrompt({ entries: fresh, now: "GAME: x" }).includes("This is the start of the story."));
assert.ok(chroniclePrompt({ entries: big, now: "GAME: x" }).includes("the story so far, one entry for all of these days"));

// 6. The model's answer: entries by number, short or missing ones left out, swearing blanked.
const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
const got = parseEntries(JSON.stringify({ entries: [{ entry: 1, title: "Gears and Claws", text: words(50) }, { entry: 2, title: "Short", text: "Too short." }, { entry: 3, title: "Boss", text: `${words(40)} fucking boss` }], previously: "Now at Figaro Castle, next Zozo." }), 3);
assert.deepEqual([...got.entries.keys()], [1, 3]);
assert.ok(got.entries.get(3)!.text.endsWith("f****** boss"));
assert.equal(got.previously, "Now at Figaro Castle, next Zozo.");
assert.equal(parseEntries("```json\n" + JSON.stringify({ entries: [{ title: "T", text: words(30) }] }) + "\n```", 1).entries.get(1)?.title, "T", "fenced JSON, numbered by order");
assert.equal(parseEntries("not json", 2).entries.size, 0);
assert.equal(parseEntries(JSON.stringify({ entries: [{ entry: 9, title: "T", text: words(30) }] }), 2).entries.size, 0, "out-of-range entries dropped");

// 7. Kept entries: a day, or a folded span; story order puts old entries (no day) by their time.
const c3 = toChapter(fresh[2], { title: "Boss", text: "t" }, 5);
assert.deepEqual([c3.n, c3.day, c3.fromDay], [3, "2026-12-04", undefined]);
const cf = toChapter(big[0], { title: "So far", text: "t" }, 5);
assert.deepEqual([cf.fromN, cf.n, cf.fromDay, cf.day], [1, 5, "2026-11-10", "2026-11-14"]);
assert.deepEqual(sortChapters([c3, old], TZ).map((c) => c.id), [old.id, c3.id]);

// 8. Settings: the owner only unless set; caps kept in range.
assert.deepEqual(normalizeChronicleConfig({}), { mode: "owner", dollarsPerDay: 2, perAccountPerDay: 10 });
assert.equal(normalizeChronicleConfig({ mode: "all", dollarsPerDay: 999 }).dollarsPerDay, 50);
assert.equal(normalizeChronicleConfig({ mode: "weird" }).mode, "owner");

console.log("chronicle: all passed");
