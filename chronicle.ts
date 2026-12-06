/**
 * Chronicle: the running story of a playthrough, written day by day (owner, Dec 5 2026: "a system where a running
 * narrative of your play-through is written based on all the data gathered from that games particular playthrough";
 * "These writings need to be interesting and amusing. That means making a connection with the player based on the
 * conversation of the playthrough"; "I think that these should be written day by day so the player can click a
 * 'previously on' button and then the play through just builds itself instead of it writing long pages from the start
 * to the end"; "Rude remarks can stay if they are tastefully included"; tease the player about their choices "in a way
 * that is endearing and not annoying").
 *
 * Every day the player played gets its own short entry (a few lines for a light day, more for a big one), written from
 * that day's questions (with the gist of each answer), what was said in Talk, quest steps marked done, and choices and
 * finds. Pressing "Previously on…" writes whatever days aren't written yet, all in one call so the entries read as one
 * story, and gives back a short recap that ends on where the player is and what's next. A day that's still going is
 * written as it stands and written again once more has happened. A long backlog (more than MAX_DAYS_AT_ONCE unwritten
 * days) is folded into one "the story so far" entry. Written in the game's narrator voice (narrator.ts), on Flash.
 *
 * Kept on users/{uid}/chronicle/{playKey}: { game, chapters: [Chapter], recap, lastTo, updatedAt, writingAt } (the
 * newest 60 entries). Settings: config/chronicle { mode: 'off' | 'owner' | 'all' (default 'owner'), dollarsPerDay (hard
 * stop, default $2), perAccountPerDay (writes, default 10) }; the day's count and cost: chronicleDays/{YYYY-MM-DD}.
 */
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

export const CHRONICLE_MODEL = 'gemini-3.8-flash';
export const MAX_CHAPTERS = 60;
/** Unwritten days written one by one in a single press; more than this and the oldest are folded into one entry. */
export const MAX_DAYS_AT_ONCE = 6;
/** A day already written is written again once this many new things happened on it (it was still going). */
export const REWRITE_AFTER = 2;
export const DEFAULT_TZ = 'America/Chicago';

/**
 * One entry. `day` is the player's local date (YYYY-MM-DD) it covers, `n` that day's number in the playthrough; a folded
 * entry also has `fromDay`/`fromN` (it covers fromDay..day). `previously` is only on entries written before Dec 6 (the
 * recap now lives on the doc).
 */
export type Chapter = { id: string; n: number; title: string; text: string; previously: string; at: number; from: number; to: number; day?: string; fromDay?: string; fromN?: number };
export type ChronicleDoc = { game: string; chapters: Chapter[]; recap: string; lastTo: number; updatedAt: number; writingAt: number };
export type ChronicleConfig = { mode: 'off' | 'owner' | 'all'; dollarsPerDay: number; perAccountPerDay: number };
export const CHRONICLE_DEFAULTS: ChronicleConfig = { mode: 'owner', dollarsPerDay: 2, perAccountPerDay: 10 };

export function normalizeChronicleConfig(d: any): ChronicleConfig {
  const num = (v: unknown, def: number, max: number) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.min(max, Number(v)) : def);
  return {
    mode: d?.mode === 'off' || d?.mode === 'all' ? d.mode : 'owner',
    dollarsPerDay: num(d?.dollarsPerDay, CHRONICLE_DEFAULTS.dollarsPerDay, 50),
    perAccountPerDay: num(d?.perAccountPerDay, CHRONICLE_DEFAULTS.perAccountPerDay, 40),
  };
}

