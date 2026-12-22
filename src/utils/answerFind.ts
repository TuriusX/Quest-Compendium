/**
 * Find old answers again, and delete a question and its answer (owner, Nov 20 2026, ideas #1 and #10).
 *
 * - answerLinks: which question each answer belongs to; questionFor, turnsIn, inTurns and addAnswer go by it.
 * - qaPair: the ids a delete removes: the answer, and the question it answered.
 * - logWithout: the quest log without them (Now, Saved, Earlier, closed offers).
 * - searchAnswers: the player's questions and answers matching some words, across games or in one; all on this
 *   computer, no AI call. Every word must appear (in any order, accents and case ignored); the question and the
 *   answer's title count more than its text; newer first among equals.
 * - savedAnswers / recentAnswers: what the search shows before anything is typed.
 */
import type { ChatMessage, GameTab, QuestLogState } from '../types';

/**
 * The id of the question an answer says it answers: `replyTo` on the ones written since Dec 21 2026, and always in the
 * ids of the web app's, the phone's and the Deck's (`w7-q` / `w7-a`, accountTurns withTurn). Older desktop ones don't say.
 */
const asks = (a: ChatMessage): string | undefined => a.replyTo || (/.-a$/.test(String(a.id)) ? a.id.slice(0, -1) + 'q' : undefined);
/** Not the app's own welcome, a note (spot, help), or the line left where a side question was asked. */
const isAnswer = (m: ChatMessage) => !!m && m.role === 'assistant' && !m.kind && !m.asideMoved && m.modelUsed !== 'app';

/**
 * Which question each answer belongs to: answer id -> question id. Two devices asking at once put their messages between
 * each other's (review, Dec 21 2026), so what an answer says comes first. The older ones that don't say are then matched
 * among themselves: the answer after a question is that question's. Where that can't be known (several questions followed
 * by several answers) nothing is guessed: they have no link, and stay as they are.
 *
 * `unsure`: questions followed by more older answers than one: only the first is known to be theirs.
 */
function pairing(messages: ChatMessage[]): { links: Map<string, string>; unsure: Set<string> } {
  const links = new Map<string, string>(), unsure = new Set<string>();
  const questions = new Set(messages.filter((m) => m?.role === 'user').map((m) => m.id));
  const answered = new Set<string>();
  for (const m of messages) {
    const q = isAnswer(m) ? asks(m) : undefined;
    if (q && questions.has(q)) { links.set(m.id, q); answered.add(q); }
  }
  let asked: string[] = [], replies: string[] = [];
  const match = () => {
    if (asked.length && replies.length && (asked.length === 1 || replies.length === 1)) {
      const q = asked[asked.length - 1];
      links.set(replies[0], q);
      if (replies.length > 1) unsure.add(q);
    }
    asked = []; replies = [];
  };
  for (const m of messages) {
    if (m?.role === 'user') {
      if (answered.has(m.id) || /.-q$/.test(String(m.id))) continue; // its answer says so, or will
      if (replies.length) match();
      asked.push(m.id);
    } else if (isAnswer(m) && !asks(m)) replies.push(m.id);
  }
  match();
  return { links, unsure };
}
export const answerLinks = (messages: ChatMessage[]): Map<string, string> => pairing(messages).links;

// The chat screen asks this for every message it draws: worked out once for each version of a conversation.
const linksOf = new WeakMap<ChatMessage[], Map<string, string>>();

/** The question a message is about: the one it answers; for a note, or an older answer that can't be matched, the one before it. */
export function questionFor(messages: ChatMessage[], id: string): ChatMessage | undefined {
  const i = messages.findIndex((m) => m.id === id);
  if (i < 0) return undefined;
  let links = linksOf.get(messages);
  if (!links) linksOf.set(messages, (links = answerLinks(messages)));
  const q = links.get(id);
  if (q) return messages.find((m) => m.id === q);
  if (isAnswer(messages[i]) && asks(messages[i])) return undefined; // its question isn't here any more
  for (let j = i - 1; j >= 0; j--) if (messages[j].role === 'user') return messages[j];
  return undefined;
}

