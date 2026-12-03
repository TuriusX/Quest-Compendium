/**
 * Achievement help for any Steam game (owner, Dec 2 2026: "PS5 game help inspired achievement guide"). A game with an
 * achievement guide (scripts/guides/achievements.ts) uses it; any other game gets the same tips looked up on demand
 * the first time a player opens its achievements: how to get each one, whether it can be missed, and where in the game
 * it's done. Saved for every player (achievementHelp/{appId}) and in the games database (gameRecords, through the
 * nightly import, recordsImport.ts), so "Achievements here" in the quest log works for every game.
 *
 * The list is Steam's public one (names, descriptions, icons, how many players have each): exact, and no player profile
 * needed. Tips are looked up 25 at a time with Google Search (each batch must search), at most the first 150 at once;
 * past that, a batch is looked up when a player opens one of its achievements.
 *
 * Who pays: the first player to open a game's achievements; later players read it for free. No spending cap (owner,
 * Dec 2 2026: option A, as "Worth getting here"); a guard of 5 new games per account a day, and the day's spend in
 * system/achievementHelp (the nightly summary warns above $5, /stats shows it).
 *
 * Videos ("Watch how", owner Dec 2 2026: YouTube is OK): looked up when a player asks, with the visual answers' video
 * finder (visualAnswer.ts findVideo: the best match, watched to make sure it shows it), at most 40 of the day's ~100
 * YouTube searches (the answers keep the rest), saved per achievement.
 */
import type { Express, Request, Response } from 'express';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { ThinkingLevel } from '@google/genai';
import { gemini, MODEL, usageScope, searchForPlayers, searchesIn } from './scripts/guides/common';
import { fetchSteamAchievements, type SteamAch } from './scripts/guides/steamAchievements';
import { MISSABLE, achLineFormat, parseAchLine, sameAchName } from './scripts/guides/achievementPrompt';
import { achievementRecords, type GameRecord } from './scripts/guides/records';
import { SearchDayWait } from './apiLimits';
import { guideKeyFor, baseGameKey, guideAreasByKey, forgetAreaFacts } from './guidesApi';
import { areaRef } from './worthOnDemand';
import { nameKey } from './src/utils/placeName';

const db = () => getFirestore();
const HELP = (appId: number) => db().collection('achievementHelp').doc(String(appId));
export const BATCH = 25;
/** Looked up at once when a game is opened; later batches when one of their achievements is opened. */
export const FIRST_FILL = 150;
/** The longest list kept (a few games have thousands). */
const MAX_LIST = 600;
export const USER_GAMES_DAILY = 5;
export const ALERT_DOLLARS = 5;
const VIDEO_SHARE = 40;
const USER_VIDEOS_DAILY = 30;
const STALE_MS = 4 * 60_000;
const LIST_MS = 14 * 86_400_000;
const NONE_VIDEO_MS = 7 * 86_400_000;
const day = () => new Date().toISOString().slice(0, 10);
export const achKey = (name: string) => nameKey(name);

export type Tip = { name: string; how: string; missable: boolean; place?: string; slug?: string; placeKey?: string; labels?: string[]; at: number };
export type BatchState = { status: 'running' | 'done' | 'failed'; startedAt?: number; attempts?: number; at?: number; dollars?: number; searches?: number };
export type HelpDoc = {
  appId: number; game: string; key: string; guide: boolean; list: SteamAch[]; listAt: number;
  tips?: Record<string, Tip>; batches?: Record<string, BatchState>; startedBy?: string;
};
export type HelpStatus = 'guide' | 'none' | 'ready' | 'running' | 'missing' | 'failed';

/** Which batches a game's first open looks up, and the batch an achievement is in. */
export const firstBatches = (n: number) => Array.from({ length: Math.ceil(Math.min(n, FIRST_FILL) / BATCH) }, (_, i) => i);
export const batchOf = (list: { name: string }[], name: string) => {
  const i = list.findIndex((a) => sameAchName(a.name, name) || achKey(a.name) === achKey(name));
  return i < 0 ? -1 : Math.floor(i / BATCH);
};

