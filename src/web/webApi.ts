/**
 * The new web app's calls to the server (owner, Nov 25 2026: "redesign it from scratch and then maybe we can use that
 * as a pilot for a mobile app"). The same endpoints and the same guest and account sign-in as the desktop overlay's
 * code (src/App.tsx), sending only what a player on a phone or a browser tab has: the question, a photo or screenshot,
 * a voice message, the last few turns, the game and where they are.
 */
import { linesOfTurns, sharedHistory, type HistoryLine } from '../utils/sharedHistory';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { getApiBaseUrl } from '../utils/api';
import {type Precision} from '../utils/precision';
import { deviceId } from '../utils/deviceId';
import { appSource } from '../utils/source';
import { markAsked } from '../utils/newVersionReload';
import { funnelStep } from '../utils/funnel';
import { readChatStream } from '../utils/chatStream';
import { getStory, previouslyOn as storyPreviously, type PreviouslyResult, type StoryState } from '../utils/previously';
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
  quick?: QuickId;
  installment?: string;
  manualArea?:string;
  generalAdvice?:boolean;
  id: string;
  q: string;
  /** A small copy of the photo or screenshot asked with (shown above the answer; never sent again). */
  thumb?: string;
  /** The photo itself, while the page is open (tap the preview to see it large); never kept on the device. */
  full?: string;
  /** It was asked with a photo or screenshot (kept after the photo itself is gone: "Ask again" asks for it again). */
  hadShot?: boolean;
  voice?: boolean;
  at: number;
  answer?: string;
  sources?: SourceLink[];
  visual?: VisualData;
  /** The server's id for that video or picture (counts plays, and "Not right" so it isn't shown again). */
  visualRef?: string;
  guideRefs?: { key: string; slug: string; area: string; name: string }[];
  /** The limit or an error: shown instead of an answer, with what to do. resetAt: when more questions arrive (the
   *  limit); retry: a failure worth asking again. */
  problem?: { text: string; signIn?: boolean; premium?: boolean; resetAt?: number; retry?: boolean };
  getApp?: boolean;
  /** A long answer's heading (the desktop's answer title). */
  title?: string;
  /** The 1-4 things to do (and any warning): the Playthrough tab's Now, like the desktop's quest log. */
  steps?: AnswerStep[];
  /** Which kind of answer it was, and whether it switched (Thorough used up for today). */
  answeredWith?: 'pro' | 'fast';
  switched?: boolean;
  qtype?: string;
  /** 👍 / 👎 and, for 👎, what was wrong. */
  vote?: 'up' | 'down';
  voteReason?: string;
  /** A voice question: the words heard. */
  heard?: string;
  /** A quick reply (one question tab, Dec 13 2026: small talk and short follow-ups); "Full answer" asks it properly. */
  chat?: boolean;
  /** The model that answered ("Gemini 4 Hydrogen (low)"), shown under the answer as on the desktop. */
  model?: string;
};

export type AnswerStep = { kind: 'step' | 'choice' | 'warning'; text: string; label?: string; where?: string };

