/**
 * Keeps Google Search grounding costs in check, and remembers facts the AI already looked up.
 *
 * Search grounding on Gemini 3 is billed per search query the model runs (one question can run several): $14 per 1,000
 * from the first query (no free allowance for this project: the Nov 2026 bill). Three guards, all tunable with
 * environment variables:
 *   - per player per day: FREE_DAILY_SEARCHES (default 3), PREMIUM_DAILY_SEARCHES (default 25; was 10 until Nov 24 2026); counted on the player's
 *     user document (searchesToday / searchDay). Guests share the free allowance, counted in memory per guest id.
 *   - per month, two separate shares, counted in Firestore at searchMonths/{YYYY-MM} { count, pipeline, players,
 *     flagship } (count: all of them; atomic increments, so concurrent writers never lose a count; months before
 *     November 2026 were kept at system/searchBudget):
 *       players (chat, the Steam Deck's web search): PLAYER_MONTHLY_SEARCHES (2,000), their own reserve, which the
 *         pipeline can never use; every one is paid ($14 per 1,000).
 *       the pipeline and the flagship builds together: pipelineShare(month), PIPELINE_MONTHLY_SEARCHES (4,800) or a
 *         month's own share in PIPELINE_MONTHLY_SEARCHES_BY_MONTH ("2026-10:6500"); every searching call of theirs
 *         stops there (scripts/guides/common.ts).
 *   - a warning in the logs when the players' reserve is 80% used, and when it's used up.
 * When a guard says no, the question is answered without search (never an error for the player), and the AI is told to
 * mark exact game data as unconfirmed.
 *
 * The game knowledge base: when the AI confirms something with a search (a weakness, where an item is), it reports it
 * in a <qc-facts> block, and it's stored per game with what, where, when and how sure (see below). Every player of that
 * game benefits: later questions get the facts for free, and answers stay consistent. Facts never expire; wrong ones
 * are corrected.
 */
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { apiLimits, searchesToday, recordSearchDay, playerSearchOk } from './apiLimits';

const num = (v: string | undefined, d: number) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);
const FREE_DAILY = () => num(process.env.FREE_DAILY_SEARCHES, 3);
// 25 since Nov 24 2026 (owner: one answer can run 4-7 searches, so 10 was 2-3 searched answers a day out of 25 questions).
const PREMIUM_DAILY = () => num(process.env.PREMIUM_DAILY_SEARCHES, 25);
/**
 * The players' own searches a month (their reserve; the pipeline never uses it): that month's own reserve in
 * PLAYER_MONTHLY_SEARCHES_BY_MONTH ("2026-12:6000,2027-01:6000"; owner, Nov 16 2026: the holidays), else
 * PLAYER_MONTHLY_SEARCHES (2,000).
 */
export const PLAYER_MONTHLY = (month = new Date().toISOString().slice(0, 7)) => {
  const m = (process.env.PLAYER_MONTHLY_SEARCHES_BY_MONTH ?? '').split(',').map((x) => x.trim().split(':')).find(([k]) => k === month);
  return m && Number.isFinite(Number(m[1])) ? Number(m[1]) : num(process.env.PLAYER_MONTHLY_SEARCHES, 2000);
};
/** The pipeline's (and the flagship builds') searches for a month: that month's own share, else the default. */
export function pipelineShare(month = new Date().toISOString().slice(0, 7)): number {
  const m = (process.env.PIPELINE_MONTHLY_SEARCHES_BY_MONTH ?? '2026-10:6500').split(',').map((x) => x.trim().split(':')).find(([k]) => k === month);
  return m && Number.isFinite(Number(m[1])) ? Number(m[1]) : num(process.env.PIPELINE_MONTHLY_SEARCHES, 4800);
}
export type SearchWho = 'pipeline' | 'players' | 'flagship' | 'tests';
/** openai: the month's searches run by OpenAI (Nov 19 2026 on), of them openaiPipeline the pipeline's and flagship's. */
export type SearchMonth = { month: string; count: number; pipeline: number; players: number; flagship: number; tests?: number; openai?: number; openaiPipeline?: number };
/**
 * The pipeline on OpenAI (PIPELINE_OPENAI=1, owner Nov 19 2026): Google's search share no longer applies; its dollar
 * caps decide, and this many OpenAI searches a month (OPENAI_PIPELINE_MONTHLY_SEARCHES) only stop a runaway.
 */
export const OPENAI_PIPELINE_MONTHLY = () => num(process.env.OPENAI_PIPELINE_MONTHLY_SEARCHES, 30000);
export const OPENAI_SEARCH_PRICE = 10 / 1000;

const today = () => new Date().toISOString().slice(0, 10);
const thisMonth = () => new Date().toISOString().slice(0, 7);

/**
 * What Google bills for search queries (owner, Nov 16 2026, from the Cloud Console: SKU "Generate content search query
 * gemini 3 paid one", Nov 1-16: 9,524 queries, $133.34): $14 per 1,000 for EVERY query, no free allowance for this
 * project. And it bills about 1.4 times what we count (9,524 billed vs 6,832 counted): SEARCH_BILL_FACTOR (1.4) scales
 * the dollar estimates (never the counts, shares or caps) until the counter reconciles with the bill.
 */
