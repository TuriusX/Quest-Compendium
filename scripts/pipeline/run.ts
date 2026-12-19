/**
 * The guide pipeline: finds games worth a guide, builds, upgrades and translates guides within a monthly budget,
 * publishes the website, and posts a summary. Meant to run on a schedule as a Cloud Run job (see DEPLOY notes in
 * scripts/pipeline/README.md), but it also runs on your PC:   npx tsx scripts/pipeline/run.ts [--dry-run]
 *
 * Each run:
 *   1. Finds candidates: games players ask about (gameStats, from the server) and popular RPG/adventure releases on
 *      Steam (new releases and top sellers).
 *   2. Plans a few actions, most valuable first:
 *        - a guide for a game players use that has none (quick mode for older games; a game the AI barely knows, or a
 *          new release, gets the careful search-backed mode)
 *        - a guide for a trending new release (careful mode, since the AI doesn't know new games)
 *        - a second pass on new-release guides 3+ weeks later, when wikis have filled in
 *        - upgrading quick pages of games players use to checked pages
 *        - an achievement guide and roadmap for games players use and the featured guides
 *        - translating guides of games players use into the languages they play in, then into the other languages
 *      First, though, decisions made on the review queue page (/admin/reviews), then the repair queue
 *      (system/pipeline.carefulQueue): careful builds for thin quick guides and games too new for quick mode (newest
 *      first), plus fixes and outline rebuilds, within PIPELINE_QUEUE_DAILY_SEARCHES and the player reserve.
 *   Player corrections (scripts/guides/corrections.ts): reports from conversations that a guide entry is wrong are
 *   checked against sources (up to 8 searches an entry) and the reviewer, and written into the guides through the
 *   review gate; ones sources can't settle need 3+ different players. Decided before the repair queue.
 *   The reviewer (scripts/guides/reviewerQuota.ts): Gemini 3.1 Pro (50,000 requests a day, config/apiLimits; counted in system/proBudget,
 *   200 kept for careful rebuilds) for careful builds' final gates, which wait for the next day when it's used up;
 *   Gemini 3.8 Flash for everything else (page fixes, quick builds, corrections), pass mark 80 for quick guides.
 *   The review gate: every build, fix, extension and upgrade is made in a staged copy (scripts/guides/repair.ts) and
 *   only replaces the live guide if it passes review (score 75+, at least 5 pages; games newer than the reviewer are
 *   spot-checked with searches). A guide that fails goes to the review queue for a decision. A quick build of a game
 *   released after the quick model's cutoff is refused and queued for a careful build, as is a thin quick guide.
 *   3. Runs them with the existing scripts, inside the budget, then publishes the site and deploys it to Netlify.
 *   4. Posts a summary to Discord (if DISCORD_WEBHOOK_URL is set) and saves the month's totals in system/pipeline.
 *      The summary starts with yesterday's activity: questions, signed-in players vs guests, which apps, and sign-ups.
 *
 * Settings (environment variables; all optional):
 *   PIPELINE_MONTHLY_AI_DOLLARS   AI spending cap per month (default 10); searches are paid for out of it (and the daily
 *                                 cap), so there's no separate pipeline search count to keep under
 *   PIPELINE_MONTHLY_SEARCHES     the pipeline's searches a month, the flagship builds' included (default 4800);
 *                                 PIPELINE_MONTHLY_SEARCHES_BY_MONTH sets one month's own ("2026-10:6500")
 *   PLAYER_MONTHLY_SEARCHES       the players' own searches a month (default 2000), which the pipeline never uses
 *                                 (searchGuard.ts; the same settings as the server)
 *   PIPELINE_MAX_ACTIONS          actions per run (default 6)
 *   PIPELINE_QUEUE_DAILY_SEARCHES searches the careful-build queue may use per run (default 1500); it also keeps the
 *                                 player reserve
 *   PIPELINE_QUEUE_MINUTES        minutes the repair queue may run each time (default 120; the job's limit is 3 hours)
 *   PIPELINE_WISHLIST_SLOTS      of those, kept for wish-list guides while the wish list has games (default 2)
 *   PIPELINE_FEATURED_LANGS       languages for the featured guides before players ask (default es,pt)
 *   PIPELINE_MIN_PLAYERS          players before a game counts as in demand (default 3)
 *   PIPELINE_LANGS                languages to translate into (default es,pt,de,fr,ru,ja,ko,zh)
 *   PIPELINE_FEATURED             guides to translate into every language even before players ask, separated by |
 *                                 (default: the five checked guides: FF VI, Chrono Trigger, DQ XI, BG3, The Witcher 3)
 *   PIPELINE_RUN_ALERT_DOLLARS    a Discord alert as soon as one run has spent this much (default 5)
 *   PIPELINE_SEARCH_DOLLARS       what a search costs (default 0.014: $14 per 1,000, no free allowance assumed)
 *   Costs are real: each step's "Usage:" line (common.ts ledger: every response's tokens, thinking included, and its
 *   searches). The monthly AI cap counts both.
 *   NETLIFY_AUTH_TOKEN, NETLIFY_SITE_ID   to deploy the website (skipped if missing)
 *   DISCORD_WEBHOOK_URL           where the summary goes (skipped if missing)
 * Off switch: set `enabled: false` on system/pipeline in Firestore (or PIPELINE_ENABLED=false).
 * Pause switch for the repair queue and careful builds: set `queuePaused` on system/pipeline (anything truthy, e.g.
 * { at, why }); delete it to resume. Everything else (translations, quick guides, corrections) still runs, under the caps.
 * New guides are paused (depth over breadth, since Oct 2026): no guides for new games from the wish list, Steam
 * candidates, Search Console suggestions or games players ask about, and queued builds of games without a live guide
 * wait. Existing guides keep improving (repairs, corrections, translations, revisits). system/pipeline.newGuides = true
 * (or PIPELINE_NEW_GUIDES=on) turns new guides back on. The core guides (scripts/guides/core.ts) get the depth.
 */
import { worthSummaryLine } from '../../worthOnDemand';
import { achievementHelpSummaryLine } from '../../achievementHelp';
import { stepCost, TRANSLATE_SHARE, STEP_MARGIN, BIG_STEP_MIN, WALK_START, RETRY_DAYS, MAX_TRIES, afterFailedTry, rollingDayCap, upkeepRoom } from './budgetRules';
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { db, gameKey } from '../guides/common';
import { getAuth } from 'firebase-admin/auth';
import { deployToNetlify } from './netlify';
import { readSiteState, sitePending, settlePublish } from './sitePending';
import { steamCandidates } from './steam';
import { promote } from '../guides/promote';
import { SEARCH_DOLLARS, OPENAI_SEARCH_DOLLARS } from '../../usage';
import { spotWeekLine } from '../../spot';
/** What one of the pipeline's searches costs: OpenAI's $0.01 with PIPELINE_OPENAI=1 (Nov 19 2026), else Google's. */
const SEARCH_PRICE = process.env.PIPELINE_OPENAI === '1' ? OPENAI_SEARCH_DOLLARS : SEARCH_DOLLARS;
import { imagesWeekLine } from '../../guideImages';
import { suggestNightly } from '../guides/suggestImages';
import { isCorePage } from '../guides/core';
import { playerWeekLines } from './playerWeek';
import { siteAskWeekLine, siteFixWeekLine } from '../../siteAskStats';
import { recordsWeekLine } from '../guides/recordsImport';
import { autoWeekLines } from '../../autoChanges';
import { guideDemand, rankByDemand, demandScore, QUESTION_WEIGHT } from './demandReport';
import { searchMonth, pipelineSearchRoom, pipelineShare, PLAYER_MONTHLY, searchBillLine, billedSearchDollars, SEARCH_BILL_FACTOR } from '../../searchGuard';
import { spendReport } from './spendAlert';
import { FieldPath } from 'firebase-admin/firestore';
import { postDiscord, summaryText } from './summary';
import { recoveryActive, recoveryCap, balance, envelope, bucketFor, byTraffic, trafficByGame, type Bucket } from './recovery';
import { TRAFFIC_DOC } from '../guides/searchHold';
import { refreshSearchTraffic } from './searchTraffic';
import { pendingLine } from '../guides/illustrated/editorial';
import { waitForGuideLock, isRefusal, lockedLine, SITE_LOCK } from '../guides/guideLock';
import { apiLimits, searchesToday, pipelineRoom, searchDayLine } from '../../apiLimits';

/**
 * The run in progress, for its closing message however it ends: finished, stopped by a cap, crashed, or stopped from
 * outside (the job's time limit, a cancel).
 */
/** head: the lines that open the summary's first Discord message (the month's spending, the core programme). */
const RUN: { report: string[]; head: string[]; spent: () => number; stoppedBy?: string; posted?: boolean } = { report: [], head: [], spent: () => 0 };
async function postEnd(closing: string) {
  if (RUN.posted || DRY || !process.env.DISCORD_WEBHOOK_URL) return;
  RUN.posted = true;
  await postDiscord(process.env.DISCORD_WEBHOOK_URL, summaryText([...RUN.head, ...RUN.report], closing));
  await db().collection('system').doc('pipeline').set({ lastReport: [...RUN.head, ...RUN.report], lastEnd: closing, lastRun: Date.now() }, { merge: true }).catch(() => {});
}
process.on('SIGTERM', () => {
  postEnd(`⛔ Run stopped from outside (the job's 3-hour limit, or cancelled) after $${RUN.spent().toFixed(2)}. The summary above is what it did until then.`).finally(() => process.exit(1));
});

const env = (k: string, d: number) => (Number.isFinite(Number(process.env[k])) && process.env[k] !== '' ? Number(process.env[k]) : d);
const DRY = process.argv.includes('--dry-run');
/**
 * The monthly AI cap (real dollars): PIPELINE_MONTHLY_AI_DOLLARS, or for a given month PIPELINE_MONTHLY_AI_DOLLARS_BY_MONTH
 * ("2026-10:100,2026-11:40"), so a one-month raise ends by itself.
 */
const recovery = recoveryActive();
const AI_CAP = (() => {
  const month = new Date().toISOString().slice(0, 7);
  const m = (process.env.PIPELINE_MONTHLY_AI_DOLLARS_BY_MONTH || '').split(',').map((x) => x.trim().split(':')).find(([k]) => k === month);
  const limit = m && Number.isFinite(Number(m[1])) ? Number(m[1]) : env('PIPELINE_MONTHLY_AI_DOLLARS', 10);
  return recovery ? recoveryCap(limit) : limit;
})();
/** Mondays (UTC): the summary's full detail for finished programmes (the re-verification, the per-guide core list). */
const MONDAY = new Date().getUTCDay() === 1;
const MAX_ACTIONS = env('PIPELINE_MAX_ACTIONS', 6); // most actions are cheap now (see the plan order below)
const WISH_SLOTS = Math.min(env('PIPELINE_WISHLIST_SLOTS', 2), MAX_ACTIONS);
const MIN_PLAYERS = env('PIPELINE_MIN_PLAYERS', 3);
/** The careful-build queue: searches per run, per careful build, and the least room worth starting one with. */
const QUEUE_DAILY = env('PIPELINE_QUEUE_DAILY_SEARCHES', 1500);
const QUEUE_CAREFUL_SEARCHES = 300;
const QUEUE_MIN = 150;
/** A quick guide needs at least this many pages to be published (build.ts does the same). */
const QUICK_MIN = 5;
/** The repair queue's items: careful builds, fixes and outline rebuilds (scripts/guides/repair.ts). 'quick' = outline. */
type QueueItem = { game: string; mode: 'careful' | 'quick' | 'fix' | 'outline' | 'extend' | 'upgrade' | 'fights' | 'missables' | 'queries' | 'info'; areas?: number; restructure?: boolean; newRelease?: boolean; tries?: number; retryAfter?: number; addedAt?: number; why?: string; report?: string;
  /** Page passes: gate the finished staged pass again (repair.ts --regate), without writing anything. */
  regate?: boolean;
  /** Approved by the owner: the only items that run while the queue is on hold (system/pipeline.queueHold). */
  approved?: boolean };
