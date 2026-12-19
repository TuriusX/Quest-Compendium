/**
 * The site audit's content work (roadmap item 22) for November 2026, in the owner's order. Since Oct 26 2026 (owner) it
 * has no allowance of its own: it is paid from the pipeline's November cap ($60; the nightly run gives it the day's rolling
 * cap after upkeep, less what's kept for translations, budgetRules.ts, and charges what it spent like any step). Rebuilds keep the old page's entries unless sources contradict them (rebuildGuard.ts). The order:
 *
 *   1. reverify    the queue's pages (highest Search Console impressions first) rebuilt with the evidence method; a page
 *                  goes live only when it passes the review and the rebuild guard agrees
 *   2. epilogue    the RDR2 story missions the plan names but were never built (Epilogue Part 2)
 *   3. places      place pages for held RDR2 places people still search for, at their old addresses
 *   4. missions    RDR2 story missions get their own steps, gold medal and rewards (a failed rebuild keeps the page)
 *   5. glossary    official localised page names for translated guides (sourced only)
 *   6. conflicts   the consistency report's contradictions settled against stored evidence (corrected by autoImprove.ts)
 *
 * Since Oct 31 2026 (owner) area walkthroughs come first, so the quest log can match what the player is doing on every
 * game: RDR2's chapter steps get their place names (stepPlaces.ts), then every page without a walkthrough is rebuilt
 * with one by the same evidence method as re-verification (checked against sources; the rebuild guard keeps its
 * entries), the guides with the most questions and search traffic first (system/demand), a few guides a night: three
 * pages each of three guides, in turn among the twelve most in demand (walkthroughQueue). The queue's other work follows.
 * Fewer than 7 of a guide's 10 walkthrough pages going live pauses that guide (system/auditWork.walkPaused, owner, Nov 1
 * 2026): the queue moves on to the next guide, and Monday's summary lists it.
 *
 *   npx tsx scripts/guides/novemberWork.ts --setup        write the queue and the allowance (no AI)
 *   npx tsx scripts/guides/novemberWork.ts --queue-walkthroughs [--dry]   put the area walkthroughs first (no AI)
 *   npx tsx scripts/guides/novemberWork.ts --run [--max 5] do up to $max of the next work (only in November 2026)
 *   npx tsx scripts/guides/novemberWork.ts --status       what's done, spent and left
 * Each step is charged to system/auditWork.spent (and shows in the pipeline's cost lines like any run).
 */
import { byTraffic, recoveryActive } from '../pipeline/recovery';
import { worstCost, startNeed, guideWalkCheck } from '../pipeline/budgetRules';
import fs from 'fs';
import { FieldValue } from 'firebase-admin/firestore';
import { db, arg, usageScope } from './common';
import { acquireGuideLock, isRefusal, releaseGuideLocks } from './guideLock';

export const AUDIT_MONTH = '2026-11';
const ref = () => db().collection('system').doc('auditWork');
const month = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }).slice(0, 7);
const day = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });

export type Work = { kind: 'reverify' | 'walkthrough' | 'stepPlaces' | 'epilogue' | 'place' | 'mission' | 'glossary' | 'conflicts'; key: string; ref: string; impressions?: number; since?: number; front?: boolean };
/** Walkthrough pages: this many guides a night, this many pages each, taking turns among this many most in demand. */
const WALK_GUIDES = 3, WALK_PAGES = 3, WALK_POOL = 12;
/**
 * Upkeep (owner, Oct 31 2026): about 20% of the pipeline's November budget ($60) is kept for contradictions, fixes and
 * re-verification, so existing pages don't go stale: each night it goes first, within what the nightly run gives it
 * (budgetRules.ts upkeepRoom) and never past its month's reserve. Its list: system/auditWork.upkeep.
 */
const UPKEEP_MONTH = Number(process.env.AUDIT_UPKEEP_MONTH || 12);
/** A page verified longer ago than this is stale: re-verified as upkeep, the most visited first. */
const STALE_DAYS = 45;
const hasWalkthrough = (a: any) => (a?.walkthrough || []).some((s: any) => s?.title);

/**
 * The area walkthroughs to build (owner, Oct 31 2026): RDR2's chapters' place names first, then live pages without a
 * walkthrough, the guides with the most demand first (system/demand: search impressions and players' questions), each
 * guide's most-searched pages first (system/searchConsole), then its own order. Three guides a night, three pages each,
 * in turn among the twelve most in demand; a guide that runs out makes room for the next one.
 */