export const SEARCH_FREE_MONTHLY = 0;
export const SEARCH_BILL_FACTOR = () => num(process.env.SEARCH_BILL_FACTOR, 1.4);
/**
 * What counted searches cost: Google's at $14 per 1,000 × SEARCH_BILL_FACTOR; OpenAI's (the `openai` part of the count)
 * at $10 per 1,000, as counted (OpenAI reports every search).
 */
export const billedSearchDollars = (counted: number, openai = 0) => {
  const oa = Math.min(Math.max(0, openai), counted);
  return ((counted - oa) * SEARCH_BILL_FACTOR() * 14) / 1000 + oa * OPENAI_SEARCH_PRICE;
};
/** "6,832 search queries counted this month (…) · Google ≈9,565 billed, OpenAI 1,200 · ≈$145.91" */
export const searchBillLine = (s: SearchMonth) => {
  const oa = Math.min(s.openai || 0, s.count);
  const google = s.count - oa;
  return `${s.count.toLocaleString('en-US')} search queries counted this month (pipeline ${s.pipeline.toLocaleString('en-US')}, flagship ${s.flagship.toLocaleString('en-US')}, players ${s.players.toLocaleString('en-US')}${s.tests ? `, tests ${s.tests.toLocaleString('en-US')}` : ''}) · ` +
    `Google ≈${Math.round(google * SEARCH_BILL_FACTOR()).toLocaleString('en-US')} billed ($14 per 1,000; ×${SEARCH_BILL_FACTOR()} for queries the counter misses)` +
    `${oa ? `, OpenAI ${oa.toLocaleString('en-US')} ($10 per 1,000)` : ''} · ≈$${billedSearchDollars(s.count, oa).toFixed(2)}`;
};

/**
 * Count a response's searches when the client that made it doesn't count them itself (the server's own client; the
 * scripts' gemini() client counts every search already). Owner, Nov 16 2026: picture finding and the community-wiki
 * lookup searched on the server without being counted.
 */
export function countUncounted(client: any, response: any, who: SearchWho = 'players'): void {
  if (client?.countsSearches) return;
  const n = countSearches(response);
  if (!n) return;
  void recordMonthly(n, who).catch(() => {});
  void recordSearchDay(n, who === 'players' ? 'players' : 'pipeline').catch(() => {});
}

/** Number of Google searches a Gemini response ran. */
export function countSearches(response: any): number {
  const q = response?.candidates?.[0]?.groundingMetadata?.webSearchQueries;
  return Array.isArray(q) ? q.length : 0;
}

// ---- the month's searches, by who (cached for a minute, so it isn't read on every question) ----
const zero = (month: string): SearchMonth => ({ month, count: 0, pipeline: 0, players: 0, flagship: 0 });
/**
 * The month's counts from the document. A month counted before the split (October 2026 until the shares were
 * deployed) has only `count`: all of it is taken as the pipeline's, which it nearly all was.
 */
export function splitOf(d: any): SearchMonth {
  const count = Number(d?.count) || 0;
  const players = Number(d?.players) || 0, flagship = Number(d?.flagship) || 0;
  const tests = Number(d?.tests) || 0;
  const pipeline = d?.pipeline === undefined ? Math.max(0, count - players - flagship - tests) : Number(d.pipeline) || 0;
  const openai = Number(d?.openai) || 0, openaiPipeline = Number(d?.openaiPipeline) || 0;
  return { month: String(d?.month || ''), count, pipeline, players, flagship, ...(tests ? { tests } : {}), ...(openai ? { openai } : {}), ...(openaiPipeline ? { openaiPipeline } : {}) };
}

/**
 * A client for one-off tests and benchmarks (owner, Nov 16 2026: this month's local test scripts made their own client
 * and about 1,300 of their searches never reached the counter, though Google billed them). It only counts each
 * response's searches, under "tests" (never the pipeline's or the players' shares, and no caps), streaming included.
 */
export function countingClient<T extends { models: any }>(client: T): T {
  if ((client as any).countsSearches) return client;
  const gen = client.models.generateContent.bind(client.models);
  client.models.generateContent = async (req: any) => {
    const res = await gen(req);
    countUncounted(client, res, 'tests');
    return res;
  };
  if (typeof client.models.generateContentStream === 'function') {
    const stream = client.models.generateContentStream.bind(client.models);
    client.models.generateContentStream = async (req: any) => {
      const it = await stream(req);
      return (async function* () {
        let n = 0;
        for await (const ch of it) {
          n = Math.max(n, countSearches(ch));
          yield ch;
        }
        if (n) countUncounted(client, { candidates: [{ groundingMetadata: { webSearchQueries: Array(n).fill('') } }] }, 'tests');
      })();
    };
  }
  (client as any).countsSearches = true;
  return client;
}
let monthly: SearchMonth & { readAt: number } = { ...zero(''), readAt: 0 };
let warned80 = '';
let warnedCap = '';

