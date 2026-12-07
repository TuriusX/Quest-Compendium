/**
 * From install to first question (owner, Dec 3 2026: 25 installer downloads in a week and no player asked from the
 * desktop app; "Yes" to counting where people stop). The apps (src/utils/funnel.ts) send each step once per install:
 *
 *   POST /api/funnel {id, step, app, v, first, existing}   no sign-in needed; a sign-in token, when sent, only marks
 *                                                          the owner's and test accounts' installs so they're left out
 *
 * Kept per install in funnelInstalls/{hash of the random id}: {app, first, existing, owner, v, steps: {step: time}}.
 * Nothing about the player: a random id made on the device, which app, its version, the steps and when.
 * Read by the Monday report (scripts/reports/weekly.ts funnelWeek).
 */
import crypto from 'crypto';
import { type Express, type Request, type Response } from 'express';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { whoToLeaveOut, isLeftOut } from './ownerStats';
import { activityHappened } from './activityHook';

export const FUNNEL_STEPS = ['open', 'signin', 'game', 'question', 'returned'] as const;
export type FunnelStep = (typeof FUNNEL_STEPS)[number];
export const FUNNEL_APPS = ['desktop', 'companion', 'web', 'deck'] as const;
export type FunnelApp = (typeof FUNNEL_APPS)[number];
export type FunnelInstall = { app: FunnelApp; first: string; existing: boolean; owner?: boolean; v?: string; steps: Partial<Record<FunnelStep, number>> };

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Pure: a request body checked, or null. */
export function parseFunnel(b: any, today: string): { id: string; step: FunnelStep; app: FunnelApp; v: string; first: string; existing: boolean } | null {
  if (!b || typeof b !== 'object') return null;
  const id = String(b.id || '');
  const step = String(b.step || '') as FunnelStep;
  const app = String(b.app || '') as FunnelApp;
  if (!ID.test(id) || !FUNNEL_STEPS.includes(step) || !FUNNEL_APPS.includes(app)) return null;
  // The install's first day, as the device saw it (never in the future, never before the counts began).
  let first = String(b.first || '');
  if (!DAY.test(first) || first > today || first < '2026-12-01') first = today;
  return { id, step, app, v: String(b.v || '').slice(0, 20), first, existing: b.existing === true };
}

export const installKey = (id: string) => crypto.createHash('sha256').update(`qc-funnel:${id.toLowerCase()}`).digest('hex').slice(0, 20);

/** Pure: for the installs first opened in [from, to] (days, inclusive), not the owner's and not from before (or, with existing, only those from before): how many reached each step, per app. */
export function funnelCounts(installs: FunnelInstall[], from: string, to: string, existing = false) {
  const out: Record<string, Record<FunnelStep, number>> = {};
  for (const i of installs) {
    // existing: only the installs from before the counting began (first seen when they updated), instead of new ones.
    if (i.owner || !!i.existing !== existing || i.first < from || i.first > to) continue;
    const row = (out[i.app] ||= { open: 0, signin: 0, game: 0, question: 0, returned: 0 });
    for (const s of FUNNEL_STEPS) if (i.steps?.[s]) row[s]++;
  }
  return out;
}

/** Installs first opened in the days [from, to] (for the report). */
export async function funnelInstalls(from: string, to: string, db: Firestore = getFirestore()): Promise<FunnelInstall[]> {
  const snap = await db.collection('funnelInstalls').where('first', '>=', from).where('first', '<=', to).get();
  return snap.docs.map((d) => d.data() as FunnelInstall);
}

// A few requests an hour per address is all an install ever sends; more is someone else.
const hits = new Map<string, { n: number; at: number }>();
function tooMany(ip: string, now = Date.now()): boolean {
  const h = hits.get(ip);
  if (!h || now - h.at > 3_600_000) { hits.set(ip, { n: 1, at: now }); if (hits.size > 50_000) hits.clear(); return false; }
  return ++h.n > 40;
}

export function registerFunnel(app: Express) {
  app.post('/api/funnel', async (req: Request, res: Response) => {
    try {
      if (tooMany(String(req.ip || req.headers['x-forwarded-for'] || ''))) { res.status(429).json({ ok: false }); return; }
      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
      const f = parseFunnel(req.body, today);
      if (!f) { res.status(400).json({ ok: false }); return; }
      let owner = false;
      const auth = String(req.headers.authorization || '');
      if (auth.startsWith('Bearer ')) {
        try {
          const d = await getAuth().verifyIdToken(auth.slice(7));
          owner = isLeftOut({ uid: d.uid, email: d.email } as any, await whoToLeaveOut());
        } catch { /* a bad or old token counts as no token */ }
      }
      const ref = getFirestore().collection('funnelInstalls').doc(installKey(f.id));
      await getFirestore().runTransaction(async (tx) => {
        const cur = (await tx.get(ref)).data() as FunnelInstall | undefined;
        if (!cur) {
          tx.set(ref, { app: f.app, first: f.first, existing: f.existing, owner, v: f.v, steps: { [f.step]: Date.now() } });
          return;
        }
        const upd: Record<string, unknown> = { v: f.v };
        if (owner && !cur.owner) upd.owner = true;
        if (!cur.steps?.[f.step]) upd[`steps.${f.step}`] = Date.now();
        tx.update(ref, upd);
      });
      res.json({ ok: true });
      activityHappened(); // an installs record? (records.ts)
    } catch (e: any) {
      console.error('[funnel]', e?.message || e);
      res.status(500).json({ ok: false });
    }
  });
}
