/**
 * Shared bits for the guide builder and publisher (run on your PC with `npx tsx`, like the dev server: it uses the
 * GEMINI_API_KEY from .env and your gcloud login for Firestore).
 */
import { parseSteamAchievements } from './steamAchievements';
import dotenv from 'dotenv';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { apiLimits, searchesToday, recordSearchDay, pipelineRoom, playerSearchOk, SearchDayWait } from '../../apiLimits';
import { pipelineSearchRoom, pipelineShare, PLAYER_MONTHLY, recordMonthly, monthlyBudgetOk } from '../../searchGuard';
import { GoogleGenAI } from '@google/genai';
import { AsyncLocalStorage } from 'async_hooks';
import { billedUsage, withOutputCap, maybeBilledFailure, worstCaseDollars } from '../../usage';
import { recordSpend, scriptSpendSource, spendArea } from '../../spendLedger';
import { openaiFor, openaiGenerate } from '../../openaiGemini';
import { openaiUnavailable } from '../../openaiAnswer';

/** The pipeline's AI on OpenAI (owner, Nov 19 2026): PIPELINE_OPENAI=1; Gemini answers what OpenAI can't (openaiGemini.ts). */
export const pipelineOnOpenAI = () => process.env.PIPELINE_OPENAI === '1';

dotenv.config();
if (!getApps().length) initializeApp({ projectId: 'quest-compendium-1bccf' });

export const db = () => getFirestore();

/**
 * What this process has spent on Gemini, from each response's usage data (tokens with thinking, and searches), plus
 * what its child scripts reported (addChildUsage). Printed as a "Usage:" line when the process exits, which the
 * pipeline reads as the step's real cost. PIPELINE_STEP_DOLLARS, when set, is a hard limit: once this process has
 * spent it, every further call is refused.
 */
export const ledger = { calls: 0, input: 0, output: 0, thinking: 0, searches: 0, tokenDollars: 0, searchDollars: 0, unpriced: 0, failedCalls: 0 };
export const ledgerDollars = () => ledger.tokenDollars + ledger.searchDollars;
/**
 * Work run from a developer's machine (not the Cloud Run jobs, which have their own budgets): each call's cost is added
 * to system/localSpend.months.{YYYY-MM}, so the pipeline summary's month total includes it. Tracked from 2026-10-13.
 */
const IS_LOCAL = !process.env.CLOUD_RUN_JOB && !process.env.K_SERVICE;
async function recordLocal(dollars: number, searches: number) {
  // Core programme work run locally is charged to the core budget already (core.ts): not counted twice.
  if (!IS_LOCAL || !(dollars > 0) || process.env.CORE_CHARGED === '1') return;
  const m = new Date().toISOString().slice(0, 7);
  await getFirestore().collection('system').doc('localSpend').set({ months: { [m]: { dollars: FieldValue.increment(dollars), calls: FieldValue.increment(1), searches: FieldValue.increment(searches) } }, updatedAt: Date.now() }, { merge: true }).catch(() => {});
}
/**
 * The spending record by area for /admin/stats (spendLedger.ts): inside the server (Worth getting here, achievement help)
 * under the request's area, kept and written with the server's; in a script under the job and script's name, now.
 */
const IN_SERVER = !!process.env.K_SERVICE;
async function countSpend(model: string, dollars: number, searches: number) {
  if (IN_SERVER) return void recordSpend({ source: 'server', area: spendArea.getStore()?.area || 'background', model, dollars, searches, buffered: true });
  await recordSpend({ ...scriptSpendSource(), model, dollars, searches });
}
/**
 * Per-task usage when several run at once (flagship pages in parallel): calls made inside usageScope.run(scope, ...)
 * are added to that scope as well as to the process ledger.
 */
export const usageScope = new AsyncLocalStorage<{ dollars: number; searches: number }>();
/**
 * Searches made for a player who is waiting (the on-demand "Worth getting here", worthOnDemand.ts): inside
 * searchForPlayers.run('players', ...) they use the players' room for the day and month and count as theirs, not the
 * pipeline's share.
 */
export const searchForPlayers = new AsyncLocalStorage<'players'>();
const STEP_LIMIT = Number(process.env.PIPELINE_STEP_DOLLARS || 0);
let ledgerPrinted = false;
const printLedgerOnExit = () => {
  if (ledgerPrinted) return;
  ledgerPrinted = true;
  process.on('exit', () => console.log(usageLine()));
};
export const usageLine = () =>
  `Usage: ${ledger.calls} call(s), in=${ledger.input} out=${ledger.output} thinking=${ledger.thinking} searches=${ledger.searches}, ` +
  `tokens $${ledger.tokenDollars.toFixed(4)} + searches $${ledger.searchDollars.toFixed(4)} = $${ledgerDollars().toFixed(4)}${ledger.unpriced ? ` (${ledger.unpriced} unpriced call(s))` : ''}${ledger.failedCalls ? ` (tokens include ${ledger.failedCalls} failed call(s) at their worst case)` : ''}`;