const clip = (s: unknown, n: number) => {
  const t = String(s ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
};
const isVoicePlaceholder = (s: string) => /^(🎤\s*)?voice (message|question)$/i.test(s.trim());

/** A time zone the player's device gave, or the default when it isn't a real one. */
export function validTz(tz: unknown): string {
  const t = String(tz || '').slice(0, 64);
  if (!t) return DEFAULT_TZ;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: t });
    return t;
  } catch {
    return DEFAULT_TZ;
  }
}
/** The player's local date for a time, YYYY-MM-DD. */
export const localDay = (t: number, tz = DEFAULT_TZ) => new Intl.DateTimeFormat('en-CA', { timeZone: validTz(tz), year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/**
 * Strong swearing is blanked to its first letter (rude remarks themselves can stay when they're tasteful: owner, Dec 5
 * 2026, "Rude remarks can stay if they are tastefully included like you did with the shut up comment").
 */
export const STRONG = /\b(f+u+c+k\w*|motherf\w*|shit\w*|bullshit|bitch\w*|asshole\w*|cunt\w*|dickhead\w*|bastards?|piss(ed)? off)\b/gi;
export const soften = (s: string) => String(s || '').replace(STRONG, (w) => w[0] + '*'.repeat(Math.max(2, w.replace(/\s/g, '').length - 1)));

export type Line = { at: number; s: string; counts: boolean };

/** Everything the playthrough has, as story lines, oldest first. The companion's own lines are there for context but don't count as something happening. */
export function chronicleLines(tab: any, play: any): Line[] {
  const lines: Line[] = [];
  for (const e of Array.isArray(play?.entries) ? play.entries : []) {
    const at = Number(e?.at) || 0;
    if (at && e?.text) lines.push({ at, s: `${e.kind === 'choice' ? 'CHOICE' : 'FOUND'}: ${soften(clip(e.text, 160))}`, counts: true });
  }
  for (const p of Array.isArray(tab?.questLog?.passed) ? tab.questLog.passed : []) {
    const at = Number(p?.at) || 0;
    if (at && p?.text) lines.push({ at, s: `STEP DONE: ${clip(p.text, 140)}${p.place ? ` (${clip(p.place, 60)})` : ''}`, counts: true });
  }
  const msgs: any[] = Array.isArray(tab?.messages) ? tab.messages : [];
  msgs.forEach((m, i) => {
    const at = Number(m?.timestamp) || 0;
    if (m?.role !== 'user' || !at) return;
    const q = String(m.text || '');
    const ans = msgs.slice(i + 1).find((x) => x?.role !== 'user');
    lines.push({ at, s: `ASKED ${isVoicePlaceholder(q) || !q.trim() ? '(by voice)' : `"${soften(clip(q, 220))}"`} -> answer gist: ${clip(ans?.text, 260)}`, counts: true });
  });
  for (const m of Array.isArray(tab?.talk) ? tab.talk : []) {
    const at = Number(m?.timestamp ?? m?.at) || 0;
    const text = String(m?.text || '');
    if (!at || !text.trim()) continue;
    const mine = m.role === 'user';
    lines.push({ at, s: `${mine ? 'PLAYER SAID IN TALK' : 'COMPANION REPLIED'}: "${soften(clip(text, mine ? 220 : 160))}"`, counts: mine });
  }
  return lines.sort((a, b) => a.at - b.at);
}

/** Where things stand now (the save record and the place): for the last day being written and the recap only. */
export function chronicleNow(tab: any, play: any): string {
  const st = play?.state || {};
  const head: string[] = [`GAME: ${clip(tab?.name, 120)}`];
  if (st.who) head.push(`PLAYER CHARACTER: ${clip(st.who, 200)}`);
  if (st.party) head.push(`PARTY NOW: ${clip(st.party, 200)}`);
  if (st.story) head.push(`STORY SO FAR (their save record): ${clip(st.story, 240)}`);
  const pl = tab?.place;
  if (pl?.name) head.push(`WHERE THEY ARE NOW: ${clip(pl.name, 100)}${pl.story ? ` (${clip(pl.story, 160)})` : ''}${pl.doing?.objective ? `; objective: ${clip(pl.doing.objective, 120)}` : ''}`);
  if (Array.isArray(st.open) && st.open.length) head.push(`STILL OPEN: ${st.open.slice(0, 6).map((x: unknown) => clip(x, 140)).join(' | ')}`);
  return head.join('\n');
}

export type PlayDay = { day: string; n: number; lines: Line[]; count: number; from: number; to: number };
export type Entry = { days: PlayDay[]; fold: boolean; replaces?: string };

/** The playthrough's days (local dates with at least one thing the player did), numbered from 1. */
export function playDays(lines: Line[], tz = DEFAULT_TZ): PlayDay[] {
  const by = new Map<string, Line[]>();
  for (const l of lines) {
    const d = localDay(l.at, tz);
    if (!by.has(d)) by.set(d, []);
    by.get(d)!.push(l);
  }
  return [...by.entries()]
    .filter(([, ls]) => ls.some((l) => l.counts))
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([day, ls], i) => ({ day, n: i + 1, lines: ls, count: ls.filter((l) => l.counts).length, from: ls[0].at, to: ls[ls.length - 1].at }));
}

const chapterDay = (c: Chapter, tz: string) => c.day || localDay(c.to || c.at, tz);
const chapterFromDay = (c: Chapter, tz: string) => c.fromDay || (c.day ? c.day : localDay(c.from || c.to || c.at, tz));

/**
 * What a press of "Previously on…" writes: every played day without an entry (the oldest folded into one when there are
 * too many), and a day already written that has since gone on (REWRITE_AFTER new things), oldest first.
 */
export function planChronicle(days: PlayDay[], chapters: Chapter[], tz = DEFAULT_TZ): Entry[] {
  const fresh: PlayDay[] = [];
  const again: Entry[] = [];
  for (const d of days) {
    const c = chapters.find((x) => chapterFromDay(x, tz) <= d.day && d.day <= chapterDay(x, tz));
    if (!c) fresh.push(d);
    else if (chapterDay(c, tz) === d.day && chapterFromDay(c, tz) === d.day && d.lines.filter((l) => l.counts && l.at > c.to).length >= REWRITE_AFTER) {
      again.push({ days: [d], fold: false, replaces: c.id });
    }
  }
  const entries: Entry[] = [...again];
  if (fresh.length > MAX_DAYS_AT_ONCE) {
    const keep = MAX_DAYS_AT_ONCE - 1;
    entries.push({ days: fresh.slice(0, fresh.length - keep), fold: true });
    fresh.slice(-keep).forEach((d) => entries.push({ days: [d], fold: false }));
  } else fresh.forEach((d) => entries.push({ days: [d], fold: false }));
  return entries.sort((a, b) => (a.days[0].day < b.days[0].day ? -1 : 1));
}

/** How long a day's entry should be: a light day gets a few lines. */
export function entryWords(e: Entry): [number, number] {
  if (e.fold) return [160, 240];
  const c = e.days[0].count;
  if (c <= 2) return [40, 80];
  if (c <= 6) return [80, 140];
  if (c <= 15) return [120, 190];
  return [160, 230];
}

/** Keeps at most `max` lines, spread across the whole span (a long backlog keeps its beginning as well as its end). */
function spread(lines: Line[], max: number): Line[] {
  if (lines.length <= max) return lines;
  const step = lines.length / max;
  return Array.from({ length: max }, (_, i) => lines[Math.floor(i * step)]);
}

export const CHRONICLE_RULES = `You write the Chronicle: a running story of ONE player's playthrough, one short entry per day they played, written from what they actually did and said. It must be fun to read: warm, witty, a little cheeky, with the player as the hero. The best moments come from their conversation with their game companion: what they got stuck on, what they asked twice, what surprised them, the choices they made. Turn those into story beats and running gags. Playthroughs are often patchy (a question here, a step there): connect what's there into one story without filling the gaps with events.

Rules:
- NOTHING INVENTED. Every event, place, item, choice, character, number and outcome must come from that day's material. You may connect events, add mood, and say what it felt like; you may not add a fight, a find, a death, a decision, a detail of a screen or menu, or a result that isn't there. If you're unsure something happened, leave it out. Never claim how many times something happened unless the material shows it.
- A QUESTION IS NOT AN EVENT. What the player asked shows what they wondered or planned, not what they did; an answer's advice isn't something that happened. "Asked whether the pickup could wait" is fine; "put off the pickup" is invented unless the material shows they did it.
- Tease the player, endearingly, about their choices and priorities: what they spend their time on says something about them. Fixing up every room of the house? Clearly working very hard to impress the girlfriend. Asking about the same boss three times? A grudge. One or two teases per entry, affectionate and never annoying; never mock their skill.
- Quote the player's own words now and then (under 12 words, only what they actually typed or said), where it makes a scene funnier. At most two quotes per entry.
- The player may be rude or frustrated, at the game or at their companion. Keep it when it's funny and can be told tastefully, as a wry aside (the hero telling their chatty companion to shut up is fine). Words shown with asterisks stay that way. Never repeat slurs or hateful words, and leave out anything personal or outside the game.
- The Compendium (their companion app) may appear lightly, once per entry at most. It can be the butt of a gentle joke (it talks a lot, it got told off), but never show it not knowing something or getting something wrong, and never hint, even as a joke, that its answers or guide might be wrong, guessed or made up.
- Don't spoil anything they haven't reached. The answer gists sometimes mention later events (who joins later, what happens next): never use those. Only what the player has done, seen or is doing.
- Call the hero by their character's name when the material gives one; otherwise "our hero" or similar.
- Each entry covers ITS day only and keeps to its word range, in short paragraphs. No headings inside the text, no lists, no emoji.
- Entries follow one another: carry on from the one before, don't retell it, and don't repeat its jokes. Running gags may come back if they grow.
- Write in the narrator voice given, but plain enough to read on a phone.

Also write PREVIOUSLY: a 40-60 word "Previously on…" recap, read when they start playing again: same voice, one light joke at most, and it MUST end with where they are now and what's next, in plain words (from WHERE THINGS STAND NOW).`;

/** The prompt for one press: the days to write, the entry before them, and where things stand now. */
export function chroniclePrompt(o: { entries: Entry[]; now: string; narrator?: { who: string; delivery?: string } | null; last?: Chapter | null }): string {
  const voice = o.narrator?.who ? `NARRATOR VOICE: ${o.narrator.who}${o.narrator.delivery ? `. How they talk: ${o.narrator.delivery}` : ''}` : 'NARRATOR VOICE: a dry, warm storyteller who loves this game.';
  const prev = o.last ? `THE ENTRY BEFORE THESE ("${o.last.title}"), its ending: ${clip(o.last.text.slice(-500), 520)}` : 'This is the start of the story.';
  const perEntry = Math.max(20, Math.floor(160 / Math.max(1, o.entries.length)));
  const blocks = o.entries.map((e, i) => {
    const [lo, hi] = entryWords(e);
    const a = e.days[0];
    const b = e.days[e.days.length - 1];
    const when = e.fold ? `DAYS ${a.n}-${b.n} (${dayLabel(a.day)} to ${dayLabel(b.day)}): the story so far, one entry for all of these days` : `DAY ${a.n} (${dayLabel(a.day)})`;
    const lines = spread(e.days.flatMap((d) => d.lines), e.fold ? Math.max(60, perEntry) : Math.max(40, perEntry));
    return `=== ENTRY ${i + 1}: ${when}, ${lo}-${hi} words ===\n${lines.map((l) => l.s).join('\n')}`;
  });
  return `${CHRONICLE_RULES}

${voice}

${prev}

WHERE THINGS STAND NOW (true at the end of the last entry; earlier days must not use it):
${o.now}

THE DAYS TO WRITE (oldest first):
${blocks.join('\n\n')}

Answer in JSON: {"entries": [{"entry": 1, "title": "Entry title, 2-7 words", "text": "…"}, …one per entry above, in order], "previously": "…"}`;
}

/** The model's entries, cleaned, by entry number (1-based); entries that aren't usable are left out. */
export function parseEntries(raw: string, count: number): { entries: Map<number, { title: string; text: string }>; previously: string } {
  const out = new Map<number, { title: string; text: string }>();
  let j: any;
  try {
    j = JSON.parse(String(raw || '').replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch {
    return { entries: out, previously: '' };
  }
  const list: any[] = Array.isArray(j?.entries) ? j.entries : [];
  list.forEach((x, i) => {
    const k = Number(x?.entry) || i + 1;
    const text = soften(String(x?.text || x?.chapter || '').trim());
    const title = soften(clip(x?.title, 80));
    if (k < 1 || k > count || out.has(k) || !title || text.split(/\s+/).length < 25) return;
    out.set(k, { title, text: text.slice(0, 4000) });
  });
  return { entries: out, previously: soften(String(j?.previously || '').trim()).slice(0, 800) };
}

/** An entry as kept. */
export function toChapter(e: Entry, w: { title: string; text: string }, at = Date.now()): Chapter {
  const a = e.days[0];
  const b = e.days[e.days.length - 1];
  return {
    id: `c${at.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    n: b.n,
    title: w.title,
    text: w.text,
    previously: '',
    at,
    from: a.from,
    to: b.to,
    day: b.day,
    ...(e.fold ? { fromDay: a.day, fromN: a.n } : {}),
  };
}

export const chronicleRef = (uid: string, key: string, db = getFirestore()) => db.collection('users').doc(uid).collection('chronicle').doc(key);

export async function readChronicle(uid: string, key: string): Promise<ChronicleDoc | null> {
  const d = await chronicleRef(uid, key).get();
  if (!d.exists) return null;
  const x: any = d.data();
  const chapters: Chapter[] = Array.isArray(x.chapters) ? x.chapters : [];
  return {
    game: String(x.game || ''),
    chapters,
    recap: String(x.recap || chapters[chapters.length - 1]?.previously || ''),
    lastTo: Number(x.lastTo) || 0,
    updatedAt: Number(x.updatedAt) || 0,
    writingAt: Number(x.writingAt) || 0,
  };
}

/** Entries in story order (entries from before Dec 6 have no day: placed by their time). */
export function sortChapters(chapters: Chapter[], tz = DEFAULT_TZ): Chapter[] {
  return [...chapters].sort((a, b) => {
    const da = chapterDay(a, tz);
    const db = chapterDay(b, tz);
    return da === db ? a.to - b.to : da < db ? -1 : 1;
  });
}

/** One write at a time per playthrough (a second press while one is writing waits for it). */
export async function claimWrite(uid: string, key: string, now = Date.now()): Promise<boolean> {
  const ref = chronicleRef(uid, key);
  return getFirestore().runTransaction(async (tx) => {
    const cur: any = (await tx.get(ref)).data() || {};
    if ((Number(cur.writingAt) || 0) > now - 150000) return false;
    tx.set(ref, { writingAt: now }, { merge: true });
    return true;
  });
}

export async function releaseWrite(uid: string, key: string): Promise<void> {
  await chronicleRef(uid, key).set({ writingAt: 0 }, { merge: true });
}

/** Saves new entries (an entry written again replaces the old one) and the recap; keeps the newest MAX_CHAPTERS. */
export async function saveChapters(uid: string, key: string, game: string, add: { chapter: Chapter; replaces?: string }[], recap: string, tz = DEFAULT_TZ): Promise<Chapter[]> {
  const ref = chronicleRef(uid, key);
  return getFirestore().runTransaction(async (tx) => {
    const cur: any = (await tx.get(ref)).data() || {};
    const gone = new Set(add.map((a) => a.replaces).filter(Boolean));
    const kept = (Array.isArray(cur.chapters) ? cur.chapters : []).filter((c: Chapter) => !gone.has(c.id));
    const chapters = sortChapters([...kept, ...add.map((a) => a.chapter)], tz).slice(-MAX_CHAPTERS);
    tx.set(ref, {
      game,
      chapters,
      recap: recap || String(cur.recap || ''),
      lastTo: Math.max(0, ...chapters.map((c) => Number(c.to) || 0)),
      updatedAt: Date.now(),
      writingAt: 0,
    });
    return chapters;
  });
}

const costDay = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

/** Takes a place in the day's writes (the day's cost stop and the account's daily count), or says why not. */
export async function reserveChapter(uid: string, cfg: ChronicleConfig, db = getFirestore()): Promise<'ok' | 'day' | 'account'> {
  const ref = db.collection('chronicleDays').doc(costDay());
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
  await db.collection('chronicleDays').doc(costDay()).set({ dollars: FieldValue.increment(dollars) }, { merge: true });
}
