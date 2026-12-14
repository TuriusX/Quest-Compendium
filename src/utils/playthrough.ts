/**
 * Playthrough memory (roadmap item 8): per game, per account, what Quest Compendium noted about the player's
 * playthrough, so answers fit their save. Shown in "Your playthrough", where the player can edit, delete or clear it,
 * and turned off in Settings ("Remember my playthrough"; off: nothing is noted or sent).
 *
 *   - choice: a choice the player made ("Sided with the druids"), from an answer's <qc-done> block
 *   - found:  a key item they have, from an answer or a ticked guide entry
 * What they've finished is the progress memory (settings.gameDone, utils/progressMemory.ts); where they are is the
 * tab's place and story point; their Notes can be added too (the Notes "Use in answers" switch).
 *
 * Stored on this computer (localStorage) and, signed in, in its own document per game, users/{uid}/playthrough/{game},
 * so the user record stays small. Two copies merge by entry id: an entry deleted on either side stays deleted
 * (`deleted`), and "Clear this game" (`clearedAt`) drops everything noted before it, on every device.
 */

export type PlayKind = 'choice' | 'found';
/** msgId: the answer that noted it (Nov 20 2026): deleting that question and answer forgets it too. */
export type PlayEntry = { id: string; kind: PlayKind; text: string; source: 'answer' | 'guide' | 'you'; at: number; msgId?: string };
/**
 * The save right now (owner, Nov 21 2026: an answer told a Dark Urge player with only Shadowheart to "bring any recruited
 * companions from camp"): who the player is, their party, where they are in the story and the threads still open, kept
 * up to date by its own small call after every answer (POST /api/save-state) and sent with every question. The player
 * can edit any line (`edited`: the update keeps what they wrote unless the game clearly moved on).
 */
export type SaveState = { who: string; party: string; story: string; open: string[]; at: number; edited?: number };
export type Playthrough = { entries: PlayEntry[]; deleted: Record<string, number>; clearedAt: number; updatedAt: number; notesInAnswers?: boolean; state?: SaveState };

/** At most this many of each kind (choices, key items), newest kept: guide ticks never push out choices. */
export const PLAY_MAX = 20;
const capKinds = (list: PlayEntry[]) => {
  const n: Record<string, number> = {};
  return list.filter((e) => (n[e.kind] = (n[e.kind] || 0) + 1) <= PLAY_MAX);
};
export const PLAY_TEXT_MAX = 160;
/** What answers get: at most this many characters (choices first, then what was found, then the player's notes). */
export const PLAY_CONTEXT_MAX = 1200;
export const PLAYTHROUGH_EVENT = 'qc-playthrough';
export const OPEN_PLAYTHROUGH_EVENT = 'qc-open-playthrough';

export const SAVE_FIELD_MAX = 200;
export const SAVE_OPEN_MAX = 6;
const cleanField = (v: unknown, max = SAVE_FIELD_MAX) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
/** A save state from anywhere (the server's update, the account's copy, the panel): trimmed and capped, or null. */
export function cleanState(v: any, now = Date.now()): SaveState | null {
  if (!v || typeof v !== 'object') return null;
  const open = (Array.isArray(v.open) ? v.open : []).map((x: unknown) => cleanField(x, 120)).filter((x: string) => x.length >= 3).slice(0, SAVE_OPEN_MAX);
  const st: SaveState = { who: cleanField(v.who, 160), party: cleanField(v.party), story: cleanField(v.story), open, at: Number(v.at) || now, ...(Number(v.edited) ? { edited: Number(v.edited) } : {}) };
  return st.who || st.party || st.story || st.open.length ? st : null;
}
/** The player edits one line of the save (open: the whole list). Saved as theirs (`edited`). */
export function editState(p: Playthrough, patch: Partial<Pick<SaveState, 'who' | 'party' | 'story' | 'open'>>, now = Date.now()): Playthrough {
  const base: SaveState = p.state || { who: '', party: '', story: '', open: [], at: now };
  const st = cleanState({ ...base, ...patch, at: now, edited: now }, now);
  const { state: _old, ...rest } = p;
  return { ...rest, ...(st ? { state: st } : {}), updatedAt: now };
}
/** The update after an answer: replaces the save state (an older answer arriving late never wins over a newer edit). */
export function setState(p: Playthrough, next: unknown, askedAt: number, now = Date.now()): Playthrough {
  const st = cleanState({ ...(next as object), at: now }, now);
  if (!st || (p.state && Math.max(p.state.at, p.state.edited || 0) > askedAt)) return p;
  if (p.state?.edited) st.edited = p.state.edited;
  return { ...p, state: st, updatedAt: now };
}