/** This month's searches: all of them, and the pipeline's, the players' and the flagship builds'. */
export async function searchMonth(fresh = false): Promise<SearchMonth> {
  const m = thisMonth();
  if (!fresh && monthly.month === m && Date.now() - monthly.readAt < 60_000) return monthly;
  try {
    const snap = await getFirestore().collection('searchMonths').doc(m).get();
    let d: any = snap.exists ? { ...snap.data(), month: m } : null;
    // Before searchMonths existed (October 2026), the month was kept in system/searchBudget.
    if (!d) {
      const old: any = (await getFirestore().collection('system').doc('searchBudget').get()).data();
      if (old?.month === m) d = old;
    }
    monthly = d ? { ...splitOf(d), month: m, readAt: Date.now() } : { ...zero(m), readAt: Date.now() };
  } catch {
    monthly = { ...(monthly.month === m ? monthly : zero(m)), readAt: Date.now() };
  }
  return monthly;
}

/** Searches the pipeline and the flagship builds may still run this month (their share; never the players'). */
export async function pipelineSearchRoom(fresh = false): Promise<number> {
  const s = await searchMonth(fresh);
  // On OpenAI: the dollar caps decide; only a runaway count of OpenAI searches stops it.
  if (process.env.PIPELINE_OPENAI === '1') return Math.max(0, OPENAI_PIPELINE_MONTHLY() - (s.openaiPipeline || 0));
  return Math.max(0, pipelineShare(s.month) - s.pipeline - s.flagship);
}

/** May players' features search this month? Their own reserve, whatever the pipeline has used. */
export async function monthlyBudgetOk(): Promise<boolean> {
  const cap = PLAYER_MONTHLY();
  const used = (await searchMonth()).players;
  if (used >= cap) {
    if (warnedCap !== thisMonth()) {
      warnedCap = thisMonth();
      console.warn(`[search] Players' monthly searches used up (${used}/${cap}). Answers run without Google Search until next month. Raise PLAYER_MONTHLY_SEARCHES to allow more.`);
    }
    return false;
  }
  return true;
}

/**
 * Add searches to the month's count, for who ran them. Scripts default to the pipeline, or the flagship builds when the
 * job says so (SEARCH_BUDGET_EXEMPT=1: their dollars are a separate budget, their searches count toward the pipeline's
 * share). Every searching call of the scripts is counted here once, by the shared client (scripts/guides/common.ts
 * gemini(), which awaits it, so a script that exits right after doesn't lose it); players' by recordPlayerSearches.
 * Until Oct 28 2026 the scripts counted at a dozen places of their own, fire-and-forget, and most of the core runs'
 * searches never reached the month (October: about 5,070 not counted).
 */
export async function recordMonthly(n: number, who: SearchWho = process.env.SEARCH_BUDGET_EXEMPT === '1' ? 'flagship' : 'pipeline', openai = false): Promise<void> {
  if (!n) return;
  const m = thisMonth();
  if (monthly.month !== m) monthly = { ...zero(m), readAt: 0 };
  monthly.count += n;
  monthly[who] = (monthly[who] || 0) + n;
  const oaPipe = openai && (who === 'pipeline' || who === 'flagship');
  if (openai) monthly.openai = (monthly.openai || 0) + n;
  if (oaPipe) monthly.openaiPipeline = (monthly.openaiPipeline || 0) + n;
  if (who === 'players' && monthly.players >= PLAYER_MONTHLY() * 0.8 && warned80 !== m) {
    warned80 = m;
    console.warn(`[search] ${monthly.players} of the players' ${PLAYER_MONTHLY()} monthly searches used (80%).`);
  }
  let db: ReturnType<typeof getFirestore>;
  try {
    db = getFirestore();
  } catch {
    return; // no database access (e.g. local dev without credentials): the in-memory count still applies
  }
  try {
    await db.collection('searchMonths').doc(m).set({ month: m, count: FieldValue.increment(n), [who]: FieldValue.increment(n), ...(openai ? { openai: FieldValue.increment(n) } : {}), ...(oaPipe ? { openaiPipeline: FieldValue.increment(n) } : {}), updatedAt: Date.now() }, { merge: true });
  } catch (e: any) {
    console.warn('[search] could not update the monthly count:', e?.message);
  }
}

// ---- per-player daily allowance ----
const guestUse = new Map<string, { day: string; n: number }>();

/** May this player's question use search? `userData` is the player's user document (already loaded). */
export async function searchAllowed(opts: { uid: string; isGuest: boolean; fullAccess: boolean; userData: any }): Promise<boolean> {
  const limit = opts.fullAccess && !opts.isGuest ? PREMIUM_DAILY() : FREE_DAILY();
  let used = 0;
  if (opts.isGuest) {
    const g = guestUse.get(opts.uid);
    used = g && g.day === today() ? g.n : 0;
  } else {
    used = opts.userData?.searchDay === today() ? Number(opts.userData?.searchesToday) || 0 : 0;
  }
  if (used >= limit) return false;
  return (await playerSearchesToday()) && monthlyBudgetOk();
}

