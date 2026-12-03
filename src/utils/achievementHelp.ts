import { useCallback, useEffect, useRef, useState } from 'react';
import { getApiBaseUrl } from './api';
import { nameKey } from './placeName';

/**
 * Achievement help for any Steam game (owner, Dec 2 2026: "PS5 game help inspired"; server: achievementHelp.ts). A game
 * with an achievement guide uses the guide (achievementGuide.ts); any other game's tips are looked up once, the first
 * time a player opens its achievements, and kept for everyone. This reads the game's tips (and Steam's public list, for
 * players without a linked Steam profile), and when some aren't looked up yet asks the server to, 25 at a time, two at
 * once, while the panel shows "Looking up how to get them…". Each finished part fires ACH_HELP_EVENT, so "Achievements
 * here" in the quest log reads its area again.
 */
export const ACH_HELP_EVENT = 'qc-ach-help';
export type HelpTip = { name: string; how: string; missable: boolean; place?: string; slug?: string; labels?: string[] };
export type PublicAch = { name: string; desc: string; rarity: number | null; icon: string; hidden: boolean };
export type AchHelp = {
  status: 'idle' | 'guide' | 'none' | 'ready' | 'running' | 'missing' | 'failed' | 'limited';
  tips: Record<string, HelpTip>;
  list: PublicAch[];
  /** Looking up now (this app asked). */
  filling: boolean;
};
const IDLE: AchHelp = { status: 'idle', tips: {}, list: [], filling: false };
const POLL_MS = 5000;
const POLL_TRIES = 36;

export const helpKey = (name: string) => nameKey(name);

/**
 * The help for one game. `active`: the player is looking at its achievements (the panel is open, or the quest log is
 * on an area), so missing parts are looked up now. `want`: an achievement past the first 150 the player opened.
 */
