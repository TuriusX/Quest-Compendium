import { randomUUID } from 'node:crypto';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

/**
 * The characters of paid speech a signed-in account has left today, one count for every running copy of the server
 * (review, Dec 21 2026: each copy counted for itself, so the allowance grew with their number and with every restart).
 *
 * A request takes its amount before any sound is made (speechRoute.ts), once, under a number of its own: a transaction
 * that runs again, or whose reply got lost, finds its number there and takes nothing more. The voice is never called
 * from inside the transaction. No sound at all: the amount is given back. No count (the database doesn't answer): no paid
 * speech, and the app reads with the device's own voice. What the speech cost is recorded apart from this (usage.ts).
 *
 * speechDays/{UTC day}/accounts/{uid}: { chars, recent: the latest requests' numbers, updatedAt }. The server's own:
 * firestore.rules allows nobody else what it doesn't name.
 */
export type Reservation = { ok: true; giveBack: () => Promise<void> } | { ok: false; why: 'spent' | 'unavailable' };
export type SpeechBudget = { reserve: (uid: string, chars: number) => Promise<Reservation> };

const KEEP = 200; // numbers kept for a repeated transaction (seconds later, at most)
const AT_ONCE = 50;

export function speechBudget(perDay: number, { db = () => getFirestore(), now = Date.now, waitMs = 5_000 }: { db?: () => Firestore; now?: () => number; waitMs?: number } = {}): SpeechBudget {
  type Ask = { id: string; chars: number; back?: boolean; done: (ok: boolean) => void; fail: (e: unknown) => void };
  const waiting = new Map<string, Ask[]>();

  const settle = (day: string, uid: string, asks: Ask[]) => db().runTransaction(async (tx) => {
    const ref = db().collection('speechDays').doc(day).collection('accounts').doc(uid);
    const had: any = (await tx.get(ref)).data() || { chars: 0 };
    let chars = had.chars, recent: string[] = Array.isArray(had.recent) ? [...had.recent] : [];
    if (!Number.isSafeInteger(chars) || chars < 0) throw new Error('speech count unreadable');
    const before = recent.join();
    const results = asks.map((a) => {
      const taken = recent.includes(a.id);
      if (a.back) {
        if (taken) { chars = Math.max(0, chars - a.chars); recent = recent.filter((id) => id !== a.id); }
        return true;
      }
      if (taken) return true;
      if (chars + a.chars > perDay) return false;
      chars += a.chars;
      recent.push(a.id);
      return true;
    });
    if (recent.join() !== before) tx.set(ref, { chars, recent: recent.slice(-KEEP), updatedAt: now() });
    return results;
  });

  // One transaction at a time per account here, with everything asked meanwhile in the next one: a spoken reply asks for
  // its sentences all at once, and they'd only hold each other up on the same record.
  const ask = (day: string, uid: string, a: Pick<Ask, 'id' | 'chars' | 'back'>) => new Promise<boolean>((done, fail) => {
    const key = `${day}/${uid}`, queue = waiting.get(key);
    if (queue) { queue.push({ ...a, done, fail }); return; }
    const mine: Ask[] = [{ ...a, done, fail }];
    waiting.set(key, mine);
    void (async () => {
      while (mine.length) {
        const asks = mine.splice(0, AT_ONCE);
        try { const results = await settle(day, uid, asks); asks.forEach((x, i) => x.done(results[i])); }
        catch (e) { asks.forEach((x) => x.fail(e)); }
      }
      waiting.delete(key);
    })();
  });

  return {
    async reserve(uid, chars) {
      const id = randomUUID().slice(0, 13), day = new Date(now()).toISOString().slice(0, 10);
      const giveBack = async () => { await ask(day, uid, { id, chars, back: true }).catch((e) => console.warn('[tts] could not give back an unused amount:', e?.message)); };
      const taken = ask(day, uid, { id, chars });
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const ok = await Promise.race([taken, new Promise<never>((_r, no) => { timer = setTimeout(() => no(new Error('no answer in time')), waitMs); })]);
        return ok ? { ok: true, giveBack } : { ok: false, why: 'spent' };
      } catch (e: any) {
        console.warn('[tts] today\'s count is unavailable, no paid speech:', e?.message);
        void taken.then((late) => (late ? giveBack() : undefined), () => {}); // it went through after all: nothing was read
        return { ok: false, why: 'unavailable' };
      } finally { clearTimeout(timer); }
    },
  };
}