export const emptyPlaythrough = (): Playthrough => ({ entries: [], deleted: {}, clearedAt: 0, updatedAt: 0 });
const clean = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, PLAY_TEXT_MAX);
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const newId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
/** The document id for a game: its name, lower case, letters and digits only. */
export const playKey = (game: string) => norm(game).replace(/\s+/g, '-').slice(0, 120) || 'unknown';

/** Add entries (newest first); the same text of the same kind isn't added twice. Capped at PLAY_MAX. */
export function addEntries(p: Playthrough, items: { kind: PlayKind; text: string; source: PlayEntry['source']; msgId?: string }[], now = Date.now()): Playthrough {
  const have = new Set(p.entries.map((e) => `${e.kind}:${norm(e.text)}`));
  const fresh: PlayEntry[] = [];
  for (const it of items) {
    const text = clean(it.text);
    const k = `${it.kind}:${norm(text)}`;
    if (text.length < 3 || have.has(k) || (it.kind !== 'choice' && it.kind !== 'found')) continue;
    have.add(k);
    fresh.push({ id: newId(), kind: it.kind, text, source: it.source, at: now, ...(it.msgId ? { msgId: it.msgId } : {}) });
  }
  if (!fresh.length) return p;
  return { ...p, entries: capKinds([...fresh, ...p.entries]), updatedAt: now };
}

export function editEntry(p: Playthrough, id: string, text: string, now = Date.now()): Playthrough {
  const t = clean(text);
  if (t.length < 2) return removeEntry(p, id, now);
  return { ...p, entries: p.entries.map((e) => (e.id === id ? { ...e, text: t, source: 'you', at: now } : e)), updatedAt: now };
}

export function removeEntry(p: Playthrough, id: string, now = Date.now()): Playthrough {
  return { ...p, entries: p.entries.filter((e) => e.id !== id), deleted: { ...p.deleted, [id]: now }, updatedAt: now };
}

/** What these answers noted is forgotten (their question and answer were deleted); everything else stays. */
export function forgetAnswers(p: Playthrough, msgIds: string[], now = Date.now()): Playthrough {
  const gone = p.entries.filter((e) => e.msgId && msgIds.includes(e.msgId));
  if (!gone.length) return p;
  return { ...p, entries: p.entries.filter((e) => !gone.includes(e)), deleted: { ...p.deleted, ...Object.fromEntries(gone.map((e) => [e.id, now])) }, updatedAt: now };
}

export function clearPlaythrough(p: Playthrough, now = Date.now()): Playthrough {
  return { ...emptyPlaythrough(), clearedAt: now, updatedAt: now, ...(p.notesInAnswers === false ? { notesInAnswers: false } : {}) };
}

/** Two copies of the same game's playthrough (this computer's and the account's): merged by entry id. */
export function mergePlaythrough(a: Playthrough, b: Playthrough): Playthrough {
  const clearedAt = Math.max(a.clearedAt || 0, b.clearedAt || 0);
  const deleted: Record<string, number> = { ...(a.deleted || {}) };
  for (const [id, at] of Object.entries(b.deleted || {})) deleted[id] = Math.max(deleted[id] || 0, at);
  const byId = new Map<string, PlayEntry>();
  for (const e of [...(a.entries || []), ...(b.entries || [])]) {
    if (deleted[e.id] || e.at < clearedAt) continue;
    const had = byId.get(e.id);
    if (!had || e.at > had.at) byId.set(e.id, e);
  }
  const newer = (a.updatedAt || 0) >= (b.updatedAt || 0) ? a : b;
  return {
    entries: capKinds([...byId.values()].sort((x, y) => y.at - x.at)),
    // Old deletions are dropped once nothing could bring the entry back (a month).
    deleted: Object.fromEntries(Object.entries(deleted).filter(([, at]) => at > Date.now() - 30 * 86_400_000)),
    clearedAt,
    updatedAt: Math.max(a.updatedAt || 0, b.updatedAt || 0),
    ...(newer.notesInAnswers === false ? { notesInAnswers: false } : {}),
    ...(() => {
      // The save state: the newer one (by when it was last updated or edited), unless it predates "Clear this game".
      const pick = [a.state, b.state].filter((x): x is SaveState => !!x && Math.max(x.at, x.edited || 0) >= clearedAt)
        .sort((x, y) => Math.max(y.at, y.edited || 0) - Math.max(x.at, x.edited || 0))[0];
      return pick ? { state: pick } : {};
    })(),
  };
}

