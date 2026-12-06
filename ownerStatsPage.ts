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
import { ADMIN_THEME_HEAD, ADMIN_THEME_BUTTON } from './adminTheme';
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
    if (hit && Date.now() - hit.at < 60_000 && req.query.fresh !== '1') return res.json(hit.data);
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

export function page(firebaseConfig: Record<string, string>): string {
  const cfg = JSON.stringify(firebaseConfig).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en"><head>${ADMIN_THEME_HEAD}<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Quest Compendium stats</title>
<style>
  :root { color-scheme: dark; --bg: #07070a; --card: #111118; --line: #24242e; --text: #e4e4e7; --dim: #a1a1aa; --accent: #a87ffb; --ok: #4ade80; --bad: #f87171; --warn: #fbbf24; --bar2: #5eead4; }
  html.qc-light { --bar2: #0f766e; }
  :root { --g-apps: var(--accent); --g-live: #f472b6; --g-website: var(--bar2); --g-guides: var(--warn); --g-local: #60a5fa; --g-other: #8b8b96; }
  html.qc-light { --g-live: #be185d; --g-local: #1d4ed8; --g-other: #8a8796; }
  .spend-head { display: flex; flex-wrap: wrap; gap: 12px 32px; align-items: flex-end; justify-content: space-between; }
  .spend-total { font-size: 36px; font-weight: 700; line-height: 1.1; font-variant-numeric: tabular-nums; letter-spacing: -.01em; }
  .spend-month .v { font-size: 22px; font-weight: 700; font-variant-numeric: tabular-nums; } .spend-month { text-align: right; } @media (max-width: 520px) { .spend-month { text-align: left; } }
  .share { display: flex; height: 14px; border-radius: 7px; overflow: hidden; margin: 14px 0 4px; background: var(--line); gap: 2px; }
  .share i { display: block; height: 100%; min-width: 3px; }
  .spend-groups { margin-top: 12px; display: grid; gap: 0; }
  .spend-groups details { border-top: 1px solid var(--line); } .spend-groups details:first-child { border-top: 0; }
  .spend-groups summary { list-style: none; cursor: pointer; display: grid; grid-template-columns: 1fr auto; gap: 2px 12px; padding: 9px 0; align-items: center; }
  .spend-groups summary::-webkit-details-marker { display: none; }
  .spend-groups summary .nm { display: flex; align-items: center; gap: 8px; font-weight: 600; min-width: 0; }
  .spend-groups summary .nm::before { content: '▸'; color: var(--dim); font-size: 11px; width: 10px; transition: transform .15s; } .spend-groups details[open] summary .nm::before { transform: rotate(90deg); }
  .spend-groups summary .amt { font-variant-numeric: tabular-nums; font-weight: 600; white-space: nowrap; } .spend-groups summary .amt span { color: var(--dim); font-weight: 400; margin-left: 6px; }
  .spend-groups summary .bar { grid-column: 1 / -1; margin: 0 0 0 18px; height: 4px; opacity: .85; }
  .spend-lines { margin: 0 0 10px 18px; width: calc(100% - 18px); } .spend-lines td { font-size: 13px; } .spend-lines .det { font-size: 12px; color: var(--dim); padding-left: 12px; }
  * { box-sizing: border-box; } body { margin: 0; font: 14px/1.5 Inter, system-ui, sans-serif; background: var(--bg); color: var(--text); }
  header { position: sticky; top: 0; z-index: 2; background: rgba(7,7,10,.92); border-bottom: 1px solid var(--line); padding: 12px 16px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  h1 { font-size: 16px; margin: 0; flex: 1; min-width: 140px; } main { max-width: 1100px; margin: 0 auto; padding: 16px; display: grid; gap: 14px; }
  h2 { font-size: 12px; text-transform: uppercase; letter-spacing: .06em; color: var(--dim); margin: 0 0 10px; font-weight: 600; }
  button { font: inherit; color: var(--text); background: #1b1b24; border: 1px solid var(--line); border-radius: 8px; padding: 6px 10px; cursor: pointer; }
  button:hover { border-color: var(--accent); } .tab.on { border-color: var(--accent); background: #2a2140; color: #fff; }
  button.primary { background: var(--accent); color: #16101f; border-color: var(--accent); font-weight: 600; }
  .card { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 14px 16px; min-width: 0; }
  .kpis { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; } @media (min-width: 560px) { .kpis { grid-template-columns: repeat(3, 1fr); } } @media (min-width: 1000px) { .kpis { grid-template-columns: repeat(4, 1fr); } }
  .kpi .v { font-size: 26px; font-weight: 700; font-variant-numeric: tabular-nums; line-height: 1.2; }
  .kpi .l { font-size: 12px; color: var(--dim); } .kpi .s { font-size: 12px; color: var(--dim); margin-top: 2px; font-variant-numeric: tabular-nums; }
  .up { color: var(--ok); } .down { color: var(--bad); }
  .grid2 { display: grid; grid-template-columns: 1fr; gap: 14px; } @media (min-width: 760px) { .grid2 { grid-template-columns: 1fr 1fr; } }
  .chart.small text { font-size: 11px; }
  .chart { width: 100%; height: auto; display: block; } .chart text { fill: var(--dim); font-size: 10px; font-variant-numeric: tabular-nums; }
  .legend { display: flex; gap: 14px; font-size: 12px; color: var(--dim); margin-top: 6px; flex-wrap: wrap; } .sw { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 5px; vertical-align: -1px; }
  table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; } td { padding: 5px 0; border-bottom: 1px solid var(--line); vertical-align: top; } td:last-child { text-align: right; padding-left: 12px; white-space: nowrap; }
  tr:last-child td { border-bottom: 0; } .dim { color: var(--dim); } .note { font-size: 12px; color: var(--dim); }
  .bar { height: 6px; border-radius: 3px; background: var(--accent); opacity: .7; margin-top: 3px; }
  #tip { position: fixed; pointer-events: none; background: var(--card); border: 1px solid var(--line); border-radius: 8px; padding: 6px 9px; font-size: 12px; display: none; z-index: 5; box-shadow: 0 4px 16px rgba(0,0,0,.3); }
</style></head><body>
<header><h1>Quest Compendium stats</h1><button class="tab" data-w="24h">24 hours</button><button class="tab on" data-w="7d">7 days</button><button class="tab" data-w="30d">30 days</button><button id="refresh" title="Read the numbers again">Refresh</button>${ADMIN_THEME_BUTTON}</header>
<main><div id="gate" class="dim"></div><div id="out"></div></main><div id="tip"></div>
<script type="module">
  let fb;
  try { fb = { ...(await import("https://www.gstatic.com/firebasejs/10.13.0/firebase-app.js")), ...(await import("https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js")) }; }
  catch (e) { document.getElementById('gate').textContent = 'Sign-in could not load: allow www.gstatic.com for this page.'; throw e; }
  const { initializeApp, getAuth, signInWithPopup, GoogleAuthProvider, onAuthStateChanged } = fb;
  const auth = getAuth(initializeApp(${cfg}));
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  let win = '7d';
  try { win = localStorage.getItem('qc-stats-window') || '7d'; } catch {}
  const money = (n, d = 2) => '$' + Number(n || 0).toFixed(d);
  const LABEL = { '24h': 'last 24 hours', '7d': 'last 7 days', '30d': 'last 30 days' };
  const PREV = { '24h': 'the 24 hours before', '7d': 'the 7 days before', '30d': 'the 30 days before' };
  function delta(now, before) {
    if (!before) return now ? '<span class="up">new</span>' : '';
    const p = Math.round(((now - before) / before) * 100);
    return '<span class="' + (p >= 0 ? 'up' : 'down') + '">' + (p >= 0 ? '+' : '') + p + '%</span> vs ' + before;
  }
  const kpi = (l, v, s) => '<div class="card kpi"><div class="l">' + l + '</div><div class="v">' + v + '</div>' + (s ? '<div class="s">' + s + '</div>' : '') + '</div>';
  const rows = (list) => '<table>' + list.map(([a, b]) => '<tr><td>' + a + '</td><td>' + b + '</td></tr>').join('') + '</table>';

  // A bar chart of the daily series (one or two stacked values a day), drawn to one scale.
  function bars(days, keys, colors, opts = {}) {
    const W = opts.w || 640, H = opts.h || 170, L = opts.money ? 40 : 28, B = 22, T = 8, R = 6;
    const tot = days.map((d) => keys.reduce((n, k) => n + (Number(d[k]) || 0), 0));
    let max = Math.max(opts.money ? 0.01 : 1, ...tot);
    const nice = (x) => { const e = Math.pow(10, Math.floor(Math.log10(x))); const f = x / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e; };
    const step = opts.money ? nice(max / 4) : Math.max(1, nice(max / 4));
    max = Math.ceil(max / step - 1e-9) * step;
    const y = (v) => T + (H - T - B) * (1 - v / max), bw = (W - L - R) / days.length;
    let s = '<svg class="chart' + (opts.small ? ' small' : '') + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opts.label || '') + '">';
    for (let i = 0, v = 0; v <= max + 1e-9; i++, v = i * step) s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="var(--line)"/><text x="' + (L - 5) + '" y="' + (y(v) + 3) + '" text-anchor="end">' + (opts.money ? '$' + v.toFixed(v < 0.1 ? 3 : 2) : v) + '</text>';
    days.forEach((d, i) => {
      let base = 0;
      keys.forEach((k, j) => {
        const v = Number(d[k]) || 0; if (!v) return;
        // A few days only (Talk, from Dec 1): bars kept slim and centred in their day.
        const rw = Math.max(1, Math.min(bw - 3, opts.small ? 26 : 34));
        s += '<rect x="' + (L + i * bw + (bw - rw) / 2) + '" y="' + y(base + v) + '" width="' + rw + '" height="' + (y(base) - y(base + v)) + '" rx="2" fill="' + colors[j] + '"/>';
        base += v;
      });
      s += '<rect x="' + (L + i * bw) + '" y="' + T + '" width="' + bw + '" height="' + (H - T - B) + '" fill="transparent" data-tip="' + esc(opts.tip(d)) + '"/>';
      const every = days.length <= 10 ? 1 : opts.small ? 7 : 5;
      if (i % every === (days.length - 1) % every) s += '<text x="' + (L + i * bw + bw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + d.day.slice(5).replace('-', '/') + '</text>';
    });
    return s + '</svg>';
  }
  document.addEventListener('mousemove', (e) => {
    const t = e.target.closest && e.target.closest('[data-tip]'), tip = $('tip');
    if (!t) { tip.style.display = 'none'; return; }
    tip.innerHTML = t.dataset.tip; tip.style.display = 'block';
    tip.style.left = Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8) + 'px'; tip.style.top = (e.clientY + 14) + 'px';
  });

  // Talk (owner, Dec 1 2026: "include talk statistics"; Dec 5 2026: "cost per question but not cost per talk reply.
  // Also there isn't any graphs for talk data"): counted from Dec 1 2026, apart from questions, so the charts start there.
  const TALK_FROM = '2026-12-01';
  function talkCard(d) {
    const t = d.talk, users = t.players + t.guests, all = d.now.players + d.now.guests;
    const pct = (a, b) => (b ? Math.round(100 * a / b) + '%' : '–');
    const apps = [['Desktop', t.apps.desktop || 0], ['Deck', t.apps.deck || 0], ['Web', t.apps.web || 0]];
    const days = d.series.filter((x) => x.day >= TALK_FROM).map((x) => ({ ...x, talkTyped: x.talk - x.talkSpoken, talkPer: x.talk ? x.talkDollars / x.talk : 0 }));
    const small = { w: 380, h: 170, small: true };
    const chart = (title, keys, colors, opts, legend) => '<div class="card"><h2>' + title + '</h2>' + bars(days, keys, colors, { ...small, label: title, ...opts }) +
      (legend ? '<div class="legend">' + legend.map(([c, l]) => '<span><i class="sw" style="background:' + c + '"></i>' + l + '</span>').join('') + '</div>' : '') + '</div>';
    const per = (x) => (x.talk ? x.talkDollars / x.talk : 0);
    const since = days.length >= 30 ? 'last 30 days' : 'since Dec 1';
    return (days.length ? '<div class="card"><h2>Talk replies a day · ' + since + '</h2>' + bars(days, ['talkDesktop', 'talkDeck', 'talkWeb'], ['var(--accent)', 'var(--bar2)', 'var(--warn)'], { label: 'Talk replies a day', ...(innerWidth < 600 ? { w: 380, small: true } : {}), tip: (x) => '<b>' + x.day + '</b><br>' + x.talk + ' replies (' + x.talkSpoken + ' spoken) · ' + (x.talkPlayers + x.talkGuests) + ' player(s)<br>desktop ' + x.talkDesktop + ' · Deck ' + x.talkDeck + ' · web ' + x.talkWeb }) +
        '<div class="legend"><span><i class="sw" style="background:var(--accent)"></i>Desktop</span><span><i class="sw" style="background:var(--bar2)"></i>Deck</span><span><i class="sw" style="background:var(--warn)"></i>Web</span></div></div>' : '') +
      '<div class="grid2">' +
      '<div class="card"><h2>Talk · ' + LABEL[d.window] + '</h2>' + rows([
        ['Replies', t.replies + ' · ' + pct(t.spoken, t.replies) + ' spoken, ' + pct(t.replies - t.spoken, t.replies) + ' typed'],
        ['Players using Talk', users + ' (' + t.players + ' signed in, ' + t.guests + ' guest' + (t.guests === 1 ? '' : 's') + ') · ' + pct(users, all) + ' of active players'],
        ['Replies a player', users ? (t.replies / users).toFixed(1) : '–'],
        ['Also asked in Ask', t.askedToo + ' of ' + users + ' (' + pct(t.askedToo, users) + ')'],
        ['Cost', money(t.dollars) + (t.replies ? ' · ' + money(t.dollars / t.replies, 4) + ' a reply' : '') + ' · ' + pct(t.searched, t.replies) + ' searched'],
        ['By platform', apps.map(([a, v]) => a + ' ' + v).join(' · ')],
        ['Ran out of Talk replies', t.limited.players + ' player' + (t.limited.players === 1 ? '' : 's') + ' · ' + t.limited.refused + ' refused'],
      ]) +
      '<p class="note">Counted from Dec 1 2026. Before that, Talk replies were counted as questions. A reply’s cost is its answer; the voice reading it is under All spending (Read aloud and voices).</p></div>' +
      (days.length
        ? chart('Talk cost per reply', ['talkPer'], ['var(--warn)'], { money: true, tip: (x) => '<b>' + x.day + '</b><br>' + (x.talk ? money(per(x), 4) + ' a reply<br>' + x.talk + ' replies, ' + money(x.talkDollars) + ', ' + Math.round(100 * x.talkSearched / x.talk) + '% searched' : 'no replies') }) +
          chart('Talk players a day', ['talkPlayers', 'talkGuests'], ['var(--accent)', 'var(--bar2)'], { tip: (x) => '<b>' + x.day + '</b><br>' + x.talkPlayers + ' signed in · ' + x.talkGuests + ' guests' }, [['var(--accent)', 'Signed in'], ['var(--bar2)', 'Guests']]) +
          chart('Spoken or typed', ['talkSpoken', 'talkTyped'], ['var(--accent)', 'var(--bar2)'], { tip: (x) => '<b>' + x.day + '</b><br>' + x.talkSpoken + ' spoken · ' + x.talkTyped + ' typed' }, [['var(--accent)', 'Spoken'], ['var(--bar2)', 'Typed']])
        : '<div class="card"><p class="dim">No days yet.</p></div>') +
    '</div>';
  }

  // Spending (owner, Dec 4 2026: "overall costs of everything and then breaking it down from there").
  const GCOL = { apps: 'var(--g-apps)', live: 'var(--g-live)', website: 'var(--g-website)', guides: 'var(--g-guides)', local: 'var(--g-local)', other: 'var(--g-other)' };
  const GNAME = { apps: 'Players in the apps', live: 'Live mode', website: 'Website', guides: 'Guides', local: 'Scripts on a computer', other: 'Other' };
  function spendCard(d) {
    const sp = d.spend, tot = sp.total || 0;
    const usd = (v) => v >= 100 ? '$' + Math.round(v).toLocaleString('en-US') : money(v, v > 0 && v < 0.1 ? 3 : 2);
    const pct = (v) => tot ? (v / tot * 100 < 1 && v > 0 ? '<1' : Math.round(v / tot * 100)) + '%' : '';
    const ch = sp.prev ? Math.round((tot - sp.prev) / sp.prev * 100) : null;
    const monthName = new Date(d.at).toLocaleString('en-US', { month: 'long', timeZone: 'America/Chicago' });
    const cap = (t) => String(t).charAt(0).toUpperCase() + String(t).slice(1);
    const per = (v, n, s) => (n ? n.toLocaleString('en-US') + ' call' + (n === 1 ? '' : 's') : '') + (s ? (n ? ' · ' : '') + s.toLocaleString('en-US') + ' search' + (s === 1 ? '' : 'es') : '');
    const groups = sp.groups.map((g) => '<details><summary><span class="nm"><i class="sw" style="background:' + GCOL[g.id] + ';margin:0"></i>' + esc(g.label) + '</span><span class="amt">' + usd(g.d) + '<span>' + pct(g.d) + '</span></span>' +
      '<div class="bar" style="width:calc(' + (tot ? 100 * g.d / tot : 0) + '% - 18px);background:' + GCOL[g.id] + '"></div></summary>' +
      '<table class="spend-lines">' + g.lines.map((l) => '<tr><td>' + esc(cap(l.label)) + (l.n || l.s ? '<div class="note">' + per(l.d, l.n, l.s) + (l.n && l.d && !l.detail.length ? ' · ' + money(l.d / l.n, 4) + ' a call' : '') + '</div>' : '') + '</td><td>' + usd(l.d) + '</td></tr>' +
        (l.detail.length > 1 ? l.detail.map((x) => '<tr><td class="det">' + esc(cap(x.label)) + '</td><td class="det">' + usd(x.d) + '</td></tr>').join('') : '')).join('') + '</table></details>').join('');
    const share = sp.groups.map((g) => '<i style="width:' + (100 * g.d / (tot || 1)) + '%;background:' + GCOL[g.id] + '" data-tip="' + esc('<b>' + g.label + '</b><br>' + usd(g.d) + ' · ' + pct(g.d)) + '"></i>').join('');
    const ids = Object.keys(GCOL);
    const seen = ids.filter((id) => sp.series.some((x) => x[id] > 0));
    const chart = bars(sp.series, seen, seen.map((id) => GCOL[id]), { label: 'Spending a day', money: true, ...(innerWidth < 600 ? { w: 380, small: true } : {}), tip: (x) => '<b>' + x.day + '</b> · ' + usd(x.total) + '<br>' + seen.filter((id) => x[id] > 0).map((id) => GNAME[id] + ' ' + usd(x[id])).join('<br>') });
    const before = sp.beforeStart ? '<p class="note">Before ' + sp.startedDay + ' the days are rebuilt from the server’s logs and the pipeline’s nightly totals; scripts run on a computer were only counted by month (' + sp.localMonths.map((m) => new Date(m.month + '-15').toLocaleString('en-US', { month: 'long' }) + ' ' + usd(m.dollars)).join(', ') + ') and aren’t in these days.</p>' : '';
    return '<div class="card"><div class="spend-head"><div><h2>All spending · ' + LABEL[d.window] + '</h2><div class="spend-total">' + usd(tot) + '</div>' +
        '<div class="s dim">' + (ch === null ? '' : '<span class="' + (ch > 0 ? 'down' : 'up') + '">' + (ch > 0 ? '+' : '') + ch + '%</span> vs ' + usd(sp.prev) + ' ' + PREV[d.window]) + '</div></div>' +
        '<div class="spend-month"><div class="l dim">' + monthName + ' so far</div><div class="v">' + usd(sp.month.total) + '</div><div class="s dim">on pace for ' + usd(sp.month.projected) + ' by the ' + sp.month.daysInMonth + (sp.month.daysInMonth === 31 ? 'st' : 'th') + '</div></div></div>' +
        '<div class="share">' + share + '</div>' +
        '<div class="spend-groups">' + (groups || '<p class="dim">Nothing spent.</p>') + '</div>' +
        '<p class="note">Tap a line to see what’s in it. AI and Google Search only: hosting, the database and Store and Stripe fees aren’t included. Your own and test use are included (it’s what the bill sees).' + (sp.month.localBefore > 0.005 ? ' ' + monthName + ' so far includes ' + usd(sp.month.localBefore) + ' of scripts on a computer from before daily counting began.' : '') + '</p></div>' +
      '<div class="grid2">' +
        '<div class="card"><h2>Spending a day · last 30 days</h2>' + chart + '<div class="legend">' + seen.map((id) => '<span><i class="sw" style="background:' + GCOL[id] + '"></i>' + GNAME[id] + '</span>').join('') + '</div>' + before + '</div>' +
        '<div class="card"><h2>By model · ' + LABEL[d.window] + '</h2>' + (sp.models.length ? rows(sp.models.map((m) => [esc(m.model.replace(/_/g, '.')) + '<div class="bar" style="width:' + (100 * m.d / (sp.models[0].d || 1)) + '%"></div>', usd(m.d) + ' <span class="dim">· ' + m.n.toLocaleString('en-US') + '</span>'])) : '<p class="dim">No model counts yet.</p>') +
          '<p class="note">Calls counted by model ' + (sp.modelsFrom ? 'from ' + sp.modelsFrom : '') + ' (the guide pipeline’s from ' + (sp.startedDay || 'today') + ' on). Live mode’s voice isn’t a model call here.</p>' +
          '<h2 style="margin-top:16px">Google Search</h2>' + rows([['Searches', sp.searches.toLocaleString('en-US')], ['Their cost (part of the totals above)', usd(sp.searchDollars) + (tot ? ' · ' + pct(sp.searchDollars) : '')]]) + '</div>' +
      '</div>';
  }

  function render(d) {
    const n = d.now, p = d.prev, all = n.players + n.guests, pAll = p.players + p.guests;
    const perQ = d.cost.q ? money(d.cost.dollars / d.cost.q, 3) : '–';
    const limTotal = d.limits.free.players + d.limits.guest.players + d.limits.premium.players;
    const k = [
      kpi('Questions', n.questions, delta(n.questions, p.questions) + (all ? ' · ' + (n.questions / all).toFixed(1) + ' a player' : '')),
      ...(d.talk ? [kpi('Talk replies', d.talk.replies, delta(d.talk.replies, d.talkPrev ? d.talkPrev.replies : 0) + ' · ' + (d.talk.players + d.talk.guests) + ' player' + (d.talk.players + d.talk.guests === 1 ? '' : 's'))] : []),
      kpi('Players', all, n.players + ' signed in, ' + n.guests + ' guest' + (n.guests === 1 ? '' : 's') + ' · ' + delta(all, pAll)),
      kpi('New vs returning', (all - n.returning) + ' / ' + n.returning, 'new / returning players'),
      kpi('Sign-ups', n.signups, delta(n.signups, p.signups) + (n.fromSite ? ' · ' + n.fromSite + ' from the site' : '')),
      kpi('Cost per question', perQ, (d.window === '24h' ? 'today: ' : '') + d.cost.q + ' questions, ' + money(d.cost.dollars) + (d.cost.q ? ' · ' + Math.round(100 * d.cost.searched / d.cost.q) + '% searched' : '')),
      ...(d.talk ? [kpi('Cost per Talk reply', d.talk.replies ? money(d.talk.dollars / d.talk.replies, 3) : '–', d.talk.replies + ' replies, ' + money(d.talk.dollars) + (d.talk.replies ? ' · ' + Math.round(100 * d.talk.searched / d.talk.replies) + '% searched' : ''))] : []),
      kpi('Hit the daily limit', limTotal, 'free ' + d.limits.free.players + ' · guests ' + d.limits.guest.players + ' · Premium ' + d.limits.premium.players),
    ].join('');
    const s = d.series;
    const plat = [['Desktop', n.apps.desktop || 0], ['Deck', n.apps.deck || 0], ['Web', n.apps.web || 0]];
    const pmax = Math.max(1, ...plat.map((x) => x[1]));
    const gmax = Math.max(1, ...d.games.map((g) => g.q));
    const f = d.feedback;
    $('out').innerHTML =
      '<div class="kpis">' + k + '</div>' +
      (d.spend ? spendCard(d) : '') +
      '<div class="card"><h2>Questions a day · last 30 days</h2>' + bars(s, ['desktop', 'deck', 'web'], ['var(--accent)', 'var(--bar2)', 'var(--warn)'], { label: 'Questions a day', ...(innerWidth < 600 ? { w: 380, small: true } : {}), tip: (x) => '<b>' + x.day + '</b><br>' + x.q + ' questions · ' + (x.players + x.guests) + ' players<br>desktop ' + x.desktop + ' · Deck ' + x.deck + ' · web ' + x.web }) +
        '<div class="legend"><span><i class="sw" style="background:var(--accent)"></i>Desktop</span><span><i class="sw" style="background:var(--bar2)"></i>Deck</span><span><i class="sw" style="background:var(--warn)"></i>Web</span></div></div>' +
      '<div class="grid2">' +
        '<div class="card"><h2>Players a day</h2>' + bars(s, ['players', 'guests'], ['var(--accent)', 'var(--bar2)'], { w: 380, h: 170, small: true, label: 'Players a day', tip: (x) => '<b>' + x.day + '</b><br>' + x.players + ' signed in · ' + x.guests + ' guests' }) + '<div class="legend"><span><i class="sw" style="background:var(--accent)"></i>Signed in</span><span><i class="sw" style="background:var(--bar2)"></i>Guests</span></div></div>' +
        '<div class="card"><h2>Sign-ups a day</h2>' + bars(s, ['signups'], ['var(--ok)'], { w: 380, h: 170, small: true, label: 'Sign-ups a day', tip: (x) => '<b>' + x.day + '</b><br>' + x.signups + ' sign-up(s)' }) + '</div>' +
        '<div class="card"><h2>Answer cost per question</h2>' + bars(s.map((x) => ({ ...x, per: x.costQ ? x.dollars / x.costQ : 0 })), ['per'], ['var(--warn)'], { w: 380, h: 170, small: true, money: true, label: 'Cost per question', tip: (x) => '<b>' + x.day + '</b><br>' + (x.costQ ? money(x.dollars / x.costQ, 3) + ' a question<br>' + x.costQ + ' questions, ' + money(x.dollars) + (x.searched !== null ? ', ' + Math.round(100 * x.searched / x.costQ) + '% searched' : '') : 'no questions') }) + '</div>' +
        '<div class="card"><h2>Website ask box a day</h2>' + bars(s, ['site'], ['var(--bar2)'], { w: 380, h: 170, small: true, label: 'Website questions a day', tip: (x) => '<b>' + x.day + '</b><br>' + x.site + ' question(s)' }) + '</div>' +
      '</div>' +
      (d.talk ? talkCard(d) : '') +
      '<div class="grid2">' +
        '<div class="card"><h2>Top games · ' + LABEL[d.window] + ' (yours included)</h2>' + (d.games.length ? rows(d.games.map((g) => [esc(g.name) + '<div class="bar" style="width:' + (100 * g.q / gmax) + '%"></div>', g.q])) : '<p class="dim">No questions.</p>') + '</div>' +
        '<div class="card"><h2>Questions by platform</h2>' + rows(plat.map(([a, v]) => [a + '<div class="bar" style="width:' + (100 * v / pmax) + '%"></div>', v])) +
          '<h2 style="margin-top:16px">Answer feedback</h2>' + (f ? rows([['👍 Helpful', f.up], ['👎 Not helpful', f.down], ['Reports', f.reports + (f.open ? ' (' + f.open + ' open)' : '')]]) : '<p class="dim">Could not read.</p>') + '</div>' +
      '</div>' +
      '<div class="grid2">' +
        '<div class="card"><h2>Features · ' + LABEL[d.window] + '</h2>' + rows([
          ['Locate me checks', d.locate.n + ' (' + d.locate.auto + ' automatic, ' + d.locate.found + ' found the place) · ' + money(d.locate.dollars)],
          ['Website ask box', d.site.questions + ' (' + d.site.uncovered + ' the guide couldn’t answer) · ' + money(d.site.dollars)],
          ['Homepage app', d.site.home + ' tries (' + d.site.homeShots + ' with a screenshot) · ' + d.site.homePremium + ' Premium start(s)'],
          ['Checked facts in answers', d.facts.answers + ' answers, ' + d.facts.searched + ' searched anyway' + (d.facts.flagged ? ' · 👎 re-checks ' + d.facts.flagged : '')],
          ['Worth getting here', d.worth.areas + ' area(s), ' + d.worth.failed + ' failed · ' + money(d.worth.dollars)],
          ['Achievement help', d.achHelp.games + ' new game(s), ' + d.achHelp.tips + ' tip(s), ' + d.achHelp.videos + ' video(s), ' + d.achHelp.failed + ' failed · ' + money(d.achHelp.dollars)],
          ['Daily limit refusals', 'free ' + d.limits.free.refused + ' · guests ' + d.limits.guest.refused + ' · Premium ' + d.limits.premium.refused],
        ]) + (d.visual ? '<p class="note">' + esc(d.visual.replace(/\\*\\*/g, '')) + '</p>' : '') + '</div>' +
        '<div class="card"><h2>Business</h2>' + rows([
          ['Premium subscribers', d.business.premium],
          ['Accounts', d.business.accounts],
          ['Ask and Talk answers this month (players only, not you or tests)', money(d.business.playerCostMonth)],
          ['Guide improvements this month', money(d.business.improver.dollars) + ' of ' + money(d.business.improver.cap, 0) + (d.business.improver.capAt ? ' (cap reached)' : '')],
          ...(d.trials ? [['Free trials · ' + LABEL[d.window], d.trials.started + ' started · ' + d.trials.converted + ' converted · ' + d.trials.cancelled + ' cancelled' + (d.trials.live ? ' · ' + d.trials.live + ' in trial' : '')]] : []),
          ['Homepage app sign-ups (all time)', d.site.homeSignups],
        ]) + (d.business.search ? '<p class="note">Search: ' + esc(d.business.search) + '</p>' : '') + '</div>' +
      '</div>' +
      '<p class="note">Without your accounts, test accounts and test traffic (except Top games). Comparisons are against ' + PREV[d.window] + '. Days are Central time. Read ' + new Date(d.at).toLocaleString() + (d.now.approx ? ' · part of this window is from the daily counts, before hourly counting began.' : '') + '</p>';
  }

  async function load(fresh) {
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('on', x.dataset.w === win));
    if (!$('out').innerHTML) $('out').innerHTML = '<p class="dim">Loading…</p>';
    try {
      const r = await fetch('/api/admin/stats?window=' + win + (fresh ? '&fresh=1' : ''), { headers: { Authorization: 'Bearer ' + await auth.currentUser.getIdToken() } });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || r.status);
      render(j);
    } catch (e) { $('out').innerHTML = '<p class="dim">' + esc(e.message) + '</p>'; }
  }
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => { win = t.dataset.w; try { localStorage.setItem('qc-stats-window', win); } catch {} if (auth.currentUser) load(); }));
  $('refresh').addEventListener('click', () => auth.currentUser && load(true));
  onAuthStateChanged(auth, (u) => {
    if (u) { $('gate').textContent = ''; load(); }
    else { $('out').innerHTML = ''; $('gate').innerHTML = '<button class="primary" id="in">Sign in with Google</button>'; $('in').onclick = () => signInWithPopup(auth, new GoogleAuthProvider()); }
  });
</script></body></html>`;
}
