/**
 * Answers improve the guides (owner, Dec 2 2026: "Answers will add to and fix guides when it makes the guides better").
 *
 * The answer itself already flags what the guide page for the player's place is missing (<qc-missing>, missingFacts.ts)
 * and where it disagrees with it (<qc-correction>, corrections.ts), but only when the model thinks to, and only for the
 * page of the place the player is known to be in. This is a second, careful look after the answer has gone out (the
 * player never waits for it): one cheap Flash call compares the answer with the guide page it's about, and
 *
 *   - things the answer states that belong on the page and the page doesn't name: saved as "missing" items, which the
 *     nightly improver checks against sources before anything is added (missingFacts.saveMissingFacts, its daily limit);
 *   - places where the answer contradicts an entry: saved as correction candidates, settled by the nightly source check
 *     or by several players (corrections.saveCorrectionCandidates). Never applied from one answer;
 *   - what the question was about (a short topic, its kind, and whether the guide covered it): tallied per guide per
 *     month (answerTopics), with distinct players counted by a hash, never names or question text. The monthly topic
 *     report reads it to suggest a new section or a new way into a guide (owner, Dec 2 2026: "What if the answer to a
 *     particular game's questions reveals maybe a new section or a new way of organizing that guide is needed").
 *
 * Games without a guide yet (owner, Dec 2 2026: "maybe that information could be used to start new guides"): only the
 * topic is counted (answerTopics, noGuide true), using at most half the day's limits so guides come first; the monthly
 * report lists the games players ask about most that have no guide, and what they ask.
 *
 * The page: the one for the player's place when there is one; otherwise the guide page the answer names most (its area
 * name, or several of its entries). Talk replies count only their search-backed sentences.
 *
 * Settings (config/answerGuides, cached a minute; ANSWER_GUIDE_CHECK (JSON) overrides them on a local test server):
 *   mode            'off' (default) | 'shadow' (checks run and are logged to answerGuideChecks, nothing is saved) | 'live'
 *   talk            Talk replies too (default true; only the search-backed parts)
 *   perDay          the most checks in a UTC day (default 400)
 *   dollarsPerDay   hard stop: no more checks once the day's checks have cost this much (default $1)
 *   until           optional last day (YYYY-MM-DD, UTC): after it, off by itself
 *   testDollars     optional hard stop for a test across days (answerGuideDays/test counts it)
 * The day's count and cost: answerGuideDays/{YYYY-MM-DD} { checks, dollars }.
 */
import { ThinkingLevel } from '@google/genai';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { estimateCost, logUsage } from './usage';
import { isTestTraffic } from './testTraffic';
import { guidePageFor, guideAreasWithPages, type GuidePageForPlace } from './guidesApi';
import { notOnPage, saveMissingFacts, type MissingOut } from './missingFacts';
import { matchGuideEntry, playerHash, saveCorrectionCandidates, type CorrectionOut } from './corrections';
import { backedText } from './answerLearn';
import { streamingService } from './streamingApps';

type Gen = { models: { generateContent: (r: any) => Promise<any> } };
export const CHECK_MODEL = process.env.GUIDE_CHECK_MODEL || 'gemini-3.8-flash';

export type CheckMode = 'off' | 'shadow' | 'live';
export type CheckConfig = { mode: CheckMode; talk: boolean; perDay: number; dollarsPerDay: number; testDollars?: number };
export const CHECK_DEFAULTS: CheckConfig = { mode: 'off', talk: true, perDay: 400, dollarsPerDay: 1 };

export function normalizeConfig(d: any): CheckConfig {
  const num = (v: unknown, def: number, max: number) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.min(max, Number(v)) : def);
  // "until" (YYYY-MM-DD, UTC): after that day the checks stop by themselves (a test that can't overrun its budget).
  const over = typeof d?.until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.until) && new Date().toISOString().slice(0, 10) > d.until;
  return {
    mode: !over && (d?.mode === 'shadow' || d?.mode === 'live') ? d.mode : 'off',
    talk: d?.talk !== false,
    perDay: num(d?.perDay, CHECK_DEFAULTS.perDay, 20000),
    dollarsPerDay: num(d?.dollarsPerDay, CHECK_DEFAULTS.dollarsPerDay, 50),
    // A test's total stop across days (answerGuideDays/test counts it; the test's script resets it).
    ...(d?.testDollars != null && Number.isFinite(Number(d.testDollars)) ? { testDollars: Math.max(0, Math.min(50, Number(d.testDollars))) } : {}),
  };
}