let warnedDay = '';
/**
 * Google's daily search limit (config/apiLimits searchDaily, 1,500, shared with the pipeline): once it's reached,
 * answers run without search until midnight Pacific time instead of failing.
 */
export async function playerSearchesToday(): Promise<boolean> {
  try {
    const [l, d] = await Promise.all([apiLimits(), searchesToday()]);
    if (playerSearchOk(l, d)) return true;
    if (warnedDay !== d.day) {
      warnedDay = d.day;
      console.warn(`[search] Today's ${l.searchDaily} searches are used up (${d.total}): answers run without Google Search until midnight Pacific time.`);
    }
    return false;
  } catch {
    return true;
  }
}

/** Searches players' features ran (chat, the Steam Deck's web search): the month's count and today's. */
export function recordPlayerSearches(n: number, openai = false): void {
  if (!n) return;
  void recordMonthly(n, 'players', openai);
  void recordSearchDay(n, 'players');
}

/** Count the searches a question used, for the player and for the month (openai: OpenAI ran them). */
export function recordSearches(opts: { uid: string; isGuest: boolean; userData: any }, n: number, openai = false): void {
  if (!n) return;
  recordPlayerSearches(n, openai);
  const day = today();
  if (opts.isGuest) {
    const g = guestUse.get(opts.uid);
    guestUse.set(opts.uid, { day, n: (g && g.day === day ? g.n : 0) + n });
    if (guestUse.size > 5000) guestUse.clear();
    return;
  }
  const sameDay = opts.userData?.searchDay === day;
  if (opts.userData) {
    opts.userData.searchDay = day;
    opts.userData.searchesToday = (sameDay ? Number(opts.userData.searchesToday) || 0 : 0) + n;
  }
  let db: ReturnType<typeof getFirestore>;
  try {
    db = getFirestore();
  } catch {
    return;
  }
  db
    .collection('users')
    .doc(opts.uid)
    .set(sameDay ? { searchDay: day, searchesToday: FieldValue.increment(n) } : { searchDay: day, searchesToday: n }, { merge: true })
    .catch((e) => console.warn('[search] could not update the player count:', e?.message));
}

// ---- the game knowledge base ----
// One document per fact at gameFacts/{game}/facts/{id}, shared by every player of that game, never expiring. Each fact
// knows what it's about (kind), where it applies (place) and when (story point), where it came from (sources) and how
// often searches have backed it up (confirmations). The same facts feed the AI's answers today and the "known here"
// panel and guide pages later.
//   - Enemies and bosses are the same everywhere, so their id is just the name. Items, secrets, missables, NPCs and
//     places belong to a place, so "Potion" in one house and "Potion" in another are separate facts.
//   - Corrections: a search that finds a different value replaces the fact (old value kept as `previous`, confirmations
//     restart); the same value again adds a confirmation; a player saying it's wrong marks it `disputed` until re-checked.
//   - Only facts the AI found in its own searches are saved, never something a player asserted.
//   - Edit or delete any fact by hand in Firebase: gameFacts -> {game} -> facts.
export const FACT_KINDS = ['enemy', 'boss', 'item', 'secret', 'missable', 'npc', 'place', 'other'] as const;
export type FactKind = (typeof FACT_KINDS)[number];
type Fact = {
  evidence?: 'grounded'|'guide';
  subject: string;
  fact: string;
  kind: FactKind;
  place?: string;
  story?: string;
  sources?: string[];
  confirmations: number;
  firstAt: number;
  at: number;
  disputed?: boolean;
  previous?: string;
};
export type FactReport = { subject: string; fact?: string; kind?: string; status?: 'verified' | 'disputed' };
const factCache = new Map<string, { facts: Map<string, Fact>; readAt: number }>();

const slug = (x: string, max = 80) =>
  x
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max);
const gameKey = (game: string) => slug(game, 80);
// NPCs belong to a place too (a shopkeeper, a quest giver): "the Relic Merchant sells Sprint Shoes" is a fact about the shop.
const PLACE_BOUND = new Set<FactKind>(['item', 'secret', 'missable', 'place', 'npc']);
const asKind = (k: unknown): FactKind => (FACT_KINDS as readonly string[]).includes(String(k)) ? (String(k) as FactKind) : 'other';
const factId = (subject: string, kind: FactKind, place?: string) =>
  (PLACE_BOUND.has(kind) && place ? `${slug(subject, 60)}@${slug(place, 60)}` : slug(subject, 60)) || '';

function db(): ReturnType<typeof getFirestore> | null {
  try {
    return getFirestore();
  } catch {
    return null; // no database access (e.g. local dev without credentials)
  }
}

