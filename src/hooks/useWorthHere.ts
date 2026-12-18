import { useCallback, useEffect, useRef, useState } from 'react';
import { getApiBaseUrl } from '../utils/api';
import { readDone, GUIDE_DONE_EVENT } from '../utils/guideProgress';
import { samePlace } from '../utils/placeName';
import { ACH_HELP_EVENT } from '../utils/achievementHelp';

/**
 * "Worth getting here" for the player's area, any game, guide or not (owner, Nov 15 2026; server: worthOnDemand.ts).
 * The area's list comes from GET /api/worth (the fact database). An area with no list yet is filled when Help me here or
 * an answer hands the app a ticket (redeem): the server runs the area's pass while the app waits, and the quest log
 * says "Finding what's worth getting here…" meanwhile. A ticket waits until the quest log is on its area (Help me here
 * hands it over as it moves the player there). An area another player is filling is checked again every few seconds.
 */
export type WorthTicket = { key: string; slug: string; name: string; status: string; ticket?: string };
export type WorthHere = {
  status: 'idle' | 'filling' | 'ready' | 'none';
  key?: string; slug?: string; name?: string;
  worth?: any; achievements?: any;
  /** Ticked items of this area (the same store as the guide pages' ticks). */
  done: Set<string>;
};

const POLL_MS = 4000;
const POLL_TRIES = 30;
const IDLE: WorthHere = { status: 'idle', done: new Set() };

export function useWorthHere(game: string | undefined, place: string | undefined, o: { appId?: number; guideKey?: string | null; locale: string; scope?: string; english: boolean; token: () => Promise<string | null> }) {
  const [here, setHere] = useState<WorthHere>(IDLE);
  const latest = useRef(0);
  const want = useRef('');
  const placeRef = useRef(place);
  placeRef.current = place;
  const tokenRef = useRef(o.token);
  tokenRef.current = o.token;
  const pending = useRef<WorthTicket | null>(null);
  const owner = JSON.stringify([game, o.scope, o.locale, o.appId]);
  const at = JSON.stringify([owner, place, o.guideKey]);
  useEffect(() => { pending.current = null; }, [owner]);

  const apply = useCallback((d: any, forAt: string) => {
    if (want.current !== forAt || !d) return;
    if (!o.english && d.log !== 1) return;
    const ready = !!d.worth || !!d.achievements?.length;
    setHere({
      status: ready ? 'ready' : d.status === 'running' ? 'filling' : 'none',
      key: d.key, slug: d.slug, name: d.name, worth: d.worth, achievements: d.achievements,
      done: d.key && d.slug ? readDone(d.key, d.slug) : new Set(),
    });
  }, [o.english]);

  const fill = useCallback(async (w: WorthTicket, forAt: string, read: (forAt: string, tries?: number) => Promise<void>) => {
    if (want.current !== forAt) return;
    const request = ++latest.current;
    setHere((h) => h.worth ? h : ({ ...h, status: 'filling', key: w.key, slug: w.slug, name: w.name }));
    const token = await tokenRef.current().catch(() => null);
    if (want.current !== forAt) return;
    const d = await fetch(`${getApiBaseUrl()}/api/worth/fill`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ ticket: w.ticket, log: 1, place: placeRef.current }),
    }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (latest.current !== request || want.current !== forAt) return;
    if (d) apply(d, forAt);
    else if (want.current === forAt) setHere((h) => h.worth ? h : ({ ...h, status: 'none' }));
    if (d?.status === 'running') setTimeout(() => latest.current === request && void read(forAt, 1), POLL_MS);
  }, [apply]);

  const read = useCallback(async (forAt: string, tries = 0): Promise<void> => {
    if (want.current !== forAt || !game || !place) return;
    const request = ++latest.current;
    const q = new URLSearchParams({ game, place, log: '1', lang: o.locale, ...(o.appId ? { appId: String(o.appId) } : {}), ...(o.guideKey ? { guideKey: o.guideKey } : {}) });
    const d = await fetch(`${getApiBaseUrl()}/api/worth?${q}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (want.current !== forAt || request !== latest.current) return;
    // Never filled, and a ticket for this area is waiting: fill it now.
    const w = pending.current;
    if (o.english && d?.status === 'missing' && w?.ticket && d.key === w.key && d.slug === w.slug && samePlace(place, w.name)) {
      apply(d, forAt);
      pending.current = null;
      return fill(w, forAt, read);
    }
    apply(d, forAt);
    // Someone else is filling it: check again in a moment.
    if (d?.status === 'running' && tries < POLL_TRIES) setTimeout(() => latest.current === request && void read(forAt, tries + 1), POLL_MS);
  }, [game, place, o.appId, o.guideKey, o.locale, o.english, apply, fill]);

  useEffect(() => {
    want.current = at;
    setHere(IDLE);
    if (game && place) void read(at);
    return () => { latest.current++; want.current = ''; };
  }, [at, game, place, read]);

  // Ticks made elsewhere (the guide page, another window) show here too.
  useEffect(() => {
    const on = () => setHere((h) => (h.key && h.slug ? { ...h, done: readDone(h.key, h.slug) } : h));
    window.addEventListener(GUIDE_DONE_EVENT, on);
    return () => window.removeEventListener(GUIDE_DONE_EVENT, on);
  }, []);

  // New achievement help for this game (utils/achievementHelp.ts): the area's achievements again.
  useEffect(() => {
    const on = () => { if (want.current) void read(want.current); };
    window.addEventListener(ACH_HELP_EVENT, on);
    return () => window.removeEventListener(ACH_HELP_EVENT, on);
  }, [read]);

  /** Help me here or an answer named the player's area: fill it with its ticket, or read it again if it's in now. */
  const redeem = useCallback((w: WorthTicket | null | undefined) => {
    if (!w || !o.english || want.current !== at) return;
    const onIt = samePlace(placeRef.current, w.name);
    if (w.status === 'missing' && w.ticket) {
      pending.current = w;
      if (onIt) void read(at); // the quest log moves there in a moment
    } else if (onIt && (w.status === 'ready' || w.status === 'running')) void read(want.current);
  }, [at, o.english, read]);

  return { here: want.current === at ? here : IDLE, redeem };
}
