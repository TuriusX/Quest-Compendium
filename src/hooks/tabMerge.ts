/**
 * Convergent tab merging for cloud sync. Pure logic (no Firebase, no React) so it can be unit-tested.
 *
 * Why this exists: the old merge treated a per-device "deleted tab ids" list (kept in localStorage) as a global fact and
 * used it to purge tabs from the SHARED cloud document. Two devices with different lists then overwrote each other forever
 * (a write war: one device uploads 0 tabs, the other uploads 4, repeat).
 *
 * Rules that make this safe:
 *  1. Deletions are timestamped "tombstones" stored IN the cloud document (`deletedTabs`), shared by every device.
 *  2. A tab is alive unless a tombstone exists that is at least as new as the tab's last activity (editing a tab after
 *     it was deleted brings it back).
 *  3. For a tab present on both sides, the one with the newer lastActive wins. Ties are broken deterministically, so the
 *     result is the same no matter which device runs the merge. Its conversation is never the price of that: messages only
 *     the other copy has are always kept (audit, Dec 21 2026: a PC ticking a step erased answers asked on the phone),
 *     each question with its answers (utils/answerFind.ts inTurns). A message goes only when its deletion is recorded.
 *  4. Tabs are ordered deterministically (createdAt, then id).
 *  5. A device uploads ONLY if the merged result differs from what the cloud already holds, so once every device agrees,
 *     nobody writes anymore.
 */
import type { ChatMessage, GameTab } from '../types';
import { otherAccounts } from '../utils/localTabs';
import { answerLinks, inTurns } from '../utils/answerFind';

// ---------- small helpers (moved here from useCloudSync.ts, which re-exports them) ----------

/** Deterministic JSON with sorted keys; ignores undefined. Stable across local objects and Firestore-returned objects. */
export function canonicalStringify(obj: any): string {
  if (obj === null || obj === undefined) return 'null';
  if (typeof obj !== 'object') return JSON.stringify(obj);
  if (Array.isArray(obj)) {
    return '[' + obj.map(item => (item === undefined ? 'null' : canonicalStringify(item))).join(',') + ']';
  }
  const keys = Object.keys(obj).filter(k => obj[k] !== undefined).sort();
  return '{' + keys.map(key => JSON.stringify(key) + ':' + canonicalStringify(obj[key])).join(',') + '}';
}

/** Firestore rejects `undefined`; a JSON round trip removes it. */
export function removeUndefinedFields<T>(obj: T): T {
  if (obj === null || obj === undefined) return obj;
  return JSON.parse(JSON.stringify(obj));
}

export function isLegacyWelcomeTab(tab: GameTab): boolean {
  if (!tab) return false;
  return tab.id === 'guest-welcome-compendium' || tab.name === 'Welcome, Explorer';
}

/** The Talk conversation kept per game (the newest): short replies, so this is a few kilobytes. */
export const TALK_KEEP = 40;

/** Both copies' Talk messages, by id, oldest first, the newest TALK_KEEP (a talk message is never edited after it's written). */
export function mergeTalk(a?: ChatMessage[], b?: ChatMessage[]): ChatMessage[] | undefined {
  if (!a?.length && !b?.length) return a || b;
  const byId = new Map<string, ChatMessage>();
  for (const m of [...(b || []), ...(a || [])]) if (m && m.id) byId.set(m.id, m);
  return [...byId.values()].sort((x, y) => (x.timestamp || 0) - (y.timestamp || 0) || (x.id < y.id ? -1 : 1)).slice(-TALK_KEEP);
}

function sanitizeTab(tab: GameTab): GameTab {
  const t: GameTab = { ...tab };
  if (t.talk) t.talk = t.talk.slice(-TALK_KEEP).map(({ audioBase64: _a, ...m }: any) => m);
  if (t.messages) {
    t.messages = t.messages.map(msg => {
      const m: any = { ...msg };
      if (m.audioBase64) delete m.audioBase64;
      if (m.imageUrl && m.imageUrl.length > 2000) delete m.imageUrl;
      if (m.bannerImageUrl && m.bannerImageUrl.length > 2000) delete m.bannerImageUrl;
      return m;
    });
  }
  if (t.activeSteamGame) {
    const g: any = { ...t.activeSteamGame };
    if (g.achievements) delete g.achievements;
    if (g.patchNotes) delete g.patchNotes;
    t.activeSteamGame = g;
  }
  return t;
}

