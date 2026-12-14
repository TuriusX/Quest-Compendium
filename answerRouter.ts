/**
 * The answer router (owner, Dec 13 2026: "the ai should know from a case by case basis whether it should do low or
 * medium. Setting specific syntax rules seems antiquated"): a short Flash-Lite call reads the question, the lines
 * before it, the game and whether there's a screenshot, and picks the quick reply (small talk), the light answer or the
 * medium one, by what a good answer to THIS question needs rather than by its wording. It runs while the server puts
 * the answer's prompt together (2-4 s), so it adds no wait; about 0.03 cents a question.
 *
 * The word rules (smallTalk.ts, answerEffort.ts) stay as the fallback when the router is off, slow or fails.
 */
import { logUsage } from './usage';

type Gen = { models: { generateContent: (r: any) => Promise<any> } };

export const ROUTER_MODEL = 'gemini-3.1-flash-lite';
export type Route = 'chat' | 'light' | 'medium';
export type RouterInput = {
  question: string;
  game?: string;
  /** The last few lines of the conversation, oldest first. */
  history?: { role: string; text: string }[];
  hasImage?: boolean;
  spoken?: boolean;
  /** The app's own quick question (next, after, stuck, here, where, ...), if it was one. */
  quick?: string | null;
};

export const ROUTER_RULES =
  'You route questions for a video game helper app. Pick how the question should be answered:\n' +
  '- "chat": small talk or a short conversational reply that needs NO game facts: thanks, reactions ("lol that worked", ' +
  '"nice"), greetings, or a short follow-up about the previous answer that can be answered from it ("really?", "are you ' +
  'sure?"), or telling the helper something with no question in it. Any question about the game, however short ("is ' +
  'that a spell?"), and any question asked again (the last answer didn\'t satisfy them) is never "chat".\n' +
  '- "light": a focused question with one clear answer that a quick, careful answer gets right: where one thing is, what ' +
  'something does or is, how to get an item that is simply found or bought, who a character is, story and lore ("tell ' +
  'me about X", "how are X and Y friends"), a choice between options ("triss or yennefer?", "should I take X"), tips or ' +
  'cheese for one fight, a code or a yes/no about the game, a correction or short follow-up that needs a fact, and ' +
  'vague, cut-off or unclear questions (thinking longer can\'t fill in what the player didn\'t say).\n' +
  '- "medium": a question where a quick answer would likely be thin, wrong or leave the player stuck: what to do next or ' +
  'where to go; everything to do in an area, a walkthrough, "walk me through", a summary of a video or episode; a ' +
  'puzzle or being stuck; a multi-step questline; builds, party, gear for a character or planning; comparing many ' +
  'options; reading details off a screenshot (a map, menu, inventory, skill tree, what\'s on screen); a long question ' +
  'with a lot of setup or several questions at once.\n' +
  'Judge by what a good answer needs, not by the wording. Light is right for most questions: it gives the same facts ' +
  'in half the time and price. Pick medium only when the answer has to plan a route through several steps or places, ' +
  'cover everything in an area, work out a puzzle or a build, or read a screen closely, so that a quick answer would ' +
  'leave the player stuck or missing things.\n' +
  'Reply with JSON only: {"route": "chat" | "light" | "medium", "why": "a few words"}';

export function routerPrompt(o: RouterInput): string {
  const lines = (o.history || []).slice(-4).map((h) => `${h.role === 'assistant' ? 'Helper' : 'Player'}: ${String(h.text || '').replace(/\s+/g, ' ').slice(0, 400)}`);
  return [
    `Game: ${o.game || 'unknown'}`,
    lines.length ? `Conversation so far:\n${lines.join('\n')}` : 'No conversation before this question.',
    `The player's question${o.spoken ? ' (spoken)' : ''}${o.hasImage ? ' (with a screenshot of their game)' : ''}${o.quick ? ` (the app's "${o.quick}" button)` : ''}: "${String(o.question || '').slice(0, 1500)}"`,
  ].join('\n\n');
}

export function parseRoute(text: string): { route: Route; why: string } | null {
  const m = String(text || '').match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]);
    const route = String(j?.route || '').toLowerCase();
    if (route !== 'chat' && route !== 'light' && route !== 'medium') return null;
    return { route, why: String(j?.why || '').slice(0, 120) };
  } catch {
    return null;
  }
}

/** The route for a question, or null (off, slow or failed: the word rules decide). */
export async function routeQuestion(ai: Gen, o: RouterInput, timeoutMs = 3000): Promise<{ route: Route; why: string } | null> {
  if (!String(o.question || '').trim()) return null;
  const call = ai.models.generateContent({
    model: ROUTER_MODEL,
    contents: [{ role: 'user', parts: [{ text: routerPrompt(o) }] }],
    config: { systemInstruction: ROUTER_RULES, temperature: 0, maxOutputTokens: 80, responseMimeType: 'application/json' },
  });
  try {
    const res: any = await Promise.race([call, new Promise((_, rej) => setTimeout(() => rej(new Error('router timed out')), timeoutMs))]);
    logUsage('router', ROUTER_MODEL, res);
    return parseRoute(String(res?.text || ''));
  } catch (e: any) {
    console.log('[router] skipped:', e?.message);
    return null;
  }
}