export async function getGameFacts(game: string | undefined): Promise<Fact[]> {
  if (!game) return [];
  const key = gameKey(game);
  if (!key) return [];
  const hit = factCache.get(key);
  if (hit && Date.now() - hit.readAt < 5 * 60_000) return [...hit.facts.values()];
  const d = db();
  if (!d) return hit ? [...hit.facts.values()] : [];
  try {
    const facts = new Map<string, Fact>();
    // Facts saved before the knowledge base had its own documents lived in one map on the game document.
    const legacy = await d.collection('gameFacts').doc(key).get();
    const old = (legacy.exists ? legacy.data()?.facts : null) || {};
    for (const f of Object.values(old) as any[]) {
      if (!f?.subject || !f?.fact) continue;
      const kind = asKind(f.kind);
      facts.set(factId(f.subject, kind, f.place), { confirmations: 1, firstAt: f.at || 0, kind, ...f });
    }
    const snap = await d.collection('gameFacts').doc(key).collection('facts').orderBy('at', 'desc').limit(3000).get();
    snap.forEach((doc) => {
      const f = doc.data() as Fact;
      if (f?.subject && f?.fact) facts.set(doc.id, f);
    });
    factCache.set(key, { facts, readAt: Date.now() });
    return [...facts.values()];
  } catch (e: any) {
    console.warn('[facts] could not read:', e?.message);
    return hit ? [...hit.facts.values()] : [];
  }
}

/**
 * The facts to give the AI, most relevant first: things named in the question or recent conversation, then facts for
 * the player's current place, then the best-confirmed and newest. Kept to a sensible size.
 */
export function factsForPrompt(facts: Fact[], context: { text?: string; place?: string } = {}): string {
  facts=facts.filter(reusableFact);
  if (!facts.length) return '';
  const text = (context.text || '').toLowerCase();
  const place = (context.place || '').toLowerCase();
  const score = (f: Fact) =>
    (text && text.includes(f.subject.toLowerCase()) ? 4 : 0) +
    (place && f.place && f.place.toLowerCase() === place ? 2 : 0) +
    Math.min(1, (f.confirmations || 1) / 3);
  const picked = [...facts].sort((a, b) => score(b) - score(a) || b.at - a.at).slice(0, 40);
  const lines = picked.map((f) => {
    const tags = [f.kind !== 'other' ? f.kind : '', f.place || '', f.story || ''].filter(Boolean).join(', ');
    return `- ${f.subject}${tags ? ` (${tags})` : ''}: ${f.fact}${f.disputed ? ' [a player said this may be wrong: re-check it with a search before relying on it]' : ''}`;
  });
  return `[Prior search notes, not independent proof. Check the game, edition and claim against current sources before relying on any note.]\n${lines.join('\n')}`;
}

/**
 * Save what the AI reported. `searched` = this answer ran a search (required for new or changed facts). `place` and
 * `story` are only passed when known (confirmed by the player, or something on screen settled it).
 */
export function saveGameFacts(
  game: string | undefined,
  reports: FactReport[],
  opts: { searched: boolean; evidence:'grounded'|'guide'; place?: string; story?: string; sources?: string[] },
): number {
  if (!game || !reports.length) return 0;
  const key = gameKey(game);
  if (!key) return 0;
  const now = Date.now();
  let cached = factCache.get(key);
  if (!cached) {
    cached = { facts: new Map(), readAt: 0 }; // unknown yet: writes still merge safely in the database
    factCache.set(key, cached);
  }
  const writes: { id: string; data: Partial<Fact> }[] = [];
  for (const r of reports.slice(0, 10)) {
    const subject = String(r.subject || '').trim().slice(0, 60);
    const kind = asKind(r.kind);
    const place = PLACE_BOUND.has(kind) ? opts.place?.slice(0, 80) : undefined;
    const id = factId(subject, kind, place);
    if (!id) continue;
    const old = cached.facts.get(id);
    if (r.status === 'disputed') {
      if (old) writes.push({ id, data: { disputed: true } }); // keep the value, flag it for a re-check
      continue;
    }
    const fact = String(r.fact || '').trim().slice(0, 200);
    if (!fact || !opts.searched) continue; // new or changed facts need a search behind them
    const same = old && reusableFact(old) && old.fact.toLowerCase() === fact.toLowerCase();
    const data: Fact = {
      evidence:opts.evidence,
      subject,
      fact,
      kind,
      ...(place ? { place } : {}),
      ...(place && opts.story ? { story: opts.story.slice(0, 120) } : old?.story ? { story: old.story } : {}),
      sources: [...new Set([...(same ? old?.sources || [] : []), ...(opts.sources || [])])].slice(0, 5),
      confirmations: same ? (old!.confirmations || 1) + 1 : 1,
      firstAt: same ? old!.firstAt || now : now,
      at: now,
      disputed: false,
      ...(old && !same ? { previous: old.fact } : old?.previous ? { previous: old.previous } : {}),
    };
    if (old && !same) console.log(`[facts] corrected ${game} / ${subject}: "${old.fact}" -> "${fact}"`);
    writes.push({ id, data });
  }
  if (!writes.length) return 0;
  for (const w of writes) cached.facts.set(w.id, { ...(cached.facts.get(w.id) || {}), ...w.data } as Fact);
  const saved = writes.filter((w) => w.data.fact).length; // learned or re-confirmed (not just flagged as disputed)
  const d = db();
  if (!d) return saved;
  const batch = d.batch();
  const gameRef = d.collection('gameFacts').doc(key);
  batch.set(gameRef, { game: game.slice(0, 120), updatedAt: now }, { merge: true });
  for (const w of writes) batch.set(gameRef.collection('facts').doc(w.id), w.data, { merge: true });
  batch.commit().catch((e) => console.warn('[facts] could not save:', e?.message));
  return saved;
}

