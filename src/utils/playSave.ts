/**
 * Saving a playthrough (utils/playthrough.ts) to the account, one game at a time (audit, Dec 14 2026):
 * - B8: each game has its own short wait before its account save, so editing game B no longer cancels game A's save
 *   (the desktop app had one timer for every game; the web app already kept one per game).
 * - B3: an update meant for one game (an answer that came back late) is applied to that game's own record, never to
 *   the record on screen when the player has switched to another game meanwhile.
 * - B2: a save that can't merge with the account (offline, the transaction failed) is never written over the account's
 *   copy. It stays on this device (the local copy, and a "waiting" mark that outlives a restart) and the merge is tried
 *   again later; what other devices added meanwhile is kept by the merge.
 */
import { playKey, type Playthrough } from './playthrough';

export type PlaySaver = {
  /** Save this copy after `delayMs`; a newer copy of the same game in that time replaces it. */
  schedule: (uid: string, game: string, p: Playthrough) => void;
  /** Drop a game's waiting save (a deleted playthrough). */
  cancel: (uid: string, game: string) => void;
  pending: () => number;
};

/** Where the "waiting to be merged" marks live (localStorage in the apps). */
export type MarkStore = { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void; removeItem: (k: string) => void };
const browserStore = (): MarkStore | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
};
const MARK = (uid: string, game: string) => `qc-play-unsaved:${uid}:${playKey(game)}`;
/** Waits before trying a failed merge again; the last one repeats. */
export const RETRY_MS = [5_000, 30_000, 120_000, 300_000];

/** This game has changes that haven't reached the account yet (a save failed, maybe before a restart). */
export function unsavedHere(uid: string, game: string, store: MarkStore | null = browserStore()): boolean {
  try {
    return !!store?.getItem(MARK(uid, game));
  } catch {
    return false;
  }
}

/**
 * write: merges this copy into the account's (playthroughCloud.ts writeCloud); false when it couldn't. It's then tried
 * again after RETRY_MS (with the newest copy, if one was scheduled meanwhile) until it goes through.
 */
export function makePlaySaver(write: (uid: string, game: string, p: Playthrough) => Promise<boolean | void> | boolean | void, delayMs = 800, store: MarkStore | null = browserStore()): PlaySaver {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const tries = new Map<string, number>();
  const key = (uid: string, game: string) => `${uid}:${playKey(game)}`;
  const mark = (uid: string, game: string, on: boolean) => {
    try {
      if (on) store?.setItem(MARK(uid, game), String(Date.now()));
      else store?.removeItem(MARK(uid, game));
    } catch {
      /* storage blocked: retried while the page is open */
    }
  };
  const run = (uid: string, game: string, p: Playthrough, wait: number) => {
    const k = key(uid, game);
    const old = timers.get(k);
    if (old) clearTimeout(old);
    timers.set(k, setTimeout(async () => {
      timers.delete(k);
      let ok = false;
      try {
        ok = (await write(uid, game, p)) !== false;
      } catch {
        ok = false;
      }
      // A newer copy was scheduled while this one was on its way: that one carries on.
      if (timers.has(k)) return;
      if (ok) { tries.delete(k); mark(uid, game, false); return; }
      const n = tries.get(k) || 0;
      tries.set(k, n + 1);
      run(uid, game, p, RETRY_MS[Math.min(n, RETRY_MS.length - 1)]);
    }, wait));
  };
  return {
    schedule(uid, game, p) {
      // Marked before it's sent: a page closed before the save lands tries again on the next visit.
      mark(uid, game, true);
      tries.delete(key(uid, game));
      run(uid, game, p, delayMs);
    },
    cancel(uid, game) {
      const k = key(uid, game);
      const old = timers.get(k);
      if (old) clearTimeout(old);
      timers.delete(k);
      tries.delete(k);
      mark(uid, game, false);
    },
    pending: () => timers.size,
  };
}

/**
 * The record an update for `id` ("owner:game") starts from: the one on screen when it's still that game's, else that
 * game's own saved copy, which then isn't shown.
 */
export function playTarget(id: string, shownId: string, shown: Playthrough, saved: () => Playthrough): { base: Playthrough; shown: boolean } {
  return id === shownId ? { base: shown, shown: true } : { base: saved(), shown: false };
}