/** The questions of a conversation, each with its answers (none yet: an empty list), in the order they're kept. */
export function turnsIn(messages: ChatMessage[]): { question: ChatMessage; answers: ChatMessage[] }[] {
  const of = new Map<string, ChatMessage[]>();
  const links = answerLinks(messages);
  for (const m of messages) { const q = links.get(m?.id); if (q) of.set(q, [...(of.get(q) || []), m]); }
  return messages.filter((m) => m?.role === 'user').map((question) => ({ question, answers: of.get(question.id) || [] }));
}

/**
 * The messages in the order they were answered, each question with its answers right after it (a question still waiting:
 * when it was asked). The newest answer is last, as in a conversation on one device.
 */
export function inTurns(messages: ChatMessage[], links: Map<string, string> = answerLinks(messages)): ChatMessage[] {
  const turns = new Map<string, { at: number; all: ChatMessage[] }>();
  for (const m of messages) {
    const key = links.get(m.id) ?? m.id;
    const turn = turns.get(key) || { at: 0, all: [] };
    turn.at = Math.max(turn.at, m.timestamp || 0);
    turn.all.push(m);
    turns.set(key, turn);
  }
  const answer = (m: ChatMessage) => (links.has(m.id) ? 1 : 0);
  for (const t of turns.values()) t.all.sort((a, b) => answer(a) - answer(b) || (a.timestamp || 0) - (b.timestamp || 0));
  return [...turns.values()].sort((a, b) => a.at - b.at).flatMap((t) => t.all);
}

/** A finished answer added to the conversation, with its question: after anything another device sent in the meantime. */
export function addAnswer(messages: ChatMessage[], answer: ChatMessage): ChatMessage[] {
  const links = answerLinks(messages);
  const turn = messages.filter((m) => m.id === answer.replyTo || (!!answer.replyTo && links.get(m.id) === answer.replyTo));
  return [...messages.filter((m) => !turn.includes(m)), ...turn, answer];
}

/** The answer and the question it answered. A question with another answer stays with that one. */
export function qaPair(messages: ChatMessage[], answerId: string): string[] {
  if (!messages.some((m) => m.id === answerId)) return [];
  const { links, unsure } = pairing(messages);
  const q = links.get(answerId);
  if (!q || unsure.has(q) || [...links].some(([a, to]) => to === q && a !== answerId)) return [answerId];
  return [q, answerId];
}

/** The quest log without these messages: Now, Saved (pins), Earlier steps from them, and their closed "Set as Now" offers. */
export function logWithout(log: QuestLogState | undefined, ids: string[]): Partial<QuestLogState> | null {
  if (!log) return null;
  const gone = new Set(ids);
  const out: Partial<QuestLogState> = {};
  let changed = false;
  if (log.now && gone.has(log.now)) { out.now = undefined; changed = true; }
  if (log.pins?.some((p) => gone.has(p))) { out.pins = log.pins.filter((p) => !gone.has(p)); changed = true; }
  if (log.passed?.some((p) => p.msgId && gone.has(p.msgId))) { out.passed = log.passed.filter((p) => !(p.msgId && gone.has(p.msgId))); changed = true; }
  if (log.hidden?.some((h) => gone.has(h.replace(/^offer:/, '')))) { out.hidden = log.hidden.filter((h) => !gone.has(h.replace(/^offer:/, ''))); changed = true; }
  return changed ? out : null;
}

export type FoundAnswer = {
  tabId: string;
  game: string;
  answerId: string;
  question: string;
  /** The answer's title, else its first words. */
  title: string;
  /** A few words of the answer around the first match ('' when the match was in the question or title). */
  snippet: string;
  at: number;
  saved: boolean;
};

