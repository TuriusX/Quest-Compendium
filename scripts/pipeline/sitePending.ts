/**
 * "The website needs publishing": one marker for everything that changes live guide pages between publishes
 * (system/editor.dirtyAt, newer than system/editor.publishedAt). The owner's editor, picture tools and undo set it on
 * the server (ownerEditor.ts markSiteDirty); the flagship and core programmes set it here.
 *
 * Owner, Dec 14 2026: "I approve removing the redundant scheduled flagship website publish. Have the 9 a.m. pipeline
 * handle publication instead. Please ensure flagship changes explicitly mark the website as needing publication, and
 * only clear that pending status after a successful Netlify deployment." The 3 a.m. flagship job's own publish ran
 * out of memory every day (exit 137, its 2 GiB job), so its pages went out with the 9 a.m. run anyway.
 *
 * Clearing writes publishedAt = the dirtyAt read BEFORE the publish, so a change marked while the site was being
 * built stays pending for the next run.
 */

export type SiteState = { dirtyAt?: number; publishedAt?: number; dirtyBy?: string };

type Db = { collection: (c: string) => { doc: (d: string) => { get: () => Promise<{ data: () => any }>; set: (v: any, o: { merge: boolean }) => Promise<unknown> } } };
const ref = (db: Db) => db.collection('system').doc('editor');

/** Something on the site changed since the last deploy. */
export function sitePending(s: SiteState | undefined): boolean {
  return Number(s?.dirtyAt || 0) > Number(s?.publishedAt || 0);
}

/** What to write after a publish attempt: only after Netlify deployed, and only up to what was pending before it. */
export function afterPublish(before: SiteState | undefined, deployed: boolean): Pick<SiteState, 'publishedAt'> | null {
  return deployed && sitePending(before) ? { publishedAt: Number(before!.dirtyAt) } : null;
}

export async function readSiteState(db: Db): Promise<SiteState> {
  return ((await ref(db).get()).data() || {}) as SiteState;
}

/** Mark the website as needing publication; the next daily pipeline run publishes and deploys it. */
export async function markSitePending(db: Db, by: string, now = Date.now()): Promise<void> {
  await ref(db).set({ dirtyAt: now, dirtyBy: by }, { merge: true });
}

/** After a publish attempt: clear the pending mark only when Netlify deployed. True when it was cleared. */
export async function settlePublish(db: Db, before: SiteState, deployed: boolean): Promise<boolean> {
  const u = afterPublish(before, deployed);
  if (u) await ref(db).set(u, { merge: true });
  return !!u;
}
