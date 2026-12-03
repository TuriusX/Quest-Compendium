/**
 * The new web app's calls to the server (owner, Nov 25 2026: "redesign it from scratch and then maybe we can use that
 * as a pilot for a mobile app"). The same endpoints and the same guest and account sign-in as the desktop overlay's
 * code (src/App.tsx), sending only what a player on a phone or a browser tab has: the question, a photo or screenshot,
 * a voice message, the last few turns, the game and where they are.
 */
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { getApiBaseUrl } from '../utils/api';
import { deviceId } from '../utils/deviceId';
import { appSource } from '../utils/source';
import { markAsked } from '../utils/newVersionReload';
import { funnelStep } from '../utils/funnel';
import { readChatStream } from '../utils/chatStream';
import type { SourceLink } from '../components/SourceLinks';
import type { VisualData } from '../components/VisualCard';
import type { QuickId } from '../utils/quickQuestions';

const GUEST = 'quest_guest_session';

export type Who = { user: User | null; guestId: string | null };

/** A guest session the old app also understands, made without asking (no sign-in box before the first question). */
export function ensureGuest(): string {
  try {
    const cur = localStorage.getItem(GUEST);
    if (cur) return cur;
    const id = 'guest_' + Math.random().toString(36).substring(2, 12);
    localStorage.setItem(GUEST, id);
    return id;
  } catch {
    return 'guest_' + Math.random().toString(36).substring(2, 12);
  }
}

export function forgetGuest(): void {
  try {
    localStorage.removeItem(GUEST);
  } catch {
    /* fine */
  }
}

/** Signed in, or a guest: the player's identity, live. */
export function watchWho(cb: (w: Who) => void): () => void {
  return onAuthStateChanged(auth, (user) => cb(user ? { user, guestId: null } : { user: null, guestId: ensureGuest() }));
}

async function token(w: Who): Promise<string | null> {
  if (w.user) return w.user.getIdToken().catch(() => null);
  return w.guestId;
}

function headers(tok: string | null): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'X-QC-App': 'web',
    'X-QC-Device': deviceId(),
    ...(appSource() ? { 'X-QC-From': appSource() } : {}),
    ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
  };
}

export type Game = { name: string; appId: number; art?: string; platforms?: string; guide?: boolean; guideKey?: string };
export type Place = { name: string; story?: string; checkedAt?: number; [k: string]: unknown };

export type Turn = {
  id: string;
  q: string;
  /** A small copy of the photo or screenshot asked with (shown above the answer; never sent again). */
  thumb?: string;
  voice?: boolean;
  at: number;
  answer?: string;
  sources?: SourceLink[];
  visual?: VisualData;
  guideRefs?: { key: string; slug: string; area: string; name: string }[];
  /** The limit or an error: shown instead of an answer, with what to do. */
  problem?: { text: string; signIn?: boolean; premium?: boolean };
  getApp?: boolean;
};

export type AskResult = Pick<Turn, 'answer' | 'sources' | 'guideRefs' | 'problem'> & {
  place?: Place | null;
  /** Choices made and key items the answer noted (Your playthrough). */
  remember?: { kind: 'choice' | 'found'; text: string }[];
  /** Quests the answer says are finished (sent back as what's done). */
  done?: string[];
};

/** The token for the narrator voice (signed in, or the guest's id). */
export const voiceToken = (w: Who) => () => token(w);

/**
 * One Talk message (TalkView.tsx; the server's chatMode.ts): a short reply, streamed. The same context as a question
 * in Ask (the game, where the player is, the playthrough), no screenshot; history is the Talk conversation.
 */
export async function talkAsk(w: Who, o: {
  game: Game;
  text?: string;
  audio?: string;
  history: { role: string; text: string }[];
  place?: Place | null;
  language: string;
  guideKey?: string;
  playthrough?: unknown;
  done?: string[];
  immersive?: boolean;
}, signal: AbortSignal): Promise<Response> {
  const tok = await token(w);
  markAsked();
  funnelStep('question');
  return fetch(`${getApiBaseUrl()}/api/chat`, {
    method: 'POST',
    signal,
    headers: headers(tok),
    body: JSON.stringify({
      chat: true,
      stream: true,
      // Saying "go deeper" hands the question on to a full answer (owner, Dec 2 2026; chatMode.ts DEEPER_RULE).
      deeperOk: true,
      question: o.text || 'Voice message',
      ...(o.audio ? { audioBase64: o.audio } : {}),
      history: o.history.slice(-6),
      aiMode: o.immersive ? 'roleplay' : 'standard',
      answerModel: 'fast',
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      isGameRunningLocally: false,
      tabName: o.game.name,
      ...(o.guideKey ? { guideKey: o.guideKey } : {}),
      ...(o.playthrough ? { playthrough: o.playthrough } : {}),
      activeGame: { name: o.game.name, ...(o.game.appId ? { appId: o.game.appId } : {}) },
      language: o.language,
      markers: false,
      place: o.place || null,
      done: (o.done || []).slice(0, 30),
    }),
  });
}

