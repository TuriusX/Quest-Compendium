/**
 * Saving a playthrough (utils/playthrough.ts) to the account, one game at a time (audit, Dec 14 2026):
 * - B8: each game has its own short wait before its account save, so editing game B no longer cancels game A's save
 *   (the desktop app had one timer for every game; the web app already kept one per game).
 * - B3: an update meant for one game (an answer that came back late) is applied to that game's own record, never to
 *   the record on screen when the player has switched to another game meanwhile.
 */
import { playKey, type Playthrough } from './playthrough';

export type PlaySaver = {
  /** Save this copy after `delayMs`; a newer copy of the same game in that time replaces it. */
  schedule: (uid: string, game: string, p: Playthrough) => void;
  /** Drop a game's waiting save (a deleted playthrough). */
  cancel: (uid: string, game: string) => void;
  pending: () => number;
};

export function makePlaySaver(write: (uid: string, game: string, p: Playthrough) => unknown, delayMs = 800): PlaySaver {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const key = (uid: string, game: string) => `${uid}:${playKey(game)}`;
  return {
    schedule(uid, game, p) {
      const k = key(uid, game);
      const old = timers.get(k);
      if (old) clearTimeout(old);
      timers.set(k, setTimeout(() => { timers.delete(k); void write(uid, game, p); }, delayMs));
    },
    cancel(uid, game) {
      const k = key(uid, game);
      const old = timers.get(k);
      if (old) clearTimeout(old);
      timers.delete(k);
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