/** What gets written to Firestore: heavy local-only data stripped, legacy welcome tab removed. */
export function sanitizeTabsForCloud(tabs: GameTab[]): GameTab[] {
  const list = Array.isArray(tabs) ? tabs : [];
  return removeUndefinedFields(list.filter(t => t && t.id && !isLegacyWelcomeTab(t)).map(sanitizeTab));
}

// ---------- tombstones ----------

/**
 * id -> time (ms) it was deleted: a tab's id, or a message's id (a deleted message: every copy drops it in the merge, so
 * a device still holding it can't put it back).
 */
export type Tombstones = Record<string, number>;

/** Deletions made while signed out or as a guest, and every account's before Dec 21 2026. An account's own: `_<uid>`. */
const TOMBSTONE_KEY = 'quest_tab_tombstones';
const LEGACY_DELETED_KEY = 'quest_deleted_tab_ids';
const TOMBSTONE_MAX_COUNT = 500;

export function cleanTombstones(raw: any): Tombstones {
  const out: Tombstones = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [id, ts] of Object.entries(raw)) {
      if (typeof ts === 'number' && isFinite(ts) && ts > 0) out[id] = ts;
    }
  }
  return out;
}

/** Keep the newest N. Deterministic (ties by id) so every device computes the same result. */
function capTombstones(t: Tombstones): Tombstones {
  const entries = Object.entries(t);
  if (entries.length <= TOMBSTONE_MAX_COUNT) return t;
  entries.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  return Object.fromEntries(entries.slice(0, TOMBSTONE_MAX_COUNT));
}

const tombstoneKey = (uid?: string | null) => (uid ? `${TOMBSTONE_KEY}_${uid}` : TOMBSTONE_KEY);

/**
 * This device's record of deletions, per account: on a shared PC one player's deletions must never remove another's
 * games. The list from before they were kept apart is taken over only when this is the PC's one account (whose they are
 * is unknown otherwise; what was uploaded is in the account's own record already).
 */
