/**
 * The new web app and the account (signed in only): the same game spaces as the desktop app and the old web app
 * (users/{uid}.tabs, src/hooks/useCloudSync.ts). A question asked here lands in that game's space, so it's in the
 * desktop app's conversation too, and the desktop's questions show here. Written the same safe way as the old app:
 * inside a transaction that reads the account's current copy and merges by tab and message (src/hooks/tabMerge.ts), so
 * another device's changes are never written over. Guests keep their games on this device only (webStore.ts).
 */
import { doc, getDoc, runTransaction } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { cleanTombstones, removeUndefinedFields, sanitizeTabsForCloud, withDeleted, type TabState } from '../hooks/tabMerge';
import type { ChatMessage, GameTab } from '../types';
import type { Game, Place, Turn } from './webApi';
import { erasedAt, tabFor, withTalk as withTalkShared, withTurn as withTurnShared } from '../utils/accountTurns';

export { erasedAt, tabFor };

/**
 * The account's game spaces, newest first (the desktop's and this app's), and the games deleted from it (Delete this
 * playthrough on any device: what this device still has from before then is dropped, never sent back).
 */
export async function cloudAccount(uid: string): Promise<{ tabs: GameTab[]; erased: Record<string, number> }> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    const data: any = snap.exists() ? snap.data() : {};
    const deleted = cleanTombstones(data.deletedTabs);
    const tabs: GameTab[] = (Array.isArray(data.tabs) ? data.tabs : []).filter((t: any) => t && t.id && t.name && (deleted[t.id] === undefined || (t.lastActive || 0) > deleted[t.id]));
    return { tabs: tabs.sort((a, b) => (b.lastActive || b.createdAt || 0) - (a.lastActive || a.createdAt || 0)), erased: data.erasedGames && typeof data.erasedGames === 'object' ? data.erasedGames : {} };
  } catch {
    return { tabs: [], erased: {} };
  }
}

export async function cloudTabs(uid: string): Promise<GameTab[]> {
  return (await cloudAccount(uid)).tabs;
}

/** A space's conversation as questions and answers (the last few). */
export function turnsOf(tab: GameTab, max = 20): Turn[] {
  const out: Turn[] = [];
  const msgs = (tab.messages || []).filter((m) => m && !m.aside && (m.role === 'user' || m.role === 'assistant'));
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    if (m.role !== 'user') continue;
    const a = msgs[i + 1]?.role === 'assistant' ? msgs[i + 1] : undefined;
    const q = String(m.text || '').trim();
    out.push({
      id: `c-${m.id}`,
      q: q || 'About your screenshot',
      at: m.timestamp || 0,
      ...(a && typeof a.text === 'string' && a.modelUsed !== 'Limit Reached' ? { answer: a.text, sources: a.sourceLinks, visual: a.visual, guideRefs: (a as any).guideRefs, ...(a.title ? { title: a.title } : {}), ...(Array.isArray(a.steps) && a.steps.length ? { steps: a.steps as any } : {}), ...((a as any).visualRef ? { visualRef: (a as any).visualRef } : {}), ...(a.modelUsed && a.modelUsed !== 'web' ? { model: String(a.modelUsed) } : {}) } : {}),
      ...(a && a.modelUsed === 'Limit Reached' ? { problem: { text: String(a.text || '') } } : {}),
    });
  }
  return out.filter((t) => t.answer || t.problem).slice(-max);
}

export function placeOf(tab?: GameTab): Place | null {
  return tab?.place?.name ? { ...tab.place } : null;
}

/**
 * The account's spaces with one question and its answer added to this game's space (made if there's none), and where
 * the player is now (src/utils/accountTurns.ts, shared with the server's copy for the Deck). Pure.
 */
export function withTurn(cloud: TabState, game: Game, turn: Turn, place: Place | null, now = Date.now()) {
  // The answer's heading and steps go too, so the desktop's quest log can set its Now from a question asked here.
  return withTurnShared(cloud, game, turn, place, now, { ...(turn.title ? { title: turn.title } : {}), ...(turn.steps?.length ? { steps: turn.steps as any } : {}), ...(turn.model ? { model: turn.model } : {}) });
}

/** This game's Talk conversation on the account. */
export function talkOf(tab?: GameTab): ChatMessage[] {
  return Array.isArray(tab?.talk) ? tab!.talk! : [];
}

/**
 * The account's spaces with Talk messages added to this game's space (made if there's none), or its Talk cleared
 * (`clear`: those ids, recorded as deleted so another device's copy doesn't bring them back). Pure.
 */