/** A child script's "Usage:" line, added to this process's ledger (repair.ts runs build.ts as a child). */
export function addChildUsage(out: string) {
  const m = String(out).match(/^Usage: (\d+) call\(s\), in=(\d+) out=(\d+) thinking=(\d+) searches=(\d+), tokens \$([\d.]+) \+ searches \$([\d.]+)/m);
  if (!m) return;
  ledger.calls += +m[1]; ledger.input += +m[2]; ledger.output += +m[3]; ledger.thinking += +m[4]; ledger.searches += +m[5];
  ledger.tokenDollars += +m[6]; ledger.searchDollars += +m[7];
  printLedgerOnExit();
}
/** What a child script may still spend under this process's limit (for its PIPELINE_STEP_DOLLARS); '' = no limit. */
export const stepDollarsLeft = () => (STEP_LIMIT ? String(Math.max(0.0001, STEP_LIMIT - ledgerDollars()).toFixed(4)) : '');

export function gemini(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error('GEMINI_API_KEY is missing from .env');
  const client = new GoogleGenAI({ apiKey });
  // This client counts its own searches (below): code handed a client checks this before counting (countUncounted).
  (client as any).countsSearches = true;
  const generate = client.models.generateContent.bind(client.models);
  (client.models as any).generateContent = async (request: any) => {
    if (STEP_LIMIT && ledgerDollars() >= STEP_LIMIT) throw new Error(`spending cap: this step has spent its $${STEP_LIMIT.toFixed(2)}`);
    // Google's daily search limit (config/apiLimits): the pipeline's share used up, a searching call waits for tomorrow.
    const forPlayers = searchForPlayers.getStore() === 'players';
    if (forPlayers && (request?.config?.tools || []).some((t: any) => t && t.googleSearch)) {
      const [l, d] = await Promise.all([apiLimits(), searchesToday()]);
      if (!playerSearchOk(l, d) || !(await monthlyBudgetOk())) throw new SearchDayWait(`search day limit: the day's ${l.searchDaily} searches (or the month's budget) are used up`);
    } else if ((request?.config?.tools || []).some((t: any) => t && t.googleSearch)) {
      const [l, d] = await Promise.all([apiLimits(), searchesToday()]);
      if (pipelineRoom(l, d) <= 0) throw new SearchDayWait(`search day limit: the pipeline's ${l.pipelineSearchDaily} searches for today are used up (${d.pipeline} pipeline, ${d.total} of ${l.searchDaily} in all)`);
      // The month's share (the pipeline and the flagship builds together; players keep their own reserve).
      if ((await pipelineSearchRoom()) <= 0) throw new SearchDayWait(`search day limit: the pipeline's month share (${pipelineShare()} searches) is used up until the 1st; players keep their own ${PLAYER_MONTHLY()}`);
    }
    request = withOutputCap(request);
    let res: any;
    try {
      const oaModel = pipelineOnOpenAI() ? openaiFor(request) : '';
      res = oaModel
        ? await openaiGenerate(request, oaModel).catch((e: any) => {
            // OpenAI overloaded or down: this one call goes to Gemini instead.
            if (!openaiUnavailable(e)) throw e;
            console.warn(`[openai] ${oaModel} unavailable (${e?.status || ''}): Gemini answers this call`);
            return generate(request);
          })
        : await generate(request);
    } catch (e) {
      // A call that may have run before failing is counted at its worst case (it's billed; we never see how much).
      if (maybeBilledFailure(e)) {
        const worst = worstCaseDollars(request);
        ledger.failedCalls++; ledger.calls++; ledger.tokenDollars += worst;
        const scope = usageScope.getStore();
        if (scope) scope.dollars += worst;
        printLedgerOnExit();
        await recordLocal(worst, 0);
        await countSpend(String(request?.model || ''), worst, 0);
      }
      throw e;
    }
    // Priced as the model that answered (an OpenAI model's tokens and $0.01 searches).
    const u = billedUsage(typeof res?.model === 'string' && /^gpt-/i.test(res.model) ? res.model : String(request?.model || ''), res);
    // Every search counts toward today's total and the month's (searchGuard.ts), here, once, and before the call returns.
    const byOpenAI = typeof res?.model === 'string' && /^gpt-/i.test(res.model);
    if (u.searches) await Promise.all([recordSearchDay(u.searches, forPlayers ? 'players' : 'pipeline'), recordMonthly(u.searches, forPlayers ? 'players' : undefined, byOpenAI)]);
    ledger.calls++; ledger.input += u.input; ledger.output += u.output; ledger.thinking += u.thinking; ledger.searches += u.searches;
    ledger.tokenDollars += u.tokenDollars; ledger.searchDollars += u.searchDollars;
    if (!u.priced) ledger.unpriced++;
    const scope = usageScope.getStore();
    if (scope) { scope.dollars += u.tokenDollars + u.searchDollars; scope.searches += u.searches; }
    printLedgerOnExit();
    await recordLocal(u.tokenDollars + u.searchDollars, u.searches);
    await countSpend(String(request?.model || ''), u.tokenDollars + u.searchDollars, u.searches);
    return res;
  };
  // Streamed calls (the model comparisons' replay) are counted too, once the stream ends (owner, Nov 16 2026: they
  // weren't, and Google bills them all the same).
  const stream = client.models.generateContentStream.bind(client.models);
  (client.models as any).generateContentStream = async (request: any) => {
    const forPlayers = searchForPlayers.getStore() === 'players';
    const it = await stream(request);
    return (async function* () {
      let n = 0, usageMetadata: any = null;
      for await (const ch of it) {
        n = Math.max(n, searchesIn(ch));
        if ((ch as any)?.usageMetadata) usageMetadata = (ch as any).usageMetadata;
        yield ch;
      }
      if (n) {
        await Promise.all([recordSearchDay(n, forPlayers ? 'players' : 'pipeline'), recordMonthly(n, forPlayers ? 'players' : undefined)]);
        ledger.searches += n;
      }
      // The spending record has the tokens too (from the last chunk's usage), with the searches.
      const u = billedUsage(String(request?.model || ''), { usageMetadata: usageMetadata || {}, candidates: [{ groundingMetadata: { webSearchQueries: Array(n).fill('') } }] });
      await countSpend(String(request?.model || ''), u.tokenDollars + u.searchDollars, n);
    })();
  };
  return client;
}

