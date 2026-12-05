/**
 * Chronicle: the running story of a playthrough (owner, Dec 5 2026: "a system where a running narrative of your
 * play-through is written based on all the data gathered from that games particular playthrough"; "These writings need
 * to be interesting and amusing. That means making a connection with the player based on the conversation of the
 * playthrough"; "omitting rude stuff like that is best"; "I'm sure the playthroughs are pretty disjointed but do your
 * best").
 *
 * A chapter is written from what happened since the last one: the questions asked (with the gist of each answer), what
 * was said in Talk, quest steps marked done, choices and finds, and where the save record says things stand. The first
 * chapter is "the story so far" from everything the account has. Each comes with a short "Previously on…" that ends on
 * where the player is and what's next. Written in the game's narrator voice (narrator.ts), on Flash.
 *
 * Kept on users/{uid}/chronicle/{playKey}: { game, chapters: [Chapter], lastTo, updatedAt } (the newest 60 chapters).
 * Settings: config/chronicle { mode: 'off' | 'owner' | 'all' (default 'owner'), dollarsPerDay (hard stop, default $2),
 * perAccountPerDay (default 3) }; the day's count and cost: chronicleDays/{YYYY-MM-DD}.
 */
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

export const CHRONICLE_MODEL = 'gemini-3.8-flash';
export const MIN_NEW = 3; // new questions, Talk lines, steps or finds before a new chapter is worth writing
export const MAX_CHAPTERS = 60;

export type Chapter = { id: string; n: number; title: string; text: string; previously: string; at: number; from: number; to: number };
export type ChronicleDoc = { game: string; chapters: Chapter[]; lastTo: number; updatedAt: number };
export type ChronicleConfig = { mode: 'off' | 'owner' | 'all'; dollarsPerDay: number; perAccountPerDay: number };
export const CHRONICLE_DEFAULTS: ChronicleConfig = { mode: 'owner', dollarsPerDay: 2, perAccountPerDay: 3 };

export function normalizeChronicleConfig(d: any): ChronicleConfig {
  const num = (v: unknown, def: number, max: number) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.min(max, Number(v)) : def);
  return {
    mode: d?.mode === 'off' || d?.mode === 'all' ? d.mode : 'owner',
    dollarsPerDay: num(d?.dollarsPerDay, CHRONICLE_DEFAULTS.dollarsPerDay, 50),
    perAccountPerDay: num(d?.perAccountPerDay, CHRONICLE_DEFAULTS.perAccountPerDay, 20),
  };
}

