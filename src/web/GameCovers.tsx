/**
 * The start page's games, with box art for every one (owner, Dec 4 2026, a phone screenshot: "This page of the web
 * app looks terrible. Poorly organized and many of the games don't even have art. Let's rethink this page.").
 *
 * - Art: a Steam game's portrait library art, else its header; another game's IGDB cover at a sharp size. A game with
 *   no art saved (the desktop's spaces often have none) is looked up once by name in the all-games search, and what's
 *   found is kept on this device. With nothing found, a tile with the game's initials in its own color.
 * - Continue: the game played last, big, with where you are and the last question.
 * - Your games: the rest as a grid of covers.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { MapPin, ChevronRight } from 'lucide-react';
import { searchGames, type Game, type Who } from './webApi';

const STEAM = (id: number) => `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}`;
const IGDB = /^(https:\/\/images\.igdb\.com\/igdb\/image\/upload\/)t_[a-z0-9_]+(\/[^/]+)$/i;
const isSteamId = (id?: number) => !!id && id > 0 && id < 900_000_000;
const ART_KEY = 'qcw_art';
const key = (name: string) => name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();
// The same game by name: "VI" and "6" alike, punctuation and marks ignored. Only this counts: a near name is often
// another game in the series (a search for an unreleased sequel finds the last one).
const ROMAN: Record<string, string> = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10' };
const sameGame = (a: string, b: string) => key(a).split(' ').map((w) => ROMAN[w] || w).join(' ') === key(b).split(' ').map((w) => ROMAN[w] || w).join(' ');

type Found = { appId?: number; art?: string; at: number };
const readArt = (): Record<string, Found> => {
  try { return JSON.parse(localStorage.getItem(ART_KEY) || '{}') || {}; } catch { return {}; }
};
const writeArt = (k: string, f: Found) => {
  try {
    const all = readArt();
    all[k] = f;
    // The newest 200 are kept.
    const keep = Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, 200);
    localStorage.setItem(ART_KEY, JSON.stringify(Object.fromEntries(keep)));
  } catch { /* this visit only */ }
};

/** The pictures to try for a game's cover, best first (portrait). */
export function coverCandidates(g: Pick<Game, 'appId' | 'art'>): string[] {
  const out: string[] = [];
  if (isSteamId(g.appId)) out.push(`${STEAM(g.appId)}/library_600x900.jpg`);
  const m = String(g.art || '').match(IGDB);
  if (m) out.push(`${m[1]}t_cover_big_2x${m[2]}`);
  else if (g.art) out.push(g.art);
  if (isSteamId(g.appId)) out.push(`${STEAM(g.appId)}/header.jpg`);
  return [...new Set(out)];
}

/**
 * Covers that didn't load (a newer Steam game keeps its pictures at addresses only Steam's own data gives): those games
 * are looked up like games without art.
 */
const broken = new Set<string>();
const brokenSubs = new Set<() => void>();
function markBroken(name: string): void {
  const k = key(name);
  if (broken.has(k)) return;
  broken.add(k);
  brokenSubs.forEach((f) => f());
}