export async function walkthroughQueue(): Promise<Work[]> {
  const { demandScore } = await import('../pipeline/demandReport');
  const dem: any = (await db().collection('system').doc('demand').get()).data() || {};
  const sc: any = (await db().collection('system').doc('searchConsole').get()).data() || {};
  const impr = new Map<string, number>();
  for (const p of sc.topPages || []) impr.set(`${p.key}/${p.slug}`, (impr.get(`${p.key}/${p.slug}`) || 0) + Number(p.impressions || 0));
  const out: Work[] = [];
  const rdrInfo: any = (await db().collection('guides').doc('red-dead-redemption-2').get()).data() || {};
  const rdrAt = (s: string) => { const i = (rdrInfo.areas || []).findIndex((o: any) => o.slug === s); return i < 0 ? 999 : i; };
  const chapters = (await db().collection('guides').doc('red-dead-redemption-2').collection('areas').get()).docs
    .filter((d) => { const a: any = d.data(); return a.status === 'published' && hasWalkthrough(a) && /^(chapter|epilogue)/i.test(String(a.name || '')); })
    .sort((a, b) => rdrAt(a.id) - rdrAt(b.id));
  for (const d of chapters) out.push({ kind: 'stepPlaces', key: 'red-dead-redemption-2', ref: d.id });
  // Each guide's pages without a walkthrough, most searched first.
  const lists: { key: string; score: number; pages: Work[] }[] = [];
  for (const g of (await db().collection('guides').get()).docs) {
    if (g.id.includes('--')) continue;
    const order: any[] = (g.data() as any).areas || [];
    const pos = (s: string) => { const i = order.findIndex((o) => o.slug === s); return i < 0 ? 9999 : i; };
    const pages = (await g.ref.collection('areas').get()).docs
      .map((d) => ({ slug: d.id, a: d.data() as any }))
      .filter((x) => x.a.status === 'published' && !hasWalkthrough(x.a))
      .sort((x, y) => (impr.get(`${g.id}/${y.slug}`) || 0) - (impr.get(`${g.id}/${x.slug}`) || 0) || pos(x.slug) - pos(y.slug))
      .map((x): Work => ({ kind: 'walkthrough', key: g.id, ref: x.slug, ...(impr.get(`${g.id}/${x.slug}`) ? { impressions: impr.get(`${g.id}/${x.slug}`) } : {}) }));
    if (pages.length) lists.push({ key: g.id, score: demandScore(dem.guides?.[g.id]), pages });
  }
  lists.sort((a, b) => b.score - a.score);
  const waiting = lists.slice(WALK_POOL);
  const pool = lists.slice(0, WALK_POOL);
  let turn = 0;
  while (pool.length) {
    // A night: the next three guides in turn, three pages each.
    const night = pool.slice(turn, turn + WALK_GUIDES);
    if (night.length < WALK_GUIDES) night.push(...pool.slice(0, Math.min(WALK_GUIDES - night.length, turn)));
    for (const g of night) out.push(...g.pages.splice(0, WALK_PAGES));
    turn += WALK_GUIDES;
    // Guides with nothing left make room for the next in demand (in their place in the turn).
    for (let i = 0; i < pool.length; i++) if (!pool[i].pages.length) {
      const nextG = waiting.shift();
      if (nextG) pool[i] = nextG;
      else { pool.splice(i, 1); if (i < turn) turn--; i--; }
    }
    if (pool.length) turn %= pool.length;
  }
  return out;
}