export const MODEL = process.env.GUIDE_MODEL || process.env.MAIN_MODEL || 'gemini-3.8-flash';

/** Whether a game is a remake or remaster of an earlier game, and the years of both (saved as guides/{game}.edition). */
export type Edition = { checked: number; remake: boolean; kind?: 'remake' | 'remaster'; year?: number; original?: string; originalYear?: number };

/**
 * Work out once per guide whether the game is a remake or remaster. The release year and store description come from
 * Steam (where a new remake usually says what it remakes, even when the AI doesn't know the game yet); the AI decides
 * from that, with no web search, so quick mode stays search-free. Saved on the guide document and reused after that.
 */
export async function editionOf(game: string, guideRef: FirebaseFirestore.DocumentReference): Promise<Edition> {
  const saved = (await guideRef.get()).data()?.edition as Edition | undefined;
  if (saved?.checked) return saved;
  let year: number | undefined, about = '';
  try {
    const items: any[] = (((await (await fetch(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(game)}&cc=us&l=english`)).json()) as any)?.items) || [];
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const hit = items.find((i) => norm(i.name) === norm(game)) || items[0];
    if (hit) {
      const d: any = ((await (await fetch(`https://store.steampowered.com/api/appdetails?appids=${hit.id}&filters=basic,release_date&cc=us&l=english`)).json()) as any)?.[hit.id]?.data;
      year = Number((String(d?.release_date?.date || '').match(/(19|20)\d\d/) || [])[0]) || undefined;
      about = String(d?.short_description || '').replace(/<[^>]+>/g, ' ').slice(0, 600);
    }
  } catch {
    /* not on Steam (or Steam unreachable): the AI decides from what it knows */
  }
  let e: Edition = { checked: Date.now(), remake: false, ...(year ? { year } : {}) };
  try {
    const res: any = await gemini().models.generateContent({
      model: MODEL,
      contents: [{ role: 'user', parts: [{ text:
        `Is the video game "${game}"${year ? ` (released ${year})` : ''} a remake or remaster of an earlier game?` +
        (about ? ` Its store description: "${about}"` : '') +
        '\nReply with these lines only:\nKIND: remake, remaster or neither\nYEAR: this version\'s release year\nORIGINAL: the earlier game it remakes or remasters (or empty)\nORIGINAL_YEAR: that game\'s release year (or empty)',
      }] }],
      config: { temperature: 0 },
    });
    const text = String(res?.text || '');
    const get = (k: string) => (text.match(new RegExp(`^\\s*${k}:\\s*(.+)$`, 'im')) || [])[1]?.trim() || '';
    const kind = get('KIND').toLowerCase();
    if (kind === 'remake' || kind === 'remaster') {
      e = {
        checked: Date.now(), remake: true, kind,
        year: year || Number((get('YEAR').match(/(19|20)\d\d/) || [])[0]) || undefined,
        original: get('ORIGINAL').slice(0, 120) || undefined,
        originalYear: Number((get('ORIGINAL_YEAR').match(/(19|20)\d\d/) || [])[0]) || undefined,
      };
    }
  } catch {
    return e; // not saved, so the next run asks again
  }
  await guideRef.set({ edition: JSON.parse(JSON.stringify(e)) }, { merge: true });
  return e;
}

/** The prompt note for a remake or remaster (empty for other games). */
export function editionNote(e: Edition | undefined, game: string): string {
  if (!e?.remake) return '';
  const what = `the ${e.year ? `${e.year} ` : ''}${e.kind || 'remake'}${e.original ? ` of ${e.original}${e.originalYear ? ` (${e.originalYear})` : ''}` : ' of an earlier game'}`;
  return (
    ` Important: "${game}" is ${what}. Only include details confirmed for this ${e.year ? `${e.year} ` : ''}version: item ` +
    'locations, features, menus, systems and achievements often differ from the original. Do not use sources about the ' +
    'original release for those unless they confirm this version is the same; leave out anything only confirmed for the original.'
  );
}

/** Same key rules as the game knowledge base (searchGuard.ts), so guides and facts line up. */
export const slug = (x: string, max = 80) =>
  x
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max);
export const gameKey = (game: string) =>
  game
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

/**
 * A revisit (the same place in a later world, era or chapter) is its own page: "Narshe (World of Ruin)", address
 * narshe-world-of-ruin. The first visit keeps the plain name.
 */
export const visitName = (name: string, revisit?: string) => {
  const base = name.trim();
  const raw = String(revisit || '').trim();
  // The AI sometimes puts the whole visit name in the revisit field ("Baron Castle (Surface)"): use it as the name.
  if (raw.toLowerCase().startsWith(`${base.toLowerCase()} (`) && raw.endsWith(')')) return raw;
  // Brackets inside the field ("Other Place (Surface)"): keep just the last bracketed part, never a nested name.
  const r = (raw.match(/\(([^()]*)\)\s*$/)?.[1] ?? raw.replace(/[()]/g, '')).trim();
  if (!r || /^(none|n\/a|-|first visit)$/i.test(r) || base.toLowerCase().includes(`(${r.toLowerCase()})`)) return base;
  return `${base} (${r})`;
};

/**
 * Tidy an area name from the AI's list: drop a description after a colon ("Kaer Morhen: Defending the fortress"),
 * shorten at a word boundary, and never leave an unclosed bracket (a cut-off "(Battle of Kaer" is removed).
 */
export function cleanAreaName(raw: string, max = 80): string {
  let n = String(raw || '').replace(/\s+/g, ' ').trim();
  const colon = n.search(/:\s/);
  if (colon > 0) n = n.slice(0, colon).trim();
  if (n.length > max) n = (/\s/.test(n[max]) ? n.slice(0, max) : n.slice(0, max).replace(/\s+\S*$/, '')).trim();
  while ((n.match(/\(/g) || []).length > (n.match(/\)/g) || []).length) n = n.slice(0, n.lastIndexOf('(')).trim();
  while ((n.match(/\)/g) || []).length > (n.match(/\(/g) || []).length) n = n.replace(/\)(?!.*\))/, '').trim();
  return n.replace(/[\s,;:–-]+$/, '').trim();
}

