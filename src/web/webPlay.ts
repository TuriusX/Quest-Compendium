/**
 * Your playthrough in the new web app: the same record as the desktop app's "Your playthrough" (src/utils/playthrough.ts),
 * on this device and, signed in, on the account (users/{uid}/playthrough/{game}), so both apps show and update one
 * record. After each answer its own small call (POST /api/save-state, well under $0.001; the old app makes the same
 * call) updates who the player is, their party, the story so far and what's still open.
 */
import { addEntries, clearPlaythrough, editState, emptyPlaythrough, mergePlaythrough, readLocal, removeEntry, setState, writeLocal, type PlayKind, type Playthrough } from '../utils/playthrough';
import { readCloud, writeCloud } from '../utils/playthroughCloud';
import { makePlaySaver, unsavedHere } from '../utils/playSave';
import { getApiBaseUrl } from '../utils/api';
import type { Who } from './webApi';

export const ownerOf = (w: Who) => w.user?.uid || w.guestId || 'guest';

export async function loadPlay(w: Who, game: string): Promise<Playthrough> {
  const local = readLocal(ownerOf(w), game);
  if (!w.user) return local;
  const cloud = await readCloud(w.user.uid, game);
  const merged = cloud ? mergePlaythrough(local, cloud) : local;
  writeLocal(ownerOf(w), game, merged);
  // Changes that didn't reach the account last time (audit B2): merged in now.
  if (unsavedHere(w.user.uid, game)) saver.schedule(w.user.uid, game, merged);
  return merged;
}

// One waiting account save per game (the same saver as the desktop app's, utils/playSave.ts).
const saver = makePlaySaver(writeCloud);
export function savePlay(w: Who, game: string, p: Playthrough): void {
  writeLocal(ownerOf(w), game, p);
  if (w.user) saver.schedule(w.user.uid, game, p);
}

/** Delete this playthrough: the record on this device cleared (a copy that merges as nothing) and nothing left waiting to be saved. */
export function erasePlayHere(w: Who, game: string): void {
  if (w.user) saver.cancel(w.user.uid, game);
  writeLocal(ownerOf(w), game, clearPlaythrough(readLocal(ownerOf(w), game)));
}

export { addEntries, clearPlaythrough, editState, emptyPlaythrough, removeEntry, setState, type PlayKind, type Playthrough };

/** The save record updated from one answer; null when the call fails (the old record stays). */
export async function fetchSaveState(w: Who, x: { game: string; question: string; answer: string; image?: string; place: string; story: string; done: string[]; play: Playthrough; guideKey?: string }): Promise<unknown | null> {
  try {
    const tok = w.user ? await w.user.getIdToken().catch(() => null) : w.guestId;
    const p = x.play;
    const res = await fetch(`${getApiBaseUrl()}/api/save-state`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) },
      body: JSON.stringify({
        game: x.game, question: x.question, answer: x.answer.slice(0, 8000), place: x.place, story: x.story, done: x.done,
        ...(x.image && x.image.startsWith('data:image') ? { imageBase64: x.image } : {}),
        old: p.state ? { who: p.state.who, party: p.state.party, story: p.state.story, open: p.state.open, edited: !!p.state.edited } : null,
        choices: p.entries.filter((e) => e.kind === 'choice').map((e) => e.text),
        found: p.entries.filter((e) => e.kind === 'found').map((e) => e.text),
        ...(x.guideKey ? { guideKey: x.guideKey } : {}),
      }),
    });
    if (!res.ok) return null;
    const data: any = await res.json();
    return data?.state || null;
  } catch {
    return null;
  }
}