/** The queue, in the owner's order (re-verification first, highest impressions first). */
export async function buildQueue(gscPages: [string, number, number, number][]): Promise<Work[]> {
  const q: Work[] = [];
  // 1. Re-verification: English guide pages with impressions that aren't checked yet, most impressions first (top 300).
  const rows = gscPages
    .map(([u, , impr]) => ({ m: u.match(/^https:\/\/questcompendium\.com\/guides\/([a-z0-9-]+)\/([a-z0-9-]+)\/$/), impr }))
    .filter((r) => r.m && r.m[2] !== 'achievements')
    .sort((a, b) => b.impr - a.impr);
  for (const r of rows) {
    if (q.length >= 300) break;
    const [key, slug] = [r.m![1], r.m![2]];
    const a: any = (await db().collection('guides').doc(key).collection('areas').doc(slug).get()).data();
    if (!a || a.status !== 'published' || a.verified === true) continue;
    q.push({ kind: 'reverify', key, ref: slug, impressions: r.impr });
  }
  // 2. Epilogue Part 2 missions (the cut-off): the plan's unbuilt names.
  const bp: any = (await db().doc('guideBlueprints/red-dead-redemption-2').get()).data() || {};
  const prog = bp.progress?.['story-quests'] || {};
  const names = [...(prog.plan || []), ...Object.keys(prog.planChapters || {}).filter((n: string) => !(prog.plan || []).includes(n))];
  const built = new Set((await db().collection('guideCompendium/red-dead-redemption-2/entities').get()).docs.map((d) => String((d.data() as any).name)));
  for (const n of names) if (!built.has(n) && /epilogue/i.test(String(prog.planChapters?.[n] || ''))) q.push({ kind: 'epilogue', key: 'red-dead-redemption-2', ref: n });
  // 3. Places: held RDR2 places with impressions, most first (top 40).
  const red = rows.filter((r) => r.m![1] === 'red-dead-redemption-2');
  let places = 0;
  for (const r of red) {
    if (places >= 40) break;
    const a: any = (await db().collection('guides/red-dead-redemption-2/areas').doc(r.m![2]).get()).data();
    if (a?.status !== 'held' || !/^[A-Z]/.test(String(a.name || '')) || /^(chapter|epilogue)/i.test(String(a.name))) continue;
    q.push({ kind: 'place', key: 'red-dead-redemption-2', ref: String(a.name), impressions: r.impr });
    places++;
  }
  // 4. Story missions without their own steps.
  for (const d of (await db().collection('guideCompendium/red-dead-redemption-2/entities').where('type', '==', 'story-missions').get()).docs) {
    const e: any = d.data();
    if (e.status === 'published' && !(e.quest?.parts || []).some((p: any) => (p.steps || []).length)) q.push({ kind: 'mission', key: 'red-dead-redemption-2', ref: String(e.name) });
  }
  // 5. Glossaries: every translated guide and language.
  for (const g of (await db().collection('guides').get()).docs) {
    if (g.id.endsWith('--next')) continue;
    for (const l of (await g.ref.collection('i18n').get()).docs) if ((l.data() as any).areas) q.push({ kind: 'glossary', key: g.id, ref: l.id });
  }
  // 6. Contradictions, game by game (the four compendium games first).
  for (const key of ['elden-ring', 'baldur-s-gate-3', 'the-witcher-3-wild-hunt-complete-edition', 'red-dead-redemption-2']) q.push({ kind: 'conflicts', key, ref: key });
  return q;
}