/** Minutes the repair queue may run before the rest of the run (the job's limit is 3 hours). */
const QUEUE_MINUTES = env('PIPELINE_QUEUE_MINUTES', 120);
/** The one-run total that sends a Discord alert. Real dollars. */
const RUN_ALERT = env('PIPELINE_RUN_ALERT_DOLLARS', 5);
/** What may still be spent (set by main from the daily and monthly caps); each script gets it as its hard limit. */
let spendLeft = () => Infinity;
const LANGS = (process.env.PIPELINE_LANGS || 'es,pt,de,fr,ru,ja,ko,zh').split(',').map((s) => s.trim()).filter(Boolean);
const LANG_BY_NAME: Record<string, string> = {
  Spanish: 'es', 'Brazilian Portuguese': 'pt', German: 'de', French: 'fr', Russian: 'ru', Japanese: 'ja', Korean: 'ko', 'Simplified Chinese': 'zh',
};
const DAY = 86_400_000;
/** A game's name without trademark signs and edition suffixes, for summary lines. */
const shortName = (g: string) => String(g || '').replace(/[™®©]/g, '').replace(/\s+[-–—]\s+.*(edition|remastered).*$/i, '').replace(/:\s*wild hunt$/i, '').trim();
/** Languages the featured guides go into before players ask (the biggest non-English audiences; others on demand). */
const FEATURED_LANGS = (process.env.PIPELINE_FEATURED_LANGS || 'es,pt').split(',').map((s) => s.trim()).filter(Boolean);
/** Games to add as quick guides, a couple per run (scripts/pipeline/wishlist.txt, one Steam name per line). */
function wishlist(): string[] {
  try {
    return fs
      .readFileSync(path.resolve('scripts/pipeline/wishlist.txt'), 'utf8')
      .split(/\r?\n/)
      .map((l) => l.replace(/#.*/, '').trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}
const FEATURED = (process.env.PIPELINE_FEATURED ||
  'FINAL FANTASY VI|CHRONO TRIGGER®|DRAGON QUEST® XI S: Echoes of an Elusive Age™ - Definitive Edition|Baldur\'s Gate 3|The Witcher 3: Wild Hunt - Complete Edition')
  .split('|')
  .map((s) => s.trim())
  .filter(Boolean);

type Action = { kind: 'build' | 'build-checked' | 'revisit' | 'upgrade' | 'translate' | 'achievements'; game: string; key: string; lang?: string; searches: number; why: string; wish?: boolean };

/**
 * Run one of the guide scripts, under what may still be spent (PIPELINE_STEP_DOLLARS), and read what it really spent
 * from its "Usage:" line (tokens with thinking, and searches, from the API's usage data).
 */
// Items a script skipped because another process held the guide's lock (guideLock.ts): its "Skipped (locked): …" lines.
const LOCKED = new Set<string>();
const wasLocked = (r: { out: string }) => /Skipped \(locked\)/.test(r.out);
/** A step stopped by Google's daily search limit (the pipeline's share): deferred, not failed. */
const searchDayHit = (r: { out: string }) => /search day limit/.test(r.out);

function runScript(args: string[]): { ok: boolean; searches: number; dollars: number; summary: string; out: string } {
  console.log(`$ npx tsx ${args.join(' ')}`);
  const limit = spendLeft();
  const handed = Number.isFinite(limit) ? Math.max(0.01, limit - STEP_MARGIN) : null;
  const env = { ...process.env, ...(handed !== null ? { PIPELINE_STEP_DOLLARS: handed.toFixed(2) } : {}) };
  const r = spawnSync('npx', ['tsx', ...args], { encoding: 'utf8', timeout: 45 * 60_000, maxBuffer: 64 * 1024 * 1024, shell: process.platform === 'win32', env });
  const out = `${r.stdout || ''}\n${r.stderr || ''}`;
  process.stdout.write(out.slice(-4000));
  const usage = out.match(/^Usage: \d+ call\(s\), .*? searches=(\d+), .*? = \$(\d+(?:\.\d+)?)/m);
  const reported = Number((out.match(/(\d+) searches used/) || [])[1] || 0);
  // The number ends at its last digit ("≈ $0.178." must not read as "0.178.", which would make the total NaN).
  const tokenGuess = Number((out.match(/cost ≈ \$(\d+(?:\.\d+)?)/i) || [])[1] || 0);
  // A script without a Usage line (no AI calls, or an older one): its token estimate plus its searches, priced; one
  // stopped before printing it: the limit it was handed (budgetRules.ts stepCost, audit A2).
  const timedOut = (r.error as any)?.code === 'ETIMEDOUT';
  const cost = stepCost({ usage: usage ? { searches: Number(usage[1]), dollars: Number(usage[2]) } : null, reportedSearches: reported, tokenGuess, searchPrice: SEARCH_PRICE, stopped: timedOut || !!r.signal, limit: handed });
  const { searches, dollars } = cost;
  // The script's "Done" line, without the "Done." prefix and its "Next: …" hint.
  for (const m of out.matchAll(/Skipped \(locked\): ([^\n]*)/g)) LOCKED.add(m[1].replace(/\s*\(lock until[^)]*\)/, '').replace(/;\s*tried again next run\.?\s*$/, '').trim());
  if (cost.unknown) console.warn(`${args[0]} was stopped before it said what it spent; counted at the $${dollars.toFixed(2)} it was allowed.`);
  const summary = (out.match(/^Done[^\n]*$/m) || [cost.unknown ? `${args[0].split('/').pop()} was stopped before it finished; counted at the $${dollars.toFixed(2)} it was allowed` : ''])[0].replace(/^Done[.:]?\s*/, '').replace(/\s*Next:.*$/, '').slice(0, 300);
  return { ok: r.status === 0, searches, dollars, summary, out };
}


async function main() {
  // How this run shows up to other processes while it holds a guide's lock (its child scripts share the lock).
  process.env.GUIDE_LOCK_LABEL ||= 'the daily pipeline';
  const month = new Date().toISOString().slice(0, 7);
  const stateRef = db().collection('system').doc('pipeline');
  const state: any = (await stateRef.get()).data() || {};
  if (state.month !== month) Object.assign(state, { month, dollars: 0, searches: 0 });
  // A total that isn't a number (an earlier bad read) would switch the budget check off, so it counts as 0.
  if (!Number.isFinite(state.dollars)) state.dollars = 0;
  if (!Number.isFinite(state.searches)) state.searches = 0;
  // Real costs from now on. A month counted before searches were priced gets them added once (they were billed).
  if (state.costBasis !== 'billed') {
    state.dollars += state.searches * SEARCH_DOLLARS;
    state.costBasis = 'billed';
  }
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  if (state.spend?.day !== today || !Number.isFinite(state.spend?.dollars)) state.spend = { day: today, dollars: 0 };
  const paused = !!state.queuePaused;
  // On hold until a month (system/pipeline.queueHold = { until: '2026-11' }): only approved queue items run, and no
  // new careful builds, upgrades or searched achievement guides start; everything else waits for that month. With
  // untilDecision, the hold also outlasts that month until the owner has decided which held repairs run (decidedAt).
  const holdPendingDecision = !!state.queueHold?.untilDecision && !state.queueHold?.decidedAt;
  const hold = (!!state.queueHold?.until && month < String(state.queueHold.until)) || holdPendingDecision;
  // The last week of a month: reminders for what next month needs from the owner.
  const chicago = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Chicago' }));
  const daysLeft = new Date(chicago.getFullYear(), chicago.getMonth() + 1, 0).getDate() - chicago.getDate();
  const nextMonth = new Date(Date.UTC(chicago.getFullYear(), chicago.getMonth() + 1, 1));
  const nextKey = nextMonth.toISOString().slice(0, 7);
  const nextName = nextMonth.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
  const nextCapSet = (process.env.PIPELINE_MONTHLY_AI_DOLLARS_BY_MONTH || '').split(',').some((x) => x.trim().startsWith(`${nextKey}:`));
  const enabled = state.enabled !== false && process.env.PIPELINE_ENABLED !== 'false';
  const report: string[] = [];
  RUN.report = report;
  if (!enabled) {
    console.log('The guide pipeline is switched off (system/pipeline.enabled is false). Nothing to do.');
    process.exit(0);
  }

  // Always check traffic before the budgeted work, even if there is no remaining AI budget.
  if (!DRY) {
    try {
      RUN.head.push(await refreshSearchTraffic(true));
    } catch {
      const warning = '⚠️ Google Web traffic check failed. Review the publisher logs and Search Console.';
      console.warn(warning);
      RUN.head.push(warning);
    }
  }

  // ---- 1. candidates ----
  const stats = (await db().collection('gameStats').get()).docs.map((d) => ({ key: d.id, ...(d.data() as any) }));
  // A name gameKey can't turn into a key (no Latin letters or digits, e.g. a game listed only in Chinese) is skipped.
  const demand = stats
    .filter((s) => s.game && gameKey(String(s.game)))
    .map((s) => ({ ...s, playerCount: Array.isArray(s.players) ? s.players.length : 0 }))
    .filter((s) => s.playerCount >= MIN_PLAYERS)
    .sort((a, b) => b.playerCount - a.playerCount || (b.questions || 0) - (a.questions || 0));
  let trending: { name: string; released: number; isNew: boolean }[] = [];
  try {
    trending = (await steamCandidates()).filter((t) => gameKey(t.name));
  } catch (e: any) {
    console.warn(`Steam lists unavailable: ${e?.message}`);
  }

  // Avoid changing titles on the strength of a site-wide drop or missing data.
  const snapshot = recovery ? (await db().collection('system').doc(TRAFFIC_DOC).get().catch(()=>undefined))?.data() : undefined;
  const traffic = trafficByGame(snapshot?.pages || {});
  const trafficOK = !recovery || (snapshot && !snapshot.warning && Date.now()-Number(snapshot.pulledAt)<2*DAY);
  // What each candidate's guide looks like now.
  const guideCache = new Map<string, any>();
  const guideInfo = async (game: string) => {
    const key = gameKey(game);
    if (guideCache.has(key)) return guideCache.get(key);
    const ref = db().collection('guides').doc(key);
    const info = (await ref.get()).data();
    let published = 0, quick = 0;
    if (info) {
      const snap = await ref.collection('areas').where('status', '==', 'published').get();
      published = snap.size;
      quick = snap.docs.filter((d) => d.data().verified === false && !d.data().upgradeTried).length;
    }
    const g = { key, info, published, quick, languages: (info?.languages || []) as string[], pipeline: info?.pipeline || {}, hasAch: !!info?.hasAchievements };
    guideCache.set(key, g);
    return g;
  };

  // ---- 2. plan ----
  const plan: Action[] = [];
  const planned = new Set<string>();
  const add = (a: Action) => {
    const id = `${a.kind}:${a.key}:${a.lang || ''}`;
    if (planned.has(id)) return;
    planned.add(id);
    plan.push(a);
  };
  // New guides paused (depth over breadth): only existing guides are improved unless system/pipeline.newGuides is on.
  const NEW_GUIDES = process.env.PIPELINE_NEW_GUIDES === 'on' || state.newGuides === true;
  let newSkipped = 0;
  for (const s of demand) {
    const g = await guideInfo(s.game);
    if (!g.published && !NEW_GUIDES) { newSkipped++; continue; }
    if (!g.published) {
      // A game the AI barely knew in quick mode (few pages came out) gets the careful mode next.
      if (g.pipeline.quickTried) add({ kind: 'build-checked', game: s.game, key: g.key, searches: 400, why: `${s.playerCount} players use it; the quick guide came out thin` });
      else add({ kind: 'build', game: s.game, key: g.key, searches: 0, why: `${s.playerCount} players use it and it has no guide` });
    }
  }
  for (const t of trending) {
    const g = await guideInfo(t.name);
    if (!g.published && !NEW_GUIDES) { newSkipped++; continue; }
    if (!g.published && t.isNew) add({ kind: 'build-checked', game: t.name, key: g.key, searches: 400, why: 'a popular new release on Steam' });
    else if (!g.published) add({ kind: 'build', game: t.name, key: g.key, searches: 0, why: 'a popular game on Steam with no guide' });
    else if (g.pipeline.newRelease && !g.pipeline.revisited && Date.now() - (g.pipeline.builtAt || 0) > 21 * DAY)
      add({ kind: 'revisit', game: t.name, key: g.key, searches: 300, why: 'a new-release guide, 3 weeks on: more is known now' });
  }
  // The rest, most content per dollar first:
  //   achievement guides (a couple of cents each, popular searches) -> quick guides for wish-list games (a few cents,
  //   no searches) -> upgrades for games players use (searches) -> translations players actually need -> featured
  //   guides in the biggest languages.
  const allGuides = (await db().collection('guides').get()).docs.filter((d) => !d.id.endsWith('--next')); // not staged rebuilds
  const demandFirst = [...demand.map((d) => gameKey(d.game)), ...FEATURED.map((f) => gameKey(f))];
  const byPriority = allGuides.slice().sort((a, b) => {
    const ia = demandFirst.indexOf(a.id), ib = demandFirst.indexOf(b.id);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
  });
  // Achievement guides, the most-visited guides first (owner, Nov 7 2026: the audience is completionists and achievement
  // hunters): system/demand's search impressions and questions, then the players' order above.
  const guideDemandNow: Record<string, any> = ((await db().collection('system').doc('demand').get()).data() as any)?.guides || {};
  const achOrder = byPriority.slice().sort((a, b) => demandScore(guideDemandNow[b.id]) - demandScore(guideDemandNow[a.id]));
  for (const d of achOrder) {
    const info = d.data();
    if (info.appId && !info.hasAchievements && !info.pipeline?.achTried)
      add({ kind: 'achievements', game: String(info.game || d.id), key: d.id, searches: 40, why: 'an achievement guide and roadmap' });
  }
  const have = new Set(allGuides.map((d) => d.id));
  let wished = 0;
  // The wish list file, then games people search for on Google without a guide (searchConsole.ts, most impressions
  // first; at least 20 impressions in 28 days).
  const searchWishes: string[] = (Array.isArray(state.searchWishes) ? state.searchWishes : []).filter((w: any) => w && w.game && w.impressions >= 20).map((w: any) => String(w.game));
  for (const name of [...wishlist(), ...searchWishes]) {
    if (!NEW_GUIDES) { if (!have.has(gameKey(name))) newSkipped++; continue; }
    if (wished >= WISH_SLOTS) break;
    if (have.has(gameKey(name))) continue;
    add({ kind: 'build', game: name, key: gameKey(name), searches: 0, why: 'from the wish list', wish: true });
    wished++;
  }
  if (newSkipped) report.push(`⏸️ New guides paused (depth over breadth): ${newSkipped} new-game suggestion(s) skipped (wish list, Steam, Search Console, players). system/pipeline.newGuides turns them back on.`);
  for (const s of demand) {
    const g = await guideInfo(s.game);
    if (g.quick > 0) add({ kind: 'upgrade', game: s.game, key: g.key, searches: Math.min(400, g.quick * 6), why: `${s.playerCount} players use it; ${g.quick} quick pages to check` });
  }
  // Translations only where they're wanted: the languages players use for that game.
  for (const s of demand) {
    const g = await guideInfo(s.game);
    if (!g.published) continue;
    const used = Object.entries((s.languages || {}) as Record<string, number>)
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => LANG_BY_NAME[name])
      .filter((c): c is string => !!c && LANGS.includes(c));
    for (const lang of used) if (!g.languages.includes(lang)) add({ kind: 'translate', game: s.game, key: g.key, lang, searches: 0, why: 'players use this game in this language' });
  }
  // Featured guides in the biggest languages (PIPELINE_FEATURED_LANGS), for people searching in their own language.
  for (const name of FEATURED) {
    const g = await guideInfo(name);
    if (!g.published) continue;
    for (const lang of FEATURED_LANGS) if (!g.languages.includes(lang)) add({ kind: 'translate', game: g.info?.game || name, key: g.key, lang, searches: 0, why: 'a featured guide, for people searching in this language' });
  }

  // ---- 3. run, inside the budget ----
  // Searches are limited by money (the daily and monthly caps, through affordable()) and the pipeline's month share
  // (the flagship builds' included; players have their own reserve, searchGuard.ts).
  const shareRoom = await pipelineSearchRoom(true);
  let searchRoom = shareRoom;
  let aiRoom = AI_CAP - (state.dollars || 0);
  // ---- spending: every step is charged its real cost; the daily cap is hard (each script gets what's left as its
  // limit, and its searches are capped to fit), and one run passing RUN_ALERT dollars posts an alert ----
  let runDollars = 0, alerted = false;
  RUN.spent = () => runDollars;
  // The day's hard cap, Chicago time, rolls (owner, Nov 1 2026; budgetRules.ts): what's left of the month over the days
  // left. Each step may only spend what its lane leaves (its scripts refuse further AI calls past it).
  const DAY_CAP = rollingDayCap(AI_CAP, state.dollars - state.spend.dollars, daysLeft + 1);
  state.dayCap = DAY_CAP;
  if (!DRY) await stateRef.set({ dayCap: DAY_CAP }, { merge: true }).catch(() => {});
  const dayRoom = () => DAY_CAP - state.spend.dollars;
  const total = () => Math.min(aiRoom, dayRoom());
  // The day's order: upkeep up to its share, then the walkthrough pages (keeping translations' share), then translations,
  // then rebuilds and repairs with what's left.
  if (state.upkeep?.month !== month) state.upkeep = { month, dollars: 0 };
  if (state.upkeep.day !== today) state.upkeep = { ...state.upkeep, day: today, today: 0 };
  const upkeepLeft = () => upkeepRoom({ dayCap: DAY_CAP, monthCap: AI_CAP, spentMonth: state.upkeep.dollars, spentToday: state.upkeep.today, dayOfMonth: chicago.getDate(), daysInMonth: daysLeft + chicago.getDate() });
  let lane: 'upkeep' | 'walkthroughs' | 'rest' = 'upkeep';
  const limits = envelope(state.recovery,month,state.dollars);
  if(recovery) state.recovery=limits;
  let bucket:Bucket='upkeep';
  const withLimit = (available:number, purpose:Bucket=bucket) => recovery ? balance(limits,purpose,AI_CAP,available) : available;
  const room = () => withLimit(lane === 'upkeep' ? Math.min(total(), upkeepLeft()) : lane === 'walkthroughs' ? total() - TRANSLATE_SHARE : total());
  spendLeft = room;
  const capReached = () => (lane === 'upkeep' && total() > 0.25 ? `today's upkeep share is used` : dayRoom() <= aiRoom ? `today's $${DAY_CAP.toFixed(2)} spending cap is reached` : 'the monthly AI budget is used up');
  // Google's daily search limit (config/apiLimits): the pipeline's share of today's searches, read before each step.
  let searchDay = Infinity;
  const refreshSearchDay = async () => {
    try { searchDay = pipelineRoom(await apiLimits(), await searchesToday(true)); } catch { /* keep the last value */ }
  };
  await refreshSearchDay();
  /**
   * Searches a step may run: its own cap, what's left of the money (80% of it, the rest for tokens), and what's left of
   * the pipeline's searches today (work that needs more waits for the next run).
   */
  const affordable = (cap: number) => Math.max(0, Math.min(cap, searchDay, Math.floor((Math.max(0, room() - 0.3) * 0.8) / SEARCH_PRICE)));
  /** This run's costs, step by step, for the summary. */
  const costs: { label: string; dollars: number; searches: number }[] = [];
  const charge = async (r: { searches: number; dollars: number }, label: string) => {
    costs.push({ label, dollars: r.dollars, searches: r.searches });
    await refreshSearchDay();
    state.searches = (state.searches || 0) + r.searches;
    state.dollars = (state.dollars || 0) + r.dollars;
    state.spend.dollars += r.dollars;
    if(recovery) limits.used[bucket] += r.dollars;
    aiRoom -= r.dollars;
    runDollars += r.dollars;
    if (lane === 'upkeep') state.upkeep = { ...state.upkeep, dollars: state.upkeep.dollars + r.dollars, today: state.upkeep.today + r.dollars };
    if (!DRY) await stateRef.set({ ...(recovery ? {recovery:limits,month} : {}), spend: state.spend, upkeep: state.upkeep, dollars: state.dollars, searches: state.searches, costBasis: 'billed' }, { merge: true }).catch(() => {});
    if (!alerted && runDollars >= RUN_ALERT) {
      alerted = true;
      const msg = `⚠️ **Guide pipeline spending alert**: this run has spent $${runDollars.toFixed(2)} (alert at $${RUN_ALERT}). Today: $${state.spend.dollars.toFixed(2)} of today's $${DAY_CAP.toFixed(2)} cap; this month: $${state.dollars.toFixed(2)}.`;
      report.push(msg.replace(/^⚠️ /, '🚨 '));
      if (process.env.DISCORD_WEBHOOK_URL && !DRY)
        await fetch(process.env.DISCORD_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: msg }) }).catch((e) => console.warn(`Discord alert failed: ${e?.message}`));
    }
  };
  console.log(`Budget: ${Math.max(0, searchRoom)} searches and $${Math.max(0, aiRoom).toFixed(2)} left this month, $${Math.max(0, dayRoom()).toFixed(2)} left today. ${plan.length} candidate action(s).`);
  let changed = false, done = 0;

  // ---- 3a. decisions made on the review queue page (/admin/reviews) ----
  // Publish and unpublish happen now; fixes and rebuilds go to the front of the repair queue below.
  const queue: QueueItem[] = Array.isArray(state.carefulQueue) ? state.carefulQueue : [];
  if (!DRY) {
    // Players' mistake reports go to the nightly check (contributions.ts), and on the page if sources confirm them.
    for (const d of (await db().collection('reviewQueue').where('status', '==', 'open').where('kind', '==', 'report').get()).docs) {
      const it: any = d.data();
      if (it.key && it.page) await db().collection('contributions').add({ key: it.key, slug: it.page, page: 'area', label: String(it.pageName || it.page).slice(0, 200), kind: 'correction', text: String(it.text || '').slice(0, 1000), lang: 'en', source: 'report', status: 'pending', at: Date.now() });
      await d.ref.set({ status: 'done', resolution: it.key && it.page ? 'sent to the nightly source check' : 'names no page to check', updatedAt: Date.now() }, { merge: true });
    }
    // Players' "wrong or misleading" reports on AI answers go the same way, when the game has a guide page to check them
    // on. "Harmful" and "other" stay on the Reports tab (Store policy 11.16).
    let sentAnswers = 0, noPage = 0;
    for (const d of (await db().collection('answerReports').where('status', '==', 'open').where('reason', '==', 'wrong').get()).docs) {
      const it: any = d.data();
      const key = it.game ? gameKey(String(it.game)) : '';
      const pages = key ? (await db().collection('guides').doc(key).collection('areas').where('status', '==', 'published').get()).docs : [];
      const has = (t: unknown, n: string) => String(t || '').toLowerCase().includes(n.toLowerCase());
      const named = pages.map((p) => ({ slug: p.id, name: String(p.data().name || p.id) })).filter((p) => p.name.length >= 4).sort((a, b) => b.name.length - a.name.length);
      const page = named.find((p) => has(it.place, p.name)) || named.find((p) => has(it.question, p.name)) || named.find((p) => has(it.answer, p.name));
      if (page) {
        await db().collection('contributions').add({ key, slug: page.slug, page: 'area', label: page.name.slice(0, 200), kind: 'correction', text: String(it.comment || it.answer || '').slice(0, 1000), lang: 'en', source: 'report', status: 'pending', at: Date.now() });
        sentAnswers++;
      } else noPage++;
      await d.ref.set({ status: page ? 'actioned' : 'reviewed', resolution: page ? 'sent to the nightly source check' : 'no guide page to check it against', updatedAt: Date.now() }, { merge: true });
    }
    if (sentAnswers || noPage) report.push(`🧾 Answer reports: ${sentAnswers} sent to the source check${noPage ? `, ${noPage} with no guide page to check against` : ''}.`);
    const decided = await db().collection('reviewQueue').where('status', '==', 'queued').get();
    for (const d of decided.docs) {
      const it: any = d.data();
      const game = String(it.game || it.key);
      let resolution = '';
      if (it.action === 'publish') {
        const p = await promote(it.key);
        resolution = p ? `published as it was (${p.published} pages)` : 'nothing staged to publish';
        if (p) changed = true;
      } else if (it.action === 'unpublish') {
        const r = runScript(['scripts/guides/unpublish.ts', '--key', it.key, '--why', 'admin decision on the review queue']);
        resolution = r.ok ? 'unpublished' : 'unpublishing failed (see the job log)';
        changed = changed || r.ok;
      } else if (['fix', 'outline', 'careful'].includes(it.action)) {
        const rest = queue.filter((q) => gameKey(q.game) !== it.key);
        queue.length = 0;
        queue.push({ game, mode: it.action, approved: true, addedAt: Date.now(), why: 'admin decision on the review queue', ...(it.kind === 'report' ? { report: `${it.pageName ? `on the page "${it.pageName}": ` : ''}${it.text}` } : {}) }, ...rest);
        resolution = `handed to the repair queue (${it.action})`;
      }
      await d.ref.set({ status: 'done', resolution, updatedAt: Date.now() }, { merge: true });
      report.push(`🗂️ review queue: ${it.action} **${game}**: ${resolution}.`);
    }
  }

  // ---- 3b. the repair queue (state.carefulQueue): careful builds, fixes and outline rebuilds, through the review gate ----
  // Thin quick guides and games quick mode can't do get careful builds (newest games first); admin decisions and the
  // guide-review plan add fixes and outline rebuilds. Every item is built into a staged copy (repair.ts) and goes live
  // only if it passes review; a failure goes to the review queue instead. Careful items use their own daily search
  // allowance (PIPELINE_QUEUE_DAILY_SEARCHES) and keep the app-wide player reserve; an item that doesn't fit waits
  // for the next run, and a careful build that stops at its search cap continues on the next run. The queue stops
  // after PIPELINE_QUEUE_MINUTES so the rest of the run still fits in the job's time limit.
  // ---- 3b'. player corrections (scripts/guides/corrections.ts): reports from conversations, checked against sources
  // (up to 8 searches an entry, within the player reserve) and written into the guides through the review gate ----
  // ---- 3a''. The monthly guide report (scripts/guides/blueprint.ts --monthly): per guide with a blueprint, Search
  // Console by section, grounding misses and corrections, with proposed blueprint updates; once a month, from the 2nd.
  const reportMonth = (() => { const n = new Date(); return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), 0)).toISOString().slice(0, 7); })(); // the month that ended
  if (!DRY && new Date().getUTCDate() >= 2 && state.blueprintReport !== reportMonth && room() >= 0.25) {
    const bp = runScript(['scripts/guides/blueprint.ts', '--monthly']);
    await charge(bp, 'Monthly guide report');
    if (bp.ok) state.blueprintReport = reportMonth;
  }
  // ---- 3a'. Search Console, weekly (scripts/pipeline/searchConsole.ts): the pull, the summary, page checks and the
  // plan (repairs queued only when SEARCH_CONSOLE_REPAIRS=on), the wish list from searches and the Discord summary ----
  if (!DRY && Date.now() - Number(state.searchConsoleAt || 0) > 6.5 * DAY && room() >= 0.25) {
    const sc = runScript(['scripts/pipeline/searchConsole.ts', '--weekly']);
    await charge(sc, 'Search Console weekly');
    if (sc.ok) state.searchConsoleAt = Date.now();
    // Compendium demand (no AI cost): each entity page's impressions and in-app questions, and the planned pages', for
    // the rollout's order.
    const cd = runScript(['scripts/pipeline/scCompendium.ts']);
    // IGDB (no AI cost): each guide's game data and images from IGDB's data dumps (scripts/pipeline/igdb.ts).
    const ig = runScript(['scripts/pipeline/igdb.ts']);
    report.push(ig.ok ? `🖼️ ${(ig.out.match(/igdb: [^\n]+/) || ['IGDB data refreshed'])[0]}` :'⚠️ IGDB refresh failed (see the job log); guides keep last week’s images.');
    if (ig.ok) changed = true;
    // Steam store art paths (capsule, library art; scripts/pipeline/steamArt.ts), no AI cost.
    const sa = runScript(['scripts/pipeline/steamArt.ts']);
    if (!sa.ok) report.push('⚠️ Steam art refresh failed (see the job log); guides keep their saved paths.');
    if (!cd.ok) report.push('⚠️ Compendium demand refresh failed (see the job log); the rollout keeps the previous order.');
    report.push(`${sc.ok ? '🔎' : '⚠️'} ${sc.summary || 'Search Console pull failed (see the job log)'}`);
    // New entity pages by demand go live with this run's publish.
    if (/[1-9]\d* entity page\(s\) published/.test(sc.summary || '')) changed = true;
    // Its repairs may have joined the queue.
    const fresh: any = (await stateRef.get()).data() || {};
    if (Array.isArray(fresh.carefulQueue)) { queue.length = 0; queue.push(...fresh.carefulQueue); state.carefulQueue = fresh.carefulQueue; }
  }
  bucket='repairs';
  let correctionSearches = 0;
  if (!DRY && room() >= 0.25) {
    const cRoom = affordable(Math.min(120, shareRoom));
    if (cRoom >= 8) {
      const c = runScript(['scripts/guides/corrections.ts', '--max-searches', String(cRoom)]);
      correctionSearches = c.searches;
      await charge(c, 'corrections');
      if (/[1-9]\d* applied/.test(c.summary)) changed = true;
      if (!/^corrections: 0 verified, 0 applied, 0 dismissed, 0 waiting/.test(c.summary)) report.push(`${c.ok ? '🧭' : '⚠️'} ${c.summary || 'corrections check failed (see the job log)'}`);
    }
  }
  // ---- the website's "Recent updates": new app releases (GitHub) join the list, then show with the next publish ----
  if (!DRY) {
    const cl = runScript(['scripts/pipeline/changelog.ts']);
    if (/[1-9]\d* new/.test(cl.summary || cl.out || '')) changed = true;
    if (!cl.ok) report.push('⚠️ Updating the website\'s release list failed (see the job log).');
  }
  // ---- 3b''. players' suggestions ("Suggest an edit", contributions.ts): checked against sources for the owner's
  // approval on /admin/reviews; approved ones that a rebuilt page now states are marked absorbed ----
  if (!DRY && room() >= 0.2) {
    const sg = runScript(['scripts/guides/contributions.ts', '--max', '30']);
    await charge(sg, 'suggestions');
    if (sg.summary && !/^suggestions: 0 checked, 0 waiting for approval, 0 now/.test(sg.summary)) report.push(`${sg.ok ? '✍️' : '⚠️'} ${sg.summary || 'suggestions check failed (see the job log)'}`);
    // The owner's pipeline items that sources confirmed go on their pages now.
    if (/yours: [1-9]\d* applied/.test(sg.summary || '')) changed = true;
  }
  // ---- 3b'''. the guides improve themselves (scripts/guides/autoImprove.ts; owner, Oct 29 2026): players' questions (the
  // site's and the app's) and the pipeline's own checks turned into checked changes, no approval; at most 20 a night (5
  // deleting or replacing), each logged on /admin/asked with an undo; config/autoImprove.nightlyDollars of the budget, and
  // its own monthly cap (monthlyDollars, $10): reached, it stops until the 1st and Monday's summary says so ----
  if (!DRY && room() >= 0.2) {
    const ai = runScript(['scripts/guides/autoImprove.ts']);
    await charge(ai, 'improvements');
    if (ai.summary && !/^improvements: (0 change|paused)/.test(ai.summary)) report.push(`${ai.ok ? '🔧' : '⚠️'} ${ai.summary || 'improvements failed (see the job log)'}`);
    if (/^improvements: [1-9]/.test(ai.summary || '')) changed = true;
  }
  // ---- clearer search titles (owner, Nov 3 2026; searchTitles.ts): about $0.02 a night, no searches, ahead of the steps
  // that can use up the day. Each change is compared after 28 days and put back if clicks dropped ----
  lane = 'rest';
  bucket='demand';
  if (!DRY && trafficOK && room() >= STEP_MARGIN + 0.05) {
    const stl = runScript(['scripts/pipeline/searchTitles.ts']);
    await charge(stl, 'search titles');
    if (!stl.ok) report.push('⚠️ Search titles failed (see the job log); tried again next run.');
    else if (!/^search titles: 0 rewritten, 0 refused, 0 kept, 0 put back/.test(stl.summary)) report.push(`🔤 ${stl.summary}`);
    if (/[1-9]\d* (rewritten|put back)/.test(stl.summary)) changed = true;
  }
  lane = 'upkeep';
  // ---- the walkthrough pages, after upkeep and before everything else (owner, Nov 1 2026): the site audit's November
  // content work (roadmap 22, novemberWork.ts), paid from this pipeline's November cap, with its upkeep lane first; what it
  // spends is charged here. After November 2026 only its upkeep and the unchecked pages people find in Google (owner,
  // Nov 7 2026: the traffic pages stay first in December). ----
  try {
    const { runAuditWork } = await import('../guides/novemberWork');
    lane = 'walkthroughs';
    const left = room();
    if (!DRY && left >= WALK_START) {
      const aw = await runAuditWork(left, Math.max(0, withLimit(upkeepLeft(),'upkeep')), recovery);
      bucket='upkeep';
      lane = 'upkeep';
      if (aw.upkeep > 0) await charge({ dollars: aw.upkeep, searches: 0 }, 'November upkeep');
      lane = 'walkthroughs';
      bucket='demand';
      if (aw.dollars > aw.upkeep || aw.searches > 0) await charge({ dollars: aw.dollars - aw.upkeep, searches: aw.searches }, 'November walkthroughs');
      for (const l of aw.lines) report.push(l);
    }
  } catch (e: any) {
    console.warn(`November site work skipped: ${e?.message}`);
  }
  lane = 'rest';

  bucket='upkeep';
  // ---- 3d. translations kept in sync: a guide whose pages changed (repairs, missables, Key fights, corrections,
  // rebuilds: promote.ts marks translationsDue) gets just the changed pages retranslated, in the languages it's already
  // translated into (translate-guide.ts redoes only pages newer than their translation). New languages are still only
  // added where players use them or the guide is featured (step 3 above). ----
  if (!DRY) {
    const due = (await db().collection('guides').where('translationsDue.at', '>', 0).get()).docs.filter((d) => !d.id.endsWith('--next'));
    let synced = 0, pages = 0, cost = 0;
    for (const d of due) {
      const info: any = d.data();
      const langs: string[] = Array.isArray(info.languages) ? info.languages : [];
      if (!langs.length) {
        await d.ref.set({ translationsDue: null }, { merge: true });
        continue;
      }
      if (room() < 0.25) {
        report.push(`⏳ translations: ${due.length - synced} guide(s) wait for the next run (${capReached()}).`);
        RUN.stoppedBy = capReached();
        break;
      }
      const r = runScript(['scripts/guides/translate-guide.ts', '--game', String(info.game || d.id), '--lang', langs.join(',')]);
      await charge(r, `translations ${info.game || d.id}`);
      cost += r.dollars;
      if (r.ok) {
        await d.ref.set({ translationsDue: null }, { merge: true });
        synced++;
        pages += Number((r.summary.match(/^(\d+) page translation/) || [])[1] || 0);
        changed = true;
      } else report.push(`⚠️ translations **${info.game || d.id}** (${langs.join(', ')}): the update failed; tried again next run.`);
    }
    if (synced) report.push(`🌍 translations kept in sync: ${synced} guide(s), ${pages} page translation(s), ≈ $${cost.toFixed(2)}.`);
  }

  // The translation gaps, a little each night (owner, Nov 1 2026; translateBackfill.ts), with what keeping the others in
  // sync left of translations' share: shows with the next publish.
  if (!DRY) {
    try {
      const { translationGaps } = await import('../guides/translateBackfill');
      const { gaps } = await translationGaps();
      let share = Math.min(TRANSLATE_SHARE, room()), spentOn = 0, pages = 0;
      const did: string[] = [];
      const before = spendLeft;
      for (const g of gaps.slice(0, 4)) {
        if (share < 0.1) break;
        const left = share;
        spendLeft = () => Math.min(room(), left + STEP_MARGIN);
        const r = runScript(['scripts/guides/translate-guide.ts', '--game', g.game, '--lang', g.lang, '--max-dollars', left.toFixed(2), '--official']);
        spendLeft = before;
        await charge(r, `translation backfill ${g.game} → ${g.lang}`);
        share -= r.dollars;
        spentOn += r.dollars;
        const n = Number((r.summary.match(/(\d+) page translation/) || [])[1] || 0);
        pages += n;
        if (n) did.push(`${shortName(g.game)} → ${g.lang}`);
      }
      if (pages) await db().collection('system').doc('editor').set({ dirtyAt: Date.now() }, { merge: true });
      report.push(`🌐 Translations: ${pages} page(s), $${spentOn.toFixed(2)} (${did.join(', ') || 'nothing done'}); ${gaps.length} guide and language pair(s) still to finish.`);
    } catch (e: any) {
      console.warn(`Translation backfill skipped: ${e?.message}`);
    }
  }

  // ---- rebuilds and repairs, with what's left of the day ----
  let queueRoom = Math.min(QUEUE_DAILY, shareRoom) - correctionSearches;
  const waiting: QueueItem[] = [];
  const queueStart = Date.now();
  if (paused && queue.length) report.push(`⏸️ Repair queue paused (${queue.length} waiting, careful builds too); delete system/pipeline.queuePaused to resume.`);
  // Guides in the flagship programme (system/flagship) get their pages rebuilt there: their page passes leave the queue.
  const flagship: any = (await db().collection('system').doc('flagship').get()).data() || {};
  const flagKeys = new Set<string>((flagship.guides || []).filter((g: any) => flagship.progress?.[g.key]?.phase !== 'done').map((g: any) => g.key));
  // The core guides (core.ts) rebuild every page with the evidence method: their page repairs are covered too.
  const core: any = (await db().collection('system').doc('core').get()).data() || {};
  if (core.approved) for (const k of (core.guides || []) as string[]) if (!core.perGuide?.[k]?.done) flagKeys.add(k);
  // New guides paused: careful builds of games that have no live guide wait in the queue.
  const live = new Set<string>();
  if (!NEW_GUIDES || recovery) {
    for (const q of queue) {
      const k = gameKey(q.game);
      if ((await db().collection('guides').doc(k).collection('areas').where('status', '==', 'published').limit(1).get()).size) live.add(k);
    }
    const newOnes = queue.filter((q) => !live.has(gameKey(q.game)));
    if (!NEW_GUIDES && newOnes.length) {
      queue.splice(0, queue.length, ...queue.filter((q) => live.has(gameKey(q.game))));
      waiting.push(...newOnes);
      report.push(`⏸️ ${newOnes.length} queued build(s) of new games wait while new guides are paused (${[...new Set(newOnes.map((q) => q.game))].slice(0, 5).join(', ')}).`);
    }
  }
  const covered = queue.filter((q) => flagKeys.has(gameKey(q.game)) && ['fights', 'missables', 'info', 'queries'].includes(q.mode));
  if (covered.length) {
    queue.splice(0, queue.length, ...queue.filter((q) => !covered.includes(q)));
    report.push(`🏰 ${covered.length} repair(s) dropped from the queue: the flagship build covers ${[...new Set(covered.map((q) => q.game))].join(', ')}.`);
  }
  const held = hold ? queue.filter((q) => !q.approved) : [];
  // December 2026: the Fast/Flash cost review before Gemini 3.8 Flash and both voices double in price on Jan 1, 2027
  // (docs/ROADMAP.md, Running the business). Every run in December until system/pipeline.flashCostReviewDone is set.
  {
    const today = new Date().toISOString().slice(0, 10);
    if (today >= '2026-12-01' && today < '2027-01-01' && !state.flashCostReviewDone) {
      RUN.head.push(`📅 Before Jan 1: Flash and both read-aloud voices double in price. Review Fast/Flash costs: the monthly cost at current usage with the new prices, and options (allowances, Premium price, or a cheaper model tested with scripts/evals/model-compare).`);
    }
  }
  // The core programme's order by demand (system/core.guides), re-ranked on the month's first run: Search Console
  // impressions over 30 days plus players' questions (demandReport.ts); complete guides stay first, deferred ones
  // (system/core.deferred) stay out until the owner puts them back. The new order goes at the top of the summary.
  try {
    const coreRef = db().collection('system').doc('core');
    const cs: any = (await coreRef.get()).data() || {};
    if (Array.isArray(cs.guides) && cs.guides.length && cs.rankedMonth !== month) {
      const dm = await guideDemand();
      const done = new Set<string>((cs.guides as string[]).filter((k) => cs.perGuide?.[k]?.done));
      const deferred = new Set<string>((cs.deferred || []).map(String));
      const order = rankByDemand(cs.guides, done, deferred, dm.guides);
      await coreRef.set({ guides: order, rankedMonth: month, rankedAt: Date.now() }, { merge: true });
      const nameOf = async (k: string) => shortName(String((await db().collection('guides').doc(k).get()).data()?.game || k));
      const open: string[] = [];
      for (const k of order.filter((x) => !done.has(x))) open.push(`${await nameOf(k)} ${demandScore(dm.guides[k])}`);
      const def: string[] = [];
      for (const k of deferred) def.push(`${await nameOf(k)} ${demandScore(dm.guides[k])}`);
      RUN.head.push(`🔀 Core guides re-ranked for ${new Date().toLocaleString('en-US', { month: 'long', timeZone: 'UTC' })} by demand (${dm.from} to ${dm.to}: search impressions + ${QUESTION_WEIGHT} × players' questions): ${open.join(', ') || 'none left'}.${def.length ? ` Deferred: ${def.join(', ')} (put one back in system/core.guides to build it).` : ''}`);
    }
  } catch (e: any) {
    console.warn(`Core re-rank skipped: ${e?.message}`);
  }
  // "Spot it" (roadmap item 7, 0.5.8): its weekly numbers and hit rate, on Mondays for the first four weeks after its
  // first use (spotStats/{day}, and 👎 "marker" reports on its results in answerFeedback).
  try {
    const now = new Date();
    if (now.getUTCDay() === 1) {
      const first = (await db().collection('spotStats').orderBy(FieldPath.documentId()).limit(1).get()).docs[0]?.id;
      if (first && now.getTime() - Date.parse(`${first}T00:00:00Z`) <= 35 * 86_400_000) {
        const line = await spotWeekLine(now);
        if (line) RUN.head.push(line);
      }
    }
  } catch (e: any) {
    console.warn('[run] Spot it numbers:', e?.message);
  }
  if (daysLeft < 7 && !nextCapSet) RUN.head.push(`📅 Before ${nextName} 1: set ${nextName}'s pipeline cap. Without one it falls back to the default $${env('PIPELINE_MONTHLY_AI_DOLLARS', 10)} a month (this month: $${AI_CAP}).`);
  if (holdPendingDecision && (daysLeft < 7 || (state.queueHold?.until && month >= String(state.queueHold.until)))) RUN.head.push(`📅 Decide which held repairs to approve (${held.length} waiting). The repair queue stays on hold until you do; it won't resume on ${state.queueHold?.until && month < String(state.queueHold.until) ? `${nextName} 1` : 'its own'}.`);
  // Repairs the owner left out when deciding (system/pipeline.queueParked): never run, listed until they decide.
  if (Array.isArray(state.queueParked) && state.queueParked.length && new Date().getUTCDay() === 1) {
    report.push(`🅿️ ${state.queueParked.length} repair(s) parked by the owner, not run: ${state.queueParked.slice(0, 6).map((q: QueueItem) => q.game).join(', ')}${state.queueParked.length > 6 ? '…' : ''} (system/pipeline.queueParked).`);
  }
  if (held.length) {
    queue.splice(0, queue.length, ...queue.filter((q) => q.approved));
    report.push(`⏸️ Repairs on hold until ${state.queueHold.until}: ${held.length} waiting, ${queue.length} approved run.${state.queueHold.why ? ` Why: ${state.queueHold.why}.` : ''}`);
  }
  // The owner's total for the repairs they approved (queueHold.approvedDollars, Oct 28 2026: $15 inside the month's
  // cap): what's left of it is each approved repair's hard limit, and none starts with less than $0.25 left.
  const approvedBudget = Number(state.queueHold?.approvedDollars);
  const approvedLeft = () => (Number.isFinite(approvedBudget) ? approvedBudget - Number(state.queueHold?.approvedSpent || 0) : Infinity);
  let approvedStopNoted = false, rebuildsWait = false;
  /** A failed repair: the old content stays, it comes back in a week, and a second failure stops it (listed on Mondays). */
  const failedTry = (item: QueueItem, action: string, why: string) => {
    const r = afterFailedTry(item);
    if (r.stopped) state.repairStopped = [...(state.repairStopped || []), { game: item.game, mode: action, at: Date.now(), why: why.slice(0, 200) }];
    else waiting.push(r.item);
    report.push(`⚠️ queue ${action} **${item.game}**: ${why}${r.stopped ? `; failed ${r.item.tries} times, stopped (listed on Mondays)` : `; tried again in ${RETRY_DAYS} days`}.`);
  };
  if ((state.repairStopped || []).length && new Date().getUTCDay() === 1) {
    report.push(`🛑 Repairs stopped after ${MAX_TRIES} failed tries, old content kept: ${state.repairStopped.map((x: any) => `${x.game} (${x.mode})`).join(', ')}.`);
  }
  if(recovery) {
    // Explicit owner decisions always stay first. Prefer missing facts, then actual visits.
    const rank = (q:QueueItem) => q.approved ? 0 : !live.has(gameKey(q.game)) ? 4 :
      ['missables','fix','info','fights'].includes(q.mode) ? 1 : q.mode==='queries' ? 2 : 3;
    queue.sort((a,b)=>rank(a)-rank(b)||byTraffic(traffic.get(gameKey(a.game)),traffic.get(gameKey(b.game))));
  }
  while (queue.length && !DRY && !paused) {
    const item = queue.shift()!;
    bucket=bucketFor(item.mode,live.has(gameKey(item.game)));
    if(recovery && total()>=0.25 && room()<0.25){waiting.push(item);continue;}
    // Failed recently: tried again later (owner, Nov 1 2026).
    if (Number(item.retryAfter || 0) > Date.now()) { waiting.push(item); continue; }
    if (item.approved && approvedLeft() < 0.25) {
      waiting.push(item);
      if (!approvedStopNoted) report.push(`⏸️ Approved repairs stopped at the owner's $${approvedBudget.toFixed(2)} ($${Number(state.queueHold?.approvedSpent || 0).toFixed(2)} spent); the rest wait for a new approval.`);
      approvedStopNoted = true;
      continue;
    }
    const action = item.mode === 'quick' ? 'outline' : item.mode;
    // Careful builds, and outline rebuilds of new releases (careful too), need real search room; fixes and quick
    // rebuilds search little (spot-checks, careful pages of new games).
    const big = action === 'careful' || action === 'extend' || action === 'upgrade' || !!item.newRelease;
    const whole = big || action === 'outline';
    const need = big ? QUEUE_MIN : 60;
    if (room() < 0.25 || Date.now() - queueStart > QUEUE_MINUTES * 60_000) {
      if (room() < 0.25) { report.push(`⏸️ Repair queue stopped: ${capReached()}.`); RUN.stoppedBy = capReached(); }
      waiting.push(item, ...queue);
      queue.length = 0;
      break;
    }
    // A rebuild only starts if its worst case fits; smaller repairs behind it still can.
    if (whole && room() < BIG_STEP_MIN) {
      if (!rebuildsWait) report.push(`⏸️ Rebuilds wait: a rebuild's worst case ($${BIG_STEP_MIN}) doesn't fit the $${room().toFixed(2)} left today.`);
      rebuildsWait = true;
      waiting.push(item);
      continue;
    }
    if (queueRoom < need || affordable(need) < need) {
      waiting.push(item);
      continue;
    }
    // Key fights search one call a page (a big guide needs about 300): the careful cap, without needing careful room.
    const budgetLeft = item.approved ? approvedLeft() : Infinity;
    const cap = Math.min(
      affordable(big || ['fights', 'missables', 'queries', 'info'].includes(action) ? Math.min(QUEUE_CAREFUL_SEARCHES, queueRoom) : Math.min(200, queueRoom)),
      Number.isFinite(budgetLeft) ? Math.floor((Math.max(0, budgetLeft - 0.3) * 0.8) / SEARCH_PRICE) : Infinity,
    );
    console.log(`\n▶ queue ${action} ${item.game} (up to ${cap} searches${Number.isFinite(budgetLeft) ? `, $${budgetLeft.toFixed(2)} of the approved total left` : ''})`);
    const before = spendLeft;
    if (Number.isFinite(budgetLeft)) spendLeft = () => Math.min(room(), budgetLeft);
    const r = runScript(['scripts/guides/repair.ts', '--game', item.game, '--action', action, '--max-searches', String(cap), ...(item.report ? ['--report', item.report] : []), ...(item.regate ? ['--regate'] : [])]);
    spendLeft = before;
    await charge(r, `queue ${item.regate ? 're-gate ' : ''}${action} ${item.game}`);
    if (item.approved && Number.isFinite(approvedBudget)) {
      state.queueHold = { ...state.queueHold, approvedSpent: Number(state.queueHold?.approvedSpent || 0) + r.dollars };
      await db().collection('system').doc('pipeline').set({ queueHold: state.queueHold }, { merge: true });
    }
    queueRoom -= r.searches;
    const g = await guideInfo(item.game);
    guideCache.delete(g.key);
    const gate = (r.out.match(/^Gate: [^\n]*/m) || [''])[0];
    if (wasLocked(r)) {
      // Another process (the flagship job, a manual run) is working on this guide: nothing was done; next run.
      waiting.push(item);
    } else if (searchDayHit(r)) {
      // The pipeline's searches for today ran out mid-step: what it built is kept; the rest waits for the next run.
      waiting.push(item);
      report.push(`⏳ queue ${action} **${item.game}**: today's pipeline searches ran out; continues next run.`);
    } else if (/^Gate: passed/.test(gate)) {
      changed = true;
      const fresh = await guideInfo(item.game);
      guideCache.delete(g.key);
      if (action === 'careful') {
        await db().collection('guides').doc(g.key).set({ pipeline: { ...fresh.pipeline, carefulBuilt: Date.now(), ...(item.newRelease ? { newRelease: true, builtAt: fresh.pipeline.builtAt || Date.now() } : {}) } }, { merge: true });
      }
      report.push(`✅ queue ${action} **${item.game}**: ${gate.replace(/^Gate: /, '')}`);
      // Its achievement guide, searched (the AI doesn't know new games well enough for quick tips).
      if (!fresh.hasAch && fresh.info?.appId && queueRoom >= 30 && affordable(30) >= 30) {
        const a = runScript(['scripts/guides/achievements.ts', '--game', item.game, '--max-searches', String(affordable(Math.min(120, queueRoom)))]);
        await charge(a, `achievements ${item.game}`);
        queueRoom -= a.searches;
        report.push(`${a.ok ? '✅' : '⚠️'} achievements **${item.game}**: ${a.summary || (a.ok ? '' : 'failed (see the job log)')}`.trim());
      }
    } else if (/^Repair: blocked/m.test(r.out)) {
      // Another rebuild of this guide is staged (one waiting for a decision, say): nothing was written or searched.
      waiting.push(item);
      report.push(`⏸️ queue ${action} **${item.game}**: ${((r.out.match(/^Repair: blocked: ([^\n]*)/m) || [])[1] || 'waits for another staged rebuild').replace(/;.*$/, '')}; nothing searched.`);
    } else if (/^Gate: waiting/m.test(r.out)) {
      // A careful build's gate needs the Pro reviewer, whose daily requests are used up: reviewed on the next run.
      waiting.push(item);
      report.push(`⏳ queue ${action} **${item.game}**: built; its review waits for tomorrow's Pro reviewer requests.`);
    } else if (/continues on the next run/.test(r.out)) {
      waiting.push(item);
      report.push(`⏳ queue ${action} **${item.game}**: built up to its search cap; continues next run.`);
    } else if (/^Gate: failed/.test(gate)) {
      failedTry(item, action, gate.replace(/^Gate: /, ''));
    } else if (/^Gate: skipped/.test(gate)) {
      report.push(`➖ queue ${action} **${item.game}**: ${gate.replace(/^Gate: /, '')}`);
    } else {
      failedTry(item, action, 'the repair failed (see the job log)');
    }
  }
  state.carefulQueue = [...waiting, ...queue, ...held];
  if (state.carefulQueue.length) report.push(`⏳ Repair queue: ${state.carefulQueue.length} waiting (next: ${state.carefulQueue[0].game}).`);
  searchRoom = await pipelineSearchRoom(true);
  // Wish-list guides have their own slots, so the long queue of achievement guides doesn't hold them back; slots the
  // wish list can't fill (it ran out) go to everything else.
  const otherSlots = MAX_ACTIONS - Math.min(WISH_SLOTS, plan.filter((a) => a.wish).length);
  let others = 0;
  if(recovery) plan.sort((a,b)=>Number(!!b.wish)-Number(!!a.wish)||byTraffic(traffic.get(a.key),traffic.get(b.key)));
  for (const a of plan) {
    bucket=bucketFor(a.kind);
    if(recovery && total()>=0.25 && room()<0.25)continue;
    if (done >= MAX_ACTIONS) break;
    if (!a.wish && others >= otherSlots) continue;
    if (room() < 0.25) {
      report.push(`Stopped: ${capReached()}.`);
      RUN.stoppedBy = capReached();
      break;
    }
    // Careful builds wait with the repair queue while it's paused.
    if (paused && (a.kind === 'build-checked' || a.kind === 'revisit' || a.kind === 'upgrade')) continue;
    // On hold: no new careful builds or upgrades, and no searched achievement guides.
    if (hold && (a.kind === 'build-checked' || a.kind === 'revisit' || a.kind === 'upgrade' || a.kind === 'achievements')) continue;
    if (['build', 'build-checked', 'revisit', 'upgrade'].includes(a.kind) && room() < BIG_STEP_MIN) continue;
    if (a.searches > 0 && (a.searches > searchRoom || affordable(a.searches) < Math.min(a.searches, 30))) continue; // try cheaper actions instead
    console.log(`\n▶ ${a.kind} ${a.game}${a.lang ? ` (${a.lang})` : ''}: ${a.why}`);
    if (DRY) {
      report.push(`(dry run) would ${a.kind} ${a.game}${a.lang ? ` → ${a.lang}` : ''}: ${a.why}`);
      done++;
      if (!a.wish) others++;
      continue;
    }
    let r = { ok: false, searches: 0, dollars: 0, summary: '', out: '' };
    const g = await guideInfo(a.game);
    const guideRef = db().collection('guides').doc(g.key);
    if (a.kind === 'build') {
      // A new guide: quick, staged and reviewed (repair.ts outline), live only if it passes. A game too new for quick
      // mode, or one that comes out thin, gets a careful build from the repair queue.
      r = runScript(['scripts/guides/repair.ts', '--game', a.game, '--action', 'outline', '--quick-only']);
      if (!wasLocked(r)) await guideRef.set({ pipeline: { ...g.pipeline, quickTried: true, builtAt: Date.now() } }, { merge: true });
      const tooNew = /Not built: released/.test(r.out);
      const thin = /^Gate: failed \((\d+, only|nothing)/m.test(r.out) || /^Gate: failed.*rebuild careful/m.test(r.out);
      if (tooNew || thin) {
        const q: QueueItem[] = state.carefulQueue;
        if (!q.some((x) => gameKey(x.game) === g.key)) q.push({ game: a.game, mode: 'careful', addedAt: Date.now(), why: tooNew ? 'too new for a quick guide' : 'the quick guide came out thin or unreliable' });
        report.push(`${a.game}: ${tooNew ? 'too new for a quick guide' : 'the quick guide didn\'t pass review'}, so it isn't published; queued for a careful build.`);
      }
    } else if (a.kind === 'build-checked' || a.kind === 'revisit') {
      // A new release, built (or, 3 weeks on, extended) with research in a staged copy, through the review gate.
      const cap = affordable(Math.min(a.searches, Math.max(50, searchRoom)));
      r = runScript(['scripts/guides/repair.ts', '--game', a.game, '--action', a.kind === 'revisit' ? 'extend' : 'careful', '--max-searches', String(cap)]);
      if (!wasLocked(r)) await guideRef.set({ pipeline: { ...g.pipeline, newRelease: g.pipeline.newRelease || a.kind === 'build-checked', builtAt: g.pipeline.builtAt || Date.now(), ...(a.kind === 'revisit' ? { revisited: Date.now() } : {}) } }, { merge: true });
      if ((/continues on the next run/.test(r.out) || /^Gate: waiting/m.test(r.out) || searchDayHit(r)) && !state.carefulQueue.some((x: QueueItem) => gameKey(x.game) === g.key))
        state.carefulQueue.push({ game: a.game, mode: a.kind === 'revisit' ? 'extend' : 'careful', newRelease: true, addedAt: Date.now(), why: 'a new release; its careful build continues (or waits for the Pro reviewer)' });
    } else if (a.kind === 'upgrade') {
      r = runScript(['scripts/guides/repair.ts', '--game', a.game, '--action', 'upgrade', '--max-searches', String(affordable(Math.min(a.searches, Math.max(50, searchRoom))))]);
      // Its gate waits for the Pro reviewer: the queue reviews it on the next run.
      if (/^Gate: waiting/m.test(r.out) && !state.carefulQueue.some((x: QueueItem) => gameKey(x.game) === g.key))
        state.carefulQueue.push({ game: a.game, mode: 'upgrade', addedAt: Date.now(), why: 'upgraded; its review waits for the Pro reviewer' });
    } else if (a.kind === 'achievements') {
      r = runScript(['scripts/guides/achievements.ts', '--game', a.game, '--max-searches', String(affordable(Math.min(120, Math.max(30, searchRoom))))]);
      // Not every game has Steam achievements; don't keep retrying one that failed.
      if (!r.ok && !wasLocked(r) && !searchDayHit(r)) await guideRef.set({ pipeline: { ...g.pipeline, achTried: Date.now() } }, { merge: true });
    } else if (a.kind === 'translate') {
      r = runScript(['scripts/guides/translate-guide.ts', '--game', a.game, '--lang', a.lang!]);
    }
    await charge(r, `${a.kind} ${a.game}${a.lang ? ` → ${a.lang}` : ''}`);
    searchRoom -= r.searches;
    // Locked by another process, or stopped by today's search limit: nothing recorded; it comes up again next run.
    if (wasLocked(r) || searchDayHit(r)) {
      if (searchDayHit(r)) report.push(`⏳ ${a.kind} **${a.game}**: today's pipeline searches ran out; continues next run.`);
      guideCache.delete(g.key);
      continue;
    }
    changed = changed || r.ok;
    done++;
    if (!a.wish) others++;
    report.push(`${r.ok ? '✅' : '⚠️'} ${a.kind} **${a.game}**${a.lang ? ` → ${a.lang}` : ''}: ${a.why}. ${r.summary || (r.ok ? '' : 'failed (see the job log)')}`.trim());
    guideCache.delete(g.key);
  }
  // Why the pipeline's own queue did nothing: its budget, or nothing it may run (repairs on hold, new guides paused).
  if (!done) report.push(aiRoom > 0.25 && dayRoom() > 0.25 ? `Nothing for the pipeline's own queue to run${hold ? ' (repairs on hold' : ''}${hold && !NEW_GUIDES ? ', new guides paused)' : hold ? ')' : !NEW_GUIDES ? ' (new guides paused)' : ''}.` : `The pipeline's own queue stopped: ${capReached()}.`);

  // The website marked as needing publication (the owner's editor and picture tools, undo, and the flagship and core
  // programmes, which no longer publish themselves since Dec 14 2026): published tonight. The mark clears only once
  // Netlify has deployed (sitePending.ts), so a failed rebuild or deploy leaves it for the next run.
  const siteState = await readSiteState(db());
  if (sitePending(siteState)) changed = true;

  // ---- 4. publish and deploy ----
  // One publish and deploy at a time (this run, a manual publishSite.ts): waits up to 15 minutes for the site lock.
  const siteLock = changed && !DRY ? await waitForGuideLock(SITE_LOCK, 'publish and deploy', 15 * 60_000) : null;
  if (siteLock && isRefusal(siteLock)) {
    report.push(`🔒 ${lockedLine(siteLock, 'The website')}`);
  } else if (changed && !DRY) {
    runScript(['scripts/guides/steam-ids.ts']); // new guides get their Steam id (for game art); no AI, no cost
    const p = runScript(['scripts/guides/publish.ts']);
    report.push(p.ok ? '🌐 Website rebuilt.' : '⚠️ Rebuilding the website failed (see the job log).');
    if (p.ok) {
      const oe = (p.out.match(/Owner edits: [^\n]+/) || [])[0];
      if (oe) report.push(`✏️ ${oe}`);
    }
    if (p.ok && process.env.NETLIFY_AUTH_TOKEN && process.env.NETLIFY_SITE_ID) {
      try {
        const n = await deployToNetlify('Marketing_Website_Files', process.env.NETLIFY_SITE_ID, process.env.NETLIFY_AUTH_TOKEN);
        report.push(`🚀 Deployed to Netlify (${n.uploaded} changed file(s) uploaded).`);
        await settlePublish(db(), siteState, true);
        // Every compendium link on the live site (a compendium link should never lead to a missing page).
        const { checkCompendiumLinks } = await import('./linkCheck');
        const lc = await checkCompendiumLinks();
        state.linkCheck = { at: Date.now(), checked: lc.checked, broken: lc.broken.slice(0, 50), by: 'pipeline' };
      } catch (e: any) {
        report.push(`⚠️ Netlify deploy failed: ${e?.message}`);
      }
    } else if (p.ok) report.push('(Netlify settings missing, so the site was rebuilt but not deployed.)');
  }
  if (siteLock && !isRefusal(siteLock)) await siteLock.release();
  // The fact database (records.ts, roadmap 29): brought in step with what was just published. No AI, no cost; only
  // changed records are written. Nothing reads it yet; Monday's summary counts it.
  if (changed && !DRY) {
    const r = runScript(['scripts/guides/recordsImport.ts']);
    if (!r.ok) report.push('⚠️ Updating the fact database failed (see the job log).');
  }
  // The guide improvement fund (owner, Nov 15 2026: $150, hard stop): the fact check (recordsVerify.ts, --recheck so
  // facts with stored sources are rechecked without new searches) across every guide, most-searched pages first, with
  // the search room the pipeline leaves; paid from system/improveFund { budget, spent, nightly }, not the pipeline's cap.
  // The results go live with the next night's publish.
  if (!DRY) {
    // First (living database step 2, owner Nov 16 2026): the facts a 👎 flagged, each checked whole against its wiki
    // article, else one search (numericRecheck.ts --queue): $0.50 a night at most, from the same fund.
    try {
      const fund: any = (await db().collection('system').doc('improveFund').get()).data() || {};
      const left = Number(fund.budget || 0) - Number(fund.spent || 0);
      const queued = (await db().collectionGroup('recheck').limit(1).get()).size;
      if (queued && fund.recheck !== false && left > 0.25) {
        const r = spawnSync('npx', ['tsx', 'scripts/guides/numericRecheck.ts', '--queue', '--max-dollars', Math.min(0.5, left).toFixed(2)], { encoding: 'utf8', timeout: 30 * 60_000, maxBuffer: 16 * 1024 * 1024, shell: process.platform === 'win32', env: { ...process.env, PIPELINE_STEP_DOLLARS: Math.min(0.5, left).toFixed(2) } });
        const line = (`${r.stdout || ''}`.match(/^Re-check queue: [^\n]*/m) || [''])[0];
        report.push(line ? `🔁 Facts players marked 👎, re-checked: ${line.replace(/^Re-check queue: /, '')}` : `⚠️ The 👎 re-check didn't finish (exit ${r.status}); see the job log.`);
      }
    } catch (e: any) {
      console.warn(`👎 re-check skipped: ${e?.message}`);
    }
    try {
      const ifRef = db().collection('system').doc('improveFund');
      const fund: any = (await ifRef.get()).data() || {};
      const left = Number(fund.budget || 0) - Number(fund.spent || 0);
      const room = pipelineRoom(await apiLimits(), await searchesToday(true));
      const keys: string[] = ((await db().collection('config').doc('factPages').get()).data() as any)?.guides || [];
      if (fund.factCheck !== false && left > 0.25 && room >= 100 && keys.length) {
        const night = Math.min(left, Number(fund.nightly || 8));
        const r = spawnSync('npx', ['tsx', 'scripts/guides/recordsVerify.ts', '--recheck', '--only', keys.join(','), '--max-dollars', night.toFixed(2)], { encoding: 'utf8', timeout: 90 * 60_000, maxBuffer: 64 * 1024 * 1024, shell: process.platform === 'win32', env: { ...process.env, PIPELINE_STEP_DOLLARS: night.toFixed(2) } });
        const out = `${r.stdout || ''}\n${r.stderr || ''}`;
        const usage = out.match(/^Usage: \d+ call\(s\), .*? = \$(\d+(?:\.\d+)?)/m);
        const spent = usage ? Number(usage[1]) : night;
        const line = (out.match(/^Verified [^\n]*/m) || [''])[0].replace(/; \$[\d.]+ in .*$/, '');
        const log = [...(fund.log || []), { at: Date.now(), kind: 'factCheck', dollars: spent, line }].slice(-60);
        await ifRef.set({ spent: Number(fund.spent || 0) + spent, lastNight: { at: Date.now(), dollars: spent, line }, log }, { merge: true });
        report.push(`✅ Fact checks (your $${Number(fund.budget).toFixed(0)} improvement fund): ${line || 'nothing checked'}; $${spent.toFixed(2)} tonight, $${Math.max(0, left - spent).toFixed(2)} left.`);
      }
    } catch (e: any) {
      console.warn(`Fact checks skipped: ${e?.message}`);
    }
    // Mondays: the contradicted facts settled from the same fund (owner, Nov 15 2026: about $6 a week, $8 hard stop a
    // run, never past the fund's total; disputeSettle.ts --weekly corrects, relocates, removes or keeps each one, and
    // logs kind "settle"). Its counts are the Monday summary's line.
    if (MONDAY) {
      try {
        const fund: any = (await db().collection('system').doc('improveFund').get()).data() || {};
        const left = Number(fund.budget || 0) - Number(fund.spent || 0);
        if (fund.settle !== false && left > 0.5) {
          const cap = Math.min(8, left);
          const r = spawnSync('npx', ['tsx', 'scripts/guides/disputeSettle.ts', '--weekly'], { encoding: 'utf8', timeout: 120 * 60_000, maxBuffer: 64 * 1024 * 1024, shell: process.platform === 'win32', env: { ...process.env, PIPELINE_STEP_DOLLARS: cap.toFixed(2) } });
          const after: any = (await db().collection('system').doc('improveFund').get()).data() || {};
          const s = after.lastSettle;
          report.push(r.status === 0 && s && Date.now() - Number(s.at || 0) < 6 * 3600_000
            ? `🧹 Contradicted facts settled this week (your improvement fund): ${s.line}; $${Number(s.dollars || 0).toFixed(2)}.`
            : `⚠️ The weekly settle of contradicted facts didn't finish (exit ${r.status}); see the job log.`);
        }
      } catch (e: any) {
        console.warn(`Weekly settle skipped: ${e?.message}`);
      }
    }
  }
  // Exact locations paid from the owner's own fund, not the pipeline's cap (roadmap 29; owner, Nov 9 2026: "spend a little
  // each night", then switched to locations): system/factWork { budget, spent, nightly }. Runs last, only with search room
  // left for the day, missables on the most-searched pages first (recordsLocate.ts); the results go live with the next night's publish.
  if (!DRY) {
    try {
      const fwRef = db().collection('system').doc('factWork');
      const fw: any = (await fwRef.get()).data() || {};
      const left = Number(fw.budget || 0) - Number(fw.spent || 0);
      const room = pipelineRoom(await apiLimits(), await searchesToday(true));
      const keys: string[] = ((await db().collection('config').doc('factPages').get()).data() as any)?.guides || [];
      if (left > 0.1 && room >= 150 && keys.length) {
        const night = Math.min(left, Number(fw.nightly || 1.5));
        const r = spawnSync('npx', ['tsx', 'scripts/guides/recordsLocate.ts', '--search', '--only', keys.join(','), '--max-dollars', night.toFixed(2)], { encoding: 'utf8', timeout: 45 * 60_000, maxBuffer: 64 * 1024 * 1024, shell: process.platform === 'win32', env: { ...process.env, PIPELINE_STEP_DOLLARS: night.toFixed(2) } });
        const out = `${r.stdout || ''}\n${r.stderr || ''}`;
        const usage = out.match(/^Usage: \d+ call\(s\), .*? = \$(\d+(?:\.\d+)?)/m);
        const spent = usage ? Number(usage[1]) : night;
        const line = (out.match(/^Located [^\n]*/m) || [''])[0].replace(/; \$[\d.]+ in .*$/, '');
        await fwRef.set({ spent: Number(fw.spent || 0) + spent, lastNight: { at: Date.now(), dollars: spent, line } }, { merge: true });
        report.push(`📍 Exact locations (your $${Number(fw.budget).toFixed(2)} fund): ${line || 'nothing found'}; $${spent.toFixed(2)} tonight, $${Math.max(0, left - spent).toFixed(2)} left.`);
      }
    } catch (e: any) {
      console.warn(`Exact locations skipped: ${e?.message}`);
    }
  }

  // "Worth getting here" on demand (owner, Nov 15 2026; worthOnDemand.ts): areas players reached that no app filled
  // (older apps) are filled overnight with the pipeline's search room, each once. No dollar cap (owner); yesterday's
  // spend and counts go in the summary, with a warning above $5 (worthSummaryLine).
  if (!DRY) {
    try {
      const room = pipelineRoom(await apiLimits(), await searchesToday(true));
      if (room >= 40) {
        const r = spawnSync('npx', ['tsx', 'scripts/guides/worthNightly.ts'], { encoding: 'utf8', timeout: 60 * 60_000, maxBuffer: 64 * 1024 * 1024, shell: process.platform === 'win32' });
        const out = `${r.stdout || ''}\n${r.stderr || ''}`;
        const line = (out.match(/^Worth overnight: [^\n]*/m) || [''])[0];
        if (line && !/^Worth overnight: 0 area\(s\) filled, 0 with nothing sourced, 0 failed/.test(line)) report.push(`🧭 ${line}`);
        if (r.status !== 0) report.push(`⚠️ The overnight "Worth getting here" fill didn't finish (exit ${r.status}); see the job log.`);
      }
      const yday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
      const w = await worthSummaryLine(yday);
      if (w) report.push(w);
      // Achievement help on demand (achievementHelp.ts, Dec 2 2026): the same rule, no cap and a warning above $5.
      const ah = await achievementHelpSummaryLine(yday).catch(() => '');
      if (ah) report.push(ah);
    } catch (e: any) {
      console.warn(`Worth on demand skipped: ${e?.message}`);
    }
  }

  // ---- 5. yesterday's activity (stats/{day} from the server) and sign-ups (Firebase Auth) ----
  try {
    const day = new Date(Date.now() - 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
    const st: any = (await db().collection('stats').doc(day).get()).data() || {};
    const players = Array.isArray(st.players) ? st.players.length : 0;
    const guests = Array.isArray(st.guests) ? st.guests.length : 0;
    const apps = Object.entries((st.apps || {}) as Record<string, number>)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k} ${v}`)
      .join(', ');
    let accounts = 0, newAccounts = 0, pageToken: string | undefined;
    do {
      const page = await getAuth().listUsers(1000, pageToken);
      accounts += page.users.length;
      newAccounts += page.users.filter((u) => Date.now() - Date.parse(u.metadata.creationTime) < 86_400_000).length;
      pageToken = page.pageToken;
    } while (pageToken);
    // Where players came from (server visitSources.ts): web app visits by source, and the questions and sign-ups of
    // players by their first source.
    const visits: Record<string, number> = st.sources || {}, srcQ: Record<string, number> = st.sourceQuestions || {}, srcS: Record<string, number> = st.sourceSignups || {};
    const srcKeys = [...new Set([...Object.keys(visits), ...Object.keys(srcQ), ...Object.keys(srcS)])].sort((a, b) => (visits[b] || 0) - (visits[a] || 0) || a.localeCompare(b));
    const sourcesLine = srcKeys.length
      ? `🔗 Sources: ${srcKeys.map((k) => `${k} ${visits[k] || 0} visit(s)${srcQ[k] ? `, ${srcQ[k]} question(s)` : ''}${srcS[k] ? `, ${srcS[k]} sign-up(s)` : ''}`).join(' · ')}`
      : '🔗 Sources: no web app visits yesterday';
    report.unshift(
      `📊 Yesterday: ${st.questions || 0} question(s) from ${players + guests} player(s) (${players} signed in, ${guests} guest${guests === 1 ? '' : 's'})${apps ? ` · ${apps}` : ''} · ${newAccounts} new sign-up(s), ${accounts} accounts in total`,
      sourcesLine,
      // The web app's desktop/Deck card (src/components/GetAppCard.tsx): how often it showed and what was picked.
      ...(st.getApp ? [`📲 Get-the-app card: shown ${st.getApp.shown || 0} · Windows ${st.getApp.windows || 0} · Store ${st.getApp.store || 0} · Steam Deck ${st.getApp.deck || 0} · link copied ${st.getApp.copy || 0} · closed ${st.getApp.dismiss || 0}`] : []),
    );
  } catch (e: any) {
    console.warn(`Activity summary skipped: ${e?.message}`);
  }

  // ---- the flagship programme (scripts/guides/flagship.ts, its own job and budget): pages live per guide, its cost,
  // and pages that failed review since the last summary ----
  // Re-verification of the search-pack pages with the evidence method: per guide, the pass rate and the cost per page.
  // A page listed as failed that has since passed (a core retry rebuilt it: now a verified evidence page) isn't failed
  // any more: it's left out of every failed list below.
  const passedSince = new Map<string, boolean>();
  const stillFailed = async (key: string, f: any): Promise<boolean> => {
    const slug = String(f?.slug || '');
    if (!key || !slug) return true;
    const id = `${key}/${slug}`;
    if (!passedSince.has(id)) passedSince.set(id, isCorePage((await db().collection('guides').doc(key).collection('areas').doc(slug).get()).data()));
    return !passedSince.get(id);
  };
  const rv = flagship.reverify;
  if (rv?.order?.length) {
    const st = rv.stats || { pages: 0, passed: 0, failed: 0, dollars: 0 };
    const failedOf: Record<string, any[]> = {};
    for (const k of rv.order as string[]) {
      failedOf[k] = [];
      for (const f of (rv.progress?.[k]?.failed || []) as any[]) if (await stillFailed(k, f)) failedOf[k].push(f);
    }
    const per: string[] = [];
    for (const k of rv.order as string[]) {
      const p = rv.progress?.[k] || { done: [], failed: [] };
      const name = shortName(String((await db().collection('guides').doc(k).get()).data()?.game || k));
      per.push(`${name} ${(p.done || []).length} passed${failedOf[k].length ? `, ${failedOf[k].length} failed` : ''}${p.complete ? ' ✓' : ''}`);
    }
    const rate = st.pages ? Math.round((st.passed / st.pages) * 100) : 0;
    const fb: any = flagship.budget || {};
    // One line except on Mondays (the full breakdown and the failed pages then).
    const failedCount = Object.values(failedOf).reduce((n, l) => n + l.length, 0);
    if (!MONDAY) {
      report.push(`🔎 Flagship re-verification${rv.done ? ' done' : ''}: ${st.passed} of ${st.pages} passed (${rate}%), $${Number(st.dollars || 0).toFixed(2)}; ${failedCount} page(s) still failed, keeping their old content (listed on Mondays).`);
    } else {
    report.push(`🔎 Flagship re-verification (part of the flagship programme's one-off $${Number(fb.total || 0)}${flagship.spent != null ? `, $${Number(flagship.spent).toFixed(2)} spent` : ''}${Number(flagship.spent || 0) >= Number(fb.total || 0) - 1 ? '; stopped at its total' : ''})${rv.done ? ' done' : ''}: ${per.join(' · ')}. Pass rate ${rate}% (${st.passed} of ${st.pages}), $${st.pages ? (st.dollars / st.pages).toFixed(2) : '0.00'} a page; re-verification $${Number(st.dollars || 0).toFixed(2)} in all since it started.`);
    // Pages that failed keep their old content without the badge: listed so the owner can decide on retries.
    const failedPages: string[] = [];
    for (const k of rv.order as string[]) {
      const fl = failedOf[k];
      if (!fl.length) continue;
      const name = shortName(String((await db().collection('guides').doc(k).get()).data()?.game || k));
      for (const f of fl) failedPages.push(`${name} / ${f.name}${f.score != null ? ` (${f.score})` : ''}: ${String(f.reason || 'failed review').slice(0, 80)}`);
    }
    if (failedPages.length) report.push(`⚠️ Re-verification failed (old content kept, no badge; ${failedPages.length} page(s)): ${failedPages.slice(0, 25).join('; ')}${failedPages.length > 25 ? `; and ${failedPages.length - 25} more` : ''}.`);
    }
  }
  // Mondays: the area walkthroughs' week (owner, Oct 31 2026; novemberWork.ts): pages live, guides, cost, what's left.
  if (MONDAY) {
    try {
      const { walkthroughWeekLines } = await import('../guides/novemberWork');
      for (const l of await walkthroughWeekLines()) (l.startsWith('⚠️') ? RUN.head : report).push(l);
    } catch (e: any) {
      console.warn(`Area walkthroughs' week skipped: ${e?.message}`);
    }
  }
  // Mondays: the 10 most-asked games' answers: how many needed a search, and the missing facts they sent to the
  // improver, against the week before (answerWeek.ts; owner, Oct 31 2026). Both should fall as the guides fill in.
  if (MONDAY) {
    try {
      const { answerWeekLines } = await import('./answerWeek');
      for (const l of await answerWeekLines()) report.push(l);
    } catch (e: any) {
      console.warn(`Answers by game skipped: ${e?.message}`);
    }
    // What the checks after answers added to and corrected in the guides (answerGuideWeek.ts; owner, Dec 2 2026).
    try {
      const { answerGuideWeekLines } = await import('./answerGuideWeek');
      for (const l of await answerGuideWeekLines()) report.push(l);
    } catch (e: any) {
      console.warn(`Answers improved guides skipped: ${e?.message}`);
    }
  }
  // Mondays: the search titles' click rates, before and after (searchTitleRules.ts), read only.
  if (MONDAY) {
    try {
      const { trialLines } = await import('./searchTitleRules');
      report.push(...trialLines(((await db().collection('system').doc('searchTitles').get()).data() || {}).trials));
    } catch (e: any) {
      console.warn(`Search titles' week skipped: ${e?.message}`);
    }
  }
  // Mondays: do re-verified pages gain search traffic? Against similar untouched pages (reverifyStudy.ts), read only.
  if (MONDAY) {
    try {
      const { reverifyStudyLines } = await import('./reverifyStudy');
      for (const l of await reverifyStudyLines()) (l.startsWith('⚠️') ? RUN.head : report).push(l);
    } catch (e: any) {
      console.warn(`Re-verification comparison skipped: ${e?.message}`);
    }
  }
  // Mondays: the weekly player section (playerWeek.ts): active players, their AI cost, who ran out of questions, and
  // the alert for revisiting the free limits (at the top of the summary).
  if (MONDAY) {
    try {
      const lines = await playerWeekLines();
      for (const l of lines) (l.startsWith('⚠️') ? RUN.head : report).push(l);
    } catch (e: any) {
      console.warn(`Player section skipped: ${e?.message}`);
    }
  }
  // Mondays: the website's ask box (siteAsk.ts): questions, how many the guides couldn't answer, fixes queued.
  if (MONDAY) {
    try {
      report.push(await siteAskWeekLine());
      report.push(await siteFixWeekLine());
      const rl = await recordsWeekLine();
      if (rl) report.push(rl);
    } catch (e: any) {
      console.warn(`Site questions line skipped: ${e?.message}`);
    }
    // The week's improvements (autoImprove.ts): pages improved, what was deleted, merged or replaced and why, the log.
    try {
      report.push(...(await autoWeekLines()));
    } catch (e: any) {
      console.warn(`Improvements line skipped: ${e?.message}`);
    }
  }
  // Mondays: how many live guide pages are still unchecked (written from memory, never verified against sources), and
  // the change since last week, so the number can be watched shrinking as pages are re-verified.
  if (MONDAY) {
    try {
      let live = 0, unchecked = 0;
      for (const g of (await db().collection('guides').get()).docs) {
        if (g.id.endsWith('--next')) continue;
        for (const d of (await g.ref.collection('areas').where('status', '==', 'published').get()).docs) {
          live++;
          if ((d.data() as any).verified === false) unchecked++;
        }
      }
      const ref = db().collection('system').doc('pipeline');
      const prev: any = ((await ref.get()).data() || {}).uncheckedPages;
      const diff = prev && Number.isFinite(Number(prev.count)) ? unchecked - Number(prev.count) : null;
      // Of them, how many are kept out of Google until verified (searchHold.ts: noindex, owner, Nov 7 2026).
      const held: any = ((await db().collection('system').doc('searchHold').get()).data() || {}).held;
      const heldNote = held && Number(held.at) > Date.now() - 3 * 86_400_000 ? `; ${Number(held.count).toLocaleString('en-US')} of them kept out of Google until verified (under 10 search impressions in 28 days)` : '';
      report.push(`🔎 Unchecked pages: ${unchecked.toLocaleString('en-US')} of ${live.toLocaleString('en-US')} live guide pages are still unchecked (written without sources)${diff == null ? '' : diff === 0 ? ', no change since last week' : `, ${diff < 0 ? '' : '+'}${diff} since last week`}${heldNote}.`);
      await ref.set({ uncheckedPages: { count: unchecked, live, at: Date.now() } }, { merge: true });
    } catch (e: any) {
      console.warn(`Unchecked-pages line skipped: ${e?.message}`);
    }
  }
  // Mondays: pictures on the most-searched pages (roadmap 14: the owner's captures and official pictures, approved on
  // /admin/images), so the number can be watched growing.
  if (MONDAY) {
    try {
      report.push(await imagesWeekLine());
    } catch (e: any) {
      console.warn(`Pictures line skipped: ${e?.message}`);
    }
    // Pictures touched up and upscaled this week, and the upscales that failed the check (imageEnhance.ts).
    try {
      const { enhanceWeekLines } = await import('../../imageEnhance');
      report.push(...(await enhanceWeekLines()));
    } catch (e: any) {
      console.warn(`Touch-ups line skipped: ${e?.message}`);
    }
  }
  // Suggested pictures (roadmap 14): wiki, IGDB and press kit pictures for the top pages, into /admin/images for the
  // owner to approve. Its own limits: 15 or $0.50 a night, $5 a month, none while 30 wait; on once
  // system/imageSuggest.nightly is set (after the owner reviewed the pilot).
  try {
    const line = await suggestNightly();
    if (line) report.push(line);
  } catch (e: any) {
    console.warn(`Suggested pictures skipped: ${e?.message}`);
  }
  // Better pictures (imageEnhance.ts; owner, Oct 29 2026): every new picture touched up, and character portraits
  // upscaled (checked against the original; kept only when they pass), within the pictures' budget. The owner's own
  // pictures are left alone; the original is always kept ("Original" switch on /admin/images).
  if (!DRY) {
    try {
      const { enhanceNightly } = await import('../guides/enhanceImages');
      const line = await enhanceNightly();
      if (line) report.push(line);
    } catch (e: any) {
      console.warn(`Picture touch-ups skipped: ${e?.message}`);
    }
  }
  // Core guides (scripts/guides/core.ts): completeness per guide, this month's shared budget, and what's left.
  try {
    const coreSt: any = (await db().collection('system').doc('core').get()).data() || {};
    if (Array.isArray(coreSt.guides) && coreSt.guides.length) {
      const { coreEstimate, coreBudget, boostLine } = await import('../guides/core');
      // This month's moved fund (October 2026: re-verification of the top pages): progress, cost and searches.
      const bl = await boostLine().catch(() => null);
      if (bl) RUN.head.push(bl);
      const e = await coreEstimate();
      const b = await coreBudget();
      // The core programme's last day (every unit it built: quest pages, rebuilds, pages), first in the summary.
      const dayLog = ((coreSt.pageLog || []) as any[]).filter((x) => Number(x.at) >= Date.now() - 24 * 3600_000);
      const dayCost = dayLog.reduce((a, x) => a + Number(x.dollars || 0), 0);
      RUN.head.push(`📚 Core programme, last day: ${dayLog.length} page(s) built, ${dayLog.filter((x) => /passed|published/.test(String(x.status))).length} passed, $${dayCost.toFixed(2)}. ${new Date().toLocaleString('en-US', { month: 'long', timeZone: 'America/Chicago' })}: $${b.spentMonth.toFixed(2)} of $${b.monthly} spent, $${Math.max(0, b.monthly - b.spentMonth).toFixed(2)} left ($${b.daily.toFixed(2)} ${b.rolls ? 'today; unspent money carries forward' : 'a day'}).`);
      // "Left": what's left at the current method's real cost per page that went live (core.ts realRates).
      const doneGuides = e.rows.filter((r) => !!coreSt.perGuide?.[r.key]?.done || r.left === 0);
      const next = e.rows.find((r) => !coreSt.perGuide?.[r.key]?.done && r.left > 0);
      const failCount = (coreSt.guides as string[]).reduce((n, k) => n + (coreSt.perGuide?.[k]?.failedPages || []).length + (coreSt.perGuide?.[k]?.failedEntities || []).length, 0);
      report.push(`📚 Core guides${coreSt.approved ? '' : ' (waiting for the list to be approved)'}${coreSt.paused ? ` (paused: ${coreSt.paused.why || 'until the owner says go'})` : ''}: ${doneGuides.length} of ${e.rows.length} complete${next ? `, now ${shortName(next.game)}` : ''}; $${b.spentMonth.toFixed(2)} of $${b.monthly} this month. Left: ≈ $${e.total.toFixed(0)} at the current method's real cost ($${e.rates.page.toFixed(2)} a walkthrough page, $${e.rates.entity.toFixed(2)} an entity page, failures included), about ${e.months.toFixed(1)} month(s) at $${e.monthly} a month.${failCount ? ` ${failCount} piece(s) failed review${MONDAY ? '' : ' (listed on Mondays)'}.` : ''}`);
      // Retries of failed pages (system/core.retry, run first by the nightly core run): every result since yesterday.
      const retried = ((coreSt.retryLog || []) as any[]).filter((x) => Number(x.at) >= Date.now() - 24 * 3600_000);
      const waitingRetry = ((coreSt.retry || []) as string[]).length;
      if (retried.length || waitingRetry) {
        const label = (x: any) => String(x.item).split(/[/:]/).pop()!.replace(/-/g, ' ');
        const ok = (x: any) => x.status === 'passed' || x.status === 'published';
        const passed = retried.filter(ok), failed = retried.filter((x) => !ok(x));
        RUN.head.push(`🔁 Core retries (gap-filling): ${passed.length} passed${passed.length ? ` (${passed.map(label).join(', ')})` : ''}, ${failed.length} failed${failed.length ? ` (${failed.map((x) => `${label(x)}: ${String(x.detail || x.status).slice(0, 80)}`).join('; ')})` : ''}, $${retried.reduce((a, x) => a + Number(x.dollars || 0), 0).toFixed(2)}${waitingRetry ? `; ${waitingRetry} still waiting` : ''}.`);
      }
      const cp = coreSt.checkpoint?.result;
      if (cp) RUN.head.push(`🧮 Core checkpoint (first ${cp.pages} pages): $${Number(cp.avg).toFixed(3)} a page, ${Math.round(Number(cp.pass) * 100)}% passed${cp.paused ? ' — over the limits, so the programme paused itself' : ' — within the limits'}.`);
      if (MONDAY) {
        for (const r of e.rows) {
          const done = !!coreSt.perGuide?.[r.key]?.done;
          // Compendium: the guide's live entity pages against the cap (every live page counts, the rollout's too).
          report.push(`${done ? '✅' : '•'} ${shortName(r.game)}: flagship pages ${r.corePages}/${r.pages}${r.keptPages ? ' (kept)' : ''} · compendium pages ${Math.min(r.entitiesLive, r.cap)}/${r.cap}${r.entitiesLive > r.cap ? ` (${r.entitiesLive} live in all)` : ''} · $${r.cost.toFixed(2)} so far, ≈ $${r.left.toFixed(2)} left`);
        }
        // After their one automatic retry with fresh research (core.ts); the ones still waiting for it aren't listed.
        const again = coreSt.autoRetried || {};
        const fails = (coreSt.guides as string[]).flatMap((k) => [...(coreSt.perGuide?.[k]?.failedPages || []).filter((f: any) => again[`${k}/${f.slug}`]).map((f: any) => `${f.name} (page)`), ...(coreSt.perGuide?.[k]?.failedEntities || []).filter((f: any) => again[`${k}:${f.slug}`]).map((f: any) => `${f.name} (entity)`)]);
        if (fails.length) report.push(`⚠️ Core pieces that failed review again after a retry with fresh research (old content kept): ${fails.slice(0, 15).join(', ')}${fails.length > 15 ? `, and ${fails.length - 15} more` : ''}.`);
      }
    }
  } catch (e: any) {
    console.warn(`Core guides summary skipped: ${e?.message}`);
  }
  // The compendium rollout to the new method (rollout.ts): the last day's pages, held ones with reasons, budget left.
  try {
    const { rolloutLine } = await import('../guides/rollout');
    const line = await rolloutLine();
    if (line) RUN.head.push(line);
  } catch (e: any) {
    console.warn(`Compendium rollout line skipped: ${e?.message}`);
  }
  // The last compendium link check (after the latest deploy, by this run or the flagship job).
  const lcs: any = state.linkCheck || (await stateRef.get()).data()?.linkCheck;
  if (lcs?.at && Date.now() - lcs.at < 2 * DAY) report.push(lcs.broken?.length ? `🔗❌ Compendium links: ${lcs.broken.length} of ${lcs.checked} don't work on the live site: ${lcs.broken.slice(0, 10).map((b: any) => `${b.url.replace('https://questcompendium.com', '')} (${b.status || 'no answer'})`).join(', ')}.` : `🔗 Compendium links: all ${lcs.checked} work on the live site.`);
  // (The Fextralife watch, fextralifeWatch.ts, ended: the owner allowed Fextralife again on Oct 19, 2026.)
  const guidesDone = (flagship.guides || []).every((g: any) => flagship.progress?.[g.key]?.phase === 'done');
  if (flagship.rollout?.enabled && (guidesDone || flagship.rollout.lastRun)) {
    // The traffic-driven rollout: pages live this month against its budget, the last run's pages and failures.
    const r = flagship.rollout;
    const runP = (r.runPages || []) as any[];
    const tried = runP.length + (r.runFailures || []).length;
    const costs = runP.map((x) => Number(x.dollars || 0)).filter((x) => x > 0);
    report.push(`🏰 Flagship rollout${flagship.paused ? ' (paused)' : ''}${r.enabled === false ? ' (off)' : ''}: ${Number(r.pagesMonth || 0)} page(s) live this month, $${Number(r.spentMonth || 0).toFixed(2)} of $${Number(r.monthly || 20)}.${tried ? ` Last run: ${runP.length} of ${tried} passed${costs.length ? `, $${(costs.reduce((a, b) => a + b, 0) / costs.length).toFixed(2)} a page` : ''}${runP.length ? ` (${runP.map((x) => `${x.name}${x.score != null ? ` ${x.score}` : ''}`).join(', ')})` : ''}.` : ''}`);
    const fails: any[] = [];
    for (const f of (r.runFailures || []) as any[]) if (await stillFailed(String(f.key || ''), f)) fails.push(f);
    if (fails.length) report.push(`⚠️ Flagship pages that failed review: ${fails.slice(0, 6).map((f: any) => `${f.name}: ${String(f.reason).slice(0, 90)}`).join('; ')}.`);
  }
  if (flagship.guides?.length && !guidesDone) {
    const fb = { total: 90, daily: 15, ...(flagship.budget || {}) };
    const names: Record<string, string> = {};
    for (const g of flagship.guides) names[g.key] = String((await db().collection('guides').doc(g.key).get()).data()?.game || g.key);
    const per = flagship.guides.map((g: any) => {
      const pg = flagship.progress?.[g.key];
      if (!pg) return `${shortName(names[g.key])} waiting`;
      if (pg.phase === 'outline') return `${shortName(names[g.key])} outline rebuild`;
      return `${shortName(names[g.key])} ${pg.done.length}/${pg.total || '?'}${pg.phase === 'done' ? ' ✓' : ''}${pg.failed.length ? ` (${pg.failed.length} failed)` : ''}`;
    });
    const fails: any[] = [];
    for (const f of (flagship.runFailures || []) as any[]) if (await stillFailed(String(f.key || ''), f)) fails.push(f);
    if (!MONDAY) {
      // One line except on Mondays.
      const doneN = flagship.guides.filter((g: any) => flagship.progress?.[g.key]?.phase === 'done').length;
      report.push(`🏰 Flagship guides: ${doneN} of ${flagship.guides.length} done; $${Number(flagship.spent || 0).toFixed(2)} of $${fb.total} spent${fails.length ? `; ${fails.length} page(s) failed review` : ''} (details on Mondays).${flagship.halted ? ` ⚠️ Stopped: ${flagship.halted}.` : ''}`);
    } else {
      report.push(`🏰 Flagship guides: ${per.join(' · ')}. $${Number(flagship.spent || 0).toFixed(2)} of $${fb.total} spent ($${Number(flagship.spentToday || 0).toFixed(2)} of $${fb.daily} on ${flagship.day || '?'}), estimate to finish $${Number(flagship.estimate || 0).toFixed(2)}.${flagship.halted ? ` ⚠️ Stopped: ${flagship.halted}.` : ''}`);
      if (fails.length) report.push(`⚠️ Flagship pages that failed review: ${fails.slice(0, 6).map((f: any) => `${shortName(names[f.key] || f.key)} / ${f.name}: ${String(f.reason).slice(0, 90)}`).join('; ')}.`);
    }
  }
  // ---- items skipped because another process held the guide's lock: this run's, and the flagship job's last run ----
  const flagSkips = [...((flagship.runSkips || []) as any[]), ...((flagship.rollout?.runSkips || []) as any[])].slice(0, 6);
  if (flagSkips.length) report.push(`🔒 Flagship skipped (another process was working on the guide): ${flagSkips.map((x) => `${x.name} (${String(x.reason).slice(0, 60)})`).join('; ')}.`);
  // Google's daily search limit, shared with players.
  try {
    const sl = await apiLimits(), sd = await searchesToday(true);
    report.push(`🔎 Searches today (Pacific day): ${searchDayLine(sl, sd)}.${pipelineRoom(sl, sd) <= 0 ? ' The pipeline reached its share; searching work waits for tomorrow.' : ''}`);
    // The month's queries and what Google bills for them (owner, Nov 16 2026: checked against the console's cost report).
    report.push(`🧾 ${searchBillLine(await searchMonth(true))}.`);
  } catch { /* no count */ }
  if (LOCKED.size) report.push(`🔒 Skipped (another process was working on the guide): ${[...LOCKED].slice(0, 8).join('; ')}. Tried again next run.`);
  // ---- costs: what this run spent, by kind of work (the biggest steps named), and the day's and month's totals ----
  if (costs.length) {
    const kind = (l: string) => l.replace(/^(queue (re-gate )?\w+|achievements|translations|translate|build-checked|revisit|upgrade|build|corrections|Search Console weekly).*$/, '$1');
    const byKind = new Map<string, { dollars: number; searches: number; n: number }>();
    for (const c of costs) {
      const k = byKind.get(kind(c.label)) || { dollars: 0, searches: 0, n: 0 };
      byKind.set(kind(c.label), { dollars: k.dollars + c.dollars, searches: k.searches + c.searches, n: k.n + 1 });
    }
    const parts = [...byKind].sort((a, b) => b[1].dollars - a[1].dollars).map(([k, v]) => `${k}${v.n > 1 ? ` ×${v.n}` : ''} $${v.dollars.toFixed(2)}${v.searches ? ` (${v.searches} searches)` : ''}`);
    const top = costs.filter((c) => c.dollars >= 0.5).sort((a, b) => b.dollars - a.dollars).slice(0, 5).map((c) => `${c.label} $${c.dollars.toFixed(2)}`);
    report.push(`💰 Costs this run: $${runDollars.toFixed(2)}: ${parts.join(', ')}.${top.length ? ` Biggest: ${top.join('; ')}.` : ''} Today $${state.spend.dollars.toFixed(2)} of $${DAY_CAP.toFixed(2)}; ${new Date().toLocaleString('en-US', { month: 'long' })} $${(state.dollars || 0).toFixed(2)} of $${AI_CAP}.`);
  }
  // All of today's AI spend (pipeline, flagship builds, players, searches), and an alert past the owner's daily
  // threshold, once a day (spendAlert.ts; config/alerts.dailyAiDollars).
  try {
    const sp = await spendReport(state.spend.dollars);
    report.push(sp.line);
    if (sp.alert && process.env.DISCORD_WEBHOOK_URL && !DRY) await postDiscord(process.env.DISCORD_WEBHOOK_URL, sp.alert);
  } catch (e: any) {
    console.warn('[spend] could not total today:', e?.message);
  }
  // The closing line: how the run ended (finished, or stopped by which cap) and what it spent.
  // The limits that apply: the daily and monthly dollar caps, and the app's monthly searches minus the player reserve.
  const sm = await searchMonth(true).catch(() => null);
  // The month's AI spending across every budget, as the summary's first line: the core programme, the flagship
  // programme (a one-off total; counted in the month it was spent), the pipeline's own work, and work run locally.
  try {
    const m = new Date().toISOString().slice(0, 7);
    const { coreBudget } = await import('../guides/core');
    const cb = await coreBudget();
    const fl: any = (await db().collection('system').doc('flagship').get()).data() || {};
    const flMonth = new Date(Number(fl.createdAt || 0)).toISOString().slice(0, 7) === m ? Number(fl.spent || 0) : Number(fl.spentMonth?.[m] || 0);
    const local = Number(((await db().collection('system').doc('localSpend').get()).data() || {}).months?.[m]?.dollars || 0);
    const pipe = state.month === m ? Number(state.dollars || 0) : 0;
    const name = new Date().toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
    RUN.head.unshift(`💰 ${name} AI spending: $${(cb.spentMonth + flMonth + pipe + local).toFixed(2)} in all · core $${cb.spentMonth.toFixed(2)} of $${cb.monthly} · flagship $${Number(fl.spent || 0).toFixed(2)} of $${Number(fl.budget?.total || 0)} (one-off) · pipeline $${pipe.toFixed(2)} of $${AI_CAP} · local runs $${local.toFixed(2)} (tracked since Oct 13)`);
  } catch (e: any) {
    console.warn(`Spending line skipped: ${e?.message}`);
  }
  // AI calls to a model with no price on file (usage.ts noteUnpriced): counted at the top rate until its price is added.
  try {
    const days: any = ((await db().collection('system').doc('unpricedModels').get()).data() || {}).days || {};
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const seen = new Map<string, { calls: number; dollars: number }>();
    for (const d of [yesterday, today]) for (const [model, v] of Object.entries<any>(days[d] || {})) {
      const x = seen.get(model) || { calls: 0, dollars: 0 };
      seen.set(model, { calls: x.calls + Number(v?.calls || 0), dollars: x.dollars + Number(v?.dollars || 0) });
    }
    if (seen.size) RUN.head.unshift(`⚠️ AI calls to a model with no price on file (since yesterday): ${[...seen].map(([m, v]) => `${m} ${v.calls} call(s), $${v.dollars.toFixed(2)}`).join('; ')}. Counted at the most expensive known rate so budgets include it; add its price to usage.ts.`);
  } catch (e: any) {
    console.warn(`Unpriced-model line skipped: ${e?.message}`);
  }
  const totals = `This run $${runDollars.toFixed(2)}; today $${state.spend.dollars.toFixed(2)} of $${DAY_CAP.toFixed(2)}; this month $${(state.dollars || 0).toFixed(2)} of $${AI_CAP} (tokens and searches, ${state.searches || 0} pipeline searches).${sm ? ` 🔎 Searches this month: pipeline ${sm.pipeline + sm.flagship} of its ${pipelineShare(month)} (flagship ${sm.flagship}); players ${sm.players} of their ${PLAYER_MONTHLY()}; ${sm.count} counted in all${sm.openai ? ` (${sm.openai} by OpenAI)` : ''}, ≈$${billedSearchDollars(sm.count, sm.openai || 0).toFixed(2)} billed (Google's from the first query, ×${SEARCH_BILL_FACTOR()} for missed queries; OpenAI's $0.01 each).` : ''}`;
  const closing = RUN.stoppedBy ? `🛑 Run stopped early: ${RUN.stoppedBy}. ${totals}` : `🏁 Run finished. ${totals}`;
  state.lastRun = Date.now();
  if (!DRY) {
    try {
      const line = await pendingLine(db());
      if (line) report.push(line);
    } catch {
      report.push('⚠️ Could not read the illustrated guide review queue.');
    }
  }
  state.lastReport = report;
  state.lastEnd = closing;
  if(recovery) report.push('Guide priorities · month to date since activation · '+(Object.keys(limits.used) as Bucket[]).map(k=>k+' $'+limits.used[k].toFixed(2)+' ($'+balance(limits,k,AI_CAP,Infinity).toFixed(2)+' available)').join(' · '));
  if (!DRY) await stateRef.set(state, { merge: true });
  console.log(`\n${summaryText(report, closing)}`);
  await postEnd(closing);
  process.exit(0);
}

main().catch(async (e) => {
  console.error('Pipeline failed:', e?.message || e);
  // A crash still posts what the run did, and the error.
  await postEnd(`❌ Run crashed after $${RUN.spent().toFixed(2)}: ${String(e?.message || e).slice(0, 300)}`).catch(() => {});
  process.exit(1);
});
