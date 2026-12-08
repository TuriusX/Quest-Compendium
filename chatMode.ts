/**
 * Chat mode (owner, Nov 26-30 2026): an EXTRA way to ask, next to the normal thorough answers (Hydrogen medium/low stay
 * the app's backbone and its default). Quick, conversational replies from Gemini 3.8 Flash (thinking low, searching as
 * needed), from the player's question only: no screenshot, no markers, no quest-log lines. "Go deeper" on a reply asks
 * the same question as a normal answer.
 *
 * Tested Nov 26-30 2026 (scratchpad/model-compare/chatTest.ts, 13-15 real-style questions, $2 in all): first words
 * about 4 s and the whole reply about 5 s, ~2 cents, ~53 words. Flash-Lite was faster but got more details wrong;
 * answering before searching invented items. The rule below must be the LAST thing in the question's own message:
 * placed only in the system prompt, the app's per-question context ("overrides the rules above") won and two replies
 * became 500-word guides.
 */

export const CHAT_RULE = `[CHAT MODE: the player picked Chat. This overrides the length, format, structure and tag rules above, and the app context above.]
Quick, conversational replies, like a friend who knows this game well sitting next to them.
- This is a conversation: the player's message follows on from the messages just before it. "It", "that", "them", "there" and "early" mean what was just being talked about in the last messages, not something from the app context, the save record or the guide notes.
- Answer exactly what was asked, then stop. One to three short sentences of plain talk, at most about 60 words.
- Nothing they didn't ask for: no "if you meant..." alternatives or other options, no stats or numbers unless asked, no combat or preparation tips, no bug fixes or map-marker notes, no prices, no item pairings or lore. The only exception is one short warning when skipping it would cost them something for good (a missable item, a locked-out reward, an approval loss), in one clause.
- Stay within the kind of thing they named: asked about a longbow, answer with a longbow, not a greatbow; asked about heavy armour, answer with heavy armour. Don't suggest a different kind of item, weapon, class or approach.
- Never headings, bullet or numbered lists, bold, tables or a sources section, even when there are steps: say them in a sentence.
- Write none of the <qc-...> tags described above (title, steps, place, facts, guide or any other). The app works those out separately. The one exception: if the rules above say you may ask for a search with <qc-search/> and you need one, reply with only that.
- Never invent names, places, numbers or steps. If you aren't sure of something, say so in a few words instead of guessing.
- If the question really needs a long answer (a full route, a build, many steps), give the first step or the short version and say the full answer has the rest (they can tap for it or say "tell me more").
- If a good answer depends on where the player is and you can't tell (they haven't said, the app context doesn't give their place, and no screenshot clearly shows it), don't guess and don't give a vague general answer: ask them in a few words where they are (the area, a landmark nearby, or the quest they're on).
- Same language as the player. Don't end with a question unless you truly need to know something.
- Your reply is also read aloud: write it the way you'd say it (no symbols or abbreviations a voice would stumble on).`;

/**
 * A spoken Talk question (owner, Nov 30 2026: "you talk and it talks back but also types it into the chat window"):
 * the reply starts with what the player said, so the conversation shows their words, not a voice clip.
 */
export const HEARD_RULE = `- The player spoke their question (the audio above). Start your reply with <qc-heard>their words, written out as they said them, in their language</qc-heard> on its own line, then reply.`;

/**
 * The rule for this message (last in the prompt): with what the conversation was just about, so a follow-up ("is
 * there a way to get it early?") stays on it (owner, Nov 30 2026: a follow-up about the Boots of Very Fast Blinking
 * was answered about the Gloves of Power from the save record).
 */
/**
 * Talk over the game sees the screen (owner, Dec 1 2026: "the desktop version is meant to work as you play"; tests
 * scratchpad/model-compare/results-talkscreen*.jsonl): the orb's Talk sends a screenshot with every turn, used when the
 * words are about it.
 */
export const TALK_SCREEN_RULE = `- A screenshot of the player's game right now is attached. Use it when the question is about what's on screen ("this", "that", "here", "these", where they are, what they're fighting or have open); otherwise just answer the question. Never describe the screenshot unless that's what they asked.
- Loot lying on the ground or on a body (a glow, a sparkle) can't be identified from the screenshot until it is picked up: never guess its name from how it looks. Say what is known to be at that spot, or that it shows when they pick it up.
- Asked where they are, name the place when the screenshot shows it (a map, an area banner, a sign, a place you know by sight) or they told you; if it doesn't, say you can't tell from here and ask for the area or a landmark nearby.
- The player's own weapon, shield, armour or spells are small on screen: unless a menu or text on screen names them, or they told you, say what it looks like and that you can't be sure, never a firm name. Never say you saw something (a menu, a name) that isn't on screen.`;

/**
 * Saying "go deeper" (owner, Dec 2 2026): asking Talk for more ("go deeper", "tell me more", "explain that") gets the
 * full answer, as the Go deeper button does. Talk doesn't answer it: it writes the question for the full answer, and the
 * app asks it in Ask. Only for apps that can do that (deeperOk), so an older app never gets an empty reply.
 */
export const DEEPER_RULE = `- If the player asks you to go deeper or for more about what you were just talking about ("go deeper", "tell me more", "more info", "more details", "explain it fully", "the full answer", or the same in their language), don't answer here: reply with only <qc-deeper>the question to answer in full, written so it makes sense on its own (name the game's thing they mean), in their language</qc-deeper>. Never for a new question that a short reply answers.`;

/**
 * Where the player says they are (Dec 4 2026, as Live's set_place): Talk ends its reply with <qc-here>, and the app makes
 * that the game's place, confirmed. Only what the player said, never a guess from the screen or a place asked about.
 */