/** One piece of work, with what it cost (searches included) and how many searches it made. */
export async function doOne(w: Work): Promise<{ status: string; dollars: number; detail: string; searches: number }> {
  const scope = { dollars: 0, searches: 0 };
  let status = 'done', detail = '';
  const lk = await acquireGuideLock(w.key, `November work: ${w.kind}`);
  if (isRefusal(lk)) return { status: 'busy', dollars: 0, detail: `${w.key} is in use`, searches: 0 };
  try {
    await usageScope.run(scope, async () => {
      if (w.kind === 'stepPlaces') {
        const { stepPlaces } = await import('./stepPlaces');
        const r = await stepPlaces(w.key, w.ref);
        status = r.status;
        detail = r.detail.slice(0, 160);
      } else if (w.kind === 'reverify' || w.kind === 'walkthrough') {
        // A new walkthrough page researches lean (claimCheck.ts lean: three searches a call, stored evidence before a
        // gap search); a re-verification keeps the full research.
        process.env.EVIDENCE_LEAN = w.kind === 'walkthrough' ? '1' : '';
        // A walkthrough page is built the same way as a re-verification (owner, Oct 31 2026): from evidence, every claim
        // checked against sources, live only when the review passes and the rebuild guard keeps its entries.
        const { buildPageEvidenceForCore, writePageForCore } = await import('./flagship');
        const info: any = (await db().collection('guides').doc(w.key).get()).data();
        const r: any = await buildPageEvidenceForCore(w.key, String(info.game || w.key), w.ref, info.areas || [], w.key);
        if (r?.review?.status === 'passed') {
          const live = await writePageForCore(w.key, w.ref, r.proto);
          status = live ? 'live' : 'held by the rebuild guard';
          if (live) await db().collection('guides').doc(w.key).set({ translationsDue: { at: Date.now(), pages: FieldValue.arrayUnion(w.ref) } }, { merge: true });
        } else status = `not live (${r?.review?.status || 'not built'})`;
        detail = String(r?.review?.reason || '').slice(0, 160);
        process.env.EVIDENCE_LEAN = '';
      } else if (w.kind === 'epilogue' || w.kind === 'mission') {
        const { buildQuest } = await import('./quests');
        process.env.QUEST_STORY_STEPS = w.kind === 'mission' ? 'on' : '';
        const r: any = await buildQuest(w.key, w.ref, 'story');
        process.env.QUEST_STORY_STEPS = '';
        status = String(r.status);
      } else if (w.kind === 'place') {
        const { buildEntity } = await import('./compendium');
        const r = await buildEntity(w.key, w.ref, { type: 'locations' });
        status = r.status;
        detail = (r.reasons || []).join(' | ').slice(0, 160);
      } else if (w.kind === 'glossary') {
        const { officialNames } = await import('./officialNames');
        const r = await officialNames(w.key, w.ref);
        detail = `${r.found} found, ${r.changed.length} renamed${r.changed.length ? `: ${r.changed.slice(0, 5).join('; ')}` : ''}`;
      } else if (w.kind === 'conflicts') {
        const { consistencyReport } = await import('./consistency');
        const { resolveConflict } = await import('./resolveConflicts');
        const rep: any = await consistencyReport(w.key);
        const out: string[] = [];
        // Each wrong statement with what the evidence backs instead: the nightly improvements (autoImprove.ts) correct them.
        const items: { name: string; on: string; text: string; why: string; right: string[] }[] = [];
        for (const c of (rep.conflicts || []).slice(0, 25)) {
          const r: any = await resolveConflict(w.key, String(rep.game || w.key), c);
          const wrong = r.verdicts.filter((v: any) => v.verdict === 'contradicted');
          const right = r.verdicts.filter((v: any) => v.verdict === 'supported').map((v: any) => String(v.text).slice(0, 400));
          if (wrong.length) out.push(`${c.name}: wrong on ${wrong.map((v: any) => v.on).join(', ')}`);
          for (const v of wrong) items.push({ name: String(c.name).slice(0, 120), on: String(v.on), text: String(v.text).slice(0, 400), why: String(v.why || '').slice(0, 300), right });
        }
        await ref().set({ conflicts: { [w.key]: { at: Date.now(), wrong: out, items } } }, { merge: true });
        detail = `${out.length} contradiction(s) settled: tonight's improvements apply what sources confirm`;
      }
    });
  } catch (e: any) {
    // Stopped by a search limit (SearchDayWait): not a try; the item waits for the next run (Nov 19 2026: these were
    // logged as errors, skipped for good and counted toward a guide's walkthrough pause).
    status = /search day limit/i.test(String(e?.message || '')) ? 'waiting' : 'error';
    detail = String(e?.message || e).slice(0, 160);
  } finally {
    process.env.EVIDENCE_LEAN = '';
    await lk.release().catch(() => {});
  }
  return { status, dollars: scope.dollars, detail, searches: scope.searches };
}

/**
 * Up to max dollars of the next work today (November 2026 only), upkeepMax of it on upkeep. The caller passes what the
 * pipeline's rolling cap leaves. Returns the summary lines and what it spent, for the pipeline to charge.
 */
