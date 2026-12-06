/**
 * One conversation per playthrough (owner, Dec 6 2026: "Talk and ask need to work together ... I'll ask a [question] in
 * talk and it doesn't understand the context because I did ask first"; "talk and ask not knowing what each one answered
 * in a playthrough"). Ask and Talk each send the other's recent messages too, merged in the order they happened, so a
 * follow-up in either one knows what was just said in the other.
 *
 * In time order, not one block after the other: the newest exchange is always last, so "it" means what was said most
 * recently (Nov 30 2026: with the last Ask answer put after the Talk conversation, a Talk follow-up's "it" was taken for
 * the Ask topic, and Talk was cut to its own messages).
 */

/** A message from either one: who said it, the words, when (ms). */
export type HistoryLine = { role: string; text: string; at: number };

/** How many messages the server reads (server.ts: the last 6; older answers shortened, the newest kept whole). */
export const SHARED_HISTORY = 6;

const usable = (m: HistoryLine) =>
  (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim() !== '' && Number.isFinite(m.at);

/** Ask's and Talk's messages as one conversation: the newest `n`, oldest first, as the server reads them. */
export function sharedHistory(ask: HistoryLine[], talk: HistoryLine[], n = SHARED_HISTORY): { role: string; text: string }[] {
  const all = [...ask.filter(usable).map((m, i) => ({ m, i, from: 0 })), ...talk.filter(usable).map((m, i) => ({ m, i, from: 1 }))];
  // By time; ties keep each one's own order (a question and its answer can share a millisecond).
  all.sort((a, b) => a.m.at - b.m.at || a.from - b.from || a.i - b.i);
  return all.slice(-n).map(({ m }) => ({ role: m.role, text: m.text }));
}

/** The desktop's messages (Ask's or Talk's ChatMessage list) as history lines: not side questions, nudges or ones still being written. */
export function linesOfMessages(list: unknown): HistoryLine[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((m: any) => m && !m.aside && !m.asideMoved && !m.isStreaming && !m.signInNudge && !m.premiumNudge && !m.getAppNudge)
    .map((m: any) => ({ role: String(m.role || ''), text: typeof m.text === 'string' ? m.text : '', at: Number(m.timestamp) || 0 }));
}

/** The web app's Ask turns (a question and its answer each) as history lines. */
export function linesOfTurns(turns: { q: string; answer?: string; at: number }[]): HistoryLine[] {
  return turns
    .filter((t) => t.answer)
    .flatMap((t) => [{ role: 'user', text: t.q, at: t.at }, { role: 'assistant', text: t.answer || '', at: t.at + 1 }]);
}
