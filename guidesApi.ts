/**
 * Public guides API: the published guide pages as JSON, for apps that show guides natively (the Steam Deck plugin draws
 * them in its own interface, no browser needed). Read-only, no sign-in, published pages only, cached for 10 minutes.
 *
 *   GET /api/guides                    games with published guides: [{ key, game, areas }]
 *   GET /api/guides/find?game=NAME     the guide for a game, matched by name (e.g. the running Steam game)
 *   GET /api/guides/collection?appId=N the games with a guide one Steam app holds (Mass Effect Legendary Edition)
 *   GET /api/guides/:key               one game's areas in story order: { key, game, areas: [{ slug, name, story }] }
 *   GET /api/guides/:key/:slug         one area page: overview, items, secrets, enemies, shops, tips
 *   GET /api/guides/:key/achievements  the achievement guide (or /api/achievements?game=NAME)
 *   add ?lang=pt (es, pt, de, fr, ru, ja, ko, zh) to get a translated guide where one exists (English otherwise)
 */
import { reviewedItems } from './guideErrata';
import { enrichPick, itemName, profileId, type ItemProfile } from './itemLibrary';
import { asPickup } from './scripts/guides/progression';
import { buildAreaPicks, type PickItem } from './questPicks';
import type { Express } from 'express';
import { singularLabel, entityKind } from './scripts/guides/siteText';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { missablesThin, missableCount, areaSize } from './src/utils/missablesCheck';
import { placeKey } from './src/utils/placeName';
import { entryKind, type EntryKind } from './src/utils/entryKind';
import { landscapeOf, wideSet, coverSet } from './scripts/guides/igdbArt';

const TTL = 10 * 60_000;
const cache = new Map<string, { at: number; data: any }>();
const gameKey = (game: string) =>
  game
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

// Loads running now (one per key), so a reload in the background isn't started twice.
const loading = new Map<string, Promise<any>>();
/**
 * Cached for TTL. Past it, the old copy is still answered at once while a fresh one loads in the background (owner, Dec
 * 1 2026: Talk in 6 seconds or less; a question that came in after the ten minutes waited for the whole guide index to
 * load again). Only the very first load is waited for (and warmGuides() does that when the server starts).
 */
async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const run = () => {
    let p = loading.get(key);
    if (!p) {
      p = load().then((data) => {
        if (cache.size > 2000) cache.clear();
        cache.set(key, { at: Date.now(), data });
        return data;
      }).finally(() => loading.delete(key));
      loading.set(key, p);
    }
    return p as Promise<T>;
  };
  if (hit) {
    run().catch(() => {}); // stale: answered now, refreshed meanwhile
    return hit.data;
  }
  return run();
}

/** The guide index and list loaded ahead (the server starting), so the first question doesn't wait for them. */
export async function warmGuides(): Promise<void> {
  await Promise.all([guideIndex(), guideList()]);
}

// Editions and remasters of one game share its guide: these words at the end of a name don't make it another game.
// ("Remake" and "Royal" do: Final Fantasy VII Remake and Persona 5 Royal are guides of their own.)
const EDITION = /(?:\s*[-:–—(]\s*|\s+)(?:(?:the\s+)?(?:complete|definitive|enhanced|special|anniversary|deluxe|ultimate|legendary|gold|premium|game of the year|goty)(?:\s+edition)?|remastered|remaster|hd|director'?s cut|edition)\s*\)?\s*$/i;

/**
 * A game's name without what changes between its editions: ™ ® ©, the kind of dash, and edition words at the end
 * ("The Witcher 3: Wild Hunt — Remastered" and "The Witcher 3: Wild Hunt - Complete Edition" are both
 * "the-witcher-3-wild-hunt"). Repeated, for names like "… Remastered - GOTY Edition".
 */
export function baseGameKey(name: string): string {
  let n = String(name || '').replace(/[™®©]/g, '').replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 4; i++) {
    // A bracket that names an edition, a remaster or a version, whatever else it says ("(Nintendo Switch 2 Edition)").
    const next = n.replace(/\s*[([][^()[\]]*\b(?:edition|remaster(?:ed)?|version)\b[^()[\]]*[)\]]\s*$/i, '').replace(EDITION, '').trim();
    if (next === n || !next) break;
    n = next;
  }
  return gameKey(n);
}

type GuideIndexRow = { key: string; appId: number; base: string };
/** Every published guide with its Steam app id and its name without editions (cached for ten minutes). */
function guideIndex(): Promise<GuideIndexRow[]> {
  return cached('guideIndex', async () => {
    const live = new Set((await guideList()).map((g) => g.key));
    const docs = await getFirestore().collection('guides').select('game', 'appId').get();
    return docs.docs
      .filter((d) => live.has(d.id))
      .map((d) => ({ key: d.id, appId: Number(d.get('appId')) || 0, base: baseGameKey(String(d.get('game') || d.id)) }));
  });
}

/**
 * Which guide a game is, from what the app knows about it: a guide key it already found, its Steam app id, and its
 * names (the Steam name, the compendium's own name). The app id comes first, since Steam names change ("The Witcher 3:
 * Wild Hunt" became "… — Remastered"); when one Steam app holds several games with guides (Mass Effect Legendary
 * Edition, the Kingdom Hearts HD collection), a name has to say which one, and none is picked otherwise. Then the exact
 * name, then the name without edition words, when exactly one guide has it.
 */
export function pickGuideKey(index: GuideIndexRow[], names: (string | undefined | null)[], appId?: number, hint?: string | null): string | null {
  if (hint && index.some((g) => g.key === hint)) return hint;
  const list = names.map((n) => String(n || '').trim()).filter(Boolean);
  const byName = (pool: GuideIndexRow[]) => {
    for (const n of list) {
      const exact = pool.find((g) => g.key === gameKey(n));
      if (exact) return exact.key;
    }
    for (const n of list) {
      const b = baseGameKey(n);
      const hits = b ? pool.filter((g) => g.base === b) : [];
      if (hits.length === 1) return hits[0].key;
    }
    return null;
  };
  if (appId) {
    const same = index.filter((g) => g.appId === appId);
    if (same.length === 1) return same[0].key;
    if (same.length > 1) return byName(same);
  }
  return byName(index);
}

/** A game's name as players know it, without the edition ("Mass Effect 1 (Legendary Edition)" → "Mass Effect 1"). */
export function shortGameName(name: string): string {
  let n = String(name || '').replace(/[™®©]/g, '').replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 4; i++) {
    const next = n.replace(/\s*[([][^()[\]]*\b(?:edition|remaster(?:ed)?|version)\b[^()[\]]*[)\]]\s*$/i, '').replace(EDITION, '').trim();
    if (next === n || !next) break;
    n = next;
  }
  return n;
}

/**
 * The games with a guide that one Steam app holds (Mass Effect Legendary Edition: ME1, ME2), for the app's "Which
 * game?"; empty when the app is one game.
 */
export async function guideCollection(appId: number): Promise<{ key: string; game: string }[]> {
  if (!appId) return [];
  const same = (await guideIndex()).filter((g) => g.appId === appId);
  if (same.length < 2) return [];
  const names = new Map((await guideList()).map((g) => [g.key, g.game]));
  return same.map((g) => ({ key: g.key, game: shortGameName(names.get(g.key) || g.key) })).sort((a, b) => a.game.localeCompare(b.game, 'en', { numeric: true }));
}

/** The guide key for a game, when it has a guide (see pickGuideKey). */
export async function guideKeyFor(game: string | undefined, appId?: number, alt?: string, hint?: string | null): Promise<string | null> {
  if (!game && !appId && !hint && !alt) return null;
  return pickGuideKey(await guideIndex(), [game, alt], appId, hint);
}

/**
 * The game a tab is for when no game is running (the website, or the desktop with the game closed): the tab's name or
 * the guide the app found, only when it matches a published guide, so a tab named "New Compendium" stays without a game
 * (owner, Nov 23 2026: a GTA VI tab on the website was answered "I don't know which game you're asking about").
 */
export async function gameForTab(tabName?: string | null, hint?: string | null): Promise<{ key: string; name: string } | null> {
  const name = String(tabName || '').trim().slice(0, 120);
  if (!name && !hint) return null;
  const key = pickGuideKey(await guideIndex(), [name], 0, hint);
  if (!key) return null;
  const g = (await guideList()).find((x) => x.key === key);
  return g ? { key, name: g.game } : null;
}

