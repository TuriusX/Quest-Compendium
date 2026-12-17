// Run: npm run test:sync   (or: npx tsx tests/quickQuestions.test.ts)
import assert from "node:assert/strict";
import { QUICK_MAIN, QUICK_MORE, QUICK_PROMPTS, isQuickId, quickChips, quickLabelKey } from "../src/utils/quickQuestions";
import { SOURCE_STRINGS, HAND_WRITTEN } from "../src/i18n";
import { GENERATED } from "../src/locales.generated";
import { isFirstAsk, starterCopy, starterGame } from "../src/utils/firstAsk";
import { POPULAR_STEAM_GAMES } from "../src/data/mockGames";

let passed = 0;
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log("PASS  " + name); }
  catch (e: any) { console.log("FAIL  " + name + "   -> " + String(e.message).split("\n")[0]); process.exitCode = 1; }
}

const ALL = [...QUICK_MAIN, ...QUICK_MORE, "after", "where"] as const;

test("the set and its order", () => {
  assert.deepEqual(QUICK_MAIN, ["next", "missable", "fight", "gear", "stuck"]);
  assert.deepEqual(QUICK_MORE, ["choice", "leave", "keep"]);
  assert.equal(SOURCE_STRINGS["quick.next"], "What should I do next?");
  assert.equal(SOURCE_STRINGS[quickLabelKey("missable")], "Anything I can miss here?");
  assert.equal(SOURCE_STRINGS[quickLabelKey("fight")], "How do I beat this?");
  assert.equal(SOURCE_STRINGS[quickLabelKey("gear")], "Best gear for where I am");
  assert.ok(!("chat.follow1" in SOURCE_STRINGS), "'Explain that more simply' is gone");
});

test("the chips fit where the player is, and no hint questions (Nov 20 2026)", () => {
  assert.deepEqual(quickChips({ asked: false }).shown, ["next", "missable", "gear"]);
  assert.deepEqual(quickChips({ asked: false, combat: true }).shown, ["next", "missable", "fight"]);
  assert.deepEqual(quickChips({ asked: true }).shown, ["after", "missable"]);
  assert.deepEqual(quickChips({ asked: true, canShowWhere: true }).shown, ["after", "where"]);
  assert.deepEqual(quickChips({ asked: true, combat: true, canShowWhere: true }).shown, ["fight", "after"]);
  for (const o of [{ asked: false }, { asked: true }, { asked: true, combat: true }]) {
    const { shown, extra } = quickChips(o);
    assert.ok(![...shown, ...extra].some((id) => (id as string) === "hint" || (id as string) === "hintInstead"), "no hint chips");
    assert.ok(!extra.some((id) => shown.includes(id)), "nothing twice");
  }
});

test("every quick question has a prompt for the AI", () => {
  for (const id of ALL) assert.ok(isQuickId(id) && QUICK_PROMPTS[id].length > 80, id);
  assert.ok(!isQuickId("toString") && !isQuickId("nope") && !isQuickId(undefined));
});


test("every label is translated into all nine languages", () => {
  const langs = ["es", "pt", "de", "fr", "ru", "ja", "ko", "zh"];
  for (const key of [...ALL.map((id) => quickLabelKey(id)), "quick.more", "quick.less", "quick.label"]) {
    assert.ok(SOURCE_STRINGS[key], `en ${key}`);
    for (const l of langs) assert.ok((HAND_WRITTEN as any)[l]?.[key] || GENERATED[l]?.[key], `${l} ${key}`);
  }
});

test("first ask replaces only a blank chat or the app greeting", () => {
  const greeting = { role: 'assistant', modelUsed: 'app' };
  assert(isFirstAsk([]));
  assert(isFirstAsk([greeting]));
  assert(!isFirstAsk([{ role: 'user' }]));
  assert(!isFirstAsk([{ role: 'assistant' }]));
  assert(!isFirstAsk([greeting, { role: 'user' }]));
});

test("all starter games and unsupported titles have localized questions and offline examples", () => {
  assert.equal(Object.keys(starterCopy).length, 9);
  for (const game of POPULAR_STEAM_GAMES) {
    const key = starterGame(game.appId, game.name);
    assert.notEqual(key, 'other');
    assert.equal(starterGame(0, game.name), key);
  }
  assert.equal(starterGame(0, 'Baldur’s Gate 3'), 'baldur');
  assert.equal(starterGame(0, 'Hollow Knight: Silksong'), 'other');
  assert.equal(starterGame(42, 'Elden Ring'), 'other');
  for (const copy of Object.values(starterCopy)) {
    for (const value of Object.values(copy).flat()) assert(value.trim().length);
    for (const q of copy.other) assert(q.includes('{game}'));
  }
});

console.log(`\n${passed} passed`);