export function withTalk(cloud: TabState, game: Game, add: ChatMessage[], clear: string[] = [], now = Date.now()) {
  return withTalkShared(cloud, game, add, clear, now);
}

/** Talk messages saved to (or cleared from) this game's space on the account. Never throws. */
export async function saveTalkCloud(uid: string, game: Game, add: ChatMessage[], clear: string[] = []): Promise<void> {
  const ref = doc(db, 'users', uid);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const data: any = snap.exists() ? snap.data() : {};
      const now = Date.now();
      const gone = erasedAt(data.erasedGames, game);
      const fresh = add.filter((m) => (Number(m.timestamp) || now) > gone);
      if (!fresh.length && !clear.length) return;
      const r = withTalk({ tabs: Array.isArray(data.tabs) ? data.tabs : [], deleted: cleanTombstones(data.deletedTabs) }, game, fresh, clear, now);
      if (r.changed) tx.set(ref, removeUndefinedFields({ tabs: sanitizeTabsForCloud(r.tabs), deletedTabs: r.deleted, updatedAt: now }), { mergeFields: ['tabs', 'deletedTabs', 'updatedAt'] });
    });
  } catch (e: any) {
    console.warn('[web] Talk not saved to the account:', e?.message);
  }
}

/**
 * Adds one question and its answer to this game's space on the account. Returns the space's id. Never throws: a
 * failure only means this question stays on this device.
 */
export async function addTurn(uid: string, game: Game, turn: Turn, place: Place | null): Promise<string | null> {
  if (!turn.answer) return null;
  const ref = doc(db, 'users', uid);
  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const data: any = snap.exists() ? snap.data() : {};
      const now = Date.now();
      // Asked before the player deleted this playthrough: not brought back.
      if ((turn.at || now) <= erasedAt(data.erasedGames, game)) return null;
      const r = withTurn({ tabs: Array.isArray(data.tabs) ? data.tabs : [], deleted: cleanTombstones(data.deletedTabs) }, game, turn, place, now);
      if (r.changed) tx.set(ref, removeUndefinedFields({ tabs: sanitizeTabsForCloud(r.tabs), deletedTabs: r.deleted, updatedAt: now }), { mergeFields: ['tabs', 'deletedTabs', 'updatedAt'] });
      return r.id;
    });
  } catch (e: any) {
    console.warn('[web] not saved to the account:', e?.message);
    return null;
  }
}

/**
 * The account's spaces with one question and its answer taken out of this game's space (Delete under an answer). The
 * space's lastActive moves on, and `ids` are to be recorded as deleted (as the desktop's delete does). Pure.
 */
export function withoutTurn(tabs: GameTab[], game: Game, turnId: string, now = Date.now()): { tabs: GameTab[]; changed: boolean; ids: string[] } {
  const tab = tabFor(tabs, game);
  if (!tab) return { tabs, changed: false, ids: [] };
  const msgs = tab.messages || [];
  const drop = new Set<string>();
  if (turnId.startsWith('c-')) {
    const qid = turnId.slice(2);
    const i = msgs.findIndex((m) => m.id === qid);
    if (i >= 0) {
      drop.add(qid);
      if (msgs[i + 1]?.role === 'assistant') drop.add(msgs[i + 1].id);
    }
  } else {
    drop.add(`w${turnId}-q`);
    drop.add(`w${turnId}-a`);
  }
  const kept = msgs.filter((m) => !drop.has(m.id));
  if (kept.length === msgs.length) return { tabs, changed: false, ids: [] };
  return { tabs: tabs.map((t) => (t === tab ? { ...t, messages: kept, lastActive: now } : t)), changed: true, ids: [...drop] };
}

/** Deletes one question and its answer from this game's space on the account. Never throws. */
export async function removeTurnCloud(uid: string, game: Game, turnId: string): Promise<void> {
  const ref = doc(db, 'users', uid);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const data: any = snap.exists() ? snap.data() : {};
      const now = Date.now();
      const r = withoutTurn(Array.isArray(data.tabs) ? data.tabs : [], game, turnId, now);
      // Recorded as deleted too, or another device still holding the answer would put it back (tabMerge.ts).
      const deletedTabs = withDeleted(cleanTombstones(data.deletedTabs), r.ids, now);
      if (r.changed) tx.set(ref, removeUndefinedFields({ tabs: sanitizeTabsForCloud(r.tabs), deletedTabs, updatedAt: now }), { mergeFields: ['tabs', 'deletedTabs', 'updatedAt'] });
    });
  } catch (e: any) {
    console.warn('[web] not deleted from the account:', e?.message);
  }
}
