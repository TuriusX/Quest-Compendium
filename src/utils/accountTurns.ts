/**
 * A game's questions and answers on the account (users/{uid}.tabs: the desktop app's spaces), read and added without
 * Firebase: the web app (src/web/webCloud.ts) runs these in its own transaction, the server in the Admin SDK's for the
 * Deck (owner, Dec 1 2026: "The web app, decky app and Desktop app still are not syncing playthroughs with each other").
 * Pure, so it can be checked without the account.
 */
import { mergeTabState, mergeTalk, removeUndefinedFields, type TabState } from '../hooks/tabMerge';
import type { ChatMessage, GameTab, QuestStep } from '../types';

export type AccountGame = { name: string; appId?: number; art?: string };
export type AccountPlace = { name: string; story?: string; [k: string]: unknown };
/** One question and its answer as a device sends it (the web app's Turn has these fields too). */
export type AccountTurn = {
  id: string;
  q: string;
  voice?: boolean;
  at: number;
  answer?: string;
  sources?: { url: string; title: string; site?: string }[];
  visual?: unknown;
  visualRef?: string;
};
/** What else an answer carries for the desktop app's quest log (the Deck sends these), and who wrote the ids. */
export type AccountExtra = { prefix?: string; model?: string; title?: string; steps?: QuestStep[]; combat?: boolean };

