// Run: npm run test:sync   (or: npx tsx tests/chatMode.test.ts)
import assert from "node:assert/strict";
import { CHAT_RULE, chatOnlyBody, chatPlain, chatRuleFor, faceTalkRule, extractDeeper, extractHeard, extractHere, TALK_SCREEN_RULE, wantsChat } from "../chatMode";
import { isBlankAnswer } from "../searchPolicy";
import { nextPiece, visiblePart } from "../answerStream";

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("PASS  " + name); }
  catch (e: any) { console.log("FAIL  " + name + "   -> " + String(e.message).split("\n")[0]); process.exitCode = 1; }
}

await test("only the app's own chat flag asks for chat, never the website", () => {
  assert.equal(wantsChat({ chat: true }, false), true);
  assert.equal(wantsChat({ chat: true }, true), false);
  assert.equal(wantsChat({ chat: "true" }, false), false);
  assert.equal(wantsChat({}, false), false);
  assert.equal(wantsChat(null, false), false);
});

await test("a chat request drops the screenshot, quick chip, guide ticks and markers", () => {
  const b: any = { question: "q", imageBase64: "data:image/png;base64,AA", quick: "where", guideDone: { slug: "x", ids: [] }, markers: true, chat: true };
  chatOnlyBody(b);
  assert.equal(b.imageBase64, undefined);
  assert.equal(b.quick, undefined);
  assert.equal(b.guideDone, undefined);
  assert.equal(b.markers, false);
  assert.equal(b.question, "q");
});

await test("the rule keeps to the kind named, and asks for no tags", () => {
  assert.match(CHAT_RULE, /longbow, not a greatbow/);
  assert.match(CHAT_RULE, /none of the <qc-/);
  assert.match(CHAT_RULE, /the full answer has the rest/);
});

await test("formatting the model still wrote comes out", () => {
  const raw = "The **Pulley Bow** is best [1].\n\n### Why\n- It scales well [1, 2].\n1. Go to Mt. Gelmir.\n<qc-title now=\"no\">Bow</qc-title>\n<qc-steps>[{\"kind\":\"step\"}]</qc-steps>";
  assert.equal(chatPlain(raw), "The Pulley Bow is best.\n\nWhy\nIt scales well.\nGo to Mt. Gelmir.");
});

await test("game notation and plain numbers stay", () => {
  assert.equal(chatPlain("It deals 2d6 slashing plus 1d4 fire at 21 AC."), "It deals 2d6 slashing plus 1d4 fire at 21 AC.");
  assert.equal(chatPlain("Hold [E] to open it."), "Hold [E] to open it.");
});

await test("search and guide citation numbers come out", () => {
  assert.equal(chatPlain("Kill Yura early [1.0.3, 1.0.7] or finish his quest [g1001]."), "Kill Yura early or finish his quest.");
});

await test("streamed, a reply never shows a tag or a half citation, and ends as the final text", () => {
  const raw = "Yes, take it **now** [1].\n<qc-title now=\"yes\">Take</qc-title>";
  let shown = "";
  for (let i = 0; i <= raw.length; i++) {
    const now = chatPlain(visiblePart(raw.slice(0, i)));
    assert.doesNotMatch(now, /<|qc-|\[\d?$/, `at ${i}: ${now}`);
    const p = nextPiece(shown, now);
    if (p) shown = "add" in p ? shown + p.add : p.replace;
  }
  assert.equal(shown, chatPlain(raw));
  assert.equal(shown, "Yes, take it now.");
});

await test("a spoken question's words come out of the reply, and are never shown in it while it streams", () => {
  const raw = "<qc-heard>how do I get  Barcus\nout of the windmill</qc-heard>\nPull the Brake lever, then untie him.";
  const h = extractHeard(raw);
  assert.equal(h.heard, "how do I get Barcus out of the windmill");
  assert.equal(chatPlain(h.text), "Pull the Brake lever, then untie him.");
  for (let i = 0; i <= raw.length; i++) assert.doesNotMatch(chatPlain(visiblePart(raw.slice(0, i))), /heard|Barcus|<|qc-/, `at ${i}`);
  assert.deepEqual(extractHeard("No words here."), { heard: "", text: "No words here." });
});

await test("the rule for a follow-up names what the conversation was just about", () => {
  const h = [
    { role: "user", text: "How do I get disrobing blinkstep?" },
    { role: "assistant", text: "Equip the Boots of Very Fast Blinking, from Akabi's wheel in Act 3." },
  ];
  const r = chatRuleFor(h, false);
  assert.match(r, /they asked "How do I get disrobing blinkstep\?" and you replied "Equip the Boots of Very Fast Blinking/);
  assert.doesNotMatch(r, /qc-heard/);
  assert.match(chatRuleFor([], true), /qc-heard/);
  assert.doesNotMatch(chatRuleFor([], false), /conversation just before/);
});

await test("saying go deeper: the rule only for apps that take it, the question handed on, never a blank answer", () => {
  assert.match(chatRuleFor([], true, false, false, true), /qc-deeper/);
  assert.doesNotMatch(chatRuleFor([], true), /qc-deeper/);
  // (It goes before the heard rule, which must stay last for spoken questions.)
  assert.ok(chatRuleFor([], true, false, false, true).trim().endsWith("then reply."));
  const raw = "<qc-heard>go deeper on that</qc-heard>\n<qc-deeper>Where is the Atma Weapon in Final Fantasy VI and how do I get it?</qc-deeper>";
  assert.equal(extractDeeper(extractHeard(raw).text), "Where is the Atma Weapon in Final Fantasy VI and how do I get it?");
  assert.equal(extractDeeper("Just a normal reply."), "");
  assert.equal(chatPlain(extractHeard(raw).text), "");
  assert.equal(isBlankAnswer(raw), false);
  assert.equal(isBlankAnswer("<qc-deeper> </qc-deeper>"), true);
  assert.equal(isBlankAnswer("<qc-search/>"), true);
});

await test("where the player says they are: the rule always, the place taken out, never shown; Live's screen rules", () => {
  assert.match(chatRuleFor([], false), /qc-here/);
  assert.ok(chatRuleFor([], true, false, false, true).trim().endsWith("then reply."));
  const raw = "Got it, Gatefront Ruins. Rest at the grace there to meet Melina.\n<qc-here>Gatefront Ruins</qc-here>";
  assert.equal(extractHere(raw), "Gatefront Ruins");
  assert.equal(extractHere("Just a normal reply."), "");
  assert.equal(chatPlain(raw), "Got it, Gatefront Ruins. Rest at the grace there to meet Melina.");
  assert.match(TALK_SCREEN_RULE, /can't be identified from the screenshot until it is picked up/);
  assert.match(TALK_SCREEN_RULE, /unless a menu or text on screen names them/);
});

await test("Quick asks where the player is when it needs to; a face's character replaces the narrator (Dec 7 2026)", () => {
  assert.match(CHAT_RULE, /ask them in a few words where they are/);
  assert.match(TALK_SCREEN_RULE, /Asked where they are/);
  const face = faceTalkRule("a young knight sworn to protect travellers", "earnest and courteous");
  const rule = chatRuleFor([], false, true, false, false, face);
  assert.ok(rule.includes("a young knight sworn to protect travellers"));
  assert.ok(!rule.includes("Immersive is on"));
  assert.ok(chatRuleFor([], false, true).includes("Immersive is on"));
  assert.match(face, /Never claim to be a real person/);
});

console.log(`\n${passed} passed`);