/** Loose key for spotting the same place under slightly different names ("Returner Hideout" vs "Returners' Hideout"). */
export const looseKey = (name: string) =>
  slug(name)
    .split('-')
    .filter((w) => w && w !== 'the')
    .map((w) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w))
    .join('-');

/**
 * Which page an area name belongs to: an alias saved on the guide (a merged or renamed page), else an existing page
 * with the same loose name, else a new page.
 */
export function resolveArea(
  name: string,
  order: { slug: string; name: string }[],
  aliases: Record<string, string> = {},
): { slug: string; name: string } {
  const s = slug(name);
  const target = aliases[s];
  if (target) return { slug: target, name: order.find((o) => o.slug === target)?.name || name };
  const same = order.find((o) => o.slug === s) || order.find((o) => looseKey(o.name) === looseKey(name));
  return same ? { slug: same.slug, name: same.name } : { slug: s, name };
}

const baseName = (name: string) => name.replace(/\s*\([^)]*\)\s*$/, '').trim();

/**
 * Tidy a new area list against the guide: a "(World of Ruin)" suffix only marks a revisit, so it's dropped when the
 * place has no earlier visit (no existing page for it and not listed earlier without the suffix). Names that already
 * match a page (exactly, loosely or through an alias) are left alone, so they reuse that page.
 */
export function normalizeVisits<T extends { name: string }>(
  areas: T[],
  order: { slug: string; name: string }[],
  aliases: Record<string, string> = {},
): T[] {
  const known = (n: string) => {
    const r = resolveArea(n, order, aliases);
    return order.some((o) => o.slug === r.slug);
  };
  return areas.map((a, i) => {
    const base = baseName(a.name);
    if (base === a.name || known(a.name)) return a;
    // Compare with the base names of earlier entries too: "Sun Keep (600 A.D.)" after "Sun Keep (65,000,000 B.C.)" is a
    // later visit to the same place, so it keeps its suffix (and gets its own page).
    const earlierVisit = known(base) || areas.slice(0, i).some((b) => looseKey(baseName(b.name)) === looseKey(base));
    return earlierVisit ? a : { ...a, name: base };
  });
}

