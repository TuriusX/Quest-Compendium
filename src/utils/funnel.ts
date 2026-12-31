/**
 * From install to first question (owner, Dec 3 2026: the first Monday report showed 25 installer downloads and no
 * player asking from the desktop app; "Yes" to counting where people stop). Each install keeps a random id here and
 * sends each step once, anonymously (server.ts /api/funnel; funnel.ts on the server keeps them per hashed id):
 *
 *   open      the app opened for the first time (installs from before this existed say so: existing)
 *   signin    signed in to an account (guests can ask without one, so this step is optional)
 *   game      a running game was detected
 *   question  the first question (Ask, Talk or Live)
 *   returned  opened again on a later day
 *
 * Nothing about the player is sent: the random id, the step, which app and its version. When signed in, the request
 * carries the sign-in token only so the owner's and test accounts' installs can be left out of the counts.
 */
import { auth } from '../lib/firebase';
import { getApiBaseUrl } from './api';
import { isCompanion } from './companion';

export type FunnelStep = 'open' | 'signin' | 'game' | 'question' | 'returned';
type State = { id: string; first: string; existing: boolean; steps: Partial<Record<FunnelStep, number>> };

const KEY = 'qc_funnel';
const BUILD = typeof __APP_BUILD__ !== 'undefined' ? __APP_BUILD__ : { version: 'dev' };
const today = () => new Date().toLocaleDateString('en-CA');

/** Which app this is: the desktop app (Electron), the Steam Deck companion, or the browser. */
export function funnelApp(): 'desktop' | 'companion' | 'web' {
  if (typeof window === 'undefined' || !(window as any).electronAPI) return 'web';
  return isCompanion() ? 'companion' : 'desktop';
}

function randomId(): string {
  try { return crypto.randomUUID(); } catch { return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16)); }
}

/** The saved state; the first time, a new id, noting whether the app was already in use before this existed. */
export function loadFunnel(store: Pick<Storage, 'getItem' | 'setItem'>, day = today()): { state: State; fresh: boolean } {
  try {
    const s = JSON.parse(store.getItem(KEY) || 'null');
    if (s && typeof s.id === 'string' && typeof s.first === 'string') return { state: { steps: {}, existing: false, ...s }, fresh: false };
  } catch { /* a broken value starts over */ }
  const existing = !!(store.getItem('quest_compendium_settings') || store.getItem('quest_compendium_tabs') || store.getItem('quest_guest_tabs'));
  const state: State = { id: randomId(), first: day, existing, steps: {} };
  try { store.setItem(KEY, JSON.stringify(state)); } catch { /* private window: counted as new each time, rarely */ }
  return { state, fresh: true };
}

/** The steps to send now that the app opened: open the first time, returned on a later day (once each). */
export function stepsOnOpen(state: State, day = today()): FunnelStep[] {
  const out: FunnelStep[] = [];
  if (!state.steps.open) out.push('open');
  if (!state.steps.returned && state.first < day) out.push('returned');
  return out;
}

/** Signed in to an account. A guest isn't: each desktop guest was counted as a sign-in until Dec 31 2026. */
export const hasAccount = (user: { isGuest?: boolean; isAnonymous?: boolean } | null | undefined): boolean =>
  !!user && !user.isGuest && !user.isAnonymous;

let cached: State | null = null;
const sending = new Set<FunnelStep>();

/** Count a step for this install (once ever; later calls do nothing). Never throws, never waits on anything. */
export function funnelStep(step: FunnelStep): void {
  try {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
    if (!cached) cached = loadFunnel(localStorage).state;
    const state = cached;
    if (state.steps[step] || sending.has(step)) return;
    sending.add(step);
    void (async () => {
      try {
        const u = auth.currentUser;
        const token = u ? await u.getIdToken().catch(() => null) : null;
        const res = await fetch(`${getApiBaseUrl()}/api/funnel`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({ id: state.id, step, app: funnelApp(), v: BUILD.version, first: state.first, existing: state.existing }),
        });
        if (res.ok) {
          state.steps[step] = Date.now();
          localStorage.setItem(KEY, JSON.stringify(state));
        }
      } catch { /* offline: tried again next time */ }
      finally { sending.delete(step); }
    })();
  } catch { /* never in the way */ }
}

/** At startup: the open and returned steps. */
export function funnelOpened(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (!cached) cached = loadFunnel(localStorage).state;
    for (const s of stepsOnOpen(cached)) funnelStep(s);
  } catch { /* never in the way */ }
}