/** A batch's state: never tried (or retryable), running, done or given up. */
export function batchState(b: BatchState | undefined, now = Date.now()): 'missing' | 'running' | 'done' | 'failed' {
  if (!b) return 'missing';
  if (b.status === 'done') return 'done';
  if (b.status === 'running' && now - Number(b.startedAt || 0) < STALE_MS) return 'running';
  // Crashed or failed: one retry, then left failed (never a loop).
  return Number(b.attempts || 0) >= 2 ? 'failed' : 'missing';
}

/** The game's status for the batches it needs now (the first ones, plus `want`). */
export function helpStatus(d: HelpDoc | null, want: number[] = [], now = Date.now()): HelpStatus {
  if (!d) return 'missing';
  if (d.guide) return 'guide';
  if (!d.list.length) return 'none';
  const need = [...new Set([...firstBatches(d.list.length), ...want])];
  const st = need.map((i) => batchState(d.batches?.[i], now));
  if (st.includes('running')) return 'running';
  if (st.includes('missing')) return 'missing';
  if (st.every((s) => s === 'failed')) return 'failed';
  return 'ready';
}

/** The game's record: Steam's list (fetched again after two weeks), its database key, and whether it has a guide's tips. */
export async function helpDoc(appId: number, game: string, deps: { list?: (appId: number) => Promise<SteamAch[]> } = {}): Promise<HelpDoc | null> {
  if (!appId) return null;
  const ref = HELP(appId);
  const cur = (await ref.get()).data() as HelpDoc | undefined;
  if (cur && Date.now() - Number(cur.listAt || 0) < LIST_MS) return cur;
  const name = String(game || cur?.game || '').trim().slice(0, 120);
  const guideKey = name ? await guideKeyFor(name, appId).catch(() => null) : null;
  const guideAch: any = guideKey ? (await db().collection('guides').doc(guideKey).collection('achievements').doc('main').get()).data() : null;
  const list = (await (deps.list || fetchSteamAchievements)(appId).catch(() => cur?.list || [])).slice(0, MAX_LIST);
  const next: HelpDoc = {
    appId, game: name || String(guideAch?.game || ''), key: guideKey || baseGameKey(name || String(appId)),
    guide: !!guideAch?.list?.length, list, listAt: Date.now(),
  };
  await ref.set(JSON.parse(JSON.stringify(next)), { merge: true });
  return { ...cur, ...next } as HelpDoc;
}

/** Today's spend and counts, for the nightly summary and /stats. */
async function tally(patch: Partial<Record<'dollars' | 'games' | 'batches' | 'tips' | 'failed' | 'videos' | 'videoNone' | 'searches', number>>) {
  const inc: Record<string, any> = {};
  for (const [k, v] of Object.entries(patch)) if (v) inc[k] = FieldValue.increment(v);
  if (!Object.keys(inc).length) return;
  await db().collection('system').doc('achievementHelp').set({ days: { [day()]: inc }, updatedAt: Date.now() }, { merge: true }).catch(() => {});
}

/** The places a game's tips may name: its guide's areas, and the areas "Worth getting here" filled for it. */
async function knownPlaces(key: string): Promise<{ guided: boolean; names: string[] }> {
  const ga = await guideAreasByKey(key).catch(() => null);
  if (ga?.areas?.length) return { guided: true, names: ga.areas.map((a) => a.name) };
  const filled = await db().collection('gameRecords').doc(key).collection('worthFill').limit(80).get().catch(() => null);
  return { guided: false, names: (filled?.docs || []).map((d) => String((d.data() as any).name || '')).filter(Boolean) };
}