export type AskResult = Pick<Turn, 'answer' | 'sources' | 'guideRefs' | 'problem' | 'title' | 'steps' | 'answeredWith' | 'switched' | 'qtype' | 'chat' | 'heard' | 'model'> & {
  place?: Place | null;
  /** Choices made and key items the answer noted (Your playthrough). */
  precision?:Precision;
  pointRequested?:boolean;
  remember?: { kind: 'choice' | 'found'; text: string }[];
  /** The player's area has no "Worth getting here" list yet: the ticket that fills it (hooks/useWorthHere.ts). */
  worth?: { key: string; slug: string; name: string; status: string; ticket?: string };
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
  /** Talk and Ask as one conversation (utils/sharedHistory.ts). */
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
  installment?:string;
  generalAdvice?:boolean;
  game: Game;
  question: string;
  image?: string;
  audio?: string;
  quick?: QuickId;
  history: Turn[];
  /** This game's Talk messages: sent with Ask's, in the order they happened (owner, Dec 6 2026; utils/sharedHistory.ts). */
  talk?: HistoryLine[];
  place?: Place | null;
  language: string;
  /** 'pro' (Thorough, the default) or 'flash' (Quick); the server switches when one is used up. */
  model?: 'pro' | 'flash';
  immersive?: boolean;
  guideKey?: string;
  playthrough?: unknown;
  done?: string[];
  /** The answer so far, as it's written (Dec 1 2026); '' when an attempt starts over. */
  onText?: (soFar: string) => void;
  /** What it's doing before it writes (a thought headline, Dec 1 2026). */
  onStep?: (step: string) => void;
  /** A voice question's words, as soon as they're heard. */
  onHeard?: (words: string) => void;
  /** Stop pressed while waiting. */
  signal?: AbortSignal;
  /** "Full answer" on a quick reply: a real answer, never the quick reply again. */
  noChat?: boolean;
}): Promise<AskResult> {
  const tok = await token(w);
  const history = sharedHistory(linesOfTurns(o.history), o.talk || []);
  const controller = new AbortController();
  if(o.signal?.aborted)return {problem:{text:'Stopped.',retry:true}};
  const askId=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  const point=!!o.image;
  const host=getApiBaseUrl();
  const stopped=()=>{
    if(controller.signal.aborted)return;
    controller.abort();
    // A proxy can keep the upstream request open after a phone stops reading.
    void fetch(host+'/api/ask-cancel',{method:'POST',headers:headers(tok),
      keepalive:true, body:JSON.stringify({askId})}).catch(()=>{});
  };
  const timer=setTimeout(stopped,100_000);
  o.signal?.addEventListener('abort', stopped);
  try {
    const res = await readChatStream(await fetch(`${host}/api/chat`, {
      method: 'POST',
      signal: controller.signal,
      headers: headers(tok),
      body: JSON.stringify({
        ...(o.onText ? { stream: true } : {}),
        askId, installment:o.installment, generalAdvice:o.generalAdvice,
        question: o.question,
        history,
        imageBase64: o.image,
        ...(point?{precision:1}:{}),
        audioBase64: o.audio,
        aiMode: o.immersive ? 'roleplay' : 'standard',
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
        // One question tab (owner, Dec 13 2026): the server picks the quick reply or a real answer.
        oneTab: true,
        ...(o.noChat ? { noChat: true } : {}),
      }),
    }), (so) => o.onText?.(so), undefined, (h) => o.onHeard?.(h), (s) => o.onStep?.(s));
    const data: any = await res.json().catch(() => ({}));
    if(controller.signal.aborted)throw new Error('interrupted');
    if (!res.ok) {
      if(res.status===502)stopped();
      if (['pending','stopped','context'].includes(data?.code) && data?.error) return {problem:{text:data.error,retry:true}};
      if (data?.code === 'unverified' && typeof data.error === 'string') return { problem: { text: data.error, retry: true } };
      if (data?.modelUsed === 'Limit Reached' || res.status === 403 || res.status === 429) {
        const resetAt = Number(data?.limit?.resetAt) || undefined;
        // Signed-in free players are offered Premium (not Premium players, not guests: they're asked to sign in).
        return { problem: { text: String(data?.text || data?.error || 'No questions left for today.'), signIn: !w.user, premium: !!w.user && data?.limit?.isPremium !== true, resetAt } };
      }
      if (res.status === 401) return { problem: { text: 'Your sign-in ran out. Sign in again to keep going.', signIn: true } };
      return { problem: { text: 'That didn’t go through. Try asking again in a moment.', retry: true } };
    }
    const text = typeof data.text === 'string' && data.text.trim() ? data.text : '';
    if (!text) return { problem: { text: 'No answer came back. Try asking it another way.', retry: true } };
    const steps: AnswerStep[] = (Array.isArray(data.steps) ? data.steps : [])
      .filter((x: any) => x && typeof x.text === 'string' && x.text.trim())
      .slice(0, 4)
      .map((x: any) => ({
        kind: ['step', 'choice', 'warning'].includes(x.kind) ? x.kind : 'step', text: String(x.text).slice(0, 200),
        ...(typeof x.label === 'string' && x.label.trim() ? { label: String(x.label).slice(0, 60) } : {}),
        ...(typeof x.where === 'string' && x.where.trim() ? { where: String(x.where).slice(0, 120) } : {}),
      }));
    return {
      answer: text,
      ...(point&&data.precision?{precision:data.precision}:{}),
      ...(point&&data.pointRequested===true?{pointRequested:true}:{}),
      ...(typeof data.title === 'string' && data.title.trim() ? { title: data.title.trim().slice(0, 60) } : {}),
      ...(steps.length ? { steps } : {}),
      ...(data.answeredWith === 'pro' || data.answeredWith === 'fast' ? { answeredWith: data.answeredWith } : {}),
      ...(data.switched === true ? { switched: true } : {}),
      ...(typeof data.qtype === 'string' ? { qtype: data.qtype } : {}),
      ...(data.chat === true ? { chat: true } : {}),
      ...(typeof data.modelUsed === 'string' && data.modelUsed.trim() ? { model: data.modelUsed.trim().slice(0, 80) } : {}),
      ...(typeof data.heard === 'string' && data.heard.trim() ? { heard: data.heard.trim().slice(0, 1500) } : {}),
      sources: Array.isArray(data.sourceLinks) ? data.sourceLinks.filter((l: any) => l && /^https:\/\//.test(String(l.url || ''))) : undefined,
      guideRefs: Array.isArray(data.guideRefs) ? data.guideRefs.slice(0, 6) : undefined,
      place: data.place && typeof data.place === 'object' && data.place.name ? data.place : undefined,
      ...(data.worth && typeof data.worth === 'object' && typeof data.worth.name === 'string' ? { worth: data.worth } : {}),
      remember: (Array.isArray(data.remember) ? data.remember : []).filter((x: any) => x && (x.kind === 'choice' || x.kind === 'found') && typeof x.text === 'string').slice(0, 3),
      done: (Array.isArray(data.done) ? data.done : []).filter((x: unknown) => typeof x === 'string').slice(0, 3),
    };
  } catch {
    stopped();
    if (o.signal?.aborted) return { problem: { text: 'Stopped.', retry: true } };
    return { problem: { text: 'The answer took too long or the connection dropped. Try again.', retry: true } };
  } finally {
    clearTimeout(timer);
    o.signal?.removeEventListener('abort', stopped);
  }
}

/** 👍 / 👎 on an answer (the desktop's /api/answer-feedback): counted for answer quality; nothing shown if it fails. */
export async function sendVote(w: Who, o: { turn: Turn; game: Game; vote: 'up' | 'down' | 'none'; reason?: string }): Promise<void> {
  try {
    const tok = await token(w);
    await fetch(`${getApiBaseUrl()}/api/answer-feedback`, {
      method: 'POST',
      headers: headers(tok),
      body: JSON.stringify({
        messageId: o.turn.id, vote: o.vote, ...(o.reason ? { reason: o.reason } : {}), qtype: o.turn.qtype, model: o.turn.answeredWith,
        game: o.game.name, markers: false, question: o.turn.heard || o.turn.q, answer: o.turn.answer || '', client: 'web',
      }),
    });
  } catch {
    /* not counted */
  }
}

/** The picture, video or page that shows the answer (the server decides; most answers get one, some none). */
export async function fetchVisual(w: Who, o: { game: Game; question: string; answer: string; shotOnly?: boolean }): Promise<{ visual: VisualData; ref?: string } | null> {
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
    return v && (v.kind === 'video' || v.kind === 'picture' || v.kind === 'link') ? { visual: v, ...(typeof data.ref === 'string' ? { ref: data.ref } : {}) } : null;
  } catch {
    return null;
  }
}