/** A game with its art filled in when it had none or its art didn't load (looked up once by name, kept on this device). */
export function useWithArt<T extends Game>(who: Who, games: T[]): T[] {
  const [found, setFound] = useState<Record<string, Found>>(readArt);
  const [brokenN, setBrokenN] = useState(0);
  useEffect(() => {
    const f = () => setBrokenN((n) => n + 1);
    brokenSubs.add(f);
    return () => void brokenSubs.delete(f);
  }, []);
  const missing = useMemo(
    () => games.filter((g) => ((!g.art && !isSteamId(g.appId)) || broken.has(key(g.name))) && !found[key(g.name)]),
    [games, found, brokenN], // eslint-disable-line react-hooks/exhaustive-deps
  );
  useEffect(() => {
    if (!missing.length) return;
    let alive = true;
    (async () => {
      // One at a time, at most 8 a visit.
      for (const { name, appId } of missing.slice(0, 8)) {
        const hits = await searchGames(who, name).catch(() => [] as Game[]);
        const k = key(name);
        // The same name, or the same Steam game under its store name.
        const hit = hits.find((h) => sameGame(h.name, name)) || (isSteamId(appId) ? hits.find((h) => h.appId === appId && !!h.art) : undefined);
        const f: Found = { ...(hit?.appId ? { appId: hit.appId } : {}), ...(hit?.art ? { art: hit.art } : {}), at: Date.now() };
        writeArt(k, f);
        if (!alive) return;
        setFound((all) => ({ ...all, [k]: f }));
      }
    })();
    return () => { alive = false; };
  }, [missing.map((g) => g.name).join('\u0001')]); // eslint-disable-line react-hooks/exhaustive-deps
  return useMemo(() => games.map((g) => {
    const f = found[key(g.name)];
    // A cover that didn't load takes the one found (its own addresses are tried first, then this).
    if (broken.has(key(g.name))) return f?.art ? { ...g, art: f.art } : g;
    if (g.art || isSteamId(g.appId)) return g;
    return f && (f.art || f.appId) ? { ...g, ...(f.art ? { art: f.art } : {}), ...(f.appId && !g.appId ? { appId: f.appId } : {}) } : g;
  }), [games, found, brokenN]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** A color of its own for a game without art (from its name). */
function hue(name: string): number {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}
const initials = (name: string) => name.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

/** A cover: the first picture that loads, else the initials tile. */
export function CoverArt({ game, className, style }: { game: Pick<Game, 'name' | 'appId' | 'art'>; className?: string; style?: React.CSSProperties }) {
  const list = useMemo(() => coverCandidates(game), [game.appId, game.art]); // eslint-disable-line react-hooks/exhaustive-deps
  const [i, setI] = useState(0);
  useEffect(() => setI(0), [list.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  const src = list[i];
  useEffect(() => {
    if (!src) markBroken(game.name);
  }, [src, game.name]);
  if (src) return <img className={`w-art ${className || ''}`} style={style} src={src} alt="" loading="lazy" onError={() => setI((n) => n + 1)} />;
  const h = hue(game.name);
  return (
    <div className={`w-art w-art-none ${className || ''}`} aria-hidden="true"
      style={{ ...style, background: `linear-gradient(150deg, hsl(${h} 45% 34%), hsl(${(h + 40) % 360} 50% 16%))` }}>
      <span>{initials(game.name) || '?'}</span>
    </div>
  );
}

export type ShownGame = Game & { placeName?: string; lastQ?: string };

/** The game played last: big, with where you are and what you asked last. */
export function ContinueCard({ game, onPick }: { game: ShownGame; onPick: () => void }) {
  const bg = coverCandidates(game)[0];
  return (
    <button className="w-continue" onClick={onPick} aria-label={`Continue ${game.name}`}>
      {bg && <div className="w-continue-bg" style={{ backgroundImage: `url("${bg}")` }} aria-hidden="true" />}
      <CoverArt game={game} className="w-continue-cover" />
      <div className="w-continue-text">
        <div className="w-label" style={{ color: 'var(--w-acc)' }}>Continue</div>
        <div className="w-continue-name">{game.name}</div>
        {game.placeName && <div className="w-continue-meta"><MapPin size={13} style={{ flex: 'none' }} /> <span>{game.placeName}</span></div>}
        {game.lastQ && <div className="w-continue-q">“{game.lastQ}”</div>}
      </div>
      <ChevronRight size={22} className="w-continue-go" aria-hidden="true" />
    </button>
  );
}

/** Your other games as covers, with where you are in each. */
export function GameGrid({ games, onPick }: { games: ShownGame[]; onPick: (g: ShownGame) => void }) {
  return (
    <div className="w-grid">
      {games.map((g) => (
        <button key={`${g.appId}-${g.name}`} className="w-tile" onClick={() => onPick(g)}>
          <CoverArt game={g} className="w-tile-cover" />
          <span className="w-tile-name">{g.name}</span>
          {g.placeName && <span className="w-tile-place">{g.placeName}</span>}
        </button>
      ))}
    </div>
  );
}