export async function runAuditWork(max: number, upkeepMax = max, strict = false): Promise<{ lines: string[]; dollars: number; searches: number; upkeep: number }> {
  const none = { lines: [] as string[], dollars: 0, searches: 0, upkeep: 0 };
  // November 2026: the whole queue. After it (owner, Nov 7 2026): upkeep, and the unchecked pages people find in
  // Google (the queue's front items), nothing else, from that month's pipeline cap.
  const after = month() > AUDIT_MONTH;
  if (month() !== AUDIT_MONTH && !after && !process.env.AUDIT_FORCE) return none;
  // Refresh the verification queue when the weekly report or the daily protection list changes.
  {
    const { TRAFFIC_DOC } = await import('./searchHold');
    const system = db().collection('system');
    const pulled = Math.max(Number((await system.doc('searchConsolePages').get()).data()?.pulledAt || 0),
      Number((await system.doc(TRAFFIC_DOC).get()).data()?.changedAt || 0));
    const cur: any = (await ref().get()).data() || {};
    if (pulled && (Number(cur.frontPulledAt || 0) < pulled || !!cur.byClicks !== recoveryActive())) {
      try { await frontTraffic(false, pulled); } catch (e: any) { console.warn(`front of the queue not refreshed: ${e?.message}`); }
    }
  }
  const st: any = (await ref().get()).data() || {};
  if (!st.approved || !Array.isArray(st.queue) || st.paused) return none;
  // Upkeep's reserve is a month's: a new month starts it again.
  if (st.upkeepMonth !== month()) { st.upkeepSpent = 0; await ref().set({ upkeepMonth: month(), upkeepSpent: 0 }, { merge: true }); }
  const spentToday = st.day === day() ? Number(st.spentToday || 0) : 0;
  let room = max;
  let searches = 0;
  const lines: string[] = [];
  let next = Number(st.next || 0), spent = Number(st.spent || 0), today = spentToday;
  let reverifySpent = Number(st.reverifySpent || 0);
  const upkeep: Work[] = st.upkeep || [];
  let upNext = Number(st.upkeepNext || 0), upSpent = Number(st.upkeepSpent || 0), upToday = 0;
  // Upkeep first each night (owner, Oct 31 2026), within what it's given and its month's reserve.
  const upRoom = Math.max(0, Math.min(upkeepMax, UPKEEP_MONTH - upSpent));
  const pausedGuides = new Set<string>(Object.keys(st.walkPaused || {}));
  let stop = false;
  // Already checked since it was queued (the October fund, the core programme): skipped, free. So is a walkthrough
  // page that has one by now (the core programme built it), and a stale page rebuilt since.
  const done = async (w: Work) => {
    if (w.kind !== 'reverify' && w.kind !== 'walkthrough') return false;
    // A paused guide's pages are passed over: the next guide's come sooner.
    if (w.kind === 'walkthrough' && pausedGuides.has(w.key)) return true;
    const a: any = (await db().collection('guides').doc(w.key).collection('areas').doc(w.ref).get()).data();
    if (!a || a.status !== 'published') return true;
    if (w.kind === 'walkthrough') return hasWalkthrough(a);
    return w.since ? Number(a.flagship?.at || 0) > w.since : a.verified === true;
  };
  const one = async (w: Work, lane: 'upkeep' | 'main') => {
    const r = await doOne(w);
    if (r.status === 'busy') { stop = true; return 0; }
    // A search limit: what it spent counts, the item stays next, and tonight's work stops.
    if (r.status === 'waiting') {
      spent += r.dollars; today += r.dollars; room -= r.dollars; searches += r.searches;
      if (lane === 'upkeep') { upSpent += r.dollars; upToday += r.dollars; }
      await ref().set({ spent, upkeepSpent: upSpent, day: day(), spentToday: today }, { merge: true });
      lines.push(`${w.kind} ${w.key}/${w.ref}: waits for search room (${r.detail.slice(0, 80)})`);
      stop = true;
      return r.dollars;
    }
    spent += r.dollars; today += r.dollars; room -= r.dollars; searches += r.searches;
    if (w.kind === 'reverify') reverifySpent += r.dollars;
    if (lane === 'upkeep') { upSpent += r.dollars; upToday += r.dollars; upNext++; } else next++;
    lines.push(`${lane === 'upkeep' ? 'upkeep: ' : ''}${w.kind} ${w.key}/${w.ref}: ${r.status}, $${r.dollars.toFixed(3)}${r.detail ? ` (${r.detail})` : ''}`);
    await ref().set({ next, upkeepNext: upNext, upkeepSpent: upSpent, spent, reverifySpent, day: day(), spentToday: today, log: FieldValue.arrayUnion({ at: Date.now(), kind: w.kind, key: w.key, ref: w.ref, status: r.status, dollars: Math.round(r.dollars * 1000) / 1000, ...(lane === 'upkeep' ? { upkeep: true } : {}) }) }, { merge: true });
    // The walkthroughs' checkpoint, guide by guide: fewer than 7 of 10 live pauses that guide only.
    if (w.kind === 'walkthrough') {
      const cp = await walkCheckpoint(w.key);
      if (cp) { lines.push(`⚠️ ${cp}`); pausedGuides.add(w.key); }
    }
    return r.dollars;
  };
  // The daily cap is hard (owner, Nov 1 2026): nothing starts unless its worst case fits what's left.
  while (!stop && upNext < upkeep.length) {
    if (await done(upkeep[upNext])) { upNext++; continue; }
    if (Math.min(room, upRoom - upToday) < worstCost(upkeep[upNext].kind)) break;
    await one(upkeep[upNext], 'upkeep');
  }
  while (!stop && next < st.queue.length) {
    // After November only the front (the traffic pages) runs; the rest of the queue waits.
    if (after && !st.queue[next].front) break;
    if (await done(st.queue[next])) { next++; continue; }
    if (room < (strict ? worstCost(st.queue[next].kind) : startNeed(st.queue[next].kind))) break;
    await one(st.queue[next], 'main');
  }
  if (lines.length) lines.unshift(`🧭 November site work (roadmap 22, from the pipeline's November cap): ${lines.length} item(s) today, $${(today - spentToday).toFixed(2)} ($${upToday.toFixed(2)} upkeep); $${spent.toFixed(2)} so far this month ($${upSpent.toFixed(2)} of the $${UPKEEP_MONTH} upkeep reserve), ${st.queue.length - next} item(s) left.`);
  return { lines, dollars: today - spentToday, searches, upkeep: upToday };
}

