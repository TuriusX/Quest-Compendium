import assert from "node:assert/strict";
import { chronicleMaterial, parseChapter, normalizeChronicleConfig, chroniclePrompt, RUDE } from "../chronicle";

const t0 = Date.UTC(2026, 11, 1);
const tab: any = {
  name: "FINAL FANTASY VI",
  place: { name: "Figaro Castle", story: "Locke introduces Terra to King Edgar" },
  messages: [
    { role: "user", text: "Which rage actually heals?", timestamp: t0 + 1000 },
    { role: "model", text: "None of Gau's early rages heal. <b>Stray Cat</b> is a good pick.", timestamp: t0 + 2000 },
    { role: "user", text: "🎤 Voice question", timestamp: t0 + 5000 },
    { role: "model", text: "Narshe's treasure house has six chests.", timestamp: t0 + 6000 },
  ],
  talk: [
    { role: "user", text: "Yeah, shut up.", timestamp: t0 + 3000 },
    { role: "assistant", text: "Fair enough!", timestamp: t0 + 3500 },
    { role: "user", text: "Terra just flew off!", timestamp: t0 + 7000 },
  ],
  questLog: { passed: [{ text: "Board the Serpent Trench", place: "Crescent Mountain", at: t0 + 4000 }] },
};
const play: any = { state: { who: "", party: "Locke, Edgar, Sabin", story: "Terra fled west", open: ["Track Terra to Zozo"] }, entries: [{ kind: "found", text: "Genji Glove", at: t0 + 4500 }] };

// 1. Everything since 0: save, place, questions with answer gists, Talk, steps, finds; oldest first.
const all = chronicleMaterial(tab, play, 0);
assert.ok(all.text.includes("PARTY: Locke, Edgar, Sabin"));
assert.ok(all.text.includes("WHERE THEY ARE NOW: Figaro Castle"));
assert.ok(all.text.includes('ASKED "Which rage actually heals?" -> answer gist: None of Gau\'s early rages heal. Stray Cat'), "answer gist without markup");
assert.ok(all.text.includes("ASKED (by voice)"), "voice placeholders aren't quoted");
assert.ok(all.text.includes("STEP DONE: Board the Serpent Trench (Crescent Mountain)"));
assert.ok(all.text.includes("FOUND: Genji Glove"));
assert.ok(all.text.indexOf("heals") < all.text.indexOf("Serpent Trench") && all.text.indexOf("Serpent Trench") < all.text.indexOf("flew off"), "oldest first");
// 2. Rude lines are left out entirely; the companion's lines don't count as new things.
assert.ok(!/shut up/i.test(all.text), "rude Talk left out");
assert.equal(all.count, 5, "2 questions + 1 Talk line + 1 step + 1 find");
assert.equal(all.from, t0 + 1000);
assert.equal(all.to, t0 + 7000);

// 3. Since the last chapter: only what came after.
const later = chronicleMaterial(tab, play, t0 + 4200);
assert.equal(later.count, 3, "the find, the voice question and the Talk line");
assert.ok(!later.text.includes("rage"));
assert.ok(later.text.includes("SINCE THE LAST CHAPTER"));

// 4. The model's chapter: kept when usable, dropped when short, unreadable or rude.
const long = Array.from({ length: 80 }, (_, i) => `word${i}`).join(" ");
assert.deepEqual(parseChapter(JSON.stringify({ title: "Gears and Claws", chapter: long, previously: "Now at Figaro Castle." })), { title: "Gears and Claws", text: long, previously: "Now at Figaro Castle." });
assert.equal(parseChapter('```json\n' + JSON.stringify({ title: "T", chapter: long, previously: "p" }) + '\n```')?.title, "T", "fenced JSON is read");
assert.equal(parseChapter(JSON.stringify({ title: "Short", chapter: "Too short.", previously: "" })), null);
assert.equal(parseChapter("not json"), null);
assert.equal(parseChapter(JSON.stringify({ title: "Rude", chapter: `${long} shut up`, previously: "" })), null);
assert.ok(RUDE.test("Yeah, shut up.") && !RUDE.test("Shut the gate behind you") && !RUDE.test("Shutter Island"));

// 5. Settings: the owner only unless set; caps kept in range.
assert.deepEqual(normalizeChronicleConfig({}), { mode: "owner", dollarsPerDay: 2, perAccountPerDay: 3 });
assert.equal(normalizeChronicleConfig({ mode: "all", dollarsPerDay: 999 }).dollarsPerDay, 50);
assert.equal(normalizeChronicleConfig({ mode: "weird" }).mode, "owner");

// 6. The prompt carries the voice, the chapter number and the previous chapter's ending.
const p = chroniclePrompt({ material: all.text, narrator: { who: "a resourceful Figaro airship mechanic", delivery: "practical" }, last: { id: "c1", n: 1, title: "Gears", text: "…and Terra flew west.", previously: "", at: 0, from: 0, to: 0 }, n: 2 });
assert.ok(p.includes("Figaro airship mechanic") && p.includes("CHAPTER NUMBER: 2") && p.includes("and Terra flew west"));
assert.ok(chroniclePrompt({ material: "x", n: 1 }).includes("chapter 1: the story so far"));

console.log("chronicle: all passed");
