/**
 * The web app's answers and the account, kept in step (audit, Dec 14 2026):
 * - B6: an answer deleted before its account save went out is never saved; one deleted while the save is on its way
 *   is removed from the account after the save lands (before, the late save brought the deleted answer back).
 * - B11: "Ask again" asks with the photo or screenshot the question had, never whatever is in the box now.
 * - B7: a recording is let go of (microphone off, nothing sent) when the page it's on closes.
 */
export type TurnSync = {
  /** Save a turn to the account, unless it was deleted already. */
  add: (id: string, save: () => Promise<unknown>) => Promise<void>;
  /** Delete a turn from the account, after its save if that's still on its way. */
  remove: (id: string, del: () => Promise<unknown>) => Promise<void>;
};

export function makeTurnSync(): TurnSync {
  const deleted = new Set<string>();
  const saving = new Map<string, Promise<void>>();
  return {
    add(id, save) {
      if (deleted.has(id)) return Promise.resolve();
      const p = save().then(() => {}, () => {}).finally(() => saving.delete(id));
      saving.set(id, p);
      return p;
    },
    remove(id, del) {
      deleted.add(id);
      const run = () => del().then(() => {}, () => {});
      const p = saving.get(id);
      return p ? p.then(run) : run();
    },
  };
}

type Shot = { full: string; thumb: string };
export type Retry =
  | { question: string; shot: Shot | null }
  /** Can't be asked again as it was: the words weren't heard, or the photo is gone (the page was reloaded). */
  | { missing: 'words' | 'photo'; question: string };

/** "Ask again" for a turn that didn't get its answer. */
export function retryOf(turn: { q: string; voice?: boolean; heard?: string; full?: string; thumb?: string; hadShot?: boolean }): Retry {
  const shotOnly = turn.q === 'About your screenshot';
  const question = turn.voice ? turn.heard || '' : shotOnly ? '' : turn.q;
  const shot = turn.full ? { full: turn.full, thumb: turn.thumb || turn.full } : null;
  if (turn.voice && !question) return { missing: 'words', question: '' };
  if ((turn.hadShot || shotOnly) && !shot) return { missing: 'photo', question };
  if (!question && !shot) return { missing: 'words', question: '' };
  return { question, shot };
}

/** Let go of a recording: nothing is sent, the microphone is turned off. */
export function releaseRecording(rec: { r: { state?: string; stop: () => void }; stream: { getTracks: () => { stop: () => void }[] }; cancel?: boolean } | null): void {
  if (!rec) return;
  rec.cancel = true;
  try { if (rec.r.state !== 'inactive') rec.r.stop(); } catch { /* already stopped */ }
  rec.stream.getTracks().forEach((t) => t.stop());
}