// ---- area names from a game's guide ----
const areaCache = new Map<string, { names: string[]; readAt: number }>();

/** The game's areas, as named in its guide (empty if it has no guide yet). Cached for 10 minutes. */
export async function getGuideAreaNames(game: string | undefined): Promise<string[]> {
  if (!game) return [];
  const key = gameKey(game);
  const hit = areaCache.get(key);
  if (hit && Date.now() - hit.readAt < 10 * 60_000) return hit.names;
  const d = db();
  if (!d) return hit?.names || [];
  try {
    const snap = await d.collection('guides').doc(key).get();
    const names = ((snap.exists ? snap.data()?.areas : null) || []).map((a: any) => String(a?.name || '')).filter(Boolean).slice(0, 300);
    areaCache.set(key, { names, readAt: Date.now() });
    return names;
  } catch {
    return hit?.names || [];
  }
}

/**
 * The parts of an answer that Google's grounding data says a search result backs up. Used to make sure a fact the AI
 * reports really came from a search, not from its memory.
 */
export function groundedText(response: any): string[] {
  const sups = response?.candidates?.[0]?.groundingMetadata?.groundingSupports;
  return Array.isArray(sups) ? sups.map((x: any) => String(x?.segment?.text || '')).filter(Boolean) : [];
}

/** A grounded segment is generated text with a citation, not the source itself.
 * Never infer a claim from a subject match or quote part of a conditional. */
export function reusableFact(f:{evidence?:string;disputed?:boolean;sources?:string[]}) {
  return !f.disputed && !!f.sources?.length && (f.evidence==='guide'||f.evidence==='grounded');
}
const normalizeClaim=(s:string)=>s.normalize('NFC').toLowerCase().replace(/\*\*/g,'').replace(/\s+/g,' ').trim().replace(/[.。]$/,'');
export function supportedClaim(subject:string,fact:string,grounded:string[]){
  const claim=normalizeClaim(fact);
  const name=normalizeClaim(subject);
  if(!name||claim.length<8||fact.length>200||!claim.includes(name)||/[<>@]|https?:|\b(?:you|your|mine|my|i|we|our)\b/i.test(fact))return false;
  return grounded.some(s=>normalizeClaim(s)===claim);
}
export function factsBackedBySearch(reports: FactReport[], grounded: string[]): FactReport[] {
  return reports.filter(r=>r.status==='disputed'||supportedClaim(r.subject||'',r.fact||'',grounded));
}

/** Web pages a response's searches used (domains), to note where a fact came from. */
export function searchSources(response: any): string[] {
  const chunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];
  const out: string[] = [];
  for (const c of chunks) {
    const t = String(c?.web?.title || c?.web?.domain || '').trim();
    if (t && !out.includes(t)) out.push(t);
    if (out.length >= 3) break;
  }
  return out;
}

/** Pull the <qc-facts> block out of an answer. */
export function extractFacts(text: string): { text: string; facts: FactReport[] } {
  const facts: FactReport[] = [];
  const cleaned = text.replace(/<qc-facts>([\s\S]*?)<\/qc-facts>/gi, (_m, body) => {
    try {
      const arr = JSON.parse(String(body).trim());
      if (Array.isArray(arr))
        for (const f of arr)
          if (f && f.subject)
            facts.push({
              subject: String(f.subject),
              fact: f.fact ? String(f.fact) : undefined,
              kind: f.kind ? String(f.kind).toLowerCase() : undefined,
              status: f.status === 'disputed' ? 'disputed' : 'verified',
            });
    } catch {
      /* dropped */
    }
    return '';
  });
  return { text: cleaned.replace(/\n{3,}/g, '\n\n').trim(), facts };
}