export function readTombstones(uid?: string | null): Tombstones {
  try {
    if (typeof window === 'undefined') return {};
    let raw = localStorage.getItem(tombstoneKey(uid));
    if (raw === null && uid && !otherAccounts(localStorage, uid).length) raw = localStorage.getItem(TOMBSTONE_KEY);
    return raw ? cleanTombstones(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

export function writeTombstones(t: Tombstones, uid?: string | null): void {
  try {
    if (typeof window !== 'undefined') localStorage.setItem(tombstoneKey(uid), JSON.stringify(capTombstones(cleanTombstones(t))));
  } catch { /* storage unavailable */ }
}

/** Both records in one: the newest time of each. */
export function newestOf(a: Tombstones, b: Tombstones): Tombstones {
  const out: Tombstones = { ...a };
  for (const [id, ts] of Object.entries(b)) out[id] = Math.max(out[id] || 0, ts);
  return out;
}
/** What a sync brought, added to this device's record. (Not written over it: something can be deleted while it ran.) */
export const addTombstones = (t: Tombstones, uid?: string | null): void => writeTombstones(newestOf(readTombstones(uid), t), uid);

/** Sent when something was deleted here: it's uploaded even when nothing else changed (useCloudSync). */
export const DELETIONS_EVENT = 'quest_deletions_changed';
const recordDeleted = (ids: string[], now: number, uid?: string | null): void => {
  writeTombstones(withDeleted(readTombstones(uid), ids, now), uid);
  try { window.dispatchEvent(new Event(DELETIONS_EVENT)); } catch { /* not in a window */ }
};

/** The record with these ids (tabs or messages) deleted now. */
export function withDeleted(t: Tombstones, ids: string[], now: number = Date.now()): Tombstones {
  return capTombstones({ ...t, ...Object.fromEntries(ids.map((id) => [id, now])) });
}

/** Call when the user deletes a tab. */
export function recordTombstone(tabId: string, now: number = Date.now(), uid?: string | null): void {
  recordDeleted([tabId], now, uid);
}

/** How long a deleted answer can be undone. */
export const UNDO_MS = 8000;
// Messages taken out of a conversation while Undo still shows (utils/undoDelete.ts): not recorded as deleted yet, but a
// sync in those seconds must not put them back from the other copy. Per account, each with the time it was taken out, and
// kept in the browser's storage too: an app closed in those seconds finishes the delete at the next start.
const undoable = new Map<string, Tombstones>();
const heldKey = (uid: string) => `quest_held_deletes_${uid}`;
function readHeld(uid?: string | null): Tombstones {
  let saved: Tombstones = {};
  try { if (uid) saved = cleanTombstones(JSON.parse(localStorage.getItem(heldKey(uid)) || '{}')); } catch { /* storage unavailable */ }
  return { ...saved, ...undoable.get(uid || '') };
}
function writeHeld(held: Tombstones, uid?: string | null): void {
  undoable.set(uid || '', held);
  try {
    if (!uid) return; // a guest's games aren't synced
    if (Object.keys(held).length) localStorage.setItem(heldKey(uid), JSON.stringify(held));
    else localStorage.removeItem(heldKey(uid));
  } catch { /* storage unavailable */ }
}
export const holdDeletes = (ids: string[], uid?: string | null, now: number = Date.now()): void => writeHeld({ ...readHeld(uid), ...Object.fromEntries(ids.map((id) => [id, now])) }, uid);
export const releaseDeletes = (ids: string[], uid?: string | null): void => writeHeld(Object.fromEntries(Object.entries(readHeld(uid)).filter(([id]) => !ids.includes(id))), uid);
export const heldDeletes = (uid?: string | null): string[] => Object.keys(readHeld(uid));
/** The account's deletes left behind by a closed app: recorded once nobody can undo them any more. Gives the time until the next one, if any. */
export function finishLeftDeletes(uid: string, now: number = Date.now()): number | null {
  const over = (at: number) => at + UNDO_MS + 2000 - now; // (the app that made it goes first)
  const held = Object.entries(readHeld(uid)), done = held.filter(([, at]) => over(at) <= 0).map(([id]) => id);
  if (done.length) { recordDeleted(done, now, uid); releaseDeletes(done, uid); }
  const left = held.filter(([id]) => !done.includes(id)).map(([, at]) => over(at));
  return left.length ? Math.min(...left) : null;
}

/** The old per-device list must never influence sync again (it caused the write war). */
export function dropLegacyDeletedList(): void {
  try {
    if (typeof window !== 'undefined') localStorage.removeItem(LEGACY_DELETED_KEY);
  } catch { /* ignore */ }
}

// ---------- merge ----------

export interface TabState {
  tabs: GameTab[];
  deleted: Tombstones;
  /** Message ids taken out on this device that can still be undone (heldDeletes): not shown here, and kept in the cloud until it's final. */
  removing?: string[];
}

export interface MergeOutcome {
  merged: TabState;
  /** The tabs for the cloud: merged, with what can still be undone. */
  upload: GameTab[];
  /** merged differs from what this device currently has: apply it locally */
  localChanged: boolean;
  /** merged differs from what the cloud currently has: upload it */
  cloudChanged: boolean;
  reason: string;
}

export const tabTime = (t: GameTab): number => {
  let maxMsg = 0;
  for (const list of [t.messages, t.talk]) {
    if (!Array.isArray(list)) continue;
    for (const m of list) {
      if (typeof m?.timestamp === 'number' && m.timestamp > maxMsg) {
        maxMsg = m.timestamp;
      }
    }
  }
  return Math.max(t.lastActive || 0, t.createdAt || 0, maxMsg);
};

const byOrder = (a: GameTab, b: GameTab): number =>
  (a.createdAt || 0) - (b.createdAt || 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** > 0 if `a` should win over `b`. Deterministic and symmetric. */
function compareVersions(a: GameTab, b: GameTab): number {
  const d = tabTime(a) - tabTime(b);
  if (d !== 0) return d;

  // If timestamps tie, prefer the tab with more messages (more conversation history)
  const aMsgs = a.messages?.length || 0;
  const bMsgs = b.messages?.length || 0;
  if (aMsgs !== bMsgs) return aMsgs - bMsgs;

  // Prefer tab with longer notes
  const aNotes = a.notes?.length || 0;
  const bNotes = b.notes?.length || 0;
  if (aNotes !== bNotes) return aNotes - bNotes;

  const sa = canonicalStringify(sanitizeTab(a));
  const sb = canonicalStringify(sanitizeTab(b));
  return sa === sb ? 0 : sa > sb ? 1 : -1;
}

/** Where each message is, on one side: its id -> the ids of the tabs that have it. */
function messageTabs(tabs: Map<string, GameTab>): Map<string, string[]> {
  const at = new Map<string, string[]>();
  for (const t of tabs.values()) for (const m of t.messages || []) if (m?.id) at.set(m.id, [...(at.get(m.id) || []), t.id]);
  return at;
}

/**
 * The winning copy with the messages only the other copy has, turn by turn in order of time. What answers what is read
 * from each copy before they're mixed: older answers only show it by where they stand. A message the winner's side has in
 * another tab was moved there (a side question filed in its own game, App.tsx asideMoved): not put back where it came from.
 */
function withMissingMessages(won: GameTab, other: GameTab, wonSide: Map<string, string[]>): GameTab {
  if (!Array.isArray(other.messages) || !other.messages.length) return won;
  const have = new Set((won.messages || []).map((m) => m.id));
  const missing = other.messages.filter((m) => m?.id && !have.has(m.id) && !wonSide.get(m.id)?.some((id) => id !== won.id));
  if (!missing.length) return won;
  const links = new Map([...answerLinks(other.messages), ...answerLinks(won.messages || [])]);
  return { ...won, messages: inTurns([...(won.messages || []), ...missing], links) };
}

/** Cloud copy won, but keep this device's heavy local-only extras (audio, full images, achievements). */
function enrichFromLocal(cloudTab: GameTab, localTab: GameTab): GameTab {
  const out: GameTab = { ...cloudTab };
  if (localTab.messages && out.messages) {
    const localMsgs = new Map(localTab.messages.map(m => [m.id, m]));
    out.messages = out.messages.map(cm => {
      const lm: any = localMsgs.get(cm.id);
      if (!lm) return cm;
      return {
        ...cm,
        audioBase64: lm.audioBase64 || (cm as any).audioBase64,
        imageUrl: cm.imageUrl && cm.imageUrl.length > 0 ? cm.imageUrl : lm.imageUrl,
        bannerImageUrl: cm.bannerImageUrl && cm.bannerImageUrl.length > 0 ? cm.bannerImageUrl : lm.bannerImageUrl,
      };
    });
  }
  if (localTab.activeSteamGame && out.activeSteamGame && localTab.activeSteamGame.appId === out.activeSteamGame.appId) {
    out.activeSteamGame = {
      ...out.activeSteamGame,
      achievements: localTab.activeSteamGame.achievements || out.activeSteamGame.achievements,
      patchNotes: localTab.activeSteamGame.patchNotes || out.activeSteamGame.patchNotes,
    };
  }
  return out;
}

/** The tab without messages that were deleted (by id, deleted after they were written). */
export function withoutDeletedMessages(tab: GameTab, deleted: Tombstones): GameTab {
  const gone = (m: ChatMessage) => !!m && deleted[m.id] !== undefined && deleted[m.id] >= (m.timestamp || 0);
  const msgs = Array.isArray(tab.messages) && tab.messages.some(gone);
  const talk = Array.isArray(tab.talk) && tab.talk.some(gone);
  if (!msgs && !talk) return tab;
  return { ...tab, ...(msgs ? { messages: tab.messages.filter(m => !gone(m)) } : {}), ...(talk ? { talk: tab.talk!.filter(m => !gone(m)) } : {}) };
}

/** Call when the user deletes messages from a conversation (recorded like a deleted tab, so it syncs). */
export function recordDeletedMessages(ids: string[], now: number = Date.now(), uid?: string | null): void {
  recordDeleted(ids, now, uid);
}

function isAlive(tab: GameTab, deleted: Tombstones): boolean {
  const ts = deleted[tab.id];
  return ts === undefined || tabTime(tab) > ts;
}

const view = (tabs: GameTab[]): string => canonicalStringify(sanitizeTabsForCloud(tabs).sort(byOrder));

export function mergeTabState(local: TabState, cloud: TabState): MergeOutcome {
  // 1. Tombstones: union, newest wins.
  const deleted = capTombstones(newestOf(cloud.deleted, local.deleted));

  // 2. Newest version of each tab.
  const chosen = new Map<string, GameTab>();
  const localById = new Map<string, GameTab>();
  for (const t of local.tabs || []) if (t && t.id && !isLegacyWelcomeTab(t)) localById.set(t.id, t);
  const cloudById = new Map<string, GameTab>();
  for (const t of cloud.tabs || []) if (t && t.id && !isLegacyWelcomeTab(t)) cloudById.set(t.id, t);

  const localAt = messageTabs(localById);
  const cloudAt = messageTabs(cloudById);

  for (const id of new Set([...localById.keys(), ...cloudById.keys()])) {
    const l = localById.get(id);
    const c = cloudById.get(id);
    if (l && !c) chosen.set(id, l);
    else if (c && !l) chosen.set(id, c);
    else if (l && c) {
      const won = compareVersions(l, c) >= 0
        ? withMissingMessages(l, c, localAt)
        : withMissingMessages(enrichFromLocal(c, l), l, cloudAt);
      // The Talk conversation: both copies' messages, whichever copy won (a talk on one device and an answer on another).
      const talk = mergeTalk(l.talk, c.talk);
      chosen.set(id, talk ? { ...won, talk } : won);
    }
  }

  // 3. Alive tabs, in a deterministic order, without deleted messages (a device that still had them would add them
  // back as "unsynced" otherwise).
  const removing = new Set(local.removing || []);
  const upload = [...chosen.values()].filter(t => isAlive(t, deleted)).map(t => withoutDeletedMessages(t, deleted)).sort(byOrder);
  // What can still be undone stays in the cloud: taken out there too, a device that has it would put it back, over and over.
  const mergedTabs = !removing.size ? upload
    : upload.map(t => (t.messages?.some(m => removing.has(m.id)) ? { ...t, messages: t.messages.filter(m => !removing.has(m.id)) } : t));
  const merged: TabState = { tabs: mergedTabs, deleted };

  // 4. Change detection. Compare the SANITIZED views so heavy local-only data never looks like a difference.
  const mergedView = view(mergedTabs);
  const localChanged = mergedView !== view(local.tabs || []) || canonicalStringify(deleted) !== canonicalStringify(local.deleted);
  // Ignore dead entries still sitting in the cloud array; only a real difference in the live view (or tombstones) needs a write.
  const cloudLive = (cloud.tabs || []).filter(t => t && t.id && !isLegacyWelcomeTab(t) && isAlive(t, deleted));
  const cloudChanged = (removing.size ? view(upload) : mergedView) !== view(cloudLive) || canonicalStringify(deleted) !== canonicalStringify(cloud.deleted);

  return {
    merged,
    upload,
    localChanged,
    cloudChanged,
    reason: `merged ${local.tabs?.length ?? 0} local + ${cloud.tabs?.length ?? 0} cloud tabs into ${mergedTabs.length}`,
  };
}

// ---------- safety net ----------

/** Last line of defence: if uploads ever run away again, stop instead of hammering Firestore. */
export class UploadGovernor {
  private stamps: number[] = [];
  private blockedUntil = 0;
  constructor(private maxUploads = 8, private windowMs = 10_000, private cooldownMs = 30_000) {}

  allow(now: number = Date.now()): boolean {
    if (now < this.blockedUntil) return false;
    this.stamps = this.stamps.filter(t => now - t < this.windowMs);
    if (this.stamps.length >= this.maxUploads) {
      this.blockedUntil = now + this.cooldownMs;
      return false;
    }
    this.stamps.push(now);
    return true;
  }
}