const clip = (s: unknown, n: number) => {
  const t = String(s ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
};
const day = (t: number) => (t ? new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Chicago' }) : '');
const isVoicePlaceholder = (s: string) => /^(🎤\s*)?voice (message|question)$/i.test(s.trim());
/** Rude things a player says (to the companion or anyone): left out of the story entirely. */
export const RUDE = /\b(shut up|stfu|f+u+c+k\w*|wtf|shit\w*|bitch\w*|asshole|dumbass|idiot|stupid|moron|useless|screw you|damn you|piss off)\b/i;

type Line = { at: number; s: string; counts: boolean };

/**
 * What the next chapter is written from: everything after `since` (0: the whole playthrough), as text, with how many new
 * things happened and the time span. The save record and the place are always there ("where things stand now").
 */
export function chronicleMaterial(tab: any, play: any, since: number): { text: string; count: number; from: number; to: number } {
  const st = play?.state || {};
  const head: string[] = [`GAME: ${clip(tab?.name, 120)}`];
  if (st.who) head.push(`PLAYER CHARACTER: ${clip(st.who, 200)}`);
  if (st.party) head.push(`PARTY: ${clip(st.party, 200)}`);
  if (st.story) head.push(`STORY SO FAR (their save record): ${clip(st.story, 240)}`);
  const pl = tab?.place;
  if (pl?.name) head.push(`WHERE THEY ARE NOW: ${clip(pl.name, 100)}${pl.story ? ` (${clip(pl.story, 160)})` : ''}${pl.doing?.objective ? `; objective: ${clip(pl.doing.objective, 120)}` : ''}`);
  if (Array.isArray(st.open) && st.open.length) head.push(`STILL OPEN: ${st.open.slice(0, 6).map((x: unknown) => clip(x, 140)).join(' | ')}`);

  const lines: Line[] = [];
  for (const e of Array.isArray(play?.entries) ? play.entries : []) {
    const at = Number(e?.at) || 0;
    if (at > since && e?.text) lines.push({ at, s: `[${day(at)}] ${e.kind === 'choice' ? 'CHOICE' : 'FOUND'}: ${clip(e.text, 160)}`, counts: true });
  }
  for (const p of Array.isArray(tab?.questLog?.passed) ? tab.questLog.passed : []) {
    const at = Number(p?.at) || 0;
    if (at > since && p?.text) lines.push({ at, s: `[${day(at)}] STEP DONE: ${clip(p.text, 140)}${p.place ? ` (${clip(p.place, 60)})` : ''}`, counts: true });
  }
  const msgs: any[] = Array.isArray(tab?.messages) ? tab.messages : [];
  msgs.forEach((m, i) => {
    const at = Number(m?.timestamp) || 0;
    if (m?.role !== 'user' || at <= since) return;
    const q = String(m.text || '');
    if (RUDE.test(q)) return;
    const ans = msgs.slice(i + 1).find((x) => x?.role !== 'user');
    lines.push({ at, s: `[${day(at)}] ASKED ${isVoicePlaceholder(q) || !q.trim() ? '(by voice)' : `"${clip(q, 220)}"`} -> answer gist: ${clip(ans?.text, 260)}`, counts: true });
  });
  for (const m of Array.isArray(tab?.talk) ? tab.talk : []) {
    const at = Number(m?.timestamp ?? m?.at) || 0;
    const text = String(m?.text || '');
    if (at <= since || !text.trim() || RUDE.test(text)) continue;
    const mine = m.role === 'user';
    lines.push({ at, s: `[${day(at)}] ${mine ? 'PLAYER SAID IN TALK' : 'COMPANION REPLIED'}: "${clip(text, mine ? 220 : 160)}"`, counts: mine });
  }
  lines.sort((a, b) => a.at - b.at);
  const kept = lines.slice(-80);
  const text = `${head.join('\n')}\n${since ? 'WHAT HAPPENED SINCE THE LAST CHAPTER' : 'THE PLAYTHROUGH SO FAR'} (${kept.length} lines, oldest first):\n${kept.map((l) => l.s).join('\n')}`;
  return { text, count: lines.filter((l) => l.counts).length, from: lines[0]?.at || 0, to: lines.length ? lines[lines.length - 1].at : 0 };
}

export const CHRONICLE_RULES = `You write the Chronicle: a running story of ONE player's playthrough, written from what they actually did and said. It must be fun to read: warm, witty, a little cheeky, with the player as the hero. The best moments come from their conversation with their game companion: what they got stuck on, what they asked twice, what surprised them, the choices they made. Turn those into story beats and running gags. Playthroughs are often patchy (a question here, a step there): connect what's there into one story without filling the gaps with events.

Rules:
- NOTHING INVENTED. Every event, place, item, choice, character, number and outcome must come from the material. You may connect events, add mood, and say what it felt like; you may not add a fight, a find, a death, a decision, a detail of a screen or menu, or a result that isn't there. If you're unsure something happened, leave it out. Never claim how many times something happened unless the material shows it.
- Tease, never mock. Getting stuck is a running gag, never a dig.
- At most two short quotes of the player's own words (under 12 words each), where they make a scene funnier. Only what the player actually typed or said.
- Leave out anything rude: insults, swearing, the player telling the companion off. Leave out anything personal or outside the game.
- The Compendium (their companion app) never looks bad: don't mention it not knowing something or getting something wrong. It may appear lightly, once at most.
- Don't spoil anything they haven't reached. The answer gists sometimes mention later events (who joins later, what happens next chapter): never use those. Only what the player has done, seen or is doing now.
- Call the hero by their character's name when the material gives one; otherwise "our hero" or similar.
- 170 to 240 words, in short paragraphs. No headings inside the text, no lists, no emoji.
- Write in the narrator voice given, but plain enough to read on a phone.
- If there is a previous chapter, carry on from it: don't retell it, and don't repeat its jokes.

Also write PREVIOUSLY: a 40-60 word "Previously on…" recap read aloud when they start playing again: same voice, one light joke at most, and it MUST end with where they are now and what's next, in plain words.

Answer in JSON: {"title": "Chapter title, 2-7 words", "chapter": "…", "previously": "…"}`;

export function chroniclePrompt(o: { material: string; narrator?: { who: string; delivery?: string } | null; last?: Chapter | null; n: number }): string {
  const voice = o.narrator?.who ? `NARRATOR VOICE: ${o.narrator.who}${o.narrator.delivery ? `. How they talk: ${o.narrator.delivery}` : ''}` : 'NARRATOR VOICE: a dry, warm storyteller who loves this game.';
  const prev = o.last ? `PREVIOUS CHAPTER (${o.last.n}, "${o.last.title}"), its ending: ${clip(o.last.text.slice(-500), 520)}` : 'This is chapter 1: the story so far.';
  return `${CHRONICLE_RULES}\n\n${voice}\n\nCHAPTER NUMBER: ${o.n}\n${prev}\n\nTHE MATERIAL:\n${o.material}`;
}

/** The model's chapter, cleaned; null when it isn't usable. */
export function parseChapter(raw: string): { title: string; text: string; previously: string } | null {
  let j: any;
  try {
    j = JSON.parse(String(raw || '').replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch {
    return null;
  }
  const text = String(j?.chapter || '').trim();
  const title = clip(j?.title, 80);
  const previously = String(j?.previously || '').trim();
  if (text.split(/\s+/).length < 60 || !title) return null;
  // Belt and braces: a chapter that still holds something rude isn't kept.
  if (RUDE.test(text) || RUDE.test(previously)) return null;
  return { title, text: text.slice(0, 4000), previously: previously.slice(0, 800) };
}

export const chronicleRef = (uid: string, key: string, db = getFirestore()) => db.collection('users').doc(uid).collection('chronicle').doc(key);

export async function readChronicle(uid: string, key: string): Promise<ChronicleDoc | null> {
  const d = await chronicleRef(uid, key).get();
  if (!d.exists) return null;
  const x: any = d.data();
  return { game: String(x.game || ''), chapters: Array.isArray(x.chapters) ? x.chapters : [], lastTo: Number(x.lastTo) || 0, updatedAt: Number(x.updatedAt) || 0 };
}

export async function saveChapter(uid: string, key: string, game: string, ch: Chapter): Promise<void> {
  const ref = chronicleRef(uid, key);
  await getFirestore().runTransaction(async (tx) => {
    const cur: any = (await tx.get(ref)).data() || {};
    const chapters = [...(Array.isArray(cur.chapters) ? cur.chapters : []), ch].slice(-MAX_CHAPTERS);
    tx.set(ref, { game, chapters, lastTo: Math.max(Number(cur.lastTo) || 0, ch.to), updatedAt: Date.now() });
  });
}

const dayKey = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

/** Takes a place in the day's chapters (the day's cost stop and the account's daily count), or says why not. */
export async function reserveChapter(uid: string, cfg: ChronicleConfig, db = getFirestore()): Promise<'ok' | 'day' | 'account'> {
  const ref = db.collection('chronicleDays').doc(dayKey());
  return db.runTransaction(async (tx) => {
    const d: any = (await tx.get(ref)).data() || {};
    if ((Number(d.dollars) || 0) >= cfg.dollarsPerDay) return 'day';
    const mine = Number(d.accounts?.[uid]) || 0;
    if (mine >= cfg.perAccountPerDay) return 'account';
    tx.set(ref, { chapters: FieldValue.increment(1), accounts: { [uid]: FieldValue.increment(1) }, at: Date.now() }, { merge: true });
    return 'ok';
  });
}

export async function addChapterCost(dollars: number, db = getFirestore()): Promise<void> {
  await db.collection('chronicleDays').doc(dayKey()).set({ dollars: FieldValue.increment(dollars) }, { merge: true });
}
