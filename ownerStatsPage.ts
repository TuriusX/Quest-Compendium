/**
 * The owner's stats page (owner, Nov 22 2026): questcompendium.com/admin/stats, the Discord /stats as a web page with
 * 30 days of charts. Signed in with Google and only for the admin accounts (reviewQueue.ts isAdmin), like /admin/asked.
 *
 *   GET /admin/stats                       the page
 *   GET /api/admin/stats?window=24h|7d|30d the numbers (cached a minute per window)
 *
 * The same counts as ownerStats.ts (statsText) and the same rule: the owner's accounts, test accounts and test traffic
 * are left out everywhere except "Top games" (yours included, as in /stats). Days are Central time, like the daily counts.
 */
import { type Express, type Request, type Response } from 'express';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { isAdmin } from './reviewQueue';
import { page } from './statsDashboard/page';
import {
  whoToLeaveOut, isLeftOut, realAccounts, siteSignups, activity, returningOf, topGames, feedbackIn, locates, limitsIn,
  trialsIn, answerCostDays, playerHash, dayOf, talkIn, type Who,
} from './ownerStats';
import { siteAskWindow } from './siteAskStats';
import { improverMonth } from './autoChanges';
import { visualAnswersOn, visualStatsFor, visualStatsLine } from './visualServer';
import { searchBillLine, searchMonth } from './searchGuard';
import { factsDays } from './answerFacts';
import { worthDays } from './worthOnDemand';
import { achievementHelpDays } from './achievementHelp';
import { spendStats } from './spendStats';

const HOUR = 3_600_000, DAY = 24 * HOUR;
const WINDOWS = { '24h': DAY, '7d': 7 * DAY, '30d': 30 * DAY } as const;
type Win = keyof typeof WINDOWS;
const SERIES_DAYS = 30;

/** The owner's anonymous ids and test accounts' (as statsText builds them). */
async function ownersOf(w: Who): Promise<Set<string>> {
  const owners = new Set<string>(w.ownerHashes);
  const days = await getFirestore().collection('stats').where('owners', '!=', null).get();
  for (const d of days.docs) for (const h of ((d.data() as any).owners || [])) owners.add(h);
  for (const uid of w.testUids) owners.add(playerHash(uid));
  return owners;
}

/** Day by day (Central days, the last 30): questions, players, platforms, sign-ups, locate checks, site questions. */
async function series(now: number, owners: Set<string>, signups: number[]) {
  const days = Array.from({ length: SERIES_DAYS }, (_, i) => dayOf(now - (SERIES_DAYS - 1 - i) * DAY));
  const by = new Map(days.map((d) => [d, { day: d, q: 0, players: new Set<string>(), guests: new Set<string>(), desktop: 0, deck: 0, web: 0, signups: 0, loc: 0, locFound: 0, site: 0, limitRefused: 0, talk: 0, talkSpoken: 0, talkDollars: 0, talkSearched: 0, talkDesktop: 0, talkDeck: 0, talkWeb: 0, talkPlayers: new Set<string>(), talkGuests: new Set<string>() }]));
  const from = now - SERIES_DAYS * DAY - DAY;
  const hours = (await getFirestore().collection('statsHours').where('at', '>=', from).get()).docs.map((d) => d.data() as any);
  for (const h of hours) {
    const row = by.get(dayOf(Number(h.at)));
    if (!row) continue;
    for (const [who, p] of Object.entries((h.p || {}) as Record<string, any>)) {
      if (owners.has(who)) continue;
      row.q += Number(p.q) || 0;
      (p.g ? row.guests : row.players).add(who);
      // Talk replies (counted from Dec 1 2026; before that they were in q).
      if (Number(p.t) > 0) {
        row.talk += Number(p.t) || 0; row.talkSpoken += Number(p.tv) || 0;
        row.talkDollars += Number(p.tc) || 0; row.talkSearched += Number(p.ts) || 0;
        for (const [a, n] of Object.entries((p.ta || {}) as Record<string, number>)) if (a === 'desktop' || a === 'deck' || a === 'web') row[a === 'desktop' ? 'talkDesktop' : a === 'deck' ? 'talkDeck' : 'talkWeb'] += Number(n) || 0;
        (p.g ? row.talkGuests : row.talkPlayers).add(who);
      }
      for (const [a, n] of Object.entries((p.a || {}) as Record<string, number>)) if (a === 'desktop' || a === 'deck' || a === 'web') row[a] += Number(n) || 0;
    }
    for (const [who, l] of Object.entries((h.loc || {}) as Record<string, any>)) {
      if (owners.has(who)) continue;
      row.loc += Number(l.n) || 0;
      row.locFound += Number(l.f) || 0;
    }
    for (const [who, l] of Object.entries((h.lh || {}) as Record<string, any>)) if (!owners.has(who)) row.limitRefused += Number(l?.n) || 0;
  }
  for (const t of signups) by.get(dayOf(t)) && by.get(dayOf(t))!.signups++;
  const qs = (await getFirestore().collection('siteQuestions').where('at', '>=', from).get()).docs.map((d) => d.data() as any);
  for (const q of qs) if (!q.test) { const r = by.get(dayOf(Number(q.at))); if (r) r.site++; }
  const costs = await answerCostDays(now, owners, SERIES_DAYS);
  const costBy = new Map(costs.map((c) => [c.day, c]));
  return [...by.values()].map((r) => {
    const c = costBy.get(r.day);
    return { day: r.day, q: r.q, players: r.players.size, guests: r.guests.size, desktop: r.desktop, deck: r.deck, web: r.web, signups: r.signups, loc: r.loc, locFound: r.locFound, site: r.site, limitRefused: r.limitRefused, talk: r.talk, talkSpoken: r.talkSpoken, talkDollars: r.talkDollars, talkSearched: r.talkSearched, talkDesktop: r.talkDesktop, talkDeck: r.talkDeck, talkWeb: r.talkWeb, talkPlayers: r.talkPlayers.size, talkGuests: r.talkGuests.size, costQ: c?.q || 0, dollars: c?.dollars || 0, searched: c?.searched ?? null };
  });
}

