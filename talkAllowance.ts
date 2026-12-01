/**
 * Talk's own daily count (owner, Nov 30 2026: "Let's do 6, 12 and 100 and let that be that. No holiday deal on talk"):
 * Talk replies (chatMode.ts) don't use the day's questions; guests get 6 a day, signed-in free players 12, Premium 100.
 * Fresh each day at the player's midnight, nothing carried over, and no scheduled extras (config/allowances.schedule
 * doesn't touch it). config/allowances.talk = { guest, free, premium } changes the numbers without a release.
 *
 * Signed-in players' counts are in talkUse/{uid}, which only the server can read or write (firestore.rules denies
 * everything not listed), so nobody can reset their own; guests' are kept in memory like their questions.
 */
import { getFirestore } from 'firebase-admin/firestore';

export type TalkPlan = 'guest' | 'free' | 'premium';
export type TalkAllowance = Record<TalkPlan, number>;
export const TALK_DEFAULTS: TalkAllowance = { guest: 6, free: 12, premium: 100 };

const int = (v: unknown, d: number) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.min(10_000, Math.floor(Number(v))) : d);
export function normalizeTalk(d: any): TalkAllowance {
  return { guest: int(d?.guest, TALK_DEFAULTS.guest), free: int(d?.free, TALK_DEFAULTS.free), premium: int(d?.premium, TALK_DEFAULTS.premium) };
}

/** What's used today: { day, used } (another day's count is no count). */
export type TalkUse = { day?: string; used?: number };

export function talkLeft(u: TalkUse | null | undefined, perDay: number, today: string): number {
  const used = u && u.day === today ? Math.max(0, Number(u.used) || 0) : 0;
  return Math.max(0, perDay - used);
}

export function spendTalk(u: TalkUse | null | undefined, today: string): Required<TalkUse> {
  return { day: today, used: (u && u.day === today ? Math.max(0, Number(u.used) || 0) : 0) + 1 };
}

let cache: { at: number; value: TalkAllowance } | null = null;
/** The numbers (cached for a minute). TALK_ALLOWANCE (JSON) overrides them for a local test server. */
export async function talkAllowance(): Promise<TalkAllowance> {
  if (cache && Date.now() - cache.at < 60_000) return cache.value;
  let value = TALK_DEFAULTS;
  try {
    const d: any = process.env.TALK_ALLOWANCE ? JSON.parse(process.env.TALK_ALLOWANCE) : (await getFirestore().collection('config').doc('allowances').get()).data()?.talk;
    value = normalizeTalk(d);
  } catch {
    /* defaults */
  }
  cache = { at: Date.now(), value };
  return value;
}

const guests = new Map<string, TalkUse>();

/** A player's Talk use today (signed in: talkUse/{uid}; guests: this server's memory). Never throws. */
export async function readTalkUse(uid: string, guest: boolean): Promise<TalkUse> {
  if (guest) return guests.get(uid) || {};
  try {
    return ((await getFirestore().collection('talkUse').doc(uid).get()).data() as TalkUse) || {};
  } catch {
    return {};
  }
}

/** One Talk reply used. Never throws (a failed write only means this reply wasn't counted). */
export async function saveTalkUse(uid: string, guest: boolean, u: Required<TalkUse>): Promise<void> {
  if (guest) {
    guests.set(uid, u);
    if (guests.size > 20_000) guests.clear();
    return;
  }
  try {
    await getFirestore().collection('talkUse').doc(uid).set({ ...u, at: Date.now() });
  } catch (e: any) {
    console.warn('[talk] count not saved:', e?.message);
  }
}