export function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0) return fallback;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : 'true';
}

/** Pull the first JSON array or object out of a model reply (grounded replies can't be forced into pure JSON). */
export function parseJson<T = any>(text: string): T | null {
  const clean = String(text || '').replace(/```json|```/g, '');
  for (const [open, close] of [['[', ']'], ['{', '}']] as const) {
    const a = clean.indexOf(open);
    const b = clean.lastIndexOf(close);
    if (a >= 0 && b > a) {
      try {
        return JSON.parse(clean.slice(a, b + 1)) as T;
      } catch {
        /* try the other shape */
      }
    }
  }
  return null;
}

export const searchesIn = (response: any): number => {
  const q = response?.candidates?.[0]?.groundingMetadata?.webSearchQueries;
  return Array.isArray(q) ? q.length : 0;
};

/** Our own site can turn up in search results: it can never be a source for what it already says (owner, Nov 10 2026). */
export const OWN_SITE = /quest\s*compendium/i;
export const sourcesIn = (response: any): string[] => {
  const chunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  const out: string[] = [];
  if (Array.isArray(chunks)) for (const c of chunks) {
    const t = String(c?.web?.title || c?.web?.domain || '').trim();
    if (t && !OWN_SITE.test(t) && !out.includes(t)) out.push(t);
  }
  return out;
};

export type GuideEntry = {
  id: string; name?: string; text?: string; where?: string; weakness?: string; steal?: string; sells?: string; notes?: string; missable?: boolean; sources?: string[];
  /** The exact final step: the action or check that gets it ("drag the Scuffed Rock aside", "pass a Perception check"). */
  how?: string;
  /** Missable because: what locks it out ("lost once you leave for Act 2"). */
  lockout?: string;
};

/**
 * The standard for a missable entry (shared by the builders, the missables repair and the reviewer): where starts from
 * a findable anchor and ends at the exact spot, how is the final action or check, lockout is what makes it missable.
 */
export const MISSABLE_STANDARD =
  'A missable entry must be findable: "where" starts from a findable anchor (a waypoint, a named NPC, a major landmark, or ' +
  'the map coordinates if the game shows them) and ends at the exact container or object; "how" is the exact final step, ' +
  'the action or check needed ("drag the Scuffed Rock aside", "jump down to the lower ledge", "pass a Perception check"); ' +
  '"missable because" says what locks it out ("lost once you leave for Act 2", "gone if you side with the goblins").';

/**
 * An area page's summary box and the way to it: what the place is (region or parent area, level range, quests,
 * services and important NPCs, enemy types) and how to get there (directions from a named neighbouring place, the
 * areas it connects to, map coordinates when the game shows them).
 */
export type GuideInfo = {
  region?: string; levels?: string; quests?: string[]; services?: string[]; enemyTypes?: string[];
  directions?: string; connected?: string[]; coords?: string; sources?: string[];
};

/** The builders' INFO and WAY lines (and the fill-in repair's). */
export const INFO_FORMAT =
  'INFO: region or parent area | level range (empty if the game has no levels) | quests here (separated by ;) | services and important NPCs (separated by ;) | enemy types (separated by ;)';
export const WAY_FORMAT =
  'WAY: how to get here, starting from a named neighbouring place, waypoint or landmark (e.g. "north-east of Mulbrydale, over the bridge") | areas this one connects to (separated by ;) | the map coordinates if the game shows them (empty otherwise)';

const infoText = (v: string | undefined, n: number) => {
  const t = String(v || '').replace(/\s+/g, ' ').trim();
  return !t || /^(none|n\/a|-|unknown|empty|no levels?)\.?$/i.test(t) ? undefined : t.slice(0, n);
};
const infoList = (v: string | undefined) =>
  String(v || '').split(/\s*;\s*/).map((x) => infoText(x, 80)).filter(Boolean).slice(0, 8) as string[];

/** An INFO line's fields, merged into the page's info. */
export function parseInfoFields(f: string[], into: GuideInfo = {}): GuideInfo {
  const out: GuideInfo = { ...into };
  const region = infoText(f[0], 100), levels = infoText(f[1], 40);
  const quests = infoList(f[2]), services = infoList(f[3]), enemyTypes = infoList(f[4]);
  if (region) out.region = region;
  if (levels) out.levels = levels;
  if (quests.length) out.quests = quests;
  if (services.length) out.services = services;
  if (enemyTypes.length) out.enemyTypes = enemyTypes;
  return out;
}
/** A WAY line's fields, merged into the page's info. */
export function parseWayFields(f: string[], into: GuideInfo = {}): GuideInfo {
  const out: GuideInfo = { ...into };
  const directions = infoText(f[0], 300), connected = infoList(f[1]), coords = infoText(f[2], 60);
  if (directions) out.directions = directions;
  if (connected.length) out.connected = connected;
  if (coords && /\d/.test(coords)) out.coords = coords;
  return out;
}
/** Has the info anything to show? */
export const hasInfo = (i: GuideInfo | undefined | null) => !!i && !!(i.region || i.levels || i.quests?.length || i.services?.length || i.enemyTypes?.length || i.directions || i.connected?.length || i.coords);