export async function ask(w: Who, o: {
  game: Game;
  question: string;
  image?: string;
  audio?: string;
  quick?: QuickId;
  history: Turn[];
  place?: Place | null;
  language: string;
  /** 'pro' (Thorough, the default) or 'flash' (Quick); the server switches when one is used up. */
  model?: 'pro' | 'flash';
  guideKey?: string;
  playthrough?: unknown;
  done?: string[];
  /** The answer so far, as it's written (Dec 1 2026); '' when an attempt starts over. */
  onText?: (soFar: string) => void;
  /** What it's doing before it writes (a thought headline, Dec 1 2026). */
  onStep?: (step: string) => void;
}): Promise<AskResult> {
  const tok = await token(w);
  const history = o.history
    .filter((t) => t.answer)
    .slice(-3)
    .flatMap((t) => [{ role: 'user', text: t.q }, { role: 'assistant', text: t.answer || '' }]);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 100_000);
  try {
    const res = await readChatStream(await fetch(`${getApiBaseUrl()}/api/chat`, {
      method: 'POST',
      signal: controller.signal,
      headers: headers(tok),
      body: JSON.stringify({
        ...(o.onText ? { stream: true } : {}),
        question: o.question,
        history,
        imageBase64: o.image,
        audioBase64: o.audio,
        answerModel: o.model === 'flash' ? 'fast' : 'pro',
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        ...(o.quick ? { quick: o.quick } : {}),
        isGameRunningLocally: false,
        tabName: o.game.name,
        ...(o.guideKey ? { guideKey: o.guideKey } : {}),
        ...(o.playthrough ? { playthrough: o.playthrough } : {}),
        activeGame: { name: o.game.name, ...(o.game.appId ? { appId: o.game.appId } : {}) },
        achievements: [],
        news: [],
        generateBanner: false,
        language: o.language,
        markers: false,
        place: o.place || null,
        done: (o.done || []).slice(0, 30),
      }),
    }), (so) => o.onText?.(so), undefined, undefined, (s) => o.onStep?.(s));
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (data?.modelUsed === 'Limit Reached' || res.status === 403 || res.status === 429) {
        return { problem: { text: String(data?.text || data?.error || 'No questions left for today.'), signIn: !w.user, premium: !!w.user } };
      }
      if (res.status === 401) return { problem: { text: 'Your sign-in ran out. Sign in again to keep going.', signIn: true } };
      return { problem: { text: 'That didn’t go through. Try asking again in a moment.' } };
    }
    const text = typeof data.text === 'string' && data.text.trim() ? data.text : '';
    if (!text) return { problem: { text: 'No answer came back. Try asking it another way.' } };
    return {
      answer: text,
      sources: Array.isArray(data.sourceLinks) ? data.sourceLinks.filter((l: any) => l && /^https:\/\//.test(String(l.url || ''))) : undefined,
      guideRefs: Array.isArray(data.guideRefs) ? data.guideRefs.slice(0, 6) : undefined,
      place: data.place && typeof data.place === 'object' && data.place.name ? data.place : undefined,
      remember: (Array.isArray(data.remember) ? data.remember : []).filter((x: any) => x && (x.kind === 'choice' || x.kind === 'found') && typeof x.text === 'string').slice(0, 3),
      done: (Array.isArray(data.done) ? data.done : []).filter((x: unknown) => typeof x === 'string').slice(0, 3),
    };
  } catch {
    return { problem: { text: 'The answer took too long or the connection dropped. Try again.' } };
  } finally {
    clearTimeout(timer);
  }
}

/** The picture, video or page that shows the answer (the server decides; most answers get one, some none). */
export async function fetchVisual(w: Who, o: { game: Game; question: string; answer: string; shotOnly?: boolean }): Promise<VisualData | null> {
  try {
    const tok = await token(w);
    const res = await fetch(`${getApiBaseUrl()}/api/visual`, {
      method: 'POST',
      headers: headers(tok),
      body: JSON.stringify({ game: o.game.name, question: o.question, answer: o.answer, client: 'web', ...(o.shotOnly ? { shotOnly: true } : {}) }),
    });
    if (!res.ok) return null;
    const data: any = await res.json();
    const v = data?.visual;
    return v && (v.kind === 'video' || v.kind === 'picture' || v.kind === 'link') ? v : null;
  } catch {
    return null;
  }
}

/** Every game on every platform (server gameSearch.ts), games with a guide marked. */
export async function searchGames(w: Who, q: string): Promise<Game[]> {
  try {
    const tok = await token(w);
    const res = await fetch(`${getApiBaseUrl()}/api/steam/search?q=${encodeURIComponent(q)}`, { headers: tok ? { Authorization: `Bearer ${tok}` } : {} });
    if (!res.ok) return [];
    const data: any = await res.json();
    return (data.games || []).map((g: any) => ({ name: String(g.name), appId: Number(g.appId) || 0, art: g.headerImage, platforms: g.genre, guide: !!g.guide, ...(g.guideKey ? { guideKey: String(g.guideKey) } : {}) }));
  } catch {
    return [];
  }
}

export type Status = { isGuest?: boolean; isPremium?: boolean; proQueriesAvailable?: number; flashQueriesAvailable?: number; [k: string]: unknown };

/**
 * The player's questions left and plan (GET /api/user/status). Signed in, it also records a new account's first source
 * (the daily summary's sign-ups by source), as the old app's start does.
 */
export async function userStatus(w: Who, fresh = false): Promise<Status | null> {
  try {
    const tok = await token(w);
    if (!tok) return null;
    const res = await fetch(`${getApiBaseUrl()}/api/user/status${fresh ? '?fresh=1' : ''}`, { headers: { ...headers(tok), 'X-QC-TZ': Intl.DateTimeFormat().resolvedOptions().timeZone } });
    if (!res.ok) return null;
    const data: any = await res.json();
    return data && typeof data.proQueriesAvailable === 'number' ? data : null;
  } catch {
    return null;
  }
}