export function useAchievementHelp(game: string | undefined, appId: number | undefined, o: { english: boolean; active: boolean; want?: string | null; token: () => Promise<string | null> }) {
  const [help, setHelp] = useState<AchHelp>(IDLE);
  const at = `${appId || 0}`;
  const want = useRef('');
  const busy = useRef(false);
  const tokenRef = useRef(o.token);
  tokenRef.current = o.token;
  const gameRef = useRef(game);
  gameRef.current = game;
  const asked = useRef(new Set<number>());

  const apply = useCallback((d: any, forAt: string) => {
    if (want.current !== forAt || !d) return;
    setHelp((h) => ({
      status: d.limited ? 'limited' : d.status || 'missing',
      tips: { ...h.tips, ...(d.tips || {}) },
      list: Array.isArray(d.list) && d.list.length ? d.list : h.list,
      filling: h.filling,
    }));
  }, []);

  const read = useCallback(async (forAt: string, name?: string | null) => {
    if (!appId) return null;
    const q = new URLSearchParams({ appId: String(appId), game: gameRef.current || '', list: '1', ...(name ? { name } : {}) });
    const d = await fetch(`${getApiBaseUrl()}/api/achievement-help?${q}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    apply(d, forAt);
    return d;
  }, [appId, apply]);

  /** Look up the parts still missing, two at a time (each waits for its lookup, about half a minute). */
  const fill = useCallback(async (forAt: string, batches: number[]) => {
    const todo = batches.filter((b) => !asked.current.has(b));
    if (!todo.length || busy.current || !appId) return;
    const token = await tokenRef.current().catch(() => null);
    if (!token || want.current !== forAt) return;
    busy.current = true;
    setHelp((h) => ({ ...h, filling: true }));
    try {
      const queue = [...todo];
      const worker = async () => {
        for (let b = queue.shift(); b !== undefined && want.current === forAt; b = queue.shift()) {
          asked.current.add(b);
          const d = await fetch(`${getApiBaseUrl()}/api/achievement-help/fill`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ appId, game: gameRef.current || '', batch: b }),
          }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
          apply(d, forAt);
          window.dispatchEvent(new CustomEvent(ACH_HELP_EVENT, { detail: { appId } }));
          if (d?.limited) { queue.length = 0; break; }
        }
      };
      await Promise.all([worker(), worker()]);
    } finally {
      busy.current = false;
      if (want.current === forAt) setHelp((h) => ({ ...h, filling: false }));
    }
  }, [appId, apply]);

  // A new game: read it.
  useEffect(() => {
    want.current = at;
    asked.current = new Set();
    setHelp(IDLE);
    if (!appId || !o.english) return;
    void read(at);
  }, [at, o.english]); // eslint-disable-line react-hooks/exhaustive-deps

  // Being looked at (or an achievement opened): what's missing is looked up; someone else's lookup is waited for.
  useEffect(() => {
    if (!appId || !o.english || !o.active) return;
    let tries = 0;
    let stop = false;
    const go = async () => {
      if (stop) return;
      const d = await read(at, o.want);
      if (stop || !d) return;
      if (Array.isArray(d.batches) && d.batches.length && d.status !== 'guide') await fill(at, d.batches);
      else if (d.status === 'running' && tries++ < POLL_TRIES) setTimeout(() => void go(), POLL_MS);
    };
    void go();
    return () => { stop = true; };
  }, [at, o.english, o.active, o.want]); // eslint-disable-line react-hooks/exhaustive-deps

  return help;
}

/** One achievement's video ("Watch how"): saved for everyone, found once. */
export type AchVideo = { videoId: string; title: string; channel: string; start: number; seconds: number; thumb: string };
export async function fetchAchievementVideo(appId: number, game: string, name: string, token: string | null): Promise<{ video: AchVideo | null; status: string }> {
  if (!token) return { video: null, status: 'signin' };
  const d = await fetch(`${getApiBaseUrl()}/api/achievement-help/video`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ appId, game, name }),
  }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return d ? { video: d.video || null, status: String(d.status || 'none') } : { video: null, status: 'busy' };
}
export const videoUrl = (v: AchVideo) => `https://www.youtube.com/watch?v=${encodeURIComponent(v.videoId)}${v.start > 0 ? `&t=${Math.floor(v.start)}s` : ''}`;

// ---- Following (pinned) achievements ---------------------------------------------------------------------------

/** Up to 3 achievements a player follows in a game (kept on this device), shown first in the quest log. */
export const PIN_MAX = 3;
export const PINS_EVENT = 'qc-ach-pins';
const pinStore = (appId: number) => `qc.achPins.${appId}`;
export function readPins(appId?: number | null): string[] {
  if (!appId) return [];
  try {
    const v = JSON.parse(localStorage.getItem(pinStore(appId)) || '[]');
    return Array.isArray(v) ? v.map(String).slice(0, PIN_MAX) : [];
  } catch {
    return [];
  }
}
export function writePins(appId: number, names: string[]) {
  try {
    localStorage.setItem(pinStore(appId), JSON.stringify(names.slice(0, PIN_MAX)));
  } catch { /* storage off: pins last this session only */ }
  window.dispatchEvent(new CustomEvent(PINS_EVENT, { detail: { appId } }));
}
/** Follow or stop following. False when 3 are followed already. */
export function togglePin(appId: number, name: string): boolean {
  const cur = readPins(appId);
  const has = cur.some((n) => helpKey(n) === helpKey(name));
  if (!has && cur.length >= PIN_MAX) return false;
  writePins(appId, has ? cur.filter((n) => helpKey(n) !== helpKey(name)) : [...cur, name]);
  return true;
}
export function usePins(appId?: number | null): string[] {
  const [pins, setPins] = useState<string[]>(() => readPins(appId));
  useEffect(() => {
    setPins(readPins(appId));
    const on = () => setPins(readPins(appId));
    window.addEventListener(PINS_EVENT, on);
    window.addEventListener('storage', on);
    return () => {
      window.removeEventListener(PINS_EVENT, on);
      window.removeEventListener('storage', on);
    };
  }, [appId]);
  return pins;
}