let cfgCache: { at: number; value: CheckConfig } | null = null;
export async function checkConfig(): Promise<CheckConfig> {
  if (cfgCache && Date.now() - cfgCache.at < 60_000) return cfgCache.value;
  let value = CHECK_DEFAULTS;
  try {
    const d = process.env.ANSWER_GUIDE_CHECK ? JSON.parse(process.env.ANSWER_GUIDE_CHECK) : (await getFirestore().collection('config').doc('answerGuides').get()).data();
    value = normalizeConfig(d || {});
  } catch { /* defaults: off */ }
  cfgCache = { at: Date.now(), value };
  return value;
}

/** What a question was about, for the monthly topic report. */
export const TOPIC_KINDS = ['progress', 'location', 'item', 'boss', 'enemy', 'puzzle', 'secret', 'quest', 'missable', 'character', 'mechanic', 'other'] as const;
export type TopicKind = (typeof TOPIC_KINDS)[number];
export type CheckResult = {
  topic: string; kind: TopicKind; covers: 'yes' | 'partly' | 'no';
  missing: MissingOut[]; corrections: CorrectionOut[];
};

const squash = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const low = (v: string) => ` ${v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
/** Whether a name appears in a text as whole words (case and punctuation ignored). */
export const mentions = (hay: string, name: string) => {
  const n = low(name);
  return n.trim().length >= 4 && low(hay).includes(n);
};

/**
 * The guide page an answer is about when the player's place didn't give one: the area named in it (3 points) and its
 * entries named in it (1 each). Needs 3 points and a clear lead over the next page; null otherwise.
 */
export function pickArea(text: string, g: { areas: { slug: string; name: string }[]; pages: Record<string, any> }): { slug: string; name: string } | null {
  const hay = low(text);
  const has = (n: unknown) => { const x = low(String(n || '')); return x.trim().length >= 4 && hay.includes(x); };
  const scored = g.areas.map((a) => {
    const p = g.pages[a.slug] || {};
    const names = new Set<string>();
    for (const list of [p.items, p.secrets, p.enemies, p.shops]) for (const e of Array.isArray(list) ? list : []) if (e?.name) names.add(String(e.name).toLowerCase());
    let score = has(a.name) ? 3 : 0;
    for (const n of names) if (has(n)) score++;
    return { a, score };
  }).sort((x, y) => y.score - x.score);
  const [best, next] = scored;
  if (!best || best.score < 3 || (next && next.score >= best.score)) return null;
  return { slug: best.a.slug, name: best.a.name };
}

/** The page as compact prompt text (entries with their names exactly as the guide has them). */
export function pageForPrompt(pg: GuidePageForPlace, max = 7000): string {
  const out: string[] = [`PAGE: ${pg.name}`];
  const list = (title: string, xs: any[], n: number) => {
    const rows = (xs || []).slice(0, n).map((e: any) => `- ${squash(e?.name || e?.text, 80)}${e?.where ? ` | ${squash(e.where, 160)}` : ''}${e?.text && e?.name ? ` | ${squash(e.text, 160)}` : ''}`);
    if (rows.length) out.push(`${title}:`, ...rows);
  };
  if (pg.walkthrough?.length) out.push('WALKTHROUGH:', ...pg.walkthrough.slice(0, 20).map((s) => `- ${squash(s.title, 80)}: ${squash(s.text, 240)}`));
  list('ITEMS', pg.items, 40);
  list('SECRETS', pg.secrets, 20);
  if (pg.fights?.length) out.push('FIGHTS:', ...pg.fights.slice(0, 10).map((f) => `- ${squash(f.name, 60)}${f.weaknesses ? ` | weak: ${squash(f.weaknesses, 100)}` : ''}${f.rewards ? ` | rewards: ${squash(f.rewards, 100)}` : ''}`));
  list('ENEMIES', pg.enemies, 20);
  list('SHOPS', pg.shops, 10);
  for (const s of (pg.sections || []).slice(0, 8)) {
    const rows = (s.entries || []).slice(0, 10).map((e) => `- ${squash(e.text, 200)}`);
    if (rows.length) out.push(`${squash(s.title, 60).toUpperCase()}:`, ...rows);
  }
  if (pg.info?.quests?.length) out.push(`QUESTS HERE: ${pg.info.quests.slice(0, 10).map((q) => squash(q, 60)).join('; ')}`);
  return out.join('\n').slice(0, max);
}

const parse = (t: string): any => {
  const s = String(t || '').replace(/```json|```/g, '');
  const a = s.indexOf('{'), z = s.lastIndexOf('}');
  try { return a >= 0 && z > a ? JSON.parse(s.slice(a, z + 1)) : null; } catch { return null; }
};

/** The model's look: what the question was about, and what the answer adds to or corrects on the page. */
export async function compareWithGuide(ai: Gen, o: {
  game: string; question: string; answer: string; page: GuidePageForPlace | null; pageNames?: string[]; talk?: boolean; noGuide?: boolean;
}): Promise<{ result: CheckResult | null; dollars: number }> {
  const pageText = o.page ? pageForPrompt(o.page)
    : o.noGuide ? 'We have no guide for this game yet ("covers" is "no").'
    : `The guide has no page for where this is. Its pages: ${(o.pageNames || []).slice(0, 80).join('; ') || '(none)'}`;
  const prompt =
    `A player of the video game "${o.game}" asked a question and got an answer. Compare the answer with our guide's page.\n\n` +
    `QUESTION: ${squash(o.question, 600)}\n\n` +
    `${o.talk ? 'ANSWER (only its parts a Google Search result backed)' : 'ANSWER'}:\n${squash(o.answer, 5000)}\n\n` +
    `OUR GUIDE:\n${pageText}\n\n` +
    'Reply with one JSON object:\n' +
    '{"topic": "...", "kind": "...", "covers": "...", "missing": [{"name": "...", "fact": "..."}], "corrections": [{"entry": "...", "guide": "...", "claim": "...", "field": "..."}]}\n' +
    'Rules:\n' +
    '- "topic": what kind of help was asked for, as a short general label another player\'s question could share ("Esper locations", ' +
    '"beating the Phantom Train", "learning Rages", "what to do next after Narshe"). 2-6 words. Never personal details or the player\'s words.\n' +
    `- "kind": one of ${TOPIC_KINDS.join(', ')}.\n` +
    '- "covers": "yes" if the guide text above already answers the question, "partly" if it helps but leaves out what was asked, "no" otherwise.\n' +
    (o.page
      ? '- "missing": specific in-game things the answer states as fact that belong on THIS page (an item, secret, enemy, boss, NPC, ' +
        'shop or step in this place) and that the page does not name at all. "name": the in-game name; "fact": one short exact sentence ' +
        'from the answer (where it is, how to get it, what it does). Never advice, strategy, opinions, or things from other places. At most 3.\n' +
        '- "corrections": only where the answer clearly CONTRADICTS a specific entry of the page about a checkable fact (where something ' +
        'is, how to get it, a requirement). "entry": that entry\'s name exactly as the page writes it; "guide": what the page says; "claim": ' +
        'what the answer says instead, one sentence; "field": "where", "how" or "notes". Leave out anything that only adds detail. At most 2.\n'
      : '- "missing" and "corrections": always [] (there is no page to compare with).\n') +
    '- Only what the answer states. Never add anything from memory. Empty lists are a fine answer.';
  const res = await ai.models.generateContent({
    model: CHECK_MODEL,
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    config: { temperature: 0, maxOutputTokens: 1500, responseMimeType: 'application/json', thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
  });
  logUsage('guide-check', CHECK_MODEL, res);
  const dollars = estimateCost(CHECK_MODEL, res) ?? 0;
  const j = parse(res?.text || '');
  if (!j || typeof j !== 'object') return { result: null, dollars };
  const kind = (TOPIC_KINDS as readonly string[]).includes(String(j.kind)) ? (j.kind as TopicKind) : 'other';
  const covers = j.covers === 'yes' || j.covers === 'partly' ? j.covers : 'no';
  const missing: MissingOut[] = [];
  const corrections: CorrectionOut[] = [];
  if (o.page) {
    for (const m of Array.isArray(j.missing) ? j.missing.slice(0, 3) : []) {
      const name = squash(m?.name, 80), fact = squash(m?.fact, 300);
      // Its name must be in the answer: nothing the model added from memory.
      if (name.length >= 3 && fact.length >= 8 && mentions(o.answer, name)) missing.push({ name, fact });
    }
    for (const c of Array.isArray(j.corrections) ? j.corrections.slice(0, 2) : []) {
      const field = c?.field === 'where' || c?.field === 'how' ? c.field : 'notes';
      const entry = squash(c?.entry, 120), claim = squash(c?.claim, 300);
      if (entry && claim.length >= 8 && matchGuideEntry(o.page, entry)) corrections.push({ entry, guide: squash(c?.guide, 300), claim, field });
    }
  }
  return { result: { topic: squash(j.topic, 60), kind, covers, missing: o.page ? notOnPage(o.page, missing) : [], corrections }, dollars };
}

