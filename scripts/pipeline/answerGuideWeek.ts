/**
 * "Answers improved guides" in the Monday Discord summary (run.ts; owner, Dec 2 2026), read only: the week's checks
 * after answers (answerGuideCheck.ts) and their cost, what they sent to the nightly improver (missing things) and the
 * corrections check, and how those were settled: added to a guide, or turned down (sources didn't back them, or the
 * page already said it).
 */
import { db } from '../guides/common';

type Day = { id: string; checks?: number; dollars?: number; missing?: number; corrections?: number };
type Settled = { status?: string; at?: number; decided?: { at?: number } };

const ADDED = new Set(['auto', 'approved', 'applied', 'verified']);
const DOWN = new Set(['dismissed', 'covered', 'unconfirmed']);

/** The line for the week ending yesterday (pure: the days and settled items passed in). */
export function answerGuideWeek(days: Day[], added: Settled[], corrected: Settled[], today = Date.now()): string[] {
  const week = new Set(Array.from({ length: 7 }, (_, i) => new Date(today - (i + 1) * 86_400_000).toISOString().slice(0, 10)));
  const sum = (k: keyof Day) => days.filter((d) => week.has(d.id)).reduce((n, d) => n + (Number(d[k]) || 0), 0);
  const checks = sum('checks');
  if (!checks) return [];
  const from = today - 8 * 86_400_000;
  const recent = (xs: Settled[]) => xs.filter((s) => Number(s.decided?.at || s.at || 0) > from);
  const n = (xs: Settled[], set: Set<string>) => recent(xs).filter((s) => set.has(String(s.status))).length;
  const down = n(added, DOWN) + n(corrected, DOWN);
  return [`**Answers improved guides:** ${n(added, ADDED)} added, ${n(corrected, ADDED)} corrected, ${down} turned down · ${checks} answers checked ($${sum('dollars').toFixed(2)}); sent this week: ${sum('missing')} missing things, ${sum('corrections')} corrections.`];
}

export async function answerGuideWeekLines(): Promise<string[]> {
  const ids = Array.from({ length: 7 }, (_, i) => new Date(Date.now() - (i + 1) * 86_400_000).toISOString().slice(0, 10));
  const days = (await Promise.all(ids.map((id) => db().collection('answerGuideDays').doc(id).get()))).map((d) => ({ id: d.id, ...(d.data() || {}) }));
  const contribs = (await db().collection('contributions').where('check', '==', true).get()).docs.map((d) => d.data() as Settled);
  // Corrections settle on their entry's group.
  const groups = new Set((await db().collection('corrections').where('check', '==', true).get()).docs.map((d) => String(d.data().groupId || '')).filter(Boolean));
  const settledGroups = (await Promise.all([...groups].slice(0, 200).map((g) => db().collection('correctionGroups').doc(g).get())))
    .map((d) => d.data() as any).filter(Boolean).map((g) => ({ status: g.status, at: Number(g.appliedAt || g.updatedAt || 0) }));
  return answerGuideWeek(days, contribs, settledGroups);
}