export type Researcher = (prompt: string) => Promise<{ text: string; searches: number }>;
/** One searched call (a second, firmer try when the first didn't search). */
export const aiResearcher: Researcher = async (prompt) => {
  const ai = gemini();
  for (let attempt = 0; attempt < 2; attempt++) {
    const res: any = await ai.models.generateContent({
      model: MODEL,
      contents: [{ role: 'user', parts: [{ text: (attempt ? 'You must run Google searches before answering.\n\n' : '') + prompt }] }],
      config: { tools: [{ googleSearch: {} }], temperature: 0.2, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
    });
    const n = searchesIn(res);
    if (n > 0) return { text: String(res?.text || ''), searches: n };
  }
  throw new Error('the research ran no searches');
};

/** The question for one batch. */
export function batchPrompt(game: string, batch: SteamAch[], places: { guided: boolean; names: string[] }): string {
  const hint = places.names.length
    ? `${places.guided ? "The game's areas (from our guide)" : 'Places in this game players have named before'}: ${places.names.slice(0, 80).join(' | ')}. `
    : '';
  return `For the video game "${game}", explain how to unlock each of these Steam achievements. ${hint}` +
    'Search the web; do not answer from memory. If you can\'t find how one is unlocked, leave it out rather than guessing. ' +
    `Write everything in English, in your own words. ${MISSABLE}` +
    achLineFormat('the area or place in the game where it is done: a name from the list above when one fits, else the name the game itself uses; empty when it is done anywhere or across the whole game') +
    batch.map((a) => `- ${a.name}: ${a.desc || '(hidden achievement)'}`).join('\n');
}

/** A reply's tips, matched to the batch's achievements (a name the batch doesn't have is dropped). */
export function readTips(text: string, batch: SteamAch[]): Tip[] {
  const out: Tip[] = [];
  for (const line of String(text || '').split('\n')) {
    const m = parseAchLine(line);
    if (!m || m.how.length < 8) continue;
    const a = batch.find((x) => sameAchName(x.name, m.name));
    if (!a || out.some((t) => t.name === a.name)) continue;
    const place = m.area.replace(/^["'(]+|["').]+$/g, '').trim();
    const vague = !place || /^(anywhere|any|none|n\/a|empty|various|multiple|throughout|whole game|story|online|multiplayer|-)$/i.test(place);
    out.push({ name: a.name, how: m.how, missable: m.missable, ...(vague ? {} : { place: place.slice(0, 80) }), ...(m.labels.length ? { labels: m.labels } : {}), at: Date.now() });
  }
  return out;
}

/** The list as the achievement guide's records lay it out, with the looked-up tips and their areas. */
export function asGuide(d: HelpDoc, onlyTipped = false): { list: any[]; verified: false; updatedAt: number } {
  const tips = d.tips || {};
  return {
    verified: false, updatedAt: Date.now(),
    list: d.list.flatMap((a) => {
      const t = tips[achKey(a.name)];
      if (onlyTipped && !t) return [];
      // An area only when it's in this game's own key (a place matched to another key's guide stays a plain tip).
      const area = t?.slug && (!t.placeKey || t.placeKey === d.key) ? { area: t.slug, areaName: t.place } : {};
      return [{ ...a, ...(t ? { how: t.how, missable: t.missable, ...area, ...(t.labels ? { labels: t.labels } : {}) } : {}) }];
    }),
  };
}

/** The tips' achievements as records (unconfirmed), written now so "Achievements here" shows them at once. */
async function writeRecords(d: HelpDoc, names: Set<string>) {
  const recs: GameRecord[] = achievementRecords(d.key, asGuide(d, true)).filter((r) => r.type === 'achievement' && names.has(r.name));
  if (!recs.length) return;
  const col = db().collection('gameRecords').doc(d.key).collection('records');
  const b = db().batch();
  for (const r of recs) b.set(col.doc(r.id), { ...r, importedAt: Date.now() });
  await b.commit();
  await db().collection('gameRecords').doc(d.key).set({ updatedAt: Date.now() }, { merge: true });
  for (const slug of new Set(recs.map((r) => r.place).filter(Boolean) as string[])) forgetAreaFacts(d.key, slug);
}

export type FillDeps = { research?: Researcher; list?: (appId: number) => Promise<SteamAch[]>; records?: boolean };
export type FillResult = { status: HelpStatus | 'limited'; tips: number; dollars: number };

/**
 * Look up one batch of a game, once: the claim (with the account's 5 new games a day), the searched call, the tips and
 * their areas, the records. `uid` '' for owner scripts. Another player's run, a finished batch or one given up: nothing.
 */
export async function fillBatch(appId: number, game: string, index: number, uid: string, deps: FillDeps = {}): Promise<FillResult> {
  const d0 = await helpDoc(appId, game, deps);
  if (!d0 || d0.guide || !d0.list.length) return { status: d0?.guide ? 'guide' : 'none', tips: 0, dollars: 0 };
  const batch = d0.list.slice(index * BATCH, index * BATCH + BATCH);
  if (index < 0 || !batch.length) return { status: helpStatus(d0), tips: 0, dollars: 0 };
  const ref = HELP(appId);
  const userRef = uid ? db().collection('achievementHelpUsers').doc(uid) : null;
  const claim = await db().runTransaction(async (tx) => {
    const [s, u] = await Promise.all([tx.get(ref), userRef ? tx.get(userRef) : Promise.resolve(null)]);
    const d = s.data() as HelpDoc;
    const st = batchState(d?.batches?.[index]);
    if (st !== 'missing') return { go: false as const, status: st === 'done' ? 'ready' as const : st };
    // A game nobody has started counts toward the account's new games today.
    const fresh = !Object.keys(d?.batches || {}).length;
    const ud: any = u?.data();
    const games: number[] = ud?.day === day() ? (ud.games || []) : [];
    if (userRef && fresh && !games.includes(appId) && games.length >= USER_GAMES_DAILY) return { go: false as const, status: 'limited' as const };
    const attempts = Number(d?.batches?.[index]?.attempts || 0) + 1;
    tx.set(ref, { batches: { [index]: { status: 'running', startedAt: Date.now(), attempts } }, ...(fresh ? { startedBy: uid ? 'player' : 'owner', startedAt: Date.now() } : {}) }, { merge: true });
    if (userRef && fresh && !games.includes(appId)) tx.set(userRef, { day: day(), games: [...games, appId] });
    return { go: true as const, status: 'running' as const, fresh };
  });
  if (!claim.go) return { status: claim.status, tips: 0, dollars: 0 };

  const scope = { dollars: 0, searches: 0 };
  try {
    const places = await knownPlaces(d0.key);
    const { text, searches } = await searchForPlayers.run('players', () => usageScope.run(scope, () => (deps.research || aiResearcher)(batchPrompt(d0.game, batch, places))));
    const tips = readTips(text, batch);
    // Each tip's area: a guide's area when the place is one, else the place's own (worthOnDemand.ts areaRef).
    for (const t of tips) {
      if (!t.place) continue;
      const a = await areaRef(d0.game, t.place, appId, d0.key).catch(() => null);
      if (a) { t.slug = a.slug; t.place = a.name; t.placeKey = a.key; }
    }
    const dollars = Math.round(scope.dollars * 10000) / 10000;
    const tipMap: Record<string, Tip> = {};
    for (const t of tips) tipMap[achKey(t.name)] = JSON.parse(JSON.stringify(t));
    await ref.set({ tips: tipMap, batches: { [index]: { status: 'done', at: Date.now(), dollars, searches: searches || scope.searches } }, updatedAt: Date.now() }, { merge: true });
    await tally({ dollars, batches: 1, tips: tips.length, games: claim.fresh ? 1 : 0, searches: searches || scope.searches });
    if (deps.records !== false) {
      const d = (await ref.get()).data() as HelpDoc;
      // Tips whose area is in another game key (a guide found by name later) stay in the help doc only.
      await writeRecords(d, new Set(tips.filter((t) => !t.placeKey || t.placeKey === d.key).map((t) => t.name))).catch((e) => console.warn(`[ach-help] records: ${e?.message}`));
    }
    console.log(`[ach-help] ${d0.game} (${appId}) batch ${index + 1}: ${tips.length}/${batch.length} tip(s), ${tips.filter((t) => t.slug).length} with a place; ${searches} search(es), $${dollars.toFixed(4)}`);
    return { status: 'ready', tips: tips.length, dollars };
  } catch (e: any) {
    const dollars = Math.round(scope.dollars * 10000) / 10000;
    if (e instanceof SearchDayWait) {
      // Google's search day is used up: not this batch's fault, so it's "never tried" again.
      await ref.set({ batches: { [index]: FieldValue.delete() } }, { merge: true }).catch(() => {});
      console.warn(`[ach-help] ${d0.game} batch ${index + 1}: waiting for search room (${e.message})`);
      return { status: 'missing', tips: 0, dollars };
    }
    await ref.set({ batches: { [index]: { status: 'failed', at: Date.now(), dollars, error: String(e?.message || e).slice(0, 300), attempts: Number(d0.batches?.[index]?.attempts || 0) + 1 } } }, { merge: true }).catch(() => {});
    await tally({ dollars, failed: 1 });
    console.warn(`[ach-help] ${d0.game} batch ${index + 1} failed: ${e?.message || e}`);
    return { status: 'failed', tips: 0, dollars };
  }
}

/** What the app gets: the status, the tips (and the list itself, for players without a linked Steam profile). */
export function forApp(d: HelpDoc | null, o: { list?: boolean; want?: number[] } = {}) {
  if (!d) return { status: 'missing' as HelpStatus, tips: {}, batches: [] as number[] };
  const status = helpStatus(d, o.want || []);
  const missing = [...new Set([...firstBatches(d.list.length), ...(o.want || [])])].filter((i) => batchState(d.batches?.[i]) === 'missing');
  const tips: Record<string, Omit<Tip, 'at' | 'placeKey'>> = {};
  for (const [k, t] of Object.entries(d.tips || {})) tips[k] = { name: t.name, how: t.how, missable: !!t.missable, ...(t.place ? { place: t.place } : {}), ...(t.slug && (!t.placeKey || t.placeKey === d.key) ? { slug: t.slug } : {}), ...(t.labels ? { labels: t.labels } : {}) };
  return {
    appId: d.appId, game: d.game, key: d.key, status, guide: d.guide, total: d.list.length, tips,
    // The batches still to look up (the app asks for them, two at a time), and the batch size to find an achievement's.
    batches: d.guide ? [] : missing, batch: BATCH,
    ...(o.list ? { list: d.list } : {}),
  };
}

// ---- Videos ----------------------------------------------------------------------------------------------------

export type AchVideo = { videoId: string; title: string; channel: string; start: number; seconds: number; thumb: string } | null;
type VideoFinder = (game: string, ach: SteamAch, how: string) => Promise<{ video: AchVideo; dollars: number }>;

/** The video finder of the visual answers, for one achievement, within the achievements' share of today's searches. */
const youtubeFinder: VideoFinder = async (game, ach, how) => {
  const key = String(process.env.YOUTUBE_API_KEY || '');
  const { findVideo, YouTubeQuotaOut } = await import('./visualAnswer');
  const { pacificDay } = await import('./visualServer');
  if (!key) throw new YouTubeQuotaOut('no YouTube key');
  const beforeSearch = async () => {
    const ref = db().collection('system').doc('visualAnswers');
    const today = pacificDay();
    const ok = await db().runTransaction(async (tx) => {
      const s: any = (await tx.get(ref)).data() || {};
      const same = s.searchDay === today;
      const used = same ? Number(s.searches) || 0 : 0;
      const mine = same ? Number(s.achSearches) || 0 : 0;
      if (mine >= VIDEO_SHARE || used >= 100) return false;
      tx.set(ref, { searchDay: today, searches: used + 1, achSearches: mine + 1 }, { merge: true });
      return true;
    });
    if (!ok) throw new YouTubeQuotaOut(`the achievements' ${VIDEO_SHARE} of today's YouTube searches are used`);
  };
  const cost: any = { d: 0 };
  const question = `How do I get the "${ach.name}" achievement in ${game}?`;
  const answer = `${ach.desc || ''} ${how || ''}`.trim();
  const v: any = await findVideo(gemini() as any, cost, key, game, question, answer, `${game} ${ach.name} achievement`, { searches: 0, steps: [], beforeSearch }, ach.name);
  return { video: v?.videoId ? { videoId: v.videoId, title: String(v.title || ''), channel: String(v.channel || ''), start: Number(v.start) || 0, seconds: Number(v.seconds) || 0, thumb: String(v.thumb || '') } : null, dollars: cost.d || 0 };
};

/** One achievement's video: saved (a "none" for a week), else found now. 'limited': the account's videos for today are used. */
export async function videoFor(appId: number, game: string, name: string, uid: string, deps: { find?: VideoFinder; list?: FillDeps['list'] } = {}): Promise<{ video: AchVideo; status: 'ok' | 'none' | 'limited' | 'busy' }> {
  const d = await helpDoc(appId, game, deps);
  const ach = d?.list.find((a) => sameAchName(a.name, name) || achKey(a.name) === achKey(name));
  if (!d || !ach) return { video: null, status: 'none' };
  const ref = HELP(appId).collection('videos').doc(achKey(ach.name).replace(/\//g, ' ').slice(0, 300) || 'x');
  const saved: any = (await ref.get()).data();
  if (saved?.video) return { video: saved.video, status: 'ok' };
  if (saved && !saved.video && Date.now() - Number(saved.at || 0) < NONE_VIDEO_MS) return { video: null, status: 'none' };
  if (uid) {
    const uref = db().collection('achievementHelpUsers').doc(uid);
    const ok = await db().runTransaction(async (tx) => {
      const u: any = (await tx.get(uref)).data() || {};
      const n = u.vday === day() ? Number(u.videos || 0) : 0;
      if (n >= USER_VIDEOS_DAILY) return false;
      tx.set(uref, { vday: day(), videos: n + 1 }, { merge: true });
      return true;
    });
    if (!ok) return { video: null, status: 'limited' };
  }
  const how = d.tips?.[achKey(ach.name)]?.how || '';
  try {
    const { video, dollars } = await (deps.find || youtubeFinder)(d.game, ach, how);
    await ref.set({ name: ach.name, video, at: Date.now(), dollars: Math.round(dollars * 10000) / 10000 });
    await tally({ dollars, videos: video ? 1 : 0, videoNone: video ? 0 : 1 });
    console.log(`[ach-help] video for ${d.game} / ${ach.name}: ${video ? video.videoId : 'none'} ($${dollars.toFixed(4)})`);
    return { video, status: video ? 'ok' : 'none' };
  } catch (e: any) {
    // Out of today's searches: try again tomorrow (nothing saved).
    console.warn(`[ach-help] video for ${d.game} / ${ach.name}: ${e?.message || e}`);
    return { video: null, status: 'busy' };
  }
}

// ---- Routes ----------------------------------------------------------------------------------------------------

const appIdOf = (v: unknown) => { const n = Math.floor(Number(v)); return n > 0 && n < 1e8 ? n : 0; };

/**
 * GET  /api/achievement-help?appId=&game=[&list=1&name=]  the status and tips (anyone; reads only)
 * POST /api/achievement-help/fill { appId, game, batch }   look up one batch while the app waits (signed-in players)
 * POST /api/achievement-help/video { appId, game, name }   one achievement's video (signed-in players)
 */
export function registerAchievementHelpRoutes(app: Express, deps: { requireAuth: any }): void {
  app.get('/api/achievement-help', async (req: Request, res: Response) => {
    try {
      const appId = appIdOf(req.query.appId);
      if (!appId) return res.status(400).json({ error: 'A Steam app id is required.' });
      const d = await helpDoc(appId, String(req.query.game || ''));
      const name = String(req.query.name || '');
      const want = d && name ? [batchOf(d.list, name)].filter((i) => i >= 0) : [];
      res.json(forApp(d, { list: req.query.list === '1', want }));
    } catch (e: any) {
      res.status(500).json({ error: String(e?.message || e) });
    }
  });
  app.post('/api/achievement-help/fill', deps.requireAuth, async (req: Request, res: Response) => {
    try {
      const appId = appIdOf(req.body?.appId);
      const uid = String((req as any).user?.uid || '');
      const index = Math.floor(Number(req.body?.batch));
      if (!appId || !uid || !(index >= 0)) return res.status(400).json({ error: 'A Steam app id and a batch are required.' });
      const r = await fillBatch(appId, String(req.body?.game || ''), index, uid);
      const d = (await HELP(appId).get()).data() as HelpDoc | undefined;
      res.json({ ...forApp(d || null, { want: [index] }), filled: r.status, limited: r.status === 'limited' });
    } catch (e: any) {
      res.status(500).json({ error: String(e?.message || e) });
    }
  });
  app.post('/api/achievement-help/video', deps.requireAuth, async (req: Request, res: Response) => {
    try {
      const appId = appIdOf(req.body?.appId);
      const uid = String((req as any).user?.uid || '');
      const name = String(req.body?.name || '').slice(0, 200);
      if (!appId || !uid || !name) return res.status(400).json({ error: 'A Steam app id and an achievement are required.' });
      res.json(await videoFor(appId, String(req.body?.game || ''), name, uid));
    } catch (e: any) {
      res.status(500).json({ error: String(e?.message || e) });
    }
  });
}

// ---- Reports ---------------------------------------------------------------------------------------------------

export type HelpDay = { day: string; dollars: number; games: number; batches: number; tips: number; failed: number; videos: number; videoNone: number; searches: number };
export async function achievementHelpDays(n = 14): Promise<HelpDay[]> {
  const d: any = (await db().collection('system').doc('achievementHelp').get()).data() || {};
  const days = d.days || {};
  const num = (x: any, k: string) => Number(x?.[k] || 0);
  return Object.keys(days).sort().slice(-n).map((k) => ({ day: k, dollars: num(days[k], 'dollars'), games: num(days[k], 'games'), batches: num(days[k], 'batches'), tips: num(days[k], 'tips'), failed: num(days[k], 'failed'), videos: num(days[k], 'videos'), videoNone: num(days[k], 'videoNone'), searches: num(days[k], 'searches') }));
}
/** The nightly summary's line (with the $5 warning), or ''. */
export async function achievementHelpSummaryLine(date: string): Promise<string> {
  const x = (await achievementHelpDays(60)).find((r) => r.day === date);
  if (!x || (!x.batches && !x.failed && !x.videos && !x.videoNone)) return '';
  const warn = x.dollars > ALERT_DOLLARS ? ` ⚠️ over the $${ALERT_DOLLARS} alert (no cap: check nothing is looping)` : '';
  return `🏆 Achievement help on demand (${date}): ${x.games} new game(s), ${x.tips} tip(s) in ${x.batches} lookup(s), ${x.failed} failed; ${x.videos} video(s) found (${x.videoNone} none); $${x.dollars.toFixed(2)}.${warn}`;
}