const fold = (s: string) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const plain = (s: string) => String(s || '').replace(/<[^>]*>/g, ' ').replace(/[*_#`>|]+/g, ' ').replace(/\[(.*?)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();
const gameOf = (t: GameTab) => t.activeSteamGame?.name || t.name || '';

/** Every answer of a tab with its question (the stubs left by answers moved to another tab are skipped). */
function pairsOf(t: GameTab): { answer: ChatMessage; question: string }[] {
  const out: { answer: ChatMessage; question: string }[] = [];
  const msgs = t.messages || [];
  const links = answerLinks(msgs), byId = new Map(msgs.map((m) => [m.id, m]));
  for (const m of msgs) {
    if (m.role !== 'assistant' || m.asideMoved || !String(m.text || '').trim()) continue;
    out.push({ answer: m, question: String(byId.get(links.get(m.id) || '')?.text || '') });
  }
  return out;
}

function found(t: GameTab, a: ChatMessage, question: string, snippet = ''): FoundAnswer {
  const text = plain(a.text || '');
  return {
    tabId: t.id, game: gameOf(t), answerId: a.id, question: plain(question).slice(0, 200),
    title: plain(a.title || '') || text.split(/(?<=[.!?])\s/)[0].slice(0, 90),
    snippet, at: a.timestamp || 0, saved: !!t.questLog?.pins?.includes(a.id),
  };
}

/** Matching answers, best first; tabId limits it to one game. At most `limit`. */
export function searchAnswers(tabs: GameTab[], query: string, opts: { tabId?: string; limit?: number } = {}): FoundAnswer[] {
  const words = fold(query).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 0);
  if (!words.length) return [];
  const scored: { f: FoundAnswer; score: number }[] = [];
  for (const t of tabs) {
    if (opts.tabId && t.id !== opts.tabId) continue;
    for (const { answer, question } of pairsOf(t)) {
      const head = fold(`${question} ${answer.title || ''} ${gameOf(t)}`);
      const textRaw = plain(answer.text || '');
      const body = fold(textRaw);
      if (!words.every((w) => head.includes(w) || body.includes(w))) continue;
      const score = words.reduce((s, w) => s + (head.includes(w) ? 3 : 1), 0);
      // The answer's words around the first match found only in its text.
      const w = words.find((x) => !head.includes(x));
      let snippet = '';
      if (w) {
        const at = body.indexOf(w);
        let from = Math.max(0, at - 50);
        // Start on a whole word.
        if (from > 0) { const sp = textRaw.indexOf(' ', from); if (sp >= 0 && sp < at) from = sp + 1; }
        snippet = `${from > 0 ? '…' : ''}${textRaw.slice(from, at + w.length + 70).trim()}${at + w.length + 70 < textRaw.length ? '…' : ''}`;
      }
      scored.push({ f: found(t, answer, question, snippet), score });
    }
  }
  return scored.sort((a, b) => b.score - a.score || b.f.at - a.f.at).slice(0, opts.limit ?? 40).map((x) => x.f);
}

/** Saved answers (the quest log's Save), newest saved first per game; games by when they were last played. */
export function savedAnswers(tabs: GameTab[], opts: { tabId?: string } = {}): FoundAnswer[] {
  const out: FoundAnswer[] = [];
  for (const t of [...tabs].sort((a, b) => (b.lastActive || 0) - (a.lastActive || 0))) {
    if (opts.tabId && t.id !== opts.tabId) continue;
    const pairs = new Map(pairsOf(t).map((p) => [p.answer.id, p]));
    for (const id of t.questLog?.pins || []) {
      const p = pairs.get(id);
      if (p) out.push(found(t, p.answer, p.question));
    }
  }
  return out;
}

/** The latest answers (not the saved ones, shown above them), newest first. */
export function recentAnswers(tabs: GameTab[], opts: { tabId?: string; limit?: number } = {}): FoundAnswer[] {
  const out: FoundAnswer[] = [];
  for (const t of tabs) {
    if (opts.tabId && t.id !== opts.tabId) continue;
    for (const { answer, question } of pairsOf(t)) if (!t.questLog?.pins?.includes(answer.id)) out.push(found(t, answer, question));
  }
  return out.sort((a, b) => b.at - a.at).slice(0, opts.limit ?? 8);
}
