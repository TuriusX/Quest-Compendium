/**
 * A game's questions and answers on the account (users/{uid}.tabs: the desktop app's spaces), read and added without
 * Firebase: the web app (src/web/webCloud.ts) runs these in its own transaction, the server in the Admin SDK's for the
 * Deck (owner, Dec 1 2026: "The web app, decky app and Desktop app still are not syncing playthroughs with each other").
 * Pure, so it can be checked without the account.
 */
import { mergeTabState, mergeTalk, removeUndefinedFields, type TabState } from '../hooks/tabMerge';
import { addAnswer, turnsIn } from './answerFind';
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
    id: `${p}${turn.id}-a`, role: 'assistant', replyTo: user.id, text: turn.answer, timestamp: (turn.at || now) + 1, modelUsed: extra.model || 'web',
    ...(turn.sources?.length ? { sourceLinks: turn.sources } : {}),
    ...(turn.visual ? { visual: turn.visual } : {}),
    ...(turn.visual && turn.visualRef ? { visualRef: turn.visualRef } : {}),
    ...(extra.title ? { title: extra.title } : {}),
    ...(extra.steps?.length ? { steps: extra.steps } : {}),
    ...(extra.combat ? { combat: true } : {}),
  }) as ChatMessage;
  const cur = tabFor(liveTabs(cloud), game);
  const base: GameTab = cur || newTab(game, now);
  let messages = base.messages || [];
  if (!messages.some((m) => m.id === user.id)) messages = [...messages, user];
  if (!messages.some((m) => m.id === ai.id)) messages = addAnswer(messages, ai);
  const next: GameTab = {
    ...base,
    messages,
    lastActive: now,
    ...(place?.name ? { place: { ...(base.place || {}), ...place, name: String(place.name), confirmed: !!(base.place?.confirmed && base.place.name === place.name), checkedAt: now } as any } : {}),
  };
  const result = mergeTabState({ tabs: [next], deleted: {} }, cloud);
  return { tabs: result.merged.tabs, deleted: result.merged.deleted, changed: result.cloudChanged, id: next.id };
}

/** One question and its answer from the account, as the Deck shows it. mid: the question's message id. */
export type SharedTurn = { answerId?:string; doneSteps?:number[]; passed?:number[]; mid: string; q: string; answer: string; at: number; model?: string; title?: string; steps?: QuestStep[]; combat?: boolean; place?: string; sources?: { url: string; title: string; site: string }[] };

/** The answer to show for a question: the newest one (asked again), never the limit message. */
export const answerToShow = (answers: ChatMessage[]): ChatMessage | undefined =>
  answers.filter((a) => typeof a.text === 'string' && a.text.trim() && a.modelUsed !== 'Limit Reached').at(-1);

/** A space's questions and answers, without side questions (about another game) and notes. */
export const spaceTurns = (tab: GameTab | undefined) => turnsIn((tab?.messages || []).filter((m) => m && !m.aside));

/** A space's latest questions and answers (any device's), oldest first; limit and error replies left out. */
export function sharedTurns(tab: GameTab | undefined, max = 20, companion=false): SharedTurn[] {
  const out: SharedTurn[] = [];
  for (const { question: m, answers } of spaceTurns(tab)) {
    const a = answerToShow(answers);
    if (!a) continue;
    const placeName = typeof (a as any).place === 'string' ? (a as any).place : (a as any).place?.name;
    out.push(removeUndefinedFields({
      mid: String(m.id),
      ...(companion?{answerId:a.id,doneSteps:a.doneSteps||[],passed:(a.steps||[]).flatMap((_,j)=>tab?.questLog?.passed?.some(s=>s.id==='s:'+a.id+':'+j)?[j]:[])}:{}),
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

// ---- Delete this playthrough (owner, Dec 6 2026: "a way to easily delete playthroughs that erase it everywhere but
// with an are you sure you want to delete this playthrough warning") ----

/** Games erased from the account (users/{uid}.erasedGames): a key per name (gameKey) and per Steam app (`app:<id>`) → when. */
export type Erased = Record<string, number>;
const ERASED_MAX = 200;

/** The keys an erase is recorded under: each name, and the Steam app. */
export function eraseKeys(names: (string | undefined | null)[], appId?: number): string[] {
  const keys = new Set(names.map((n) => gameKey(String(n || ''))).filter(Boolean));
  const app = Number(appId) || 0;
  if (app > 0 && app < 900_000_000) keys.add(`app:${app}`);
  return [...keys];
}

/** When this game was last erased from the account (0: never). What a device still has from before that is dropped, never sent back. */
export function erasedAt(erased: unknown, game: AccountGame): number {
  if (!erased || typeof erased !== 'object') return 0;
  const e = erased as Record<string, unknown>;
  return Math.max(0, ...eraseKeys([game.name], game.appId).map((k) => Number(e[k]) || 0));
}

const tabKeys = (t: GameTab) => eraseKeys([t.name, t.activeSteamGame?.name, (t as any).memoryKey], Number(t.activeSteamGame?.appId) || 0);

/**
 * The account's spaces with this playthrough's space taken out (tombstoned, so no device's copy brings it back) and
 * the game recorded as erased. `names`: every name the game's records are kept under (the record and the story by
 * utils/playthrough playKey, the desktop's progress by the lowercase name). `shared`: another space of the same game
 * is still there; it shares the game's record and story, so those stay (and nothing is recorded as erased). Pure.
 */
export function eraseGame(cloud: TabState, game: AccountGame, o: { tabId?: string; names?: string[]; erased?: unknown; now?: number } = {}): {
  tabs: GameTab[]; deleted: TabState['deleted']; erased: Erased; names: string[]; shared: boolean; removed: string[];
} {
  const now = o.now ?? Date.now();
  const live = liveTabs(cloud);
  const target = (o.tabId ? live.find((t) => t.id === o.tabId) : undefined) || tabFor(live, game);
  const names = [...new Set([game.name, ...(o.names || []), target?.name, target?.activeSteamGame?.name, (target as any)?.memoryKey]
    .map((s) => String(s || '').trim().slice(0, 200)).filter(Boolean))].slice(0, 8);
  const keys = eraseKeys(names, Number(game.appId) || Number(target?.activeSteamGame?.appId) || 0);
  const removed = [...new Set([target?.id, o.tabId].filter((x): x is string => !!x))];
  const deleted = { ...cloud.deleted };
  for (const id of removed) deleted[id] = now;
  const tabs = cloud.tabs.filter((t) => !removed.includes(t?.id));
  const shared = liveTabs({ tabs, deleted }).some((t) => tabKeys(t).some((k) => keys.includes(k)));
  const before: Erased = {};
  if (o.erased && typeof o.erased === 'object') for (const [k, v] of Object.entries(o.erased as object)) if (Number(v) > 0) before[k] = Number(v);
  const all = shared ? before : { ...before, ...Object.fromEntries(keys.map((k) => [k, now])) };
  const erased = Object.fromEntries(Object.entries(all).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, ERASED_MAX));
  return { tabs, deleted, erased, names, shared, removed };
}