/**
 * An ITEM line's fields: name | where | how | missable because. The older name | where | missable: yes/no still reads.
 * An item is missable when it has a lockout (or an older "yes").
 */
export function parseItem(f: string[], id: string, sources: string[] = []): GuideEntry {
  const strip = (v: string | undefined, label: RegExp) => String(v || '').replace(label, '').trim();
  const none = (v: string) => (/^(none|n\/a|-|no|empty|not missable|can'?t be missed|cannot be missed)\.?$/i.test(v) ? '' : v);
  const where = strip(f[1], /^(exactly\s+)?where\s*:\s*/i);
  if (/^missable\s*:/i.test(f[2] || '')) return { id, name: f[0], where, missable: /yes/i.test(f[2] || ''), sources };
  const how = none(strip(f[2], /^how\s*:\s*/i)).slice(0, 300);
  const lockout = none(strip(f[3], /^(missable(\s+because)?|lockout)\s*:\s*/i)).slice(0, 300);
  return { id, name: f[0], where, ...(how ? { how } : {}), ...(lockout ? { lockout } : {}), missable: !!lockout, sources };
}

/**
 * A page's player-facing text, the part translations cover (names, places, steps, notes; not sources or bookkeeping).
 * Two pages with the same signature need no new translation.
 */
export function translatableText(p: any): string {
  const pick = (list: any[] | undefined, keys: string[]) => (Array.isArray(list) ? list : []).map((e) => keys.map((k) => e?.[k] ?? ''));
  return JSON.stringify([
    p?.name ?? '', p?.story ?? '', p?.overview ?? '',
    pick(p?.items, ['id', 'name', 'where', 'how', 'lockout']),
    pick(p?.secrets, ['id', 'text']),
    pick(p?.enemies, ['id', 'name', 'weakness', 'steal', 'notes']),
    pick(p?.shops, ['id', 'name', 'sells']),
    pick(p?.fights, ['id', 'name', 'enemies', 'threats', 'weaknesses', 'tactics', 'rewards']),
    Array.isArray(p?.tips) ? p.tips : [],
    (Array.isArray(p?.sections) ? p.sections : []).map((x: any) => [x?.title ?? '', pick(x?.entries, ['id', 'text'])]),
    // Flagship pages only (other pages' signatures stay as they were): the walkthrough, the choices, the short version.
    ...(Array.isArray(p?.walkthrough) && p.walkthrough.length
      ? [pick(p.walkthrough, ['id', 'title', 'text', 'tip', 'warn']), (p.choices || []).map((c: any) => [c?.id, c?.title, c?.when ?? '', (c?.options || []).map((o: any) => [o?.label, o?.outcome]), c?.recommended ?? '', c?.note ?? '']), p.advice ?? null]
      : []),
  ]);
}

/** What a missable entry still lacks against the standard (an anchor can only be judged by reading it). */
export function missableGaps(e: { where?: string; how?: string; lockout?: string }): string[] {
  const gaps: string[] = [];
  if (String(e.where || '').trim().length < 25) gaps.push('vague where');
  if (!String(e.how || '').trim()) gaps.push('no final step');
  if (!String(e.lockout || '').trim()) gaps.push('no lockout');
  return gaps;
}
/**
 * A flagship page's walkthrough step: the area in the order a player meets it, as connected text, with the checklist
 * entries (ids) and key fights (ids) found along the way, a tip and a warning.
 */
export type GuideStep = { id: string; title: string; text: string; entries?: string[]; fights?: string[]; tip?: string; warn?: string };
/** An important choice on a flagship page: when it comes up, its options and what each leads to. */
export type GuideChoice = { id: string; title: string; when?: string; options: { label: string; outcome: string }[]; recommended?: string; note?: string };
/** A flagship page's short version, from an experienced player: what matters, what to skip, common mistakes. */
export type GuideAdvice = { matters: string[]; skip: string[]; mistakes: string[] };

export type GuideArea = {
  /** Flagship pages (prototype): the walkthrough, the choices and the short version. */
  walkthrough?: GuideStep[];
  choices?: GuideChoice[];
  advice?: GuideAdvice;
  /** The pages a flagship page was written from (its source pack): credited with links, under the wiki's licence. */
  sourceLinks?: { wiki: string; license?: string; licenseUrl?: string; pages: { title: string; url: string }[] };
  name: string;
  slug: string;
  order: number;
  story: string;
  overview: string;
  items: GuideEntry[];
  secrets: GuideEntry[];
  enemies: GuideEntry[];
  shops: GuideEntry[];
  tips: string[];
  sources: string[];
  status: 'draft' | 'published' | 'held';
  /** How the game's guide is organized, and which group this page is in (a character, "Calendar", "Reference"). */
  group?: string;
  /** Extra sections some structures use (a calendar page's deadlines, missable events, social links, activities). */
  sections?: GuideSection[];
  /** Key fights here: bosses and major set-piece battles, with what it takes to win them. */
  fights?: GuideFight[];
  /** The summary box and the way here (INFO and WAY lines): region, levels, quests, services, enemy types, directions. */
  info?: GuideInfo;
  /** A clearer search-result title and description (from the weekly Search Console check), English pages. */
  seoTitle?: string;
  seoDescription?: string;
  /** false = a quick page, written from the AI's own knowledge and not yet fact-checked. Missing = checked (older pages). */
  verified?: boolean;
  /** Sections the sources couldn't fully cover (walkthrough, items, secrets, choices, fights, services, advice): shown as "may be incomplete". */
  incomplete?: string[];
  /** When an --upgrade run last tried this quick page and couldn't confirm it (later upgrades skip it). */
  upgradeTried?: string;
  checks: { claims: number; supported: number; rejected: number; singleSource: number };
  heldReason?: string;
  updatedAt: number;
};

/** Placeholder values the AI sometimes writes instead of leaving a field empty ("Steal: nothing", "Weakness: N/A"). */
export function blankish(v: unknown): boolean {
  const s = String(v ?? '').trim().toLowerCase().replace(/[.!]+$/, '');
  return !s || /^(none|nothing|no|n\/?a|-+|—|unknown|not applicable|nothing to steal|cannot be stolen|can't be stolen|not stealable|no weakness(es)?|none known)$/.test(s);
}

/** An enemy/item entry with placeholder values removed. */
export function cleanEntry<T extends Record<string, any>>(e: T): T {
  const out: Record<string, any> = { ...e };
  for (const k of ['weakness', 'steal', 'notes', 'where', 'sells']) if (k in out && blankish(out[k])) delete out[k];
  return out as T;
}

/**
 * How a game's guide is organized: its outline by game type. Every page of a guide is the same kind of unit (the
 * guide review found that mixing places, chapters and topics in one guide is the most common way guides go wrong):
 *   area          place to place (towns, dungeons) in story order: most RPGs and adventures
 *   regions       open worlds: a page per region or major city/dungeon, never per visit or story phase
 *   linear        linear games split into numbered chapters, missions or levels (Dead Space, Resident Evil 4,
 *                 Half-Life 2): a page per chapter, named as the game names it, and nothing else
 *   chapters      several protagonists' separate stories (Octopath Traveler): a page per character chapter, grouped by
 *                 character
 *   calendar      calendar-driven games (Persona): a page per month or deadline stretch, reference pages at the end
 *   roguelike     run-based games (Hades): a page per region of a run, plus the hub; never split by run
 *   metroidvania  one interconnected map (Hollow Knight, Metroid): a page per map region in a first-time route
 */
export const LAYOUTS = ['area', 'regions', 'linear', 'chapters', 'calendar', 'roguelike', 'metroidvania'] as const;
export type Layout = (typeof LAYOUTS)[number];
export const isLayout = (v: unknown): v is Layout => (LAYOUTS as readonly string[]).includes(String(v));
/** One line per layout, for prompts that pick or judge a guide's outline. */
export const LAYOUT_CHOICES =
  'area: the player moves from place to place in story order (towns, dungeons, fields), like most RPGs and adventures\n' +
  'regions: an open world, best split by region and major city or dungeon (Skyrim, Elden Ring, The Witcher 3)\n' +
  'linear: a linear game split into numbered chapters, missions or levels (Dead Space, Resident Evil 4, Half-Life 2, Devil May Cry 5, Black Myth: Wukong)\n' +
  'chapters: several protagonists each have their own story chapters, played in any order (Octopath Traveler)\n' +
  'calendar: the game runs on an in-game calendar with deadlines and free days (Persona 3, 4, 5)\n' +
  'roguelike: run-based; each run goes through the same regions (Hades, Dead Cells)\n' +
  'metroidvania: one interconnected map explored as new abilities open it up (Hollow Knight, Metroid Prime, Ori)';

/**
 * Staging: a rebuild or fix is built into guides/{key}--next (its pages never published), reviewed there, and only
 * replaces the live guide when it passes review (scripts/guides/promote.ts). gameKey never produces "--".
 */
export const STAGE_SUFFIX = '--next';
export const stageKey = (key: string) => `${key}${STAGE_SUFFIX}`;
export const isStageKey = (key: string) => key.endsWith(STAGE_SUFFIX);
export const liveKey = (key: string) => (isStageKey(key) ? key.slice(0, -STAGE_SUFFIX.length) : key);

/**
 * Knowledge cutoffs. Quick builds write from the build model's own knowledge, which stops about here (judged from
 * how quick builds of 2024–2026 games turned out), so games released later are never built quick. The reviewer's
 * model can't judge names in games released after its own cutoff, so those reviews always spot-check with searches.
 */
export const QUICK_MODEL_CUTOFF = process.env.QUICK_MODEL_CUTOFF || '2025-01-01';
export const REVIEWER_CUTOFF = process.env.REVIEWER_CUTOFF || '2025-01-01';

/** A game's release date on Steam (the PC date; a console original may be earlier). time is null if unknown or unreleased. */
export async function releaseInfo(game: string, appId?: number): Promise<{ text: string; time: number | null }> {
  try {
    let id = appId;
    if (!id) {
      const r = await fetch(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(game)}&cc=us&l=english`);
      const items: any[] = (await r.json())?.items || [];
      const norm = (s: string) => s.toLowerCase().replace(/[™®©]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
      id = (items.find((i) => norm(i.name) === norm(game)) || null)?.id;
    }
    if (!id) return { text: 'unknown', time: null };
    const r = await fetch(`https://store.steampowered.com/api/appdetails?appids=${id}&filters=release_date&cc=us&l=english`);
    const d: any = (await r.json())?.[id]?.data?.release_date;
    const text = d?.date || 'unknown';
    const t = Date.parse(text);
    return { text, time: d?.coming_soon || !Number.isFinite(t) ? null : t };
  } catch {
    return { text: 'unknown', time: null };
  }
}
/**
 * The release date the cutoffs go by: the guide's `firstReleased` override (YYYY-MM-DD) when set, else Steam's date.
 * The override is for PC ports of older console games (Steam has the later PC date, but the models know the game
 * from its first release): set it on guides/{key} by hand.
 */
export async function guideRelease(game: string, live?: any): Promise<{ text: string; time: number | null }> {
  const first = Date.parse(String(live?.firstReleased || ''));
  if (Number.isFinite(first)) return { text: `${live.firstReleased} (first release)`, time: first };
  return releaseInfo(game, Number(live?.appId) || undefined);
}
/** Released after the cutoff (or not released yet). An unknown date counts as after only when the guide says it's new. */
export const releasedAfter = (r: { text: string; time: number | null }, cutoff: string, newRelease = false) =>
  r.time === null ? newRelease || /coming soon|to be announced|tba|20(2[6-9]|3\d)/i.test(r.text) : r.time >= Date.parse(cutoff);

export type GuideSection = { title: string; check: boolean; entries: { id: string; text: string }[] };

/**
 * A key fight on an area page: a boss or a major set-piece battle (not ordinary enemies), with the enemies, their
 * notable abilities and threats, weaknesses and resistances, the tactics and positions that win it, and the rewards.
 */
export type GuideFight = { id: string; name: string; enemies?: string; threats?: string; weaknesses?: string; tactics?: string; rewards?: string; sources?: string[]; updatedFrom?: string };

/** Steam's language names for its pages (official translations of achievement names and descriptions). */
export const STEAM_LANG: Record<string, string> = {
  en: 'english', es: 'latam', pt: 'brazilian', de: 'german', fr: 'french', ru: 'russian', ja: 'japanese', ko: 'koreana', zh: 'schinese',
};

/** A game's public achievement list from Steam in one language: name, description, icon and % of players. */
export async function steamAchievements(appId: number, lang = 'en'): Promise<{ name: string; desc: string; icon: string; rarity: number | null }[]> {
  const l = STEAM_LANG[lang] || 'english';
  const r = await fetch(`https://steamcommunity.com/stats/${appId}/achievements/?l=${l}`, { headers: { Cookie: `Steam_Language=${l}` } });
  if (!r.ok) throw new Error(`Steam returned ${r.status}`);
  const html = await r.text();
  // Windows-1252 control bytes Steam sometimes sends as characters: 0x85 is "…"; the rest of that range is dropped.
  const decode = (x: string) =>
    x.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/\u0085/g, '…').replace(/[\u0080-\u009f]/g, '').replace(/\s+/g, ' ').trim();
  // Steam's newer page keeps the list in its data, with no markup (steamAchievements.ts).
  if (!html.includes('class="achieveRow')) return parseSteamAchievements(html, appId);
  return html
    .split('class="achieveRow')
    .slice(1)
    .map((row) => {
      const pct = Number((row.match(/achievePercent">\s*([\d.,]+)%/) || [])[1]?.replace(',', '.') ?? 'NaN');
      return {
        name: decode((row.match(/<h3>([\s\S]*?)<\/h3>/) || [])[1] || ''),
        desc: decode((row.match(/<h5>([\s\S]*?)<\/h5>/) || [])[1] || ''),
        icon: (row.match(/<img src="([^"]+)"/) || [])[1] || '',
        rarity: Number.isFinite(pct) ? pct : null,
      };
    })
    .filter((a) => a.name);
}