async function gameAreas(key: string) {
  return cached(`game:${key}`, async () => {
    await igdbOn();
    const ref = getFirestore().collection('guides').doc(key);
    const doc = await ref.get();
    if (!doc.exists) return null;
    const info = doc.data() || {};
    const snap = await ref.collection('areas').where('status', '==', 'published').get();
    const published = new Map(snap.docs.map((d) => [d.id, d.data()]));
    const order: { slug: string; name: string; story?: string }[] = Array.isArray(info.areas) ? info.areas : [];
    const areas = order
      .filter((o) => published.has(o.slug))
      .map((o: any) => ({
        slug: o.slug,
        name: String(published.get(o.slug)?.name || o.name),
        story: String(published.get(o.slug)?.story || o.story || ''),
        group: String(o.group || published.get(o.slug)?.group || ''),
        // Words to find the page by in the apps' search boxes: its item, secret and enemy names.
        search: (() => {
          const d: any = published.get(o.slug) || {};
          return [...(d.items || []).map((e: any) => e.name), ...(d.secrets || []).map((e: any) => e.text), ...(d.enemies || []).map((e: any) => e.name)].filter(Boolean).join(' ').slice(0, 600);
        })(),
        // How many checklist entries the page has (items, secrets and checklist sections), for progress like "3/8".
        total: (() => {
          const d: any = published.get(o.slug) || {};
          const sec = (Array.isArray(d.sections) ? d.sections : []).filter((x: any) => x?.check).reduce((n: number, x: any) => n + (x.entries || []).length, 0);
          return (d.items || []).length + (d.secrets || []).length + sec;
        })(),
      }));
    // The game's art: the saved store art (scripts/guides/steam-ids.ts), or Steam's standard header for its app id.
    // The game's art: IGDB's key art (scripts/pipeline/igdb.ts), else the saved store art, else Steam's header.
    const land = IGDB_ON ? landscapeOf(info.igdb) : null;
    const art = (land ? wideSet(land, 889).src : '') || String(info.art || '') || (info.appId ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${info.appId}/header.jpg` : '');
    return areas.length ? { key, game: String(info.game || key), layout: String(info.layout || 'area'), art, areas } : null;
  });
}

// ---- translations (scripts/guides/translate-guide.ts saves them at guides/{game}/i18n/{lang}) ----
const LANGS = new Set(['es', 'pt', 'de', 'fr', 'ru', 'ja', 'ko', 'zh']);
const langOf = (q: unknown) => {
  const l = String(q ?? '').toLowerCase().split(/[-_]/)[0];
  return LANGS.has(l) ? l : '';
};
async function translation(key: string, lang: string): Promise<any | null> {
  if (!lang) return null;
  return cached(`tr:${key}:${lang}`, async () => {
    const d = await getFirestore().collection('guides').doc(key).collection('i18n').doc(lang).get();
    return d.exists ? d.data() : null;
  });
}
/** A game's area list in a language: page names, story notes and section headings translated where available. */
function localizeAreas(g: any, t: any) {
  if (!g || !t) return g;
  return {
    ...g,
    areas: g.areas.map((a: any) => {
      const x = t.areas?.[a.slug];
      return { ...a, name: x?.name || a.name, story: x?.story ?? a.story, group: (a.group && t.groups?.[a.group]) || a.group };
    }),
  };
}
/** An area page in a language (ids, flags and order stay from the original). */
function localizePage(p: any, t: any) {
  const x = t?.areas?.[p.slug];
  if (!x) return p;
  const merge = (list: any[], tl: any[] | undefined) => list.map((e) => ({ ...e, ...Object.fromEntries(Object.entries((tl || []).find((y: any) => y?.id === e.id) || {}).filter(([k, v]) => k !== 'id' && typeof v === 'string' && v.trim())) }));
  return {
    ...p,
    name: x.name || p.name,
    story: x.story ?? p.story,
    overview: x.overview || p.overview,
    items: merge(p.items, x.items),
    secrets: merge(p.secrets, x.secrets),
    enemies: merge(p.enemies, x.enemies),
    shops: merge(p.shops, x.shops),
    fights: merge(p.fights || [], x.fights),
    ...(p.walkthrough ? { walkthrough: merge(p.walkthrough, x.walkthrough) } : {}),
    // The summary box and the way here: the translation's words, the original's levels and coordinates.
    ...(p.info && x.info ? { info: { ...p.info, ...x.info, levels: p.info.levels, coords: p.info.coords } } : {}),
    tips: Array.isArray(x.tips) && x.tips.length === p.tips.length ? x.tips : p.tips,
    sections: p.sections.map((sec: any, i: number) => ({
      ...sec,
      title: x.sections?.[i]?.title || sec.title,
      entries: merge(sec.entries, x.sections?.[i]?.entries),
    })),
  };
}

/** Every game with a published guide (cached): the apps' guide list, and the Discord bot's game autocomplete. */
export function guideList(): Promise<{ key: string; game: string; areas: number; art?: string }[]> {
  return cached('list', async () => {
    const docs = await getFirestore().collection('guides').get();
    const out: { key: string; game: string; areas: number; art?: string }[] = [];
    // A staged rebuild (--next) isn't a guide (scripts/guides/promote.ts). 12 guides at a time: one after another took
    // over 20 seconds with 100+ guides and a cold cache (the apps now read guides/index.json from the website first).
    const keys = docs.docs.map((d) => d.id).filter((k) => !k.endsWith('--next'));
    for (let i = 0; i < keys.length; i += 12) {
      for (const g of await Promise.all(keys.slice(i, i + 12).map((k) => gameAreas(k)))) {
        if (g) out.push({ key: g.key, game: g.game, areas: g.areas.length, art: g.art });
      }
    }
    return out.sort((a, b) => a.game.localeCompare(b.game));
  });
}

/** A guide's published areas in order, by its key (cached): the Discord bot's area autocomplete. */
export async function guideAreasByKey(key: string, locale?: string): Promise<{ game: string; areas: { slug: string; name: string }[] } | null> {
  const g = await gameAreas(key);
  const lang = langOf(locale);
  const view = lang && g ? localizeAreas(g, await translation(key, lang)) : g;
  return view ? { game: view.game, areas: view.areas.map((a: any) => ({ slug: a.slug, name: a.name })) } : null;
}

/** One published area page's raw entries, by key and slug (cached): the Discord bot's entry autocomplete. */
export async function guideAreaEntries(key: string, slug: string): Promise<{ id: string; label: string }[]> {
  return cached(`entries:${key}:${slug}`, async () => {
    const d: any = (await getFirestore().collection('guides').doc(key).collection('areas').doc(slug).get()).data();
    if (!d || d.status !== 'published') return [];
    return [
      ...(d.items || []).map((e: any) => ({ id: String(e.id), label: String(e.name || '') })),
      ...(d.secrets || []).map((e: any) => ({ id: String(e.id), label: String(e.text || e.name || '').slice(0, 90) })),
      ...(d.sections || []).filter((x: any) => x.check).flatMap((x: any) => (x.entries || []).map((e: any) => ({ id: String(e.id), label: String(e.text || '').slice(0, 90) }))),
    ].filter((e) => e.id && e.label);
  });
}

/** IGDB art for the app, on with the site's (config/igdb.site), checked every 10 minutes. */
let IGDB_ON = false;
const igdbOn = () => cached('igdb:on', async () => (IGDB_ON = (await getFirestore().collection('config').doc('igdb').get()).data()?.site === true));

/**
 * A game's IGDB art for the app (the library's tiles, the running game's tile): by Steam app id or name, from the
 * guides' IGDB data (scripts/pipeline/igdb.ts). Empty for a game without a guide or IGDB art (the app keeps Steam's).
 */
async function gameArt(appId: number, name: string): Promise<{ art?: string; cover?: string; source?: string }> {
  if (!(await igdbOn())) return {};
  const all = await cached('igdb:art', async () => {
    const snap = await getFirestore().collection('guides').get();
    return snap.docs.filter((d) => !d.id.includes('--') && (d.data() as any).igdb && !(d.data() as any).igdb.missing).map((d) => {
      const x: any = d.data();
      const land = landscapeOf(x.igdb);
      return { key: d.id, appId: Number(x.appId) || 0, art: land ? wideSet(land, 889).src : '', cover: x.igdb.cover ? coverSet(x.igdb.cover).src : '' };
    });
  });
  const key = name ? gameKey(name) : '';
  const hit = (appId && all.find((g) => g.appId === appId)) || (key && all.find((g) => g.key === key)) || null;
  return hit ? { ...(hit.art ? { art: hit.art } : {}), ...(hit.cover ? { cover: hit.cover } : {}), source: 'IGDB' } : {};
}

export function registerGuidesApi(app: Express): void {
  const send = (res: any, data: any) => {
    res.set('Cache-Control', 'public, max-age=300');
    res.json(data);
  };
  const fail = (res: any, e: any) => {
    console.warn('[guides-api]', e?.message);
    res.status(500).json({ error: 'Guides are unavailable right now.' });
  };

  app.get('/api/guides', async (_req, res) => {
    try {
      send(res, { games: await guideList() });
    } catch (e) {
      fail(res, e);
    }
  });

  // A release's line from the website's Recent updates (system/changelog, scripts/pipeline/changelog.ts), in the app's
  // language: the desktop app's one-time "What's new" after an update.
  app.get('/api/changelog', async (req, res) => {
    try {
      const v = String(req.query.v || '').trim().replace(/^v/, '').slice(0, 20);
      const entries: any[] = await cached('changelog', async () => ((await getFirestore().collection('system').doc('changelog').get()).data()?.entries || []) as any[]);
      const e = entries.find((x) => x?.v === v);
      if (!e) return res.status(404).json({ error: 'No notes for this version yet.' });
      const lang = langOf(req.query.lang);
      send(res, { v: e.v, date: e.date || '', text: (lang !== 'en' && e.tr?.[lang]) || e.text || '' });
    } catch (e) {
      fail(res, e);
    }
  });

  app.get('/api/game-art', async (req, res) => {
    try {
      res.set('Cache-Control', 'public, max-age=3600');
      res.json(await gameArt(Number(req.query.appId) || 0, String(req.query.name || '').slice(0, 160)));
    } catch (e) {
      fail(res, e);
    }
  });

  // The games with a guide in one Steam app (a collection), for the app's one-time "Which game?".
  app.get('/api/guides/collection', async (req, res) => {
    try {
      send(res, { games: await guideCollection(Number(req.query.appId) || 0) });
    } catch (e) {
      fail(res, e);
    }
  });

  app.get('/api/guides/find', async (req, res) => {
    try {
      const name = String(req.query.game ?? '').trim().slice(0, 160);
      const alt = String(req.query.alt ?? '').trim().slice(0, 160);
      // ?key=: the guide the player picked for a collection app (the compendium remembers it).
      const key = await guideKeyFor(name, Number(req.query.appId) || 0, alt, String(req.query.key ?? '').slice(0, 120) || null);
      const g = key ? await gameAreas(key) : null;
      send(res, g ? localizeAreas(g, await translation(g.key, langOf(req.query.lang))) : { key: null });
    } catch (e) {
      fail(res, e);
    }
  });

  // A game's achievement guide (scripts/guides/achievements.ts): Steam's list plus how to get each one, whether it's
  // missable, the guide area it belongs to, and a roadmap. Found by guide key, by Steam app id (so a game Steam has
  // renamed still matches), or by name; ?lang= merges a translation (translate-guide.ts) where one exists.
  const achievementsFor = (key: string) =>
    cached(`ach:${key}`, async () => {
      const d = await getFirestore().collection('guides').doc(key).collection('achievements').doc('main').get();
      return d.exists ? d.data() : null;
    });
  /** The achievement guide in a language: official names and descriptions from Steam, tips and roadmap translated. */
  const localizeAch = (data: any, t: any) => {
    const tr = t?.achievements;
    if (!tr) return data;
    const items = tr.items || {};
    return {
      ...data,
      list: (data.list || []).map((a: any) => {
        const x = items[a.name] || {};
        return { ...a, name: x.name || a.name, desc: x.desc ?? a.desc, how: x.how || a.how, areaName: x.areaName || a.areaName, englishName: a.name };
      }),
      roadmap: tr.roadmap ? { ...data.roadmap, ...tr.roadmap } : data.roadmap,
    };
  };
  // Only for a game whose guide is visible (published pages): an unpublished guide hides its achievement guide too.
  const sendAch = async (res: any, key: string | null, lang: string, notFound404: boolean) => {
    const data = key && (await gameAreas(key)) ? await achievementsFor(key) : null;
    if (!data) return notFound404 ? res.status(404).json({ error: 'No achievement guide for this game yet.' }) : send(res, { key: null });
    send(res, { key, ...localizeAch(data, await translation(key!, lang)) });
  };
  app.get('/api/achievements', async (req, res) => {
    try {
      const appId = Number(req.query.appid) || 0;
      const name = String(req.query.game ?? '').trim().slice(0, 160);
      // The same guide the quest log and answers use (by app id, then name, editions aside: guideKeyFor).
      const key = await guideKeyFor(name, appId, String(req.query.alt ?? '').slice(0, 160));
      await sendAch(res, key, langOf(req.query.lang), false);
    } catch (e) {
      fail(res, e);
    }
  });
  app.get('/api/guides/:key/achievements', async (req, res) => {
    try {
      await sendAch(res, gameKey(String(req.params.key)), langOf(req.query.lang), true);
    } catch (e) {
      fail(res, e);
    }
  });

  app.get('/api/guides/:key', async (req, res) => {
    try {
      const g = await gameAreas(gameKey(String(req.params.key)));
      if (!g) return res.status(404).json({ error: 'No guide for this game yet.' });
      // The guide's published entity pages (compendium.ts), for the apps' links and their compendium list.
      const entities = (await compendiumOf(g.key)).map((e) => ({ slug: e.slug, name: e.name, typeId: e.type, type: singularLabel(e.typeLabel), region: entityKind(e.typeLabel || e.type) === 'person' ? '' : e.summary?.region || '', line: String(e.overview || '').split(/(?<=[.!?])\s/)[0] || '', ...(e.kind === 'quest' ? { quest: true } : {}) }));
      // The compendium by type: built entity pages, and the type's other known entities ("coming soon", not linked).
      const tax: any[] = entities.length ? await taxonomyOf(g.key) : [];
      const compendium = tax.map((t: any) => ({
        type: t.label,
        built: entities.filter((e) => (e as any).typeId === t.id).map(({ slug, name }) => ({ slug, name })),
        soon: (t.examples || []).filter((x: string) => !entities.some((e) => e.name.toLowerCase() === String(x).toLowerCase())).slice(0, 6),
      })).filter((t) => t.built.length || t.soon.length);
      send(res, { ...localizeAreas(g, await translation(g.key, langOf(req.query.lang))), ...(entities.length ? { entities: entities.map(({ typeId, ...e }) => e), compendium } : {}) });
    } catch (e) {
      fail(res, e);
    }
  });

  // A quest page's structured data (scripts/guides/quests.ts), for the quest log: its parts and steps (ids stable),
  // missables, and the walkthrough it belongs to.
  const questOf = (e: any) => {
    const q = (e as any).quest;
    if (!q || typeof q !== 'object') return null;
    const parts = (Array.isArray(q.parts) ? q.parts : [])
      .map((p: any) => ({ id: String(p?.id || ''), name: String(p?.name || ''), where: String(p?.where || ''), steps: (Array.isArray(p?.steps) ? p.steps : []).filter((st: any) => st?.id && st?.text).map((st: any) => ({ id: String(st.id), text: String(st.text) })) }))
      .filter((p: any) => p.id && p.steps.length);
    return {
      giver: String(q.giver || ''), chapter: String(q.chapter || ''), where: String(q.where || ''),
      missables: (Array.isArray(q.missables) ? q.missables : []).map(String).filter(Boolean),
      parts,
      ...(q.walkthrough?.slug ? { walkthrough: { slug: String(q.walkthrough.slug), name: String(q.walkthrough.name || ''), ...(q.walkthrough.anchor ? { anchor: String(q.walkthrough.anchor) } : {}) } } : {}),
    };
  };

  // One entity page (published), for the apps' guide view.
  app.get('/api/guides/:key/entity/:slug', async (req, res) => {
    try {
      const key = gameKey(String(req.params.key));
      const slug = String(req.params.slug).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 120);
      const e = (await compendiumOf(key)).find((x) => x.slug === slug);
      if (!e) return res.status(404).json({ error: 'No such page.' });
      // A character's entry has no location fields (region, where, what's there, collectibles); those belong to places.
      const person = entityKind(e.typeLabel || e.type) === 'person';
      const summary = person ? { ...(e.summary || {}), region: '', where: '', gettingThere: '', places: [], collectibles: [] } : e.summary;
      send(res, { key, slug: e.slug, name: e.name, type: singularLabel(e.typeLabel), title: e.title, overview: e.overview, summary, ...(e.story?.length ? { story: e.story } : {}), ...(e.gameplay?.length ? { gameplay: e.gameplay } : {}), ...((e.qaArrangedAt ? e.alsoAsked : e.qa)?.length ? { alsoAsked: e.qaArrangedAt ? e.alsoAsked : e.qa } : {}), ...(questOf(e) ? { quest: questOf(e) } : {}) });
    } catch (e) {
      fail(res, e);
    }
  });

  // A player is in this area and its missable list looked thin to the app (src/utils/missablesCheck.ts): checked again
  // here on the stored page, then flagged for the nightly improver (missablesFlags/{key__slug}; autoImprove.ts
  // missables()). Nothing about the player is kept: the area, how many times it was seen, and when.
  app.post('/api/guides/:key/:slug/missables-thin', async (req, res) => {
    try {
      const key = gameKey(String(req.params.key));
      const slug = String(req.params.slug).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 120);
      const db = getFirestore();
      const a: any = (await db.collection('guides').doc(key).collection('areas').doc(slug).get()).data();
      if (!a || a.status !== 'published') return res.status(404).json({ ok: false });
      if (!missablesThin(a)) return res.json({ ok: true, thin: false });
      const ref = db.collection('missablesFlags').doc(`${key}__${slug}`);
      const cur: any = (await ref.get()).data();
      // Checked in the last 30 days: not again yet (the sources won't have changed much).
      const recent = cur?.status === 'checked' && Number(cur.checkedAt || 0) > Date.now() - 30 * 86_400_000;
      await ref.set({
        key, slug, name: String(a.name || slug), seen: FieldValue.increment(1), lastSeen: Date.now(),
        missables: missableCount(a), size: areaSize(a),
        ...(cur && recent ? {} : { status: 'flagged', ...(cur?.firstSeen ? {} : { firstSeen: Date.now() }) }),
      }, { merge: true });
      res.json({ ok: true, thin: true });
    } catch (e) {
      fail(res, e);
    }
  });

  // Item cards' pictures (itemCards.ts): wiki pictures copied to our store, so players' apps never load them from the wiki.
  app.get('/api/wiki-pic/:hash', async (req, res) => {
    try {
      const hash = String(req.params.hash).replace(/[^a-f0-9]/g, '').slice(0, 40);
      const d: any = hash ? (await getFirestore().collection('wikiPics').doc(hash).get()).data() : null;
      if (!d?.data) return res.status(404).end();
      res.setHeader('Content-Type', String(d.mime || 'image/jpeg'));
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.end(Buffer.from(String(d.data), 'base64'));
    } catch (e) {
      fail(res, e);
    }
  });
  // "Not right" on an item card's picture: hidden after two reports (one player can't remove a good picture alone).
  app.post('/api/guides/:key/card-wrong', async (req, res) => {
    try {
      const key = gameKey(String(req.params.key));
      const id = String(req.body?.id || '').slice(0, 200);
      if (!id) return res.status(400).json({ error: 'id required' });
      const ref = getFirestore().collection('gameRecords').doc(key).collection('cards').doc(id);
      const cur: any = (await ref.get()).data();
      if (!cur) return res.status(404).json({ error: 'no card' });
      const wrong = Number(cur.wrong || 0) + 1;
      await ref.set({ wrong, ...(wrong >= 2 ? { picHidden: true } : {}) }, { merge: true });
      res.json({ ok: true });
    } catch (e) {
      fail(res, e);
    }
  });

  // Just an area's database facts (the Deck reads its pages from the website's files, which don't carry them).
  app.get('/api/guides/:key/:slug/facts', async (req, res) => {
    try {
      const key = gameKey(String(req.params.key));
      const slug = String(req.params.slug).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 120);
      const lang = langOf(req.query.lang);
      const extra = !lang || lang === 'en' ? await cached(`areaFacts:${key}:${slug}`, () => areaFacts(key, slug)).catch(() => null) : null;
      send(res, { key, slug, ...(extra || {}) });
    } catch (e) {
      fail(res, e);
    }
  });

  app.get('/api/guides/:key/:slug', async (req, res) => {
    try {
      const key = gameKey(String(req.params.key));
      const slug = String(req.params.slug).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 120);
      const page = await cached(`area:${key}:${slug}`, async () => {
        const doc = await getFirestore().collection('guides').doc(key).collection('areas').doc(slug).get();
        const a: any = doc.exists ? doc.data() : null;
        if (!a || a.status !== 'published') return null;
        // Sources stay server-side; placeholder values like "Steal: nothing" or "Weakness: N/A" are dropped.
        const blank = (v: unknown) =>
          /^(none|nothing|no|n\/?a|-+|—|unknown|not applicable|nothing to steal|cannot be stolen|can't be stolen|not stealable|no weakness(es)?|none known)$/.test(
            String(v ?? '').trim().toLowerCase().replace(/[.!]+$/, ''),
          ) || !String(v ?? '').trim();
        const clean = (list: any[]) =>
          (Array.isArray(list) ? list : []).map(({ sources, ...rest }) => {
            for (const k of ['weakness', 'steal', 'notes', 'where', 'sells', 'how', 'lockout']) if (k in rest && blank(rest[k])) delete rest[k];
            return rest;
          });
        return {
          key, slug, name: a.name, story: a.story || '', overview: a.overview || '',
          items: reviewedItems(key, slug, clean(a.items)), secrets: clean(a.secrets), enemies: clean(a.enemies), shops: clean(a.shops),
          tips: Array.isArray(a.tips) ? a.tips : [],
          // Sections the sources couldn't fully cover: the app marks them "may be incomplete".
          incomplete: Array.isArray(a.incomplete) ? a.incomplete : [],
          // Key fights: bosses and set-piece battles, with what it takes to win them.
          fights: (Array.isArray(a.fights) ? a.fights : []).map(({ sources, updatedFrom, ...x }: any) => x).filter((x: any) => x && x.name),
          // The summary box and the way here (region, levels, quests, services, enemy types, directions, coordinates).
          ...(a.info && typeof a.info === 'object' ? { info: (({ sources, ...x }: any) => x)(a.info) } : {}),
          // A flagship page's walkthrough in play order (the quest log can load its steps as objectives).
          ...(Array.isArray(a.walkthrough) && a.walkthrough.length
            ? { walkthrough: a.walkthrough.filter((w: any) => w && w.id && w.title).map((w: any) => ({ id: String(w.id), title: String(w.title), text: String(w.text || ''), ...(w.warn ? { warn: String(w.warn) } : {}), ...(w.tip ? { tip: String(w.tip) } : {}) })) }
            : {}),
          // Structure-specific sections (a calendar page's deadlines, missable events, social links, activities).
          sections: Array.isArray(a.sections)
            ? a.sections.map((x: any) => ({ title: String(x.title || ''), check: !!x.check, entries: (x.entries || []).map((e: any) => ({ id: String(e.id), text: String(e.text || '') })) }))
            : [],
        };
      });
      if (!page) return res.status(404).json({ error: 'This page isn\'t available.' });
      const lang = langOf(req.query.lang);
      // The quest log's database sections (roadmap item 30, step 2; English, like the site's fact pages): only added to
      // the page, never in place of anything on it.
      const extra = !lang || lang === 'en' ? await cached(`areaFacts:${key}:${slug}`, () => areaFacts(key, slug)).catch(() => null) : null;
      const shown: any = localizePage(page, await translation(key, lang));
      // Steps an answer found wrong: their details stay out of the app until the corrections check settles them.
      const flagged = await flaggedSteps(key, slug);
      if (flagged.size && Array.isArray(shown.walkthrough)) shown.walkthrough = withoutFlaggedSteps(shown.walkthrough, flagged);
      send(res, { ...shown, ...(extra || {}) });
    } catch (e) {
      fail(res, e);
    }
  });
}

/**
 * An area's facts from the database for the quest log (owner, Nov 15 2026; roadmap item 30, step 2):
 *   worth         what's worth getting and doing here (worthIt.ts), best first: gear and spells (rarity, why, where, how,
 *                 missable), quests that start here (giver, reward), people worth talking to, things not to skip
 *   achievements  the area's achievements, each with the point of no return that ends it (story order, spine.ts) or the
 *                 condition that does
 * Each with its status, so the app labels what isn't confirmed yet. Disputed facts are left out.
 */
/** A new list for an area (worthOnDemand.ts): its cached facts go, so the next read has it. */
export function forgetAreaFacts(key: string, slug: string): void {
  cache.delete(`areaFacts:${key}:${slug}`);
  cache.delete(`pickups:${key}:${slug}`);
}

// The log only needs the public pickup fields. The cache contains no player context.
async function guidePicks(key: string, slug: string, lang: string): Promise<PickItem[]> {
  const rows = await cached('pickups:'+key+':'+slug, async () => {
    const doc = await getFirestore().collection('guides').doc(key).collection('areas').doc(slug).get();
    const page = doc.data();
    if (page?.status !== 'published' || !Array.isArray(page.items)) return [];
    const clean = (v: unknown) => typeof v === 'string' && !/^(none|unknown|n\/a|nothing|-+)$/i.test(v.trim()) ? v.trim() : '';
    return reviewedItems(key, slug, page.items).filter((x:any) => x?.id && clean(x.name)).map((x:any) => ({
      id: String(x.id), name: clean(x.name), where: clean(x.where), how: clean(x.how),
      missable: !!x.missable, lockout: clean(x.lockout),
    }));
  });
  if (!lang || !rows.length) return rows;
  const translated = (await translation(key, lang))?.areas?.[slug]?.items;
  if (!Array.isArray(translated)) return [];
  return rows.flatMap(row => {
    const t = translated.find((v:any) => v.id === row.id);
    const str = (x:unknown) => typeof x==='string' ? x.trim() : '';
    return str(t?.name) ? [{...row,name:str(t.name),where:str(t.where),how:str(t.how),lockout:str(t.lockout)}] : [];
  });
}

// Search the game's other pickup records once per area, including unranked guide items.
// Cache candidate IDs and mechanics only. Read picture moderation live every time.
async function libraryFor(key: string, names: string[]): Promise<ItemProfile[]> {
  const ref = getFirestore().collection('gameRecords').doc(key);
  const unique = [...new Set(names.filter(Boolean))].sort().slice(0, 30);
  if (!unique.length) return [];
  const candidates = await cached('gear:'+JSON.stringify([key,unique]), async () => {
    const rows = await ref.collection('records').where('name','in',unique)
      .select('name','type','status','fields.effect','fields.fit','fields.rarity','fields.kind').limit(90).get();
    return rows.docs.flatMap(d => {
      const r = d.data();
      if (r.type !== 'item' || r.fields?.kind==='spell') return [];
      return [{rid:d.id, name:String(r.name), disputed:r.status==='disputed', progression:r.fields?.kind==='progression', effect:r.fields?.effect, fit:r.fields?.fit, rarity:r.fields?.rarity}];
    });
  });
  const profiles = key === 'baldur-s-gate-3' ? unique.map(name => ({name,rid:profileId(name)})) : [];
  const wanted: ItemProfile[] = [...profiles,...candidates];
  if (!wanted.length) return [];
  const docs = await getFirestore().getAll(...wanted.map(p => ref.collection('cards').doc(p.rid)));
  const data = new Map(docs.map(d => [d.id,d.data()]));
  return wanted.map(p => {
    const card = data.get(p.rid);
    if (!card || (card.name && itemName(card.name)!==itemName(p.name))) return p;
    return {...p,icon:card.assetKind==='icon' && !!card.name,picHidden:!!card.picHidden,pic:card.pic,page:card.page,slot:card.slot,rarity:card.rarity || p.rarity};
  });
}

export async function areaFacts(key: string, slug: string, log?: { place: string; lang?: string; guided: boolean }): Promise<Record<string, unknown> | null> {
  const ref = getFirestore().collection('gameRecords').doc(key);
  const lang = langOf(log?.lang);
  const [snap, main, links, times, cardSnap, guide] = await Promise.all([
    // Only read a guide when the server has actually resolved this place to it.
    ref.collection('records').where('place', '==', slug).get(),
    ref.collection('spine').doc('main').get(),
    ref.collection('spine').doc('links').get(),
    log ? null : ref.collection('times').doc(slug).get(),
    ref.collection('cards').where('place', '==', slug).get(),
    log?.guided ? guidePicks(key,slug,lang).catch(() => []) : [],
  ]);
  // Item cards (itemCards.ts): the wiki page and a checked picture for each item in Worth getting here.
  const cards = new Map(cardSnap.docs.map((d) => [d.id, d.data() as any]));
  // Rough time ranges on the walkthrough's steps (stepTimes.ts; item 30, step 4): { stepId: { lo, hi, from } }.
  const stepTimes = ((times?.data() as any)?.steps || {}) as Record<string, { lo: number; hi: number; from: string }>;
  const recs = snap.docs.map((d) => d.data() as any).filter((r) => r.status !== 'disputed');
  if (!log && !recs.length) return Object.keys(stepTimes).length ? { times: stepTimes } : null;
  const lockName = new Map<string, string>();
  for (const a of ((main.data() as any)?.acts || [])) for (const s of a.steps || []) if (s.kind === 'lock') lockName.set(s.id, String(s.name));
  const link: Record<string, { lost?: string; if?: string }> = (links.data() as any)?.links || {};
  const f = (r: any, k: string) => (Array.isArray(r.fields?.[k]) ? r.fields[k].join('; ') : String(r.fields?.[k] ?? ''));
  const tick = (r: any) => (r.origin?.from === 'area' ? String(r.origin.entry ?? '') : String(r.id));
  const taken = new Set(snap.docs.map(d => itemName(String(d.get('name') || ''))));
  const ranked = recs.filter((r) => f(r, 'rank')).map(r => {
    if (r.origin?.from !== 'worth' || r.type !== 'tip') return r;
    const p = asPickup(r);
    if (p === r || taken.has(itemName(p.name))) return r;
    taken.add(itemName(p.name));
    return p;
  }).sort((x, y) => Number(f(x, 'rank')) - Number(f(y, 'rank')));
  const item = (r: any) => ({
    id: tick(r), name: String(r.name), kind: f(r, 'kind') || (r.type === 'secret' ? 'secret' : 'gear'), rarity: f(r, 'rarity') || undefined,
    effect: f(r,'effect') || undefined, fit: f(r,'fit') || undefined,
    why: f(r, 'why') || undefined, where: f(r, 'where') || undefined, how: f(r, 'how') || undefined,
    missable: !!(r.missable || f(r, 'lockout')), lockout: f(r, 'lockout') || undefined,
    lost: lockName.get(link[r.id]?.lost || '') || undefined, confirmed: r.status === 'checked',
    ...(cards.get(r.id) ? { card: {
      rid: String(r.id), picHidden: !!cards.get(r.id).picHidden,
      page: cards.get(r.id).page || undefined,
      pic: cards.get(r.id).pic && !cards.get(r.id).picHidden ? `/api/wiki-pic/${cards.get(r.id).pic}` : undefined,
    } } : {}),
  });
  const itemOrder = (r:any) => f(r,'kind') === 'progression' ? 0 : f(r,'kind') === 'spell' ? 2 : 1;
  const worth = {
    gear: ranked.filter((r) => r.type === 'item' || r.type === 'secret').sort((x, y) => itemOrder(x) - itemOrder(y)).map(item),
    quests: ranked.filter((r) => r.type === 'quest').map((r) => ({ id: tick(r), name: String(r.name), giver: f(r, 'giver') || undefined, reward: f(r, 'rewards') || undefined, confirmed: r.status === 'checked' })),
    people: ranked.filter((r) => r.type === 'npc').map((r) => ({ id: tick(r), name: String(r.name), why: f(r, 'why') || undefined, where: f(r, 'where') || undefined, confirmed: r.status === 'checked' })),
    todo: ranked.filter((r) => r.type === 'tip' && r.origin?.from === 'worth').map((r) => ({ id: tick(r), name: String(r.name), why: f(r, 'why') || undefined, confirmed: r.status === 'checked' })),
  };
  const achievements = recs.filter((r) => r.type === 'achievement').map((r) => ({
    name: String(r.name), how: f(r, 'how') || r.short || undefined, missable: !!r.missable,
    lost: lockName.get(link[r.id]?.lost || '') || undefined, if: link[r.id]?.if || undefined, rarity: f(r, 'rarity') || undefined,
  }));
  if (log) {
    const excluded = new Set<string>();
    for (const doc of snap.docs) {
      const r = doc.data();
      if (r.status === 'disputed') {
        excluded.add(tick(r));
        excluded.add('name:'+String(r.name || '').normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim());
      }
    }
    // Unranked records can have approved pictures too. Use only the matching entry's
    // current card, including its picture takedown flag. Do not recycle a cached picture.
    const records = new Map(recs.filter(r => r.origin?.from==='area' && r.type==='item').map(r=>[tick(r),r]));
    const items = guide.map(g=>{
      const r=records.get(g.id);
      if (!r) return g;
      const record=item(r);
      return lang ? {...g,card:record.card} : {...record,...g,where:g.where||record.where,how:g.how||record.how,lockout:g.lockout||record.lockout,missable:g.missable||record.missable};
    });
    const picks=buildAreaPicks({key,slug,place:log.place,ranked:worth.gear,guide:items,localized:!!lang}, excluded);
    const original = (g: PickItem) => lang ? String(records.get(g.id)?.name || '') : g.name;
    const library = await libraryFor(key, picks.map(original)).catch(() => []);
    const gear = picks.map(g => enrichPick(g,key,slug,original(g),library,!!lang));
    const list=lang ? {gear,quests:[],people:[],todo:[]} : {...worth,gear};
    return {
      ...(gear.length || list.quests.length || list.people.length || list.todo.length ? {worth:list} : {}),
      ...(!lang && achievements.length ? {achievements} : {}),
    };
  }
  const any = worth.gear.length + worth.quests.length + worth.people.length + worth.todo.length;
  return { ...(any ? { worth } : {}), ...(achievements.length ? { achievements } : {}), ...(Object.keys(stepTimes).length ? { times: stepTimes } : {}) };
}

// ---- the guide page for where the player is (used by answers and "Known here") ----

const norm = (x: string) => placeKey(x, ',()');
const loose = (x: string) =>
  norm(x)
    .replace(/[(),]/g, ' ')
    .split(' ')
    .filter((w) => w && w !== 'the')
    .map((w) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w))
    .join(' ');

/**
 * A guide's published areas in order, with the parts of each page that name sub-locations (entries' "where", shops,
 * section headings): for checking that a place name read off the screen belongs to an area (POST /api/locate-me).
 */
export async function guideAreasWithPages(game: string, appId?: number): Promise<{ areas: { slug: string; name: string; story: string }[]; pages: Record<string, any> } | null> {
  const key = (await guideKeyFor(game, appId)) || gameKey(game);
  if (!key) return null;
  return cached(`pages:${key}`, async () => {
    const ref = getFirestore().collection('guides').doc(key);
    const doc = await ref.get();
    if (!doc.exists) return null;
    const info = doc.data() || {};
    const snap = await ref.collection('areas').where('status', '==', 'published').get();
    const published = new Map(snap.docs.map((d) => [d.id, d.data() as any]));
    const order: { slug: string; name: string; story?: string }[] = Array.isArray(info.areas) ? info.areas : [];
    const areas = order.filter((o) => published.has(o.slug)).map((o) => ({
      slug: o.slug,
      name: String(published.get(o.slug)?.name || o.name),
      story: String(published.get(o.slug)?.story || o.story || ''),
    }));
    const list = (v: any) => (Array.isArray(v) ? v : []).map((e: any) => ({ id: String(e?.id || ''), name: e?.name, text: e?.text, where: e?.where }));
    const pages: Record<string, any> = {};
    for (const a of areas) {
      const d: any = withoutDisputed(published.get(a.slug) || {}, await disputedOn(key, a.slug));
      pages[a.slug] = {
        key, slug: a.slug, name: a.name, story: a.story, overview: '', tips: [],
        items: list(d.items), secrets: list(d.secrets), enemies: list(d.enemies), shops: list(d.shops),
        sections: (Array.isArray(d.sections) ? d.sections : []).map((x: any) => ({ title: String(x?.title || ''), check: !!x?.check, entries: [] })),
      };
    }
    return areas.length ? { areas, pages } : null;
  });
}

/** A guide's compendium taxonomy (its entity types, each with example entities), cached. */
async function taxonomyOf(key: string): Promise<any[]> {
  return cached(`taxonomy:${key}`, async () => ((await getFirestore().collection('guideCompendium').doc(key).get()).data()?.taxonomy || []) as any[]);
}

/** A guide's published entity pages (guideCompendium/{key}/entities, status published), cached. */
async function compendiumOf(key: string): Promise<any[]> {
  return cached(`compendium:${key}`, async () => {
    const snap = await getFirestore().collection('guideCompendium').doc(key).collection('entities').where('status', '==', 'published').get();
    return snap.docs.map((d) => d.data());
  });
}

// ---- Which guide pages answers may use ----
/**
 * Answers (their prompts, the "From the guide" badge, the new-release rule, the Known here list) only use pages that
 * passed review: "Checked against sources" pages, or pages of a guide whose latest review score meets the minimum
 * (Firestore config/guideGrounding { minScore }, default 75, the review's pass mark), unless the page is waiting for
 * re-verification or the review named it as a problem page. Everything else is left out.
 */
export const GROUNDING_MIN_DEFAULT = 75;
let minCache: { at: number; v: number } | null = null;
export async function groundingMinScore(): Promise<number> {
  if (minCache && Date.now() - minCache.at < 60_000) return minCache.v;
  let v = GROUNDING_MIN_DEFAULT;
  try {
    const d: any = (await getFirestore().collection('config').doc('guideGrounding').get()).data() || {};
    if (Number.isFinite(Number(d.minScore))) v = Math.max(0, Math.min(100, Number(d.minScore)));
  } catch {
    /* default */
  }
  minCache = { at: Date.now(), v };
  return v;
}

/** A guide's latest review: its score and the pages it named as problems. */
export type GuideStanding = { score: number | null; flagged: string[] };
export function standingOf(info: any): GuideStanding {
  const score = Number.isFinite(Number(info?.review?.score)) ? Number(info.review.score) : null;
  const flagged = (Array.isArray(info?.review?.pages) ? info.review.pages : []).map((p: any) => norm(String(p?.name || ''))).filter(Boolean);
  return { score, flagged };
}
/** Whether answers may use this page (see above). */
export function pagePassed(page: any, standing: GuideStanding, minScore: number): boolean {
  if (!page || page.status !== 'published') return false;
  // A flagship page passed its own evidence review, page by page: it stands even when the guide's review failed.
  if (page.flagship && page.verified === true) return true;
  if (page.reverify) return false;
  // A failing guide review overrides an older "checked" flag (careful builds marked whole guides checked, e.g. Trails in
  // the Sky the 2nd Chapter, reviewed at 40).
  if (standing.score !== null && standing.score < minScore) return false;
  if (page.verified === true) return true;
  if (standing.score === null) return false;
  return !standing.flagged.includes(norm(String(page.name || '')));
}
async function guideStanding(key: string): Promise<GuideStanding> {
  return cached(`standing:${key}`, async () => standingOf((await getFirestore().collection('guides').doc(key).get()).data() || {}));
}

/** The names of a game's guide pages that answers may use (for the AI's list of guide areas). */
export async function passedAreaNames(game: string | undefined, appId?: number, hint?: string | null): Promise<string[]> {
  if (!game && !hint) return [];
  try {
    const key = await guideKeyFor(game, appId, undefined, hint);
    if (!key) return [];
    const [minScore, standing] = await Promise.all([groundingMinScore(), guideStanding(key)]);
    return await cached(`passedNames:${key}:${minScore}`, async () => {
      const ref = getFirestore().collection('guides').doc(key);
      const info: any = (await ref.get()).data() || {};
      const snap = await ref.collection('areas').where('status', '==', 'published').get();
      const ok = new Map(snap.docs.filter((d) => pagePassed(d.data(), standing, minScore)).map((d) => [d.id, String(d.data().name || '')]));
      const order: any[] = Array.isArray(info.areas) ? info.areas : [];
      return order.filter((o) => ok.has(o.slug)).map((o) => ok.get(o.slug) || String(o.name || '')).filter(Boolean).slice(0, 300);
    });
  } catch {
    return [];
  }
}

/**
 * Facts the sources contradict (gameRecords status "disputed", owner Nov 10 2026): until settled they aren't given to
 * answers as reference. `names` is what's left for one line telling the model not to repeat what the page's walkthrough
 * text says about them. Goes straight to the records, cached with the rest; if it can't be read, answers carry on.
 */
export type Disputed = { ids: string[]; tips: string[]; names: string[] };
const NOT_DISPUTED: Disputed = { ids: [], tips: [], names: [] };
export async function disputedOn(key: string, slug: string): Promise<Disputed> {
  try {
    const all = await cached(`disputed:${key}`, async () => {
      const snap = await getFirestore().collection('gameRecords').doc(key).collection('records').where('status', '==', 'disputed').get();
      const out: Record<string, Disputed> = {};
      for (const d of snap.docs) {
        const r: any = d.data();
        if (!r.place || r.origin?.from !== 'area') continue;
        const x = (out[r.place] ||= { ids: [], tips: [], names: [] });
        if (r.type === 'tip') { x.tips.push(String(r.prose?.text || r.name || '').replace(/…$/, '').slice(0, 50).toLowerCase()); continue; }
        if (r.origin?.entry != null) x.ids.push(String(r.origin.entry));
        if (x.names.length < 12) x.names.push(String(r.name || '').replace(/…$/, '').slice(0, 60));
      }
      return out;
    });
    return all[slug] || NOT_DISPUTED;
  } catch {
    return NOT_DISPUTED;
  }
}
/** The page without its disputed entries and tips. */
export function withoutDisputed<T extends Record<string, any>>(a: T, d: Disputed): T {
  if (!d.ids.length && !d.tips.length) return a;
  const keep = (l: any) => (Array.isArray(l) ? l.filter((e: any) => !d.ids.includes(String(e?.id))) : l);
  return {
    ...a, items: keep(a.items), secrets: keep(a.secrets), enemies: keep(a.enemies), shops: keep(a.shops), fights: keep(a.fights),
    ...(Array.isArray(a.tips) ? { tips: a.tips.filter((t: any) => !d.tips.some((x) => x && String(t).toLowerCase().startsWith(x))) } : {}),
    ...(Array.isArray(a.sections) ? { sections: a.sections.map((x: any) => ({ ...x, entries: keep(x.entries) })) } : {}),
  };
}
/**
 * Walkthrough steps an answer found wrong (owner, Nov 21 2026: "If the guide gives bad information it shouldn't be
 * included in the app. It should be automatically flagged for correction"): a step with an open correction (filed by
 * an answer, corrections.ts) keeps its title, the task, but loses its details (text, warning, tip) everywhere in the
 * app and in answers' reference, until the nightly corrections check rewrites it from sources (applied) or finds the
 * guide was right (dismissed). Read from correctionGroups for the guide, cached for two minutes.
 */
const flaggedCache = new Map<string, { at: number; bySlug: Map<string, Set<string>> }>();
export async function flaggedSteps(key: string, slug: string): Promise<Set<string>> {
  try {
    const hit = flaggedCache.get(key);
    if (hit && Date.now() - hit.at < 120_000) return hit.bySlug.get(slug) || new Set();
    const snap = await getFirestore().collection('correctionGroups').where('gameKey', '==', key).get();
    const bySlug = new Map<string, Set<string>>();
    for (const d of snap.docs) {
      const g: any = d.data();
      if (g.entryKind !== 'step' || ['applied', 'dismissed'].includes(String(g.status))) continue;
      const s = bySlug.get(String(g.area)) || new Set<string>();
      s.add(String(g.entryId));
      bySlug.set(String(g.area), s);
    }
    flaggedCache.set(key, { at: Date.now(), bySlug });
    if (flaggedCache.size > 500) flaggedCache.clear();
    return bySlug.get(slug) || new Set();
  } catch {
    return new Set();
  }
}
/** Forget a guide's flagged steps (a step was just flagged: the next read has it). */
export const forgetFlaggedSteps = (key: string) => { flaggedCache.delete(key); };
/** The walkthrough with its flagged steps' details taken out (their titles stay). */
export function withoutFlaggedSteps<T extends { id?: string }>(steps: T[] | undefined, flagged: Set<string>): T[] | undefined {
  if (!steps || !flagged.size) return steps;
  return steps.map((s) => (s && flagged.has(String(s.id)) ? ({ ...s, text: '', warn: undefined, tip: undefined, flagged: true } as T) : s));
}

/** The one line for the model: the walkthrough text may still name them. */
export const recheckLine = (names: string[]) =>
  `Being re-checked (sources disagree with the guide): ${names.join('; ')}. Do not repeat what these notes or pages say about them; if asked, answer only from what you are sure of, or search.`;

export type GuidePageForPlace = {
  /** Disputed facts on this page, by name (left out of the entries below). */
  rechecking?: string[];
  /** The guide and the area page (player corrections are filed under these). */
  key: string;
  slug: string;
  name: string;
  verified: boolean;
  overview: string;
  items: any[]; secrets: any[]; enemies: any[]; shops: any[]; tips: string[];
  sections: { title: string; check: boolean; entries: { id: string; text: string }[] }[];
  /** Key fights (bosses and set-piece battles). */
  fights: { id: string; name: string; enemies?: string; threats?: string; weaknesses?: string; tactics?: string; rewards?: string }[];
  /** The summary box and the way here. */
  info?: { region?: string; levels?: string; quests?: string[]; services?: string[]; enemyTypes?: string[]; directions?: string; connected?: string[]; coords?: string };
  /** A flagship page: written from sources and passed the Pro review, with a walkthrough in play order. */
  flagship?: boolean;
  walkthrough?: { id?: string; title?: string; text?: string }[];
};

/**
 * The published guide page for a place in a game, matched by name: exact first, then with extra detail on either side
 * ("South Figaro" vs "South Figaro, Relic Shop"), then loosely ("Returner Hideout" vs "Returners' Hideout").
 */
/** At most this many of an answer's markers are guide entries, so they never crowd out its own. */
export const GUIDE_MARKER_LIMIT = 2;
/**
 * The guide entries an answer with a screenshot may mark (roadmap item 7): the area page's items and secrets the player
 * hasn't ticked (`done`: the app's ticks for this area, { slug, ids }), missables first, at most 12.
 */
export function guideEntriesForMarkers(page: GuidePageForPlace, done?: { slug?: unknown; ids?: unknown } | null): { id: string; name: string; where: string; missable: boolean }[] {
  const ticked = new Set(done && done.slug === page.slug && Array.isArray(done.ids) ? done.ids.map(String) : []);
  const all = [...(page.items || []), ...(page.secrets || [])]
    .map((e: any) => ({ id: String(e?.id || ''), name: String(e?.name || e?.text || '').replace(/\s+/g, ' ').trim().slice(0, 80), where: String(e?.where || '').replace(/\s+/g, ' ').trim().slice(0, 120), missable: e?.missable === true }))
    .filter((e) => e.id && e.name && !ticked.has(e.id) && ![...ticked].some((t) => t.split('+').includes(e.id)));
  return [...all.filter((e) => e.missable), ...all.filter((e) => !e.missable)].slice(0, 12);
}
/** The prompt block listing them: the model marks one only when it can see the thing itself. */
export function guideMarkersPrompt(entries: { id: string; name: string; where: string; missable: boolean }[]): string {
  return `[AREA GUIDE ENTRIES: things our guide lists in this area that the player hasn't ticked yet]
${entries.map((e) => `- ${e.id} | ${e.name}${e.where ? ` | ${e.where}` : ''}${e.missable ? ' | MISSABLE' : ''}`).join('\n')}
If one of these is itself clearly visible in the screenshot (the object, character or container the guide names, not just
the kind of place it might be in), you may point at it with a normal marker and add "guide": "<its id from the list>".
At most ${GUIDE_MARKER_LIMIT} such markers, and only when you're sure it's that exact thing. Don't mention this list in your answer.`;
}

export async function guidePageFor(game: string | undefined, place: string | undefined, appId?: number, hint?: string | null): Promise<GuidePageForPlace | null> {
  if ((!game && !hint) || !place) return null;
  try {
    const key = await guideKeyFor(game, appId, undefined, hint);
    if (!key) return null;
    const g = await gameAreas(key);
    if (!g) return null;
    const p = norm(place);
    const area =
      g.areas.find((a: any) => norm(a.name) === p) ||
      g.areas.find((a: any) => p.startsWith(`${norm(a.name)},`) || norm(a.name).startsWith(`${p},`)) ||
      g.areas.find((a: any) => loose(a.name) === loose(place) || loose(place.split(',')[0]) === loose(a.name));
    if (!area) return null;
    const [minScore, standing] = await Promise.all([groundingMinScore(), guideStanding(key)]);
    return await cached(`page:${key}:${area.slug}:${minScore}`, async () => {
      const doc = await getFirestore().collection('guides').doc(key).collection('areas').doc(area.slug).get();
      const raw: any = doc.exists ? doc.data() : null;
      const [off, flagged] = await Promise.all([disputedOn(key, area.slug), flaggedSteps(key, area.slug)]);
      const a: any = raw ? withoutDisputed(raw, off) : null;
      if (a && flagged.size && Array.isArray(a.walkthrough)) a.walkthrough = withoutFlaggedSteps(a.walkthrough, flagged);
      // Only a page that passed review (see pagePassed): anything else never reaches an answer.
      if (!a || !pagePassed(a, standing, minScore)) return null;
      return {
        key,
        slug: area.slug,
        name: String(a.name || area.name),
        // "Checked against sources": its entries are grounding with the "From the guide" badge.
        verified: a.verified === true,
        overview: String(a.overview || ''),
        items: reviewedItems(key, area.slug, a.items || []), secrets: a.secrets || [], enemies: a.enemies || [], shops: a.shops || [],
        tips: Array.isArray(a.tips) ? a.tips : [],
        sections: Array.isArray(a.sections) ? a.sections : [],
        fights: Array.isArray(a.fights) ? a.fights.filter((x: any) => x && x.name) : [],
        ...(off.names.length ? { rechecking: off.names } : {}),
        ...(a.info && typeof a.info === 'object' ? { info: a.info } : {}),
        ...(a.flagship ? { flagship: true } : {}),
        ...(Array.isArray(a.walkthrough) && a.walkthrough.length ? { walkthrough: a.walkthrough.slice(0, 30) } : {}),
      };
    });
  } catch {
    return null;
  }
}

const blankish = (v: unknown) =>
  !String(v ?? '').trim() ||
  /^(none|nothing|no|n\/?a|-+|—|unknown|not applicable|nothing to steal|cannot be stolen|can't be stolen|not stealable|no weakness(es)?|none known)$/.test(String(v).trim().toLowerCase().replace(/[.!]+$/, ''));

/**
 * How answers use the guide (owner, Oct 31 2026): the best possible answer, never a smaller one. The model answers from
 * everything it knows (searching when unsure, as before); the guide is optional reference for exact locations,
 * coordinates and checked details, never a limit (FF6's "hidden items in the mansion" got "several more chests" where
 * the model knew the Hyper Wrist and Hermes Sandals).
 */
export const GUIDE_REFERENCE =
  'Answer from everything you know about this game first, as fully as you would without these notes, and search when ' +
  "you're unsure, as usual. These notes are optional reference: use them for exact locations, coordinates and checked " +
  "details. They are not a complete list of what's here: never limit the answer to what they list and never let their " +
  'gaps shape it (no "several more chests" or "other items" when you know what they are: name them). If a note and what ' +
  "you know disagree, say what you're confident about; if you aren't sure which is right, search before answering. Be " +
  "exact only where you're sure: name only things you're sure are in this game (by their name in this version), and for " +
  "directions the notes don't give (which room, which side, which wall), search, or if you can't, say the area without " +
  'guessing the exact path.';

/** The page as short notes for the AI, kept to a sensible size. */
export function guideNotesForPrompt(pg: GuidePageForPlace): string {
  const lines: string[] = pg.rechecking?.length ? [recheckLine(pg.rechecking)] : [];
  if (pg.overview) lines.push(pg.overview);
  for (const x of pg.sections) for (const e of x.entries.slice(0, 8)) lines.push(`${x.title}: ${e.text}`);
  for (const e of pg.items.slice(0, 15)) lines.push(`Item: ${e.name}${!blankish(e.where) ? ` (${e.where})` : ''}${!blankish(e.how) ? `; how: ${e.how}` : ''}${e.missable ? ` [missable${!blankish(e.lockout) ? `: ${e.lockout}` : ''}]` : ''}`);
  for (const e of pg.secrets.slice(0, 8)) lines.push(`Secret: ${e.text}`);
  for (const e of pg.enemies.slice(0, 10))
    lines.push(`Enemy: ${e.name}${!blankish(e.weakness) ? `, weak to ${e.weakness}` : ''}${!blankish(e.steal) ? `, steal/drop ${e.steal}` : ''}${!blankish(e.notes) ? ` (${e.notes})` : ''}`);
  for (const e of pg.shops.slice(0, 6)) lines.push(`Shop/NPC: ${e.name}${!blankish(e.sells) ? `: ${e.sells}` : ''}`);
  for (const t of pg.tips.slice(0, 5)) lines.push(`Tip: ${t}`);
  for (const f of (pg.fights || []).slice(0, 4)) lines.push(`Key fight: ${f.name}${f.enemies ? ` (${f.enemies})` : ''}`);
  if (pg.info?.region) lines.push(`Region: ${pg.info.region}${pg.info.levels ? ` (levels ${pg.info.levels})` : ''}`);
  if (pg.info?.directions) lines.push(`Getting there: ${pg.info.directions}${pg.info.coords ? ` (map ${pg.info.coords})` : ''}`);
  if (pg.info?.connected?.length) lines.push(`Connects to: ${pg.info.connected.join(', ')}`);
  if (pg.info?.quests?.length) lines.push(`Quests here: ${pg.info.quests.join('; ')}`);
  const body = lines.map((l) => `- ${l}`).join('\n').slice(0, 2400);
  return pg.verified
    ? `[GUIDE NOTES FOR ${pg.name} (from the Quest Compendium guide, checked against sources)]\n${GUIDE_REFERENCE}\n${body}`
    : `[GUIDE NOTES FOR ${pg.name} (from the Quest Compendium guide, written from general knowledge and not independently checked)]\n` +
        `${GUIDE_REFERENCE} Verify exact numbers in these notes (weaknesses, stats, prices) before stating them, and trust ` +
        'what is actually on screen over them.\n' + body;
}

/**
 * A guide entry an answer used: what the "From the guide" badge links to (the area page, and the entry on it). kind:
 * what the entry is (src/utils/entryKind.ts), for the chip's icon; 'step' a walkthrough step, 'area' the page itself.
 */
export type GuideRef = { key: string; slug: string; area: string; entry?: string; name: string; kind?: EntryKind | 'step' | 'area' };

/**
 * Grounding in a checked or flagship page: its verified entries, each with a short tag, as reference for exact details
 * (GUIDE_REFERENCE: never a limit on the answer), and the model told to list the tags it used (<qc-guide>). The same size as the plain notes
 * (2,400 characters), so a question costs the same. Returns the prompt text and what each tag stands for.
 */
export function guideGroundingForPrompt(pg: GuidePageForPlace): { text: string; refs: Record<string, GuideRef> } {
  const refs: Record<string, GuideRef> = {};
  const lines: string[] = pg.rechecking?.length ? [recheckLine(pg.rechecking)] : [];
  let n = 0;
  const tag = (name: string, entry?: string, kind?: GuideRef['kind'] | null) => {
    const t = `g${++n}`;
    refs[t] = { key: pg.key, slug: pg.slug, area: pg.name, ...(entry ? { entry } : {}), name: String(name || pg.name).slice(0, 80), ...(kind ? { kind } : {}) };
    return `[${t}]`;
  };
  for (const e of pg.items.slice(0, 15))
    lines.push(`${tag(e.name, e.id, entryKind({ section: 'items', name: e.name, where: e.where }))} Item: ${e.name}${!blankish(e.where) ? `; where: ${e.where}` : ''}${!blankish(e.how) ? `; how: ${e.how}` : ''}${e.missable ? ` [missable${!blankish(e.lockout) ? `: ${e.lockout}` : ''}]` : ''}`);
  for (const f of (pg.fights || []).slice(0, 4)) lines.push(`${tag(f.name, f.id, 'boss')} Key fight: ${fightLine(f)}`);
  for (const x of pg.sections) for (const e of x.entries.slice(0, 6)) lines.push(`${tag(e.text.split(/[.:;]/)[0], e.id, entryKind({ section: 'sections', text: e.text }))} ${x.title}: ${e.text}`);
  for (const e of pg.secrets.slice(0, 8)) lines.push(`${tag(String(e.text || e.name || '').split(/[.:;]/)[0], e.id, entryKind({ section: 'secrets', name: e.name, text: e.text }))} Secret: ${e.text || e.name}`);
  for (const s of (pg.walkthrough || []).slice(0, 8)) lines.push(`${tag(s.title || pg.name, s.id, 'step')} Walkthrough: ${[s.title, s.text].filter(Boolean).join(': ').slice(0, 300)}`);
  if (pg.info?.directions) lines.push(`${tag(pg.name, undefined, 'area')} Getting there: ${pg.info.directions}${pg.info.coords ? ` (map ${pg.info.coords})` : ''}`);
  if (pg.info?.connected?.length) lines.push(`Connects to: ${pg.info.connected.join(', ')}`);
  for (const e of pg.enemies.slice(0, 8))
    lines.push(`Enemy: ${e.name}${!blankish(e.weakness) ? `, weak to ${e.weakness}` : ''}${!blankish(e.steal) ? `, steal/drop ${e.steal}` : ''}`);
  // Within the same budget as the plain notes: whole lines only, and only the tags that made it in.
  let body = '';
  for (const l of lines) {
    if (body.length + l.length + 3 > 2400) break;
    body += `- ${l}\n`;
  }
  for (const t of Object.keys(refs)) if (!body.includes(`[${t}]`)) delete refs[t];
  const text =
    `[VERIFIED GUIDE ENTRIES FOR ${pg.name} (the Quest Compendium guide, ${pg.flagship ? 'a flagship page written from sources and reviewed' : 'checked against sources'})]\n` +
    `${GUIDE_REFERENCE} Each line starts with its tag.\n` +
    body +
    'If your answer uses any of these entries, end it with one line listing the tags you used, like <qc-guide>["g1","g3"]</qc-guide>. ' +
    'Never mention the tags or this block in the answer text.';
  return { text, refs };
}

/** The <qc-guide> line: the tagged entries the answer used (removed from the text either way). */
export function extractGuideRefs(text: string, refs: Record<string, GuideRef>): { text: string; used: GuideRef[] } {
  let tags: string[] = [];
  const cleaned = text.replace(/(?:```[a-z]*\s*)?<qc-guide>([\s\S]*?)<\/qc-guide>(?:\s*```)?/gi, (_m, inner) => {
    try {
      const v = JSON.parse(String(inner).trim());
      if (Array.isArray(v)) tags.push(...v.map(String));
    } catch {
      tags.push(...String(inner).match(/g\d+/g) || []);
    }
    return '';
  }).replace(/[ \t]*\[\s*g\d+(?:\s*[,;]\s*g\d+)*\s*\]/g, '').replace(/\n{3,}/g, '\n\n').trim();
  tags = [...new Set(tags)];
  const used = tags.map((t) => refs[t]).filter(Boolean).slice(0, 4);
  return { text: cleaned || text, used };
}

/** A key fight as one line: "Gate defence: enemies Za'Krug, goblin archers; threats …; weak to …; tactics …; rewards …". */
export const fightLine = (f: { name: string; enemies?: string; threats?: string; weaknesses?: string; tactics?: string; rewards?: string }) =>
  [f.name, f.enemies && `enemies ${f.enemies}`, f.threats && `threats ${f.threats}`, f.weaknesses && `weaknesses/resistances ${f.weaknesses}`, f.tactics && `tactics ${f.tactics}`, f.rewards && `rewards ${f.rewards}`].filter(Boolean).join('; ');

const FIGHT = /\b(fight|fights|battle|boss|ambush|defeat|kill|attack|attacks|defend|defenders?|defen[cs]e|enemies|enemy|hostiles?|combat|encounter|raid|assault|siege|horde|wave)\b/i;

/**
 * This area's fights, in full, for a battle plan: every enemy entry (weakness, what to steal, notes), and the sections,
 * tips and secrets about fighting here. The model is told to use their specifics when the screenshot shows a fight.
 * '' when the page has nothing about fights.
 */
export function guideFightNotes(pg: GuidePageForPlace): string {
  const lines: string[] = [];
  for (const f of pg.fights || []) lines.push(`Key fight: ${fightLine(f)}`);
  for (const e of pg.enemies)
    lines.push(`Enemy: ${e.name}${!blankish(e.weakness) ? `; weak to ${e.weakness}` : ''}${!blankish(e.steal) ? `; steal/drop ${e.steal}` : ''}${!blankish(e.notes) ? `; ${e.notes}` : ''}`);
  // A line is about fighting if it says so, or names one of this area's enemies ("Harpy" also finds "Harpies").
  const stems = pg.enemies.map((e) => String(e.name || '').toLowerCase().replace(/(ies|y|es|s)$/, '')).filter((s) => s.length >= 4);
  const aboutFights = (t: string) => FIGHT.test(t) || stems.some((s) => t.toLowerCase().includes(s));
  for (const x of pg.sections) {
    const fightSection = aboutFights(x.title);
    for (const e of x.entries) if (fightSection || aboutFights(e.text)) lines.push(`${x.title}: ${e.text}`);
  }
  for (const t of pg.tips) if (aboutFights(t)) lines.push(`Tip: ${t}`);
  for (const s of pg.secrets) if (aboutFights(String(s.text || ''))) lines.push(`Secret: ${s.text}`);
  if (pg.overview && FIGHT.test(pg.overview)) lines.unshift(`Overview: ${pg.overview}`);
  if (!lines.length) return '';
  return `[GUIDE: FIGHTS AND ENEMIES IN ${pg.name}] If the screenshot shows a fight here, use these specifics (abilities, ` +
    `weaknesses, positions, rewards) in the battle plan and the markers:\n${lines.map((l) => `- ${l}`).join('\n').slice(0, 2400)}`;
}

/** "From the guide" lines for the Known here panel. */
export function guideLinesForPanel(pg: GuidePageForPlace): { kind: string; subject: string; fact: string }[] {
  const out: { kind: string; subject: string; fact: string }[] = [];
  for (const x of pg.sections.filter((s) => s.check)) for (const e of x.entries.slice(0, 6)) out.push({ kind: 'missable', subject: x.title, fact: e.text });
  for (const e of pg.items.slice(0, 12)) out.push({ kind: e.missable ? 'missable' : 'item', subject: String(e.name || ''), fact: blankish(e.where) ? '' : String(e.where) });
  for (const e of pg.secrets.slice(0, 6)) out.push({ kind: 'secret', subject: String(e.text || '').split(/[.:]/)[0].slice(0, 50), fact: String(e.text || '') });
  return out.filter((l) => l.subject);
}