/** A guide's walkthrough pages since its last check (budgetRules.ts guideWalkCheck). The reason when it paused, or null. */
async function walkCheckpoint(key: string): Promise<string | null> {
  const st: any = (await ref().get()).data() || {};
  const since = Number(st.walkChecked?.[key] || 0);
  const rows = ((st.log || []) as any[]).filter((x) => x.kind === 'walkthrough' && x.key === key && Number(x.at) > since).sort((a, b) => a.at - b.at);
  const c = guideWalkCheck(rows);
  if (c.verdict === 'wait') return null;
  await ref().set({ walkChecked: { [key]: c.through } }, { merge: true });
  if (c.verdict === 'ok') return null;
  const why = `Area walkthroughs paused for ${key}: ${c.live} of ${c.tried} pages went live (7 of 10 can't be reached). The next guide in the queue carries on; listed on Mondays.`;
  await ref().set({ walkPaused: { [key]: { at: Date.now(), live: c.live, tried: c.tried } } }, { merge: true });
  return why;
}

/**
 * Monday's Discord summary (owner, Oct 31 2026): the area walkthroughs' week (pages live, held or not live, the guides,
 * what it cost) and what's left.
 */
export async function walkthroughWeekLines(): Promise<string[]> {
  const st: any = (await ref().get()).data() || {};
  const queue: Work[] = st.queue || [];
  if (!queue.some((w) => w.kind === 'walkthrough' || w.kind === 'stepPlaces')) return [];
  const week = Date.now() - 7 * 86_400_000;
  const log = ((st.log || []) as any[]).filter((x) => Number(x.at) > week && (x.kind === 'walkthrough' || x.kind === 'stepPlaces'));
  const pages = log.filter((x) => x.kind === 'walkthrough');
  const live = pages.filter((x) => x.status === 'live');
  const held = pages.filter((x) => x.status === 'held by the rebuild guard').length;
  const guides = [...new Set(live.map((x) => String(x.key)))];
  const chapters = log.filter((x) => x.kind === 'stepPlaces' && x.status === 'done').length;
  const walkPaused: Record<string, any> = st.walkPaused || {};
  const left = queue.slice(Number(st.next || 0)).filter((w) => w.kind === 'walkthrough' && !walkPaused[w.key]).length;
  const dollars = log.reduce((s, x) => s + Number(x.dollars || 0), 0);
  const pageDollars = pages.reduce((s, x) => s + Number(x.dollars || 0), 0);
  const up = ((st.log || []) as any[]).filter((x) => Number(x.at) > week && x.upkeep);
  const out = [
    `🗺️ Area walkthroughs this week: ${live.length} page(s) live in ${guides.length} guide(s)${guides.length ? ` (${guides.slice(0, 8).join(', ')}${guides.length > 8 ? ', …' : ''})` : ''}, ` +
      `${held} held by the rebuild guard, ${pages.length - live.length - held} not live; ${chapters ? `RDR2 place names on ${chapters} chapter(s); ` : ''}` +
      `$${dollars.toFixed(2)}${pages.length ? ` (about $${(pageDollars / pages.length).toFixed(2)} a page)` : ''}. ${left} page(s) without a walkthrough still queued.`,
    `🧰 Upkeep this week (contradictions and re-verification, about 20% of the budget): ${up.length} item(s), ${up.filter((x) => x.status === 'live').length} page(s) re-verified live, $${up.reduce((s, x) => s + Number(x.dollars || 0), 0).toFixed(2)}; $${Number(st.upkeepSpent || 0).toFixed(2)} of the month's $${UPKEEP_MONTH} reserve used.`,
  ];
  if (st.paused?.why) out.push(`⚠️ ${st.paused.why}`);
  const stopped = Object.entries(walkPaused).map(([k, v]) => `${k} (${v.live} of ${v.tried} live)`);
  if (stopped.length) out.push(`⚠️ Area walkthroughs paused guide by guide, fewer than 7 of 10 going live; other guides carry on: ${stopped.join(', ')}. Their old pages stay as they are.`);
  return out;
}

/**
 * The upkeep list (owner, Oct 31 2026): the contradictions game by game, then re-verification of live walkthrough pages
 * not checked yet and of pages checked more than STALE_DAYS ago, the most searched first, then the official names.
 */