const dayOf = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
const slugOf = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

/** A game's key when it has no guide yet (the same form as the guides' and gameStats' keys). */
export const keyOfGame = (game: string) => game.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

/**
 * Takes a place in the day's checks, or false when the day's limit or its cost stop is reached. Games without a guide
 * come second (owner, Dec 2 2026): their checks stop at half the day's limits, so guides always have the rest.
 */
export function hasRoom(d: { checks?: number; dollars?: number }, cfg: CheckConfig, noGuide: boolean): boolean {
  const share = noGuide ? 0.5 : 1;
  return (Number(d.checks) || 0) < cfg.perDay * share && (Number(d.dollars) || 0) < cfg.dollarsPerDay * share;
}
async function reserve(cfg: CheckConfig, noGuide: boolean, db = getFirestore()): Promise<boolean> {
  const ref = db.collection('answerGuideDays').doc(dayOf());
  return db.runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data() || {};
    if (!hasRoom(d, cfg, noGuide)) return false;
    if (cfg.testDollars != null) {
      const t = (await tx.get(db.collection('answerGuideDays').doc('test'))).data() || {};
      if ((Number(t.dollars) || 0) >= cfg.testDollars) return false;
    }
    tx.set(ref, { checks: FieldValue.increment(1), ...(noGuide ? { noGuide: FieldValue.increment(1) } : {}), at: Date.now() }, { merge: true });
    return true;
  });
}

