/**
 * What the new web app keeps on this device: the games the player picked (most recent first) and, per game, where they
 * are and the last questions and answers. Photos aren't kept (a small preview at most), so it stays well inside the
 * browser's storage. Signed in, the questions and answers are on the account too (webCloud.ts).
 */
import type { Game, Place, Turn } from './webApi';
import type { ChatMessage } from '../types';

const GAMES = 'qcw_games';
const GAME = (k: string) => `qcw_game_${k}`;
const TALK = (k: string) => `qcw_talk_${k}`;
const MAX_TURNS = 40;

/** The key before Dec 14 2026: letters a-z and digits only, so every name in another script (原神, 星露谷物语) was "n-". */
export const legacyGameId = (g: Pick<Game, 'name' | 'appId'>) => (g.appId ? `a${g.appId}` : `n${g.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}`);
/** A letter from a script other than Latin (accented Latin letters were already kept apart: "pok-mon"). */
const OTHER_SCRIPT = /(?=\p{L})\P{Script=Latin}/u;
/**
 * The key for a game on this device (audit B1, Dec 14 2026): a Steam game by its id; a name with letters from another
 * script by its letters in any script ("u" keys, so two such games no longer share one history); every other name
 * exactly as before, so what's saved under it stays where it is.
 */
export const gameId = (g: Pick<Game, 'name' | 'appId'>) => {
  if (g.appId || !OTHER_SCRIPT.test(g.name)) return legacyGameId(g);
  return `u${g.name.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 60)}`;
};

const read = <T,>(k: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
};
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* storage full or blocked: this visit still works */
  }
};

export function recentGames(): Game[] {
  return read<Game[]>(GAMES, []);
}

/**
 * A history saved under an old shared key (B1) moves to its own game's key only when it's sure whose it is: the one
 * game with that old key on this device's list before the new keys (the list kept one game per key, the last one
 * picked, which is the game the player last saw that history under). Otherwise it stays where it was, untouched. It's
 * copied, never deleted.
 */
const KEYS_V2 = 'qcw_keys_v2';
/** Taken once, the first time this version runs: for each old shared key, the game the list had under it. */
function legacyOwners(): Record<string, string> {
  const v = read<{ owners?: Record<string, string> } | null>(KEYS_V2, null);
  if (v && v.owners) return v.owners;
  const owners: Record<string, string> = {};
  for (const x of recentGames()) if (!x.appId && gameId(x) !== legacyGameId(x) && !owners[legacyGameId(x)]) owners[legacyGameId(x)] = gameId(x);
  write(KEYS_V2, { at: Date.now(), owners });
  return owners;
}
function adoptLegacy(g: Pick<Game, 'name' | 'appId'>, key: (id: string) => string): void {
  const id = gameId(g), old = legacyGameId(g);
  if (id === old) return;
  try {
    // Once only (a game deleted here later doesn't get the old history back).
    const done = `${key(old)}>${id}`;
    if (localStorage.getItem(key(id)) !== null || read<number>(`qcw_adopted_${done}`, 0)) return;
    const saved = localStorage.getItem(key(old));
    if (saved === null) return;
    if (legacyOwners()[old] !== id) return;
    localStorage.setItem(key(id), saved);
    write(`qcw_adopted_${done}`, Date.now());
  } catch {
    /* storage blocked: nothing moves */
  }
}

/** seenAt: when it was picked here (a game deleted on another device after that leaves the list: WebApp's Start). */
export function rememberGame(g: Game): void {
  legacyOwners();
  const list = recentGames().filter((x) => gameId(x) !== gameId(g));
  write(GAMES, [{ ...g, seenAt: Date.now() }, ...list].slice(0, 12));
}

/** The game off this device: off Your games, its questions and answers, where the player is, and its Talk. */
export function forgetGame(g: Pick<Game, 'name' | 'appId'>): void {
  write(GAMES, recentGames().filter((x) => gameId(x) !== gameId(g)));
  try {
    localStorage.removeItem(GAME(gameId(g)));
    localStorage.removeItem(TALK(gameId(g)));
  } catch {
    /* fine */
  }
}

/** This game's Talk conversation on this device (the newest 40; the account has the same when signed in). */
export function loadTalk(g: Game): ChatMessage[] {
  adoptLegacy(g, TALK);
  const v = read<ChatMessage[]>(TALK(gameId(g)), []);
  return Array.isArray(v) ? v : [];
}
export function saveTalk(g: Game, msgs: ChatMessage[]): void {
  write(TALK(gameId(g)), msgs.slice(-40).map(({ audioBase64: _a, ...m }) => m));
}

/**
 * done: quests the answers said are finished. now: the goal's step the player is on (Playthrough's Now): the answer
 * it comes from and how many of its steps they've moved past.
 */
export type GameState = { place: Place | null; turns: Turn[]; done?: string[]; now?: { id: string; at: number }; clearedAt?: number };

export function loadGame(g: Game): GameState {
  adoptLegacy(g, GAME);
  const s = read<GameState>(GAME(gameId(g)), { place: null, turns: [] });
  return { place: s.place || null, turns: Array.isArray(s.turns) ? s.turns : [], done: Array.isArray(s.done) ? s.done : [], ...(s.now?.id ? { now: s.now } : {}), ...(s.clearedAt ? { clearedAt: s.clearedAt } : {}) };
}

export function saveGame(g: Game, s: GameState): void {
  // Photos stay out (a small preview only while the page is open), so a long conversation fits the browser's storage.
  write(GAME(gameId(g)), { place: s.place, done: (s.done || []).slice(0, 30), ...(s.now ? { now: s.now } : {}), ...(s.clearedAt ? { clearedAt: s.clearedAt } : {}), turns: s.turns.filter((t) => t.answer || t.problem).slice(-MAX_TURNS).map(({ thumb: _t, full: _f, ...rest }) => rest) });
}