export async function upkeepQueue(old: Work[]): Promise<Work[]> {
  const sc: any = (await db().collection('system').doc('searchConsole').get()).data() || {};
  const impr = new Map<string, number>();
  for (const p of sc.topPages || []) impr.set(`${p.key}/${p.slug}`, (impr.get(`${p.key}/${p.slug}`) || 0) + Number(p.impressions || 0));
  const stale = Date.now() - STALE_DAYS * 86_400_000;
  const pages: (Work & { score: number })[] = [];
  for (const g of (await db().collection('guides').get()).docs) {
    if (g.id.includes('--')) continue;
    for (const d of (await g.ref.collection('areas').get()).docs) {
      const a: any = d.data();
      if (a.status !== 'published' || !hasWalkthrough(a)) continue;
      const at = Number(a.flagship?.at || 0);
      const n = impr.get(`${g.id}/${d.id}`) || 0;
      if (a.verified !== true) pages.push({ kind: 'reverify', key: g.id, ref: d.id, ...(n ? { impressions: n } : {}), score: n + 1e6 });
      else if (at && at < stale && n) pages.push({ kind: 'reverify', key: g.id, ref: d.id, impressions: n, since: at, score: n });
    }
  }
  pages.sort((a, b) => b.score - a.score);
  return [
    ...old.filter((w) => w.kind === 'conflicts'),
    ...pages.slice(0, 150).map(({ score, ...w }) => w),
    ...old.filter((w) => w.kind === 'glossary'),
  ];
}

/**
 * Unchecked pages people find in Google go first (owner, Nov 7 2026, roadmap 27; kept first after November): the
 * queue's items for live unchecked pages with a click or 10+ search impressions in either window, most
 * impressions first, marked front, ahead of the rest; such a page not queued at all is added as a re-verification.
 * Refresh after the weekly pull or a change in the daily list. Preserve completed work.
 */
export async function frontTraffic(dry: boolean, pulledAt = 0): Promise<{ line: string; first: Work[] }> {
  const { hasTraffic, loadHoldState } = await import('./searchHold');
  const { stats } = await loadHoldState();
  const st: any = (await ref().get()).data() || {};
  const next = Number(st.next || 0);
  const old: Work[] = st.queue || [];
  const want = new Map<string, number>();
  for (const g of (await db().collection('guides').get()).docs) {
    if (g.id.includes('--')) continue;
    for (const d of (await g.ref.collection('areas').where('status', '==', 'published').get()).docs) {
      const n = Number(stats[`${g.id}/${d.id}`]?.[0]) || 0;
      if ((d.data() as any).verified === false && hasTraffic(stats[`${g.id}/${d.id}`])) want.set(`${g.id}/${d.id}`, n);
    }
  }
  const isFront = (w: Work) => (w.kind === 'walkthrough' || w.kind === 'reverify') && want.has(`${w.key}/${w.ref}`);
  const later = old.slice(next);
  const front = later.filter(isFront);
  const queued = new Set(front.map((w) => `${w.key}/${w.ref}`));
  const added: Work[] = [...want.keys()].filter((k) => !queued.has(k)).map((k) => { const [key, r] = k.split('/'); return { kind: 'reverify', key, ref: r }; });
  const recovery = recoveryActive();
  const first = [...front, ...added].sort((a, b) => recovery ?
    byTraffic(stats[a.key+'/'+a.ref],stats[b.key+'/'+b.ref]) : (want.get(`${b.key}/${b.ref}`) || 0) - (want.get(`${a.key}/${a.ref}`) || 0)).map((w) => ({ ...w, impressions: want.get(`${w.key}/${w.ref}`), front: true }));
  const rest = later.filter((w) => !isFront(w)).map(({ front: _f, ...w }) => w);
  const queue = [...old.slice(0, next), ...first, ...rest];
  if (!dry) await ref().set({ queue, byClicks: recovery, frontPulledAt: pulledAt || Date.now() }, { merge: true });
  return { first, line: `Front of the queue: ${first.length} unchecked page(s) with clicks or substantial impressions (${front.length} moved up, ${added.length} added), ${first.reduce((n, w) => n + (w.impressions || 0), 0)} impressions; queue from item ${next}: ${queue.length - next} item(s).` };
}

