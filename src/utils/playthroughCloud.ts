/** Playthrough memory on the account: users/{uid}/playthrough/{game} (see utils/playthrough.ts). */
import { doc, getDoc, runTransaction, setDoc } from 'firebase/firestore';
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

export async function writeCloud(uid: string, game: string, p: Playthrough): Promise<void> {
  const ref = cloudRef(uid, game);
  const name = String(game).slice(0, 160);
  try {
    // What another device added to the account since this one last read it is kept (audit B2, Dec 14 2026; the merge
    // rules are mergeForWrite's). A cleared game keeps only when it was cleared, so an older copy can't bring the
    // entries back.
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      tx.set(ref, { ...mergeForWrite(p, fromDoc(snap.exists() ? snap.data() : null)), game: name });
    });
  } catch (e: any) {
    // Offline or the transaction failed: this copy as before (Firestore sends it when it can).
    try {
      await setDoc(ref, { ...p, game: name });
    } catch (e2: any) {
      console.warn('[playthrough] not saved to the account:', e2?.message || e?.message);
    }
  }
}
