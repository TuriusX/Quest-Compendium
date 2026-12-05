/**
 * "Previously on…" in every app (owner, Dec 5 2026: "I want previously on to read it out loud too unless player has
 * that muted. I want it in all apps"). The Chronicle (server chronicle.ts) writes the days not written yet and gives a
 * short recap that ends on where the player is and what's next; this reads it aloud in the game's narrator voice
 * (the story is written in that voice), unless Talk is muted (TalkView's speaker button, the same switch on the orb's
 * fan). The desktop's pop-up card reads it by its own speaker switch instead (electron/answerCard.cjs).
 */
import { readAloud, type Reading } from './readAloud';
import { unlockAudio } from './ttsPlayer';

/** An entry of the story, one per day played; a folded entry covers fromDay..day. */
export type StoryEntry = { id: string; n: number; title: string; text: string; previously?: string; at: number; day?: string; fromDay?: string; fromN?: number };
export type StoryState = { on: boolean; chapters: StoryEntry[]; pending: number; recap: string };
export type PreviouslyResult = { chapters?: StoryEntry[]; recap?: string; wrote?: number; reason?: string };

type Conn = { apiBase: string; token: () => Promise<string | null>; app?: string };

export function playerTz(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    return '';
  }
}

const head = async (c: Conn): Promise<Record<string, string> | null> => {
  const tok = await c.token();
  if (!tok) return null;
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}`, ...(c.app ? { 'X-QC-App': c.app } : {}) };
};

/** The game's story so far; null when signed out or it can't be read (on: false while it isn't open to the account). */
export async function getStory(c: Conn, game: { name: string; appId?: number }): Promise<StoryState | null> {
  try {
    const h = await head(c);
    if (!h) return null;
    const res = await fetch(`${c.apiBase}/api/chronicle?game=${encodeURIComponent(game.name)}&appId=${game.appId || 0}&tz=${encodeURIComponent(playerTz())}`, { headers: h });
    if (!res.ok) return null;
    const d: any = await res.json();
    return { on: !!d.on, chapters: Array.isArray(d.chapters) ? d.chapters : [], pending: Number(d.pending) || 0, recap: String(d.recap || '') };
  } catch {
    return null;
  }
}

/** Writes the days not written yet (one call; free when nothing is waiting) and gives the recap. */
export async function previouslyOn(c: Conn, game: { name: string; appId?: number }): Promise<PreviouslyResult> {
  try {
    const h = await head(c);
    if (!h) return { reason: 'signin' };
    const res = await fetch(`${c.apiBase}/api/chronicle/previously`, { method: 'POST', headers: h, body: JSON.stringify({ game: { name: game.name, appId: game.appId || 0 }, tz: playerTz() }) });
    const d: any = await res.json().catch(() => ({}));
    if (res.status === 403) return { reason: 'off' };
    return {
      chapters: Array.isArray(d?.chapters) ? d.chapters : undefined,
      recap: typeof d?.recap === 'string' ? d.recap : undefined,
      wrote: Number(d?.wrote) || 0,
      reason: d?.reason ? String(d.reason) : d?.ok || res.ok ? undefined : 'failed',
    };
  } catch {
    return { reason: 'failed' };
  }
}

/** Talk's mute (TalkView, the orb's fan): the voice stays quiet everywhere it rules. */
export const TALK_MUTE_KEY = 'qc_talk_muted';
export function voiceMuted(): boolean {
  try {
    return localStorage.getItem(TALK_MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

/** What's read aloud: the show's opening line, then the recap. */
export const spokenRecap = (game: string, recap: string) => `Previously on ${game}… ${recap.trim()}`;

/**
 * Reads the recap aloud in the game's narrator voice (else the chosen voice, else the device's), unless Talk is muted.
 * Call from the tap that asked for it when there is one (phones only allow sound that a tap started). force: the
 * player's own "read it" tap, heard even with Talk muted.
 */
export function readRecap(game: string, recap: string, o: Conn & { voice: string; onEnd: () => void; force?: boolean }): Reading | null {
  if (!recap.trim() || (voiceMuted() && !o.force)) return null;
  unlockAudio();
  return readAloud(spokenRecap(game, recap), { voice: o.voice || 'device', immersiveGame: game, apiBase: o.apiBase, token: o.token, onEnd: o.onEnd });
}

const dateLabel = (d?: string) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '');
/** "Day 3 · Dec 4", "Days 1–5 · Nov 20 – Nov 28", or "The story so far" (an entry from before days). */
export function entryLabel(c: StoryEntry): string {
  if (!c.day) return 'The story so far';
  if (c.fromDay && c.fromDay !== c.day) return `${c.fromN ? `Days ${c.fromN}–${c.n}` : 'The story so far'} · ${dateLabel(c.fromDay)} – ${dateLabel(c.day)}`;
  return `Day ${c.n} · ${dateLabel(c.day)}`;
}

/** What to say when no recap came back. */
export const PREVIOUSLY_REASONS: Record<string, string> = {
  little: 'Nothing to tell yet: ask a question or mark a step done, and your story starts.',
  day: "That's all the writing for today. More tomorrow.",
  account: "That's all the writing for today. More tomorrow.",
  busy: 'Already writing your story. Give it a moment and try again.',
  signin: 'Sign in to keep the story of your playthrough.',
  off: "Your story isn't open to your account yet.",
};