async function main() {
  if (arg('front-traffic') === 'true') {
    const dry = arg('dry') === 'true' || process.argv.includes('--dry-run');
    const r = await frontTraffic(dry);
    console.log(`${dry ? '(dry run) ' : ''}${r.line}`);
    console.log(`  first: ${r.first.slice(0, 10).map((w) => `${w.kind} ${w.key}/${w.ref} (${w.impressions})`).join(', ')}`);
  } else if (arg('queue-upkeep') === 'true') {
    // The upkeep lane (owner, Oct 31 2026): its kinds leave the main queue (what's done stays as it was).
    const st: any = (await ref().get()).data() || {};
    const next = Number(st.next || 0);
    const old: Work[] = st.queue || [];
    const UPKEEP = new Set(['conflicts', 'reverify', 'glossary']);
    const upkeep = await upkeepQueue(old.slice(next));
    const queue = [...old.slice(0, next), ...old.slice(next).filter((w) => !UPKEEP.has(w.kind))];
    const counts = upkeep.reduce((m: Record<string, number>, w) => ((m[w.kind + (w.since ? ' (stale)' : '')] = (m[w.kind + (w.since ? ' (stale)' : '')] || 0) + 1), m), {});
    const dry = arg('dry') === 'true';
    if (!dry) await ref().set({ queue, upkeep, upkeepNext: 0, upkeepSpent: Number(st.upkeepSpent || 0) }, { merge: true });
    console.log(`${dry ? '(dry run) ' : ''}Upkeep: ${upkeep.length} item(s) ${JSON.stringify(counts)}; main queue from item ${next}: ${queue.length - next} item(s). Reserve $${UPKEEP_MONTH}, within the nightly run's upkeep share.`);
    console.log(`  first: ${upkeep.slice(0, 10).map((w) => `${w.kind} ${w.key}/${w.ref}`).join(', ')}`);
  } else if (arg('queue-walkthroughs') === 'true') {
    // The area walkthroughs go first (owner, Oct 31 2026): the work done stays as it was and the rest follows them. A
    // re-verification of a page that gets a walkthrough is the same build, so it isn't queued twice.
    const st: any = (await ref().get()).data() || {};
    const next = Number(st.next || 0);
    const old: Work[] = st.queue || [];
    const walks = await walkthroughQueue();
    const covered = new Set(walks.map((w) => `${w.key}/${w.ref}`));
    const rest = old.slice(next).filter((w) => w.kind !== 'walkthrough' && w.kind !== 'stepPlaces' && !(w.kind === 'reverify' && covered.has(`${w.key}/${w.ref}`)));
    const queue = [...old.slice(0, next), ...walks, ...rest];
    const counts = queue.slice(next).reduce((m: Record<string, number>, w) => ((m[w.kind] = (m[w.kind] || 0) + 1), m), {});
    const dry = arg('dry') === 'true';
    if (!dry) await ref().set({ queue, walkQueued: { by: 'owner', at: Date.now(), note: 'area walkthroughs first, within the pipeline budget and caps' } }, { merge: true });
    console.log(`${dry ? '(dry run) ' : ''}Queue from item ${next}: ${queue.length - next} item(s) ${JSON.stringify(counts)}.`);
    const pages = walks.filter((w) => w.kind === 'walkthrough');
    for (let n = 0; n < 4; n++) console.log(`  night ${n + 1}: ${pages.slice(n * 9, n * 9 + 9).map((w) => `${w.key}/${w.ref}`).join(', ')}`);
  } else if (arg('setup') === 'true') {
    const gsc = JSON.parse(fs.readFileSync(String(arg('gsc') || 'C:/Users/Noah/Desktop/QC-site-audit/notes/gsc.json'), 'utf8'));
    const queue = await buildQueue(gsc.pages);
    const counts = queue.reduce((m: Record<string, number>, w) => ((m[w.kind] = (m[w.kind] || 0) + 1), m), {});
    await ref().set({ approved: { by: 'owner', at: Date.now(), note: 'roadmap item 22, ~$115, re-verification first by impressions' }, month: AUDIT_MONTH, budget: "the pipeline's November cap", queue, next: 0, spent: 0 }, { merge: true });
    console.log(`Queue written: ${queue.length} item(s) ${JSON.stringify(counts)}; paid from the pipeline's ${AUDIT_MONTH} cap.`);
  } else if (arg('run') === 'true') {
    for (const l of (await runAuditWork(Number(arg('max', '5')) || 5)).lines) console.log(l);
  } else {
    const st: any = (await ref().get()).data() || {};
    console.log(`${st.month}: $${Number(st.spent || 0).toFixed(2)} spent (from the pipeline's cap); ${Number(st.next || 0)} of ${(st.queue || []).length} item(s) done.`);
  }
  await releaseGuideLocks().catch(() => {});
  setTimeout(() => process.exit(0), 300);
}
if (/novemberWork\.ts$/.test(process.argv[1] || '')) main().catch((e) => { console.error('novemberWork failed:', e?.message || e); process.exit(1); });