/** The question's topic, counted for the guide's month (no question text, players by hash only). */
export function tallyTopic(key: string, r: CheckResult, uid: string, slug: string | null, db = getFirestore(), noGuide?: { game: string }): Promise<unknown> {
  const t = slugOf(r.topic);
  if (!t) return Promise.resolve();
  const month = new Date().toISOString().slice(0, 7);
  return db.collection('answerTopics').doc(`${key}__${month}`).set({
    key, month, updatedAt: Date.now(), ...(noGuide ? { noGuide: true, game: noGuide.game.slice(0, 120) } : { noGuide: false }),
    topics: { [t]: { label: r.topic, kind: r.kind, n: FieldValue.increment(1), [r.covers]: FieldValue.increment(1), ...(slug ? { pages: { [slug]: FieldValue.increment(1) } } : {}) } },
    players: { [t]: FieldValue.arrayUnion(playerHash(uid).slice(0, 12)) },
  }, { merge: true });
}

/**
 * The check after an answer (in the background: never awaited by the answer). Nothing happens unless config/answerGuides
 * mode is "shadow" or "live", the game has a guide, and the day's limits allow it.
 */
export async function checkAnswerAgainstGuide(ai: Gen, o: {
  game: string; guideKey: string | null; appId?: number; page: GuidePageForPlace | null;
  question: string; answer: string; grounded: string[]; talk: boolean;
  uid: string; isGuest: boolean; language?: string;
  /** What the answer's own tags already filed (left out here). */
  already: { missing: string[]; corrections: string[] };
}): Promise<void> {
  try {
    if (!o.game || isTestTraffic(o.uid)) return;
    // A streaming app is where a game runs, not a game (GeForce NOW was counted as a game without a guide, Dec 3 2026).
    if (streamingService(o.game)) return;
    // A game without a guide: only what the question was about is counted (for starting its guide; owner, Dec 2 2026).
    const noGuide = !o.guideKey;
    const key = o.guideKey || keyOfGame(o.game);
    if (!key) return;
    const cfg = await checkConfig();
    if (cfg.mode === 'off' || (o.talk && !cfg.talk)) return;
    const answer = o.talk ? backedText(o.grounded) : squash(o.answer, 6000);
    if (answer.length < (o.talk ? 40 : 80)) return;
    let page = noGuide ? null : o.page, from: 'place' | 'answer' | null = page ? 'place' : null;
    const all = page || noGuide ? null : await guideAreasWithPages(key, o.appId).catch(() => null);
    if (!page && all) {
      const a = pickArea(answer, all);
      if (a) { page = await guidePageFor(o.game, a.name, o.appId, key); if (page) from = 'answer'; }
    }
    if (!(await reserve(cfg, noGuide))) return;
    const { result, dollars } = await compareWithGuide(ai, { game: o.game, question: o.question, answer, page, pageNames: all?.areas.map((a) => a.name), talk: o.talk, noGuide });
    const db = getFirestore();
    await db.collection('answerGuideDays').doc(dayOf()).set({ dollars: FieldValue.increment(dollars) }, { merge: true });
    if (cfg.testDollars != null) await db.collection('answerGuideDays').doc('test').set({ dollars: FieldValue.increment(dollars), checks: FieldValue.increment(1), at: Date.now() }, { merge: true });
    if (!result) return;
    const seen = (list: string[], n: string) => list.some((x) => low(x) === low(n));
    const missing = result.missing.filter((m) => !seen(o.already.missing, m.name));
    const corrections = result.corrections.filter((c) => !seen(o.already.corrections, c.entry));
    let added = 0, corrected = 0;
    if (cfg.mode === 'live') {
      await tallyTopic(key, result, o.uid, page?.slug || null, db, noGuide ? { game: o.game } : undefined).catch(() => {});
      if (page && missing.length) added = await saveMissingFacts({ page, missing, uid: o.uid, language: o.language, check: true });
      if (page && corrections.length) corrected = (await saveCorrectionCandidates({ page, corrections, question: o.question, uid: o.uid, isGuest: o.isGuest, game: o.game, extra: { check: true } })).length;
      if (added || corrected) await db.collection('answerGuideDays').doc(dayOf()).set({ missing: FieldValue.increment(added), corrections: FieldValue.increment(corrected) }, { merge: true });
    } else {
      // Shadow: what it would have done, for checking before it goes live (no player id; the question cut short).
      await db.collection('answerGuideChecks').add({
        at: Date.now(), key, noGuide, slug: page?.slug || null, from, talk: o.talk, question: squash(o.question, 200),
        topic: result.topic, kind: result.kind, covers: result.covers, missing, corrections, dollars,
      });
    }
    console.log(`[guide-check] ${cfg.mode} ${key}/${page?.slug || '-'} (${noGuide ? 'no guide' : from || 'no page'}) ${result.kind}: ${result.topic} | covers=${result.covers} missing=${missing.length}${cfg.mode === 'live' ? `→${added}` : ''} corrections=${corrections.length}${cfg.mode === 'live' ? `→${corrected}` : ''} $${dollars.toFixed(4)}`);
  } catch (e: any) {
    console.warn('[guide-check] failed:', String(e?.message || e).slice(0, 160));
  }
}