export const gameKey = (s: string) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[™®©:'’.\-]/g, '').replace(/\s+/g, ' ').trim();

/** The space for this game: by name (the space's own, or the Steam game's), or the Steam app, or none yet. */
export function tabFor(tabs: GameTab[], game: AccountGame): GameTab | undefined {
  const k = gameKey(game.name);
  const app = Number(game.appId) || 0;
  return tabs.find((t) => gameKey(t.name) === k || gameKey(t.activeSteamGame?.name || '') === k)
    || (app && app < 900_000_000 ? tabs.find((t) => Number(t.activeSteamGame?.appId) === app) : undefined);
}

/** The account's spaces that aren't deleted. */
export function liveTabs(state: TabState): GameTab[] {
  return state.tabs.filter((t) => t && t.id && t.name && (state.deleted[t.id] === undefined || (t.lastActive || 0) > state.deleted[t.id]));
}

/** A new space for this game (no space on the account yet). */
export function newTab(game: AccountGame, now: number): GameTab {
  return {
    id: `tab-${now}`,
    name: game.name,
    activeSteamGame: { name: game.name, appId: game.appId || 0, ...(game.art ? { headerImage: game.art } : {}), achievements: [], totalAchievements: 0, unlockedAchievements: 0 },
    messages: [],
    notes: '',
    createdAt: now,
    lastActive: now,
  } as unknown as GameTab;
}

/**
 * The account's spaces with one question and its answer added to this game's space (made if there's none), and where
 * the player is now: the same merge as the desktop app's upload (this one space is the newer copy; every other space
 * stays as it is). Message ids are `${prefix}${turn.id}-q` / `-a` (web app "w", Deck "d"), so adding it twice adds it once.
 */
export function withTurn(cloud: TabState, game: AccountGame, turn: AccountTurn, place: AccountPlace | null, now = Date.now(), extra: AccountExtra = {}): { tabs: GameTab[]; deleted: TabState['deleted']; changed: boolean; id: string } {
  const p = extra.prefix || 'w';
  const user: ChatMessage = { id: `${p}${turn.id}-q`, role: 'user', text: turn.voice ? '🎤 Voice question' : turn.q, timestamp: turn.at } as ChatMessage;
  const ai: ChatMessage = removeUndefinedFields({
    id: `${p}${turn.id}-a`, role: 'assistant', text: turn.answer, timestamp: (turn.at || now) + 1, modelUsed: extra.model || 'web',
    ...(turn.sources?.length ? { sourceLinks: turn.sources } : {}),
    ...(turn.visual ? { visual: turn.visual } : {}),
    ...(turn.visual && turn.visualRef ? { visualRef: turn.visualRef } : {}),
    ...(extra.title ? { title: extra.title } : {}),
    ...(extra.steps?.length ? { steps: extra.steps } : {}),
    ...(extra.combat ? { combat: true } : {}),
  }) as ChatMessage;
  const cur = tabFor(liveTabs(cloud), game);
  const base: GameTab = cur || newTab(game, now);
  const have = new Set((base.messages || []).map((m) => m.id));
  const next: GameTab = {
    ...base,
    messages: [...(base.messages || []), ...[user, ai].filter((m) => !have.has(m.id))],
    lastActive: now,
    ...(place?.name ? { place: { ...(base.place || {}), ...place, name: String(place.name), confirmed: !!(base.place?.confirmed && base.place.name === place.name), checkedAt: now } as any } : {}),
  };
  const result = mergeTabState({ tabs: [next], deleted: {} }, cloud);
  return { tabs: result.merged.tabs, deleted: result.merged.deleted, changed: result.cloudChanged, id: next.id };
}

/** One question and its answer from the account, as the Deck shows it. mid: the question's message id. */
export type SharedTurn = { mid: string; q: string; answer: string; at: number; model?: string; title?: string; steps?: QuestStep[]; combat?: boolean; place?: string; sources?: { url: string; title: string; site: string }[] };

/** A space's latest questions and answers (any device's), oldest first; limit and error replies left out. */
export function sharedTurns(tab: GameTab | undefined, max = 20): SharedTurn[] {
  const out: SharedTurn[] = [];
  const msgs = (tab?.messages || []).filter((m) => m && !m.aside && (m.role === 'user' || m.role === 'assistant'));
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    const a = msgs[i + 1];
    if (m.role !== 'user' || a?.role !== 'assistant' || typeof a.text !== 'string' || !a.text.trim() || a.modelUsed === 'Limit Reached') continue;
    const placeName = typeof (a as any).place === 'string' ? (a as any).place : (a as any).place?.name;
    out.push(removeUndefinedFields({
      mid: String(m.id),
      q: String(m.text || '').trim() || 'About your screenshot',
      answer: a.text,
      at: Number(m.timestamp) || Number(a.timestamp) || 0,
      model: a.modelUsed && a.modelUsed !== 'web' ? String(a.modelUsed) : undefined,
      title: a.title || undefined,
      steps: Array.isArray(a.steps) && a.steps.length ? a.steps.slice(0, 8) : undefined,
      combat: a.combat ? true : undefined,
      place: placeName ? String(placeName).slice(0, 80) : undefined,
      sources: Array.isArray(a.sourceLinks) && a.sourceLinks.length
        ? a.sourceLinks.filter((l: any) => l && /^https:\/\//.test(String(l.url || '')) && l.title).slice(0, 3).map((l: any) => ({ url: String(l.url), title: String(l.title), site: String(l.site || '') }))
        : undefined,
    }));
  }
  return out.sort((a, b) => a.at - b.at).slice(-max);
}

/**
 * The account's spaces with Talk messages added to this game's space (made if there's none), or some cleared (`clear`:
 * those ids, recorded as deleted so another device's copy doesn't bring them back). Merged by id. Pure.
 */
export function withTalk(cloud: TabState, game: AccountGame, add: ChatMessage[], clear: string[] = [], now = Date.now()): { tabs: GameTab[]; deleted: TabState['deleted']; changed: boolean } {
  const base = tabFor(liveTabs(cloud), game) || newTab(game, now);
  const deleted = { ...cloud.deleted };
  for (const id of clear) deleted[id] = now;
  const gone = new Set(clear);
  const talk = (mergeTalk(Array.isArray(base.talk) ? base.talk : [], add) || []).filter((m) => !gone.has(m.id));
  const result = mergeTabState({ tabs: [{ ...base, talk, lastActive: now }], deleted }, cloud);
  return { tabs: result.merged.tabs, deleted: result.merged.deleted, changed: result.cloudChanged };
}

/** A space's latest Talk messages (any device's), oldest first. */
export function sharedTalk(tab: GameTab | undefined, max = 20): { id: string; role: 'user' | 'assistant'; text: string; at: number }[] {
  return (Array.isArray(tab?.talk) ? tab!.talk! : [])
    .filter((m) => m && m.id && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim())
    .map((m) => ({ id: String(m.id), role: m.role as 'user' | 'assistant', text: String(m.text), at: Number(m.timestamp) || 0 }))
    .sort((a, b) => a.at - b.at)
    .slice(-max);
}