/** A video played, a page or picture opened, or "Not right" (the desktop's /api/visual/event): counting only. */
export async function sendVisualEvent(w: Who, type: 'played' | 'opened' | 'wrong', ref?: string): Promise<void> {
  try {
    const tok = await token(w);
    await fetch(`${getApiBaseUrl()}/api/visual/event`, { method: 'POST', headers: headers(tok), body: JSON.stringify({ type, ...(ref ? { ref } : {}) }) });
  } catch {
    /* counting only */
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

/** The playthrough's story, one entry per day played (server chronicle.ts; shared with the desktop: utils/previously.ts). */
export type { StoryEntry as Chapter, StoryState as ChronicleState } from '../utils/previously';

/** How the story calls reach the server for this player. */
export const storyConn = (w: Who) => ({ apiBase: getApiBaseUrl(), token: () => (w.user ? token(w) : Promise.resolve(null)), app: 'web' });

/** This game's story so far (signed in; on: false while the Chronicle isn't open to this account). */
export async function fetchChronicle(w: Who, game: Pick<Game, 'name' | 'appId'>): Promise<StoryState | null> {
  return w.user ? getStory(storyConn(w), game) : null;
}

/** "Previously on…": writes the days not written yet and gives the recap (free when nothing is waiting). */
export function previouslyOn(w: Who, game: Pick<Game, 'name' | 'appId'>): Promise<PreviouslyResult> {
  return storyPreviously(storyConn(w), game);
}