// ---- demand: which games (and languages) players ask about ----
// gameStats/{game}: how many questions, roughly how many different players, and in which languages. The guide
// pipeline (scripts/pipeline/run.ts) uses it to decide which games get guides, upgrades and translations.
// Players are counted by a short one-way hash (no ids stored), capped at 200 per game.
import crypto from 'crypto';
import { isTestTraffic } from './testTraffic';
import { activityHappened } from './activityHook';
export function recordGameDemand(game: string | undefined, userId: string, language: string): void {
  if (!game || isTestTraffic(userId)) return;
  const key = gameKey(game);
  if (!key) return;
  const d = db();
  if (!d) return;
  const who = crypto.createHash('sha256').update(`qc:${userId}`).digest('hex').slice(0, 12);
  const lang = String(language || 'English').replace(/[^A-Za-z ]/g, '').slice(0, 40) || 'English';
  const ref = d.collection('gameStats').doc(key);
  d.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const cur = snap.data() || {};
    const players: string[] = Array.isArray(cur.players) ? cur.players : [];
    const langs: Record<string, number> = cur.languages || {};
    langs[lang] = (langs[lang] || 0) + 1;
    tx.set(ref, {
      game: String(game).slice(0, 120),
      questions: (cur.questions || 0) + 1,
      players: players.includes(who) || players.length >= 200 ? players : [...players, who],
      languages: langs,
      lastAsked: Date.now(),
    }, { merge: true });
  }).catch(() => {});
}

