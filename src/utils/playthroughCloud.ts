/** Playthrough memory on the account: users/{uid}/playthrough/{game} (see utils/playthrough.ts). */
import { doc, getDoc, runTransaction } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { emptyPlaythrough, mergeForWrite, playKey, type Playthrough } from './playthrough';

const cloudRef = (uid: string, game: string) => doc(db, 'users', uid, 'playthrough', playKey(game));
const fromDoc = (d: any): Playthrough | null => (d && Array.isArray(d.entries) ? { ...emptyPlaythrough(), ...d } : null);

export async function readCloud(uid: string, game: string): Promise<Playthrough | null> {
  try {
    const snap = await getDoc(cloudRef(uid, game));
    return fromDoc(snap.exists() ? snap.data() : null);
  } catch {
    return null;
  }
}

/**
 * Merges this copy into the account's: what another device added since this one last read it is kept (audit B2, Dec 14
 * 2026; the merge rules are mergeForWrite's). A cleared game keeps only when it was cleared, so an older copy can't
 * bring the entries back. false when it couldn't (offline, the transaction failed): nothing is written then, never this
 * copy over the account's; the saver (playSave.ts) keeps it waiting on this device and tries the merge again.
 */
export async function writeCloud(uid: string, game: string, p: Playthrough): Promise<boolean> {
  const ref = cloudRef(uid, game);
  const name = String(game).slice(0, 160);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      tx.set(ref, { ...mergeForWrite(p, fromDoc(snap.exists() ? snap.data() : null)), game: name });
    });
    return true;
  } catch (e: any) {
    console.warn('[playthrough] not saved to the account yet (tried again later):', e?.message || e);
    return false;
  }
}
