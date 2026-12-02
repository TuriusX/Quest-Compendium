import assert from "node:assert/strict";
import { pickArea, pageForPrompt, compareWithGuide, normalizeConfig, mentions } from "../answerGuideCheck";

const page: any = {
  key: "final-fantasy-vi", slug: "figaro-castle", name: "Figaro Castle", verified: true, overview: "", tips: [],
  items: [{ id: "i1", name: "Elixir", where: "Chest in the throne room" }, { id: "i2", name: "Gold Hairpin", where: "Hidden in the engine room" }],
  secrets: [], enemies: [], shops: [{ id: "s1", name: "Figaro Item Shop" }], sections: [], fights: [{ id: "f1", name: "Tunnel Armor", weaknesses: "Lightning" }],
  walkthrough: [{ id: "w1", title: "Meet Edgar", text: "Talk to Edgar in the throne room." }],
};
const all = {
  areas: [{ slug: "figaro-castle", name: "Figaro Castle" }, { slug: "south-figaro", name: "South Figaro" }],
  pages: { "figaro-castle": { items: page.items, secrets: [], enemies: [], shops: page.shops }, "south-figaro": { items: [{ name: "Elixir" }], secrets: [], enemies: [], shops: [] } },
};

// 1. Settings: off unless set; limits kept in range.
assert.deepEqual(normalizeConfig({}), { mode: "off", talk: true, perDay: 400, dollarsPerDay: 1 });
assert.equal(normalizeConfig({ mode: "live", dollarsPerDay: 999 }).dollarsPerDay, 50);
assert.equal(normalizeConfig({ mode: "weird" }).mode, "off");
assert.equal(normalizeConfig({ mode: "shadow", until: "2026-01-01" }).mode, "off");
assert.equal(normalizeConfig({ mode: "shadow", until: "2999-01-01" }).mode, "shadow");

// 2. Whole-word mentions, case and punctuation ignored.
assert.equal(mentions("Grab the gold hairpin first!", "Gold Hairpin"), true);
assert.equal(mentions("Goldfinch", "Gold"), false);

// 3. The page an answer names: its area name, or a clear lead in entries; a tie picks nothing.
assert.equal(pickArea("In Figaro Castle, the Gold Hairpin is in the engine room.", all)?.slug, "figaro-castle");
assert.equal(pickArea("Buy an Elixir.", all), null);
assert.equal(pickArea("Figaro Castle and South Figaro both sell things.", all), null);

// 4. The prompt text names entries exactly as the page has them.
const text = pageForPrompt(page);
assert.ok(text.includes("- Gold Hairpin | Hidden in the engine room"));
assert.ok(text.includes("WALKTHROUGH:") && text.includes("Tunnel Armor"));

// 5. The model's reply is checked: missing names must be in the answer and not on the page; corrections must match an entry.
{
  const reply = {
    topic: "Figaro Castle treasure", kind: "item", covers: "partly",
    missing: [
      { name: "Genji Glove", fact: "Hidden in the castle's basement chest." },   // in the answer, not on the page: kept
      { name: "Ribbon", fact: "In the tower." },                                  // not in the answer: dropped
      { name: "Elixir", fact: "In the throne room." },                            // already on the page: dropped
    ],
    corrections: [
      { entry: "Gold Hairpin", guide: "Hidden in the engine room", claim: "It is in the west tower, not the engine room.", field: "where" },
      { entry: "Nonexistent Thing", guide: "", claim: "Something else entirely here.", field: "where" },
    ],
  };
  const prompts: string[] = [];
  const ai = { models: { async generateContent(r: any) { prompts.push(r.contents[0].parts[0].text); return { usageMetadata: { promptTokenCount: 2000, candidatesTokenCount: 200 }, text: JSON.stringify(reply) }; } } };
  const answer = "Figaro Castle has a Genji Glove in the basement chest, and the Gold Hairpin is in the west tower.";
  const { result, dollars } = await compareWithGuide(ai, { game: "FINAL FANTASY VI", question: "what's in figaro castle", answer, page });
  assert.ok(prompts[0].includes("OUR GUIDE:") && prompts[0].includes("Gold Hairpin"));
  assert.deepEqual(result!.missing.map((m) => m.name), ["Genji Glove"]);
  assert.deepEqual(result!.corrections.map((c) => c.entry), ["Gold Hairpin"]);
  assert.equal(result!.kind, "item");
  assert.equal(result!.covers, "partly");
  assert.ok(dollars > 0 && dollars < 0.01);
}