// ---- daily activity: questions, players and guests, and which app ----
// stats/{YYYY-MM-DD} (Central time): questions from signed-in players vs guests, how many different ones (counted by a
// short one-way hash, nothing personal stored), and desktop / web / Deck. The guide pipeline's Discord summary shows it.
export const statsDay = (t = Date.now()) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
/** The owner's own accounts (ADMIN_EMAILS on the server): marked in the daily stats so player reports can leave them out. */
const ownerEmails = () => (process.env.ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const playerHashOf = (userId: string) => crypto.createHash('sha256').update(`qc:${userId}`).digest('hex').slice(0, 12);
export type PlayerTier = 'free' | 'premium' | 'guest';

/**
 * One answer's AI cost for the weekly player report (scripts/pipeline/playerWeek.ts): stats/{day}.costs.{player}
 * { dollars, questions, tier }, by the same anonymous id as the daily activity. An owner's account (ADMIN_EMAILS) is
 * also listed in stats/{day}.owners, so reports can leave it out. Test traffic isn't counted.
 */
/** Also counted per player (for /stats' answer cost, ownerStats.ts): questions that searched, and ones with a screenshot. */
export function recordDailyCost(userId: string, tier: PlayerTier, dollars: number, email?: string, o: { searched?: boolean; shot?: boolean } = {}): void {
  const d = db();
  if (!d || !userId || isTestTraffic(userId)) return;
  const who = playerHashOf(userId);
  const owner = !!email && ownerEmails().includes(String(email).toLowerCase());
  d.collection('stats').doc(statsDay()).set({
    costs: { [who]: { dollars: FieldValue.increment(Math.max(0, Number(dollars) || 0)), questions: FieldValue.increment(1), tier, ...(o.searched ? { searched: FieldValue.increment(1) } : {}), ...(o.shot ? { shots: FieldValue.increment(1) } : {}) } },
    ...(owner ? { owners: FieldValue.arrayUnion(who) } : {}),
  }, { merge: true }).catch(() => {});
}

/**
 * Answers by game (answerGames/{day}, Central time; owner, Oct 31 2026): questions, how many searched, and how many
 * missing facts the answers sent to the nightly improver (missingFacts.ts), for the Monday summary's "Answers by game"
 * (scripts/pipeline/answerWeek.ts). Both should fall as the guides fill in. Not the owner's accounts, not test traffic.
 */
export function recordAnswerGame(game: string | undefined, userId: string, email: string | undefined, o: { question?: boolean; searched?: boolean; missing?: number }): void {
  const d = db();
  const key = game ? gameKey(game) : '';
  if (!d || !key || !userId || isTestTraffic(userId)) return;
  if (email && ownerEmails().includes(String(email).toLowerCase())) return;
  d.collection('answerGames').doc(statsDay()).set({
    [key]: {
      name: String(game).slice(0, 120),
      ...(o.question ? { q: FieldValue.increment(1) } : {}),
      ...(o.searched ? { s: FieldValue.increment(1) } : {}),
      ...(o.missing ? { m: FieldValue.increment(o.missing) } : {}),
    },
  }, { merge: true }).catch(() => {});
}

/**
 * A player who asked with no questions left today ("You've used today's…"): stats/{day}.limitHit.{player} = tier, and
 * each refused question counted (stats/{day}.limitRefused.{player}, and by the hour in statsHours/{UTC hour}.lh.{player}
 * { t: tier, n } for /stats' rolling windows; counted from Nov 17 2026). Shows when players regularly run out.
 */
export function recordLimitHit(userId: string, tier: PlayerTier, email?: string): void {
  const d = db();
  if (!d || !userId || isTestTraffic(userId)) return;
  const who = playerHashOf(userId);
  const owner = !!email && ownerEmails().includes(String(email).toLowerCase());
  d.collection('stats').doc(statsDay()).set({
    limitHit: { [who]: tier },
    limitRefused: { [who]: FieldValue.increment(1) },
    ...(owner ? { owners: FieldValue.arrayUnion(who) } : {}),
  }, { merge: true }).catch(() => {});
  const hour = new Date().toISOString().slice(0, 13);
  d.collection('statsHours').doc(hour).set({
    at: Date.parse(`${hour}:00:00Z`),
    lh: { [who]: { t: tier, n: FieldValue.increment(1) } },
  }, { merge: true }).catch(() => {});
}

/**
 * One Talk reply (owner, Dec 1 2026: "update the quest compendium stats website to include talk statistics"), counted
 * apart from questions: statsHours/{UTC hour}.p.{player} { t: replies, tv: spoken, tc: dollars, ts: searched,
 * ta: { app: replies }, g } beside the questions' q, for /stats' Talk section (ownerStats.ts talkIn). An owner's
 * account is listed in stats/{day}.owners like a question's. Test traffic isn't counted. Counted from Dec 1 2026
 * (before that, Talk replies were counted as questions).
 */
export function recordTalkActivity(userId: string, isGuest: boolean, userAgent: string | undefined, appHeader = '', o: { voice?: boolean; dollars?: number; searched?: boolean } = {}, email?: string): void {
  const d = db();
  if (!d || !userId || isTestTraffic(userId)) return;
  const who = playerHashOf(userId);
  const ua = String(userAgent || '');
  const app = /QuestCompendiumDeck/i.test(ua) ? 'deck' : appHeader === 'desktop' || /Electron/i.test(ua) ? 'desktop' : 'web';
  const hour = new Date().toISOString().slice(0, 13);
  d.collection('statsHours').doc(hour).set({
    at: Date.parse(`${hour}:00:00Z`),
    p: { [who]: {
      t: FieldValue.increment(1), g: isGuest, ta: { [app]: FieldValue.increment(1) },
      ...(o.voice ? { tv: FieldValue.increment(1) } : {}),
      ...(o.searched ? { ts: FieldValue.increment(1) } : {}),
      tc: FieldValue.increment(Math.max(0, Number(o.dollars) || 0)),
    } },
  }, { merge: true }).catch(() => {});
  if (email && ownerEmails().includes(String(email).toLowerCase())) {
    d.collection('stats').doc(statsDay()).set({ owners: FieldValue.arrayUnion(who) }, { merge: true }).catch(() => {});
  }
  activityHappened(); // a Talk record? (records.ts)
}

/** A player out of today's Talk replies (the 429 "You've used today's … Talk replies"): statsHours/{UTC hour}.tl.{player} { t: tier, n }. */
export function recordTalkLimit(userId: string, tier: PlayerTier): void {
  const d = db();
  if (!d || !userId || isTestTraffic(userId)) return;
  const hour = new Date().toISOString().slice(0, 13);
  d.collection('statsHours').doc(hour).set({
    at: Date.parse(`${hour}:00:00Z`),
    tl: { [playerHashOf(userId)]: { t: tier, n: FieldValue.increment(1) } },
  }, { merge: true }).catch(() => {});
}

export function recordDailyActivity(userId: string, isGuest: boolean, userAgent: string | undefined, appHeader = '', from = ''): void {
  const d = db();
  if (!d || !userId || isTestTraffic(userId)) return; // test scripts and local servers aren't players
  const who = crypto.createHash('sha256').update(`qc:${userId}`).digest('hex').slice(0, 12);
  const ua = String(userAgent || '');
  const app = /QuestCompendiumDeck/i.test(ua) ? 'deck' : appHeader === 'desktop' || /Electron/i.test(ua) ? 'desktop' : 'web';
  // The same by the hour (statsHours/{UTC hour}), per anonymous player, for the owner's rolling /stats (ownerStats.ts).
  const hour = new Date().toISOString().slice(0, 13);
  d.collection('statsHours').doc(hour).set({
    at: Date.parse(`${hour}:00:00Z`),
    p: { [who]: { q: FieldValue.increment(1), g: isGuest, a: { [app]: FieldValue.increment(1) } } },
  }, { merge: true }).catch(() => {});
  const ref = d.collection('stats').doc(statsDay());
  d.runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data() || {};
    const field = isGuest ? 'guests' : 'players';
    const seen: string[] = Array.isArray(cur[field]) ? cur[field] : [];
    const apps: Record<string, number> = cur.apps || {};
    apps[app] = (apps[app] || 0) + 1;
    tx.set(ref, {
      questions: (cur.questions || 0) + 1,
      [isGuest ? 'guestQuestions' : 'playerQuestions']: (cur[isGuest ? 'guestQuestions' : 'playerQuestions'] || 0) + 1,
      [field]: seen.includes(who) || seen.length >= 1000 ? seen : [...seen, who],
      apps,
      // Questions by where the player came from (the ?from= tag on the link into the app; visitSources.ts).
      ...(from ? { sourceQuestions: { ...(cur.sourceQuestions || {}), [from]: ((cur.sourceQuestions || {})[from] || 0) + 1 } } : {}),
      updatedAt: Date.now(),
    }, { merge: true });
  }).catch(() => {});
  activityHappened(); // a questions or players record? (records.ts)
}
