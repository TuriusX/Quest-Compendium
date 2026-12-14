/** The nightly writers share the same per-area switch as the illustrated publisher.
 * Only live English sources are locked. A --next draft is still free to gather evidence. */
import { createHash } from 'node:crypto';
import { catalog, type Step } from './catalog';
import { activeChapter } from './actOne';

export function lockedEdition(key: string, slug: string) {
  return catalog.find(e => e.book.key === key && e.book.slug === slug && process.env[e.flag] === '1') ?? activeChapter(key, slug);
}

type Edit = { key: string; slug: string; page: string; path: string };
export function lockedEdit(edits: Edit[]) {
  // A move can start on an ordinary page and end on a locked one. Hold both halves.
  return edits.find(e => e.page === 'area' && /^walkthrough(\/|$)/.test(e.path) && lockedEdition(e.key, e.slug));
}

export function splitCorrections<T extends {g: {entryKind: string; area: string}}>(key: string, candidates: T[]) {
  const held: T[] = [], ready: T[] = [];
  for (const c of candidates) {
    if (c.g.entryKind === 'step' && lockedEdition(key, c.g.area)) held.push(c);
    else ready.push(c);
  }
  return { held, ready };
}

type Source = 'automatic edit' | 'player correction' | 'rebuild' | 'restructure';
type Target = { key: string; slug: string };
type Input = { col: 'correctionGroups' | 'contributions'; id: string };
type Page = { walkthrough?: Step[]; status?: string; flagship?: unknown; sources?: unknown[] };
const steps = (a: Page) => (a.walkthrough || []).map(({id, title, text, tip, warn}) =>
  ({ id, title, text: text || '', tip: tip || '', warn: warn || '' }));

// A stable ID de-duplicates retries, including after a reviewer has closed the proposal.
// Keep the payload out of notifications. It can include proposed text and source quotes.
export const reviews = (db: FirebaseFirestore.Firestore) => db.collection('system/illustratedReviews/proposals');
export async function hold(db: FirebaseFirestore.Firestore, { key, slug }: Target, source: Source, proposal: unknown, input?: Input) {
  const edition = lockedEdition(key, slug);
  if (!edition) throw Error('Expected an enabled illustrated area');
  const detail = JSON.stringify(proposal);
  const id = createHash('sha256').update(JSON.stringify([key, slug, source, edition.reviewed, detail, input])).digest('hex');
  const ref = reviews(db).doc(id);
  await db.runTransaction(async tx => {
    const existing = await tx.get(ref);
    if (existing.exists) return;
    if (input) {
      // A later moderator decision takes precedence over an earlier research run.
      const current = (await tx.get(db.collection(input.col).doc(input.id))).data();
      const allowed = input.col === 'contributions' ? ['checked', 'unconfirmed'] : ['verified'];
      if (!allowed.includes(current?.status)) throw Error('Correction changed during editorial review');
    }
    const at = Date.now();
    tx.create(ref, { key, slug, source, detail, at, status: 'pending', ...(input ? {input} : {}) });
    // Do not retry the same input nightly or tell the player their edit is already live.
    if (input) tx.update(db.collection(input.col).doc(input.id), {
      editorialReview: id, ...(input.col === 'contributions' ? {status:'editorial'} : {}),
    });
  });
  return id;
}

/** Record a decision AFTER manual review. Never apply generated text. */
export async function closeReview(db: FirebaseFirestore.Firestore, id: string, status: 'applied' | 'dismissed') {
  const ref = reviews(db).doc(id);
  await db.runTransaction(async tx => {
    const row = (await tx.get(ref)).data();
    if (row?.status !== 'pending') throw Error('No pending proposal with this ID');
    const input: Input | undefined = row.input;
    const at = Date.now();
    if (input && ['contributions','correctionGroups'].includes(input.col)) {
      const source = db.collection(input.col).doc(input.id);
      const old = (await tx.get(source)).data();
      if (old?.editorialReview === id && old.status === (input.col === 'contributions' ? 'editorial' : 'verified')) {
        tx.update(source, { status, updatedAt:at, ...(status === 'applied' ? {appliedAt:at} : {}) });
      }
    }
    tx.update(ref, {status, decidedAt:at});
  });
}

/** Compare raw live and proposed steps here. Owner edits overlay both at publish, where
 * the independent, stricter post-edit fingerprint check still applies. */
export async function holdReplacement(db: FirebaseFirestore.Firestore, key: string, slug: string, live: Page, next: Page) {
  if (live?.status !== 'published' || !lockedEdition(key, slug)) return false;
  const before = steps(live), after = steps(next);
  if (JSON.stringify(before) === JSON.stringify(after) && !!live.flagship === !!next.flagship) return false;
  await hold(db, {key, slug}, 'rebuild', { before, after, sources: next.sources || [], flagship: !!next.flagship });
  return true;
}

export async function pendingLine(db: FirebaseFirestore.Firestore) {
  const found = await reviews(db).where('status', '==', 'pending').select('key', 'slug', 'source').limit(11).get();
  if (!found.size) return '';
  const pages = new Set(found.docs.slice(0,10).map(d => {
    const p = d.data();
    return `${p.key}/${p.slug} (${p.source})`;
  }));
  return `📖 Illustrated guides awaiting review — ${found.size > 10 ? '10+' : found.size} pending. ${[...pages].join(', ')}. Run npm run guides:review to inspect.`;
}