export const HERE_RULE = `- If the player tells you where they are, or corrects where you thought they were ("I'm at Gatefront Ruins", "no, this is Stormveil"), end your reply with <qc-here>the place's name as they said it</qc-here>. Never for a place they only ask about, one you see on screen, or a guess.`;

/** The place the player said they're at (<qc-here>), if any. */
export function extractHere(text: string): string {
  const m = String(text || '').match(/<qc-here>([\s\S]*?)<\/qc-here>/i);
  return m ? m[1].replace(/\s+/g, ' ').trim().slice(0, 120) : '';
}

/**
 * A face on the player's screen speaks the reply (Dec 7 2026, owner-only test: the orb grows into a character's face):
 * the reply is in that character's manner, lightly, as Live's face does.
 */
export const faceTalkRule = (who: string, delivery: string) =>
  `- The player sees and hears you as a face on their screen: ${who}.${delivery ? ` How you talk: ${delivery}.` : ''} Speak as this character, lightly: help comes first, the answer itself plain, exact and short; the character shows in word choice and manner, never instead of the answer. Never claim to be a real person.`;

export function chatRuleFor(history: unknown, spoken: boolean, immersive = false, seesScreen = false, deeperOk = false, face = ''): string {
  const h = Array.isArray(history) ? history : [];
  const last = [...h].reverse().find((m: any) => m && m.role === 'assistant' && typeof m.text === 'string' && m.text.trim());
  const lastQ = [...h].reverse().find((m: any) => m && m.role === 'user' && typeof m.text === 'string' && m.text.trim());
  const cut = (s: string, n: number) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };
  const was = last ? `\n- The conversation just before this message: they asked "${cut(String((lastQ as any)?.text || ''), 160)}" and you replied "${cut(String((last as any).text), 260)}". Their message now follows on from that unless it clearly changes the subject.` : '';
  return `${CHAT_RULE}${face ? `\n${face}` : immersive ? `\n${IMMERSIVE_TALK}` : ''}${seesScreen ? `\n${TALK_SCREEN_RULE}` : ''}${was}${deeperOk ? `\n${DEEPER_RULE}` : ''}\n${HERE_RULE}${spoken ? `\n${HEARD_RULE}` : ''}`;
}

/** The full question Talk handed on (<qc-deeper>), if it did: the app asks it in Ask. */
export function extractDeeper(text: string): string {
  const m = String(text || '').match(/<qc-deeper>([\s\S]*?)<\/qc-deeper>/i);
  return m ? m[1].replace(/\s+/g, ' ').trim().slice(0, 400) : '';
}

/**
 * Talk's Immersive switch (owner, Nov 30 2026): the game's narrator (the immersive persona above) talks, in character,
 * and the reply is still a short chat reply (the persona's headings and sections don't apply here).
 */
export const IMMERSIVE_TALK = `- Immersive is on: you ARE the character from the game's world described above. Talk as them, in their voice, words and attitude, as if chatting beside the player. Still one to three short sentences, and every fact plain and exact: the character never blurs a name, place or number.`;

/** The player's spoken words (<qc-heard>) and the reply without them. */
export function extractHeard(text: string): { heard: string; text: string } {
  const s = String(text || '');
  const m = s.match(/<qc-heard>([\s\S]*?)<\/qc-heard>/i);
  return { heard: m ? m[1].replace(/\s+/g, ' ').trim().slice(0, 500) : '', text: m ? s.replace(m[0], '') : s };
}

/** A cap on the reply (thinking included): a chat reply is ~100 tokens; this only stops a runaway guide. */
export const CHAT_MAX_TOKENS = 1200;

/** Shown under a chat reply as the model that answered. */
export const CHAT_MODEL_LABEL = 'Gemini 3.8 Flash (chat)';

/** Whether a request asks for a chat reply: the app's own flag, never for the website's questions. */
export function wantsChat(body: any, site: boolean): boolean {
  return !site && !!body && body.chat === true;
}

/**
 * A chat request answers from the question only: no markers, no quick-question chip or guide ticks, and no screenshot,
 * except Talk over the game (talkScreen: the desktop's orb, Dec 1 2026), which keeps its screenshot of the game.
 */
export function chatOnlyBody(body: any): void {
  const keepShot = body.talkScreen === true && typeof body.imageBase64 === 'string' && body.imageBase64.startsWith('data:image/');
  if (!keepShot) {
    delete body.imageBase64;
    delete body.talkScreen;
  }
  delete body.quick;
  delete body.guideDone;
  body.markers = false;
}

/**
 * A chat reply as plain talk: what the model still wrote despite the rule (bold, headings, bullets, numbered lines,
 * search and guide citation numbers, any <qc-...> line) taken out. Line breaks between short paragraphs stay.
 */
export function chatPlain(text: string): string {
  return String(text || '')
    .replace(/(?:```[a-z]*\s*)?<qc-[a-z-]+(?:\s[^>]*)?>[\s\S]*?<\/qc-[a-z-]+>(?:\s*```)?/gi, '')
    .replace(/<qc-[a-z-]+[^>]*\/?>/gi, '')
    .replace(/[ \t]*\[\s*(?:g?\d+(?:\.\d+)*)(?:\s*[,;]\s*g?\d+(?:\.\d+)*)*\s*\]/g, '')
    .replace(/[ \t]*\[\s*PerQueryResult\([^\]]*\]/g, '')
    .replace(/\*\*|__/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/gm, '')
    .replace(/^\s*(?:[*•-]|\d{1,2}[.)])\s+/gm, '')
    .replace(/(^|[\s(])\*([^\s*][^*\n]*?)\*(?=[\s.,;:!?)]|$)/gm, '$1$2')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
