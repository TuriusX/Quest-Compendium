/**
 * Talk's own count (owner, Nov 30 2026: "Let's do 6, 12 and 100 and let that be that. No holiday deal on talk"; Dec 1
 * 2026: "Let's actually do 25 banking to a cap of 100 on premium", since a reply over the game now reads the screen
 * and costs about twice as much). Talk replies (chatMode.ts) don't use the day's questions. Guests get 6 a day and
 * signed-in free players 12, fresh each day at the player's midnight; Premium gets 25 a day, and what's left carries
 * over, the balance capped at 100 (as Premium questions bank: allowances.ts applyDay). No scheduled extras.
 * config/allowances.talk = { guest, free, premium, premiumCap } changes the numbers without a release.
 *
 * Balances are in talkUse/{id} ({ day, left, plan }), which only the server can read or write (firestore.rules denies
 * everything not listed), so nobody can reset their own: signed-in players by uid, and guests by their guest id with
 * guest: true (owner, Dec 1 2026: "Make guest Talk counts persist so we can see them"). Older records ({ day, used })
 * are read as that day's balance.
 */
import { getFirestore } from 'firebase-admin/firestore';
import { daysBetween } from './allowances';

export type TalkPlan = 'guest' | 'free' | 'premium';
export type TalkAllowance = Record<TalkPlan, number> & { premiumCap: number };
// Premium 50 a day (owner, Dec 2 2026: "I already used up all 25 of my talk questions. I did it very fast so maybe 50 a
// day for premium with a 100 cap would be better").
export const TALK_DEFAULTS: TalkAllowance = { guest: 6, free: 12, premium: 50, premiumCap: 100 };

const int = (v: unknown, d: number) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.min(10_000, Math.floor(Number(v))) : d);
export function normalizeTalk(d: any): TalkAllowance {
  return { guest: int(d?.guest, TALK_DEFAULTS.guest), free: int(d?.free, TALK_DEFAULTS.free), premium: int(d?.premium, TALK_DEFAULTS.premium), premiumCap: int(d?.premiumCap, TALK_DEFAULTS.premiumCap) };
}

/** What's stored: { day, left, plan } (older records: { day, used }). */
export type TalkUse = { day?: string; used?: number; left?: number; plan?: TalkPlan };
/** A balance brought up to today. */
export type TalkBalance = { day: string; left: number; plan: TalkPlan };

/**
 * The balance today: at a new day Premium adds the day's replies to what's left (one day's worth per day passed),
 * capped at premiumCap; free and guest start the day fresh. On the same day, a player who became Premium is topped up
 * to Premium's day, and one whose Premium ended keeps no more than their plan's day. Pure.
 */
export function talkBalance(u: TalkUse | null | undefined, plan: TalkPlan, a: TalkAllowance, today: string): TalkBalance {
  const perDay = a[plan];
  const cap = plan === 'premium' ? Math.max(perDay, a.premiumCap) : perDay;
  const last = String(u?.day || '');
  let left: number;
  if (u && Number.isFinite(Number(u.left)) && last) {
    left = Math.max(0, Number(u.left));
    const days = daysBetween(last, today);
    if (days > 0) left = plan === 'premium' ? Math.min(cap, left + perDay * days) : perDay;
    else if (u.plan && u.plan !== plan) left = plan === 'premium' ? Math.max(left, perDay) : Math.min(left, perDay);
  } else if (u && last === today && Number.isFinite(Number(u.used))) {
    left = Math.max(0, perDay - Math.max(0, Number(u.used))); // an older record, from today
  } else {
    left = perDay;
  }
  if (plan !== 'premium') left = Math.min(left, perDay);
  return { day: !last || today > last ? today : last, left: Math.min(left, cap), plan };
}

/** One reply used. */
export function spendTalk(b: TalkBalance): TalkBalance {
  return { ...b, left: Math.max(0, b.left - 1) };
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

/** The document for a player (a guest id can't hold a slash; it's short anyway). */
export const talkDocId = (uid: string) => String(uid || '').replace(/\//g, '_').slice(0, 150);

/** A player's Talk use today (talkUse/{id}, guests too). Never throws. */
export async function readTalkUse(uid: string, _guest: boolean): Promise<TalkUse> {
  if (!uid) return {};
  try {
    return ((await getFirestore().collection('talkUse').doc(talkDocId(uid)).get()).data() as TalkUse) || {};
  } catch {
    return {};
  }
}

/** The balance after a reply. Never throws (a failed write only means this reply wasn't counted). */
export async function saveTalkUse(uid: string, guest: boolean, u: TalkBalance): Promise<void> {
  if (!uid) return;
  try {
    await getFirestore().collection('talkUse').doc(talkDocId(uid)).set({ ...u, at: Date.now(), ...(guest ? { guest: true } : {}) });
  } catch (e: any) {
    console.warn('[talk] count not saved:', e?.message);
  }
}