/**
 * What a device saves to the account: its own copy, plus what another device added there since (audit B2, Dec 14
 * 2026: two devices on one game each wrote their whole copy, so the last one wiped the other's additions). This
 * device's own entries and deletions win: an entry it brought back with Undo stays back even though the account still
 * has its deletion. An entry the account has that this device never saw is kept, unless it predates a "Clear this game"
 * on either copy.
 */
export function mergeForWrite(mine: Playthrough, account: Playthrough | null): Playthrough {
  if (!account) return mine;
  const clearedAt = Math.max(mine.clearedAt || 0, account.clearedAt || 0);
  const have = new Set((mine.entries || []).map((e) => e.id));
  const known = new Set([...have, ...Object.keys(mine.deleted || {})]);
  const texts = new Set((mine.entries || []).map((e) => `${e.kind}:${norm(e.text)}`));
  const theirs = (account.entries || []).filter((e) => !known.has(e.id) && e.at >= clearedAt && !texts.has(`${e.kind}:${norm(e.text)}`));
  const deleted: Record<string, number> = {};
  for (const [id, at] of Object.entries(account.deleted || {})) if (!have.has(id)) deleted[id] = at;
  Object.assign(deleted, mine.deleted || {});
  const pick = [mine.state, account.state].filter((x): x is SaveState => !!x && Math.max(x.at, x.edited || 0) >= clearedAt)
    .sort((x, y) => Math.max(y.at, y.edited || 0) - Math.max(x.at, x.edited || 0))[0];
  const { state: _s, ...rest } = mine;
  return {
    ...rest,
    entries: capKinds([...(mine.entries || []).filter((e) => e.at >= clearedAt), ...theirs].sort((x, y) => y.at - x.at)),
    deleted: Object.fromEntries(Object.entries(deleted).filter(([, at]) => at > Date.now() - 30 * 86_400_000)),
    clearedAt,
    updatedAt: Math.max(mine.updatedAt || 0, account.updatedAt || 0),
    ...(pick ? { state: pick } : {}),
  };
}

/** What a question sends: choices first, then what was found, then the player's notes; at most PLAY_CONTEXT_MAX characters. */
export function playthroughForRequest(p: Playthrough | null | undefined, notes?: string): { choices: string[]; found: string[]; notes: string; state?: Omit<SaveState, 'at' | 'edited'> } | null {
  if (!p) return null;
  const st = p.state ? { who: p.state.who, party: p.state.party, story: p.state.story, open: p.state.open } : undefined;
  let room = PLAY_CONTEXT_MAX;
  const take = (list: string[]) => list.filter((t) => (room -= t.length + 3) >= 0);
  const choices = take(p.entries.filter((e) => e.kind === 'choice').map((e) => e.text));
  const found = take(p.entries.filter((e) => e.kind === 'found').map((e) => e.text));
  // The Notes are rich text: only their words go.
  const n = p.notesInAnswers === false ? '' : String(notes || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, Math.max(0, room));
  return choices.length || found.length || n || st ? { choices, found, notes: n, ...(st ? { state: st } : {}) } : null;
}

// ---- storage: this computer, and the account ----
const localKey = (owner: string, game: string) => `qc-playthrough:${owner}:${playKey(game)}`;

export function readLocal(owner: string, game: string): Playthrough {
  try {
    const raw = JSON.parse(localStorage.getItem(localKey(owner, game)) || 'null');
    return raw && Array.isArray(raw.entries) ? { ...emptyPlaythrough(), ...raw } : emptyPlaythrough();
  } catch {
    return emptyPlaythrough();
  }
}

export function writeLocal(owner: string, game: string, p: Playthrough): void {
  try {
    localStorage.setItem(localKey(owner, game), JSON.stringify(p));
  } catch {
    /* not remembered on this computer */
  }
}