// 6. Without a page: a topic only, never items or corrections; a bad kind becomes "other".
{
  const ai = { models: { async generateContent() { return { text: JSON.stringify({ topic: "Learning Rages", kind: "nope", covers: "no", missing: [{ name: "Veldt", fact: "Leap there." }], corrections: [] }) }; } } };
  const { result } = await compareWithGuide(ai, { game: "FINAL FANTASY VI", question: "how do rages work", answer: "Gau learns Rages on the Veldt by using Leap.", page: null, pageNames: ["Veldt"] });
  assert.equal(result!.kind, "other");
  assert.deepEqual(result!.missing, []);
}

// 7. Unreadable reply: nothing.
{
  const ai = { models: { async generateContent() { return { text: "sorry" }; } } };
  const { result } = await compareWithGuide(ai, { game: "X", question: "q", answer: "a long enough answer here", page });
  assert.equal(result, null);
}

// 7b. Games without a guide: a topic only, and their checks stop at half the day's limits.
{
  const { hasRoom, keyOfGame } = await import("../answerGuideCheck");
  const cfg = normalizeConfig({ mode: "live", perDay: 100, dollarsPerDay: 1 });
  assert.equal(hasRoom({ checks: 60, dollars: 0.3 }, cfg, false), true);
  assert.equal(hasRoom({ checks: 60, dollars: 0.3 }, cfg, true), false);
  assert.equal(hasRoom({ checks: 10, dollars: 0.6 }, cfg, true), false);
  assert.equal(hasRoom({ checks: 10, dollars: 1 }, cfg, false), false);
  assert.equal(keyOfGame("Hollow Knight: Silksong"), "hollow-knight-silksong");
  const prompts: string[] = [];
  const ai = { models: { async generateContent(r: any) { prompts.push(r.contents[0].parts[0].text); return { text: JSON.stringify({ topic: "Finding Bell Shrines", kind: "location", covers: "no", missing: [{ name: "Bone Bottom", fact: "A town." }], corrections: [] }) }; } } };
  const { result } = await compareWithGuide(ai, { game: "Hollow Knight: Silksong", question: "where are the bell shrines", answer: "The first Bell Shrine is past Bone Bottom.", page: null, noGuide: true });
  assert.ok(prompts[0].includes("We have no guide for this game yet"));
  assert.deepEqual(result!.missing, []);
  assert.equal(result!.topic, "Finding Bell Shrines");
}

// 8. The Monday line.
{
  const { answerGuideWeek } = await import("../scripts/pipeline/answerGuideWeek");
  const now = Date.parse("2026-12-07T12:00:00Z");
  const days = [{ id: "2026-12-06", checks: 50, dollars: 0.21, missing: 4, corrections: 1 }, { id: "2026-11-20", checks: 99 }];
  const at = now - 86_400_000;
  const line = answerGuideWeek(days, [{ status: "auto", decided: { at } }, { status: "dismissed", decided: { at } }, { status: "pending", at }], [{ status: "applied", at }], now)[0];
  assert.equal(line, "**Answers improved guides:** 1 added, 1 corrected, 1 turned down · 50 answers checked ($0.21); sent this week: 4 missing things, 1 corrections.");
  assert.deepEqual(answerGuideWeek([], [], [], now), []);
}

console.log("answerGuideCheck tests passed");