export async function statsData(win: Win, now = Date.now()) {
  const db = getFirestore();
  const ms = WINDOWS[win];
  const w = await whoToLeaveOut();
  const month = new Date(now).toISOString().slice(0, 7);
  const [owners, created, siteCreated, premium, costs] = await Promise.all([
    ownersOf(w), realAccounts(w), siteSignups(w),
    db.collection('users').where('isPremium', '==', true).get(),
    db.collection('playerCosts').doc(month).collection('players').get(),
  ]);
  const signedUp = (from: number, to: number) => created.filter((t) => t >= from && t < to).length;
  const [cur, prev, lim, fb, games, loc, site, trials, days, imp, sm, facts, worth, subs, talk, talkPrev, achHelp, spend] = await Promise.all([
    activity(now - ms, now, w, owners),
    activity(now - 2 * ms, now - ms, w, owners),
    limitsIn(now - ms, now, owners),
    feedbackIn(now - ms, now, owners).catch(() => null),
    topGames(now - ms, now, 10).catch(() => []),
    locates(now - ms, now, owners),
    siteAskWindow(now - ms, now),
    trialsIn(now - ms, now).catch(() => null),
    series(now, owners, created),
    improverMonth(now),
    searchMonth(true).catch(() => null),
    factsDays(30).catch(() => []),
    worthDays(31).catch(() => []),
    premium.empty ? Promise.resolve(0) : getAuth().getUsers(premium.docs.map((d) => ({ uid: d.id }))).then((r) => r.users.filter((u) => !isLeftOut(u, w)).length),
    talkIn(now - ms, now, owners).catch(() => null),
    talkIn(now - 2 * ms, now - ms, owners).catch(() => null),
    achievementHelpDays(31).catch(() => []),
    // Everything spent, by what it went to (spendStats.ts): the Central days of the window, as the answer cost is kept.
    spendStats(Math.round(ms / DAY), now).catch((e) => { console.warn('[admin-stats] spend:', e?.message || e); return null; }),
  ]);
  const returning = await returningOf(cur.ids, now - ms);
  // Cost is kept by Central day: today for 24 hours, else the last 7 or 30 days, today included.
  const costRows = days.slice(-Math.round(ms / DAY));
  const factRows = facts.filter((r) => r.day >= new Date(now - ms).toISOString().slice(0, 10));
  const worthRows = worth.filter((r) => r.day >= new Date(now - ms).toISOString().slice(0, 10));
  const achRows = achHelp.filter((r) => r.day >= new Date(now - ms).toISOString().slice(0, 10));
  const visual = visualAnswersOn() ? visualStatsLine(await visualStatsFor(win === '30d' ? 30 : win === '7d' ? 7 : 1), win === '24h' ? 'today' : `last ${ms / DAY} days`) : '';
  const homeUsers = async (field: string, value: string) => (await db.collection('users').where(field, '==', value).get()).docs.map((d) => d.data() as any);
  const homeSignups = (await homeUsers('signupSource', 'homepage')).length;
  const homePremium = (await homeUsers('premiumFrom', 'homepage')).filter((u) => Number(u.premiumFromAt) >= now - ms).length;
  const strip = (a: typeof cur) => ({ questions: a.questions, players: a.players, guests: a.guests, apps: a.apps, approx: a.approx });
  return {
    at: now, window: win,
    now: { ...strip(cur), returning, signups: signedUp(now - ms, now), fromSite: siteCreated.filter((t) => t >= now - ms && t < now).length },
    prev: { ...strip(prev), signups: signedUp(now - 2 * ms, now - ms) },
    limits: lim, feedback: fb, games, locate: loc, talk, talkPrev,
    site: { ...site, homePremium, homeSignups },
    cost: { q: costRows.reduce((n, r) => n + r.costQ, 0), dollars: costRows.reduce((n, r) => n + r.dollars, 0), searched: costRows.reduce((n, r) => n + (r.searched || 0), 0) },
    facts: { answers: factRows.reduce((n, r) => n + r.answers, 0), searched: factRows.reduce((n, r) => n + r.searched, 0), flagged: factRows.reduce((n, r) => n + r.flagged, 0), confirmed: factRows.reduce((n, r) => n + r.confirmed, 0), corrected: factRows.reduce((n, r) => n + r.corrected, 0), disputed: factRows.reduce((n, r) => n + r.disputed, 0) },
    achHelp: { games: achRows.reduce((n, r) => n + r.games, 0), tips: achRows.reduce((n, r) => n + r.tips, 0), videos: achRows.reduce((n, r) => n + r.videos, 0), failed: achRows.reduce((n, r) => n + r.failed, 0), dollars: achRows.reduce((n, r) => n + r.dollars, 0) },
    worth: { areas: worthRows.reduce((n, r) => n + r.areas, 0), dollars: worthRows.reduce((n, r) => n + r.dollars, 0), empty: worthRows.reduce((n, r) => n + r.empty, 0), failed: worthRows.reduce((n, r) => n + r.failed, 0) },
    visual, trials, series: days, spend,
    business: {
      premium: subs, playerCostMonth: costs.docs.filter((d) => !owners.has(playerHash(d.id))).reduce((n, d) => n + (Number((d.data() as any).dollars) || 0), 0),
      accounts: created.length, improver: imp, search: sm ? searchBillLine(sm) : '',
    },
  };
}

const cache = new Map<Win, { at: number; data: any }>();

export function registerOwnerStatsPage(app: Express, deps: { requireAuth: any; firebaseWebConfig: Record<string, string> }) {
  const requireAdmin = (req: any, res: Response, next: () => void) => (isAdmin(req.user) ? next() : res.status(403).json({ error: 'Not an admin.' }));
  app.get('/api/admin/stats', deps.requireAuth, requireAdmin, async (req: Request, res: Response) => {
    const win: Win = (['24h', '7d', '30d'] as const).find((x) => x === req.query.window) || '7d';
    const hit = cache.get(win);
    if (hit && Date.now() - hit.at < 60_000 && req.query.fresh !== '1') return res.set('Cache-Control', 'no-store').json(hit.data);
    try {
      const data = await statsData(win);
      cache.set(win, { at: Date.now(), data });
      res.set('Cache-Control', 'no-store').json(data);
    } catch (e: any) {
      console.warn('[admin-stats]', e?.message || e);
      res.status(500).json({ error: 'Could not read the stats.' });
    }
  });
  app.get('/admin/stats', (_req: Request, res: Response) => res.type('html').send(page(deps.firebaseWebConfig)));
}

export { page };
