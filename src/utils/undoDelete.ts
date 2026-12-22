import { holdDeletes, recordDeletedMessages, releaseDeletes, UNDO_MS } from '../hooks/tabMerge';

/**
 * A question and answer being deleted, with Undo for 8 seconds (owner, Nov 20 2026, idea #10). One at a time: the next
 * delete makes the one before it final. It belongs to the account it was made in (review, Dec 21 2026): it's made final
 * there, whoever is signed in by then, and can only be undone there.
 */
export class UndoableDelete<T extends { ids: string[] }> {
  private pending: { d: T; uid: string | null; timer: ReturnType<typeof setTimeout> } | null = null;
  /** `onFinal`: Undo is over, and the deletion recorded for the account's other devices. */
  constructor(private onFinal: (d: T, uid: string | null, at: number) => void) {}

  start(d: T, uid: string | null): void {
    this.finish();
    holdDeletes(d.ids, uid);
    this.pending = { d, uid, timer: setTimeout(() => this.finish(), UNDO_MS) };
  }
  finish(): void {
    const p = this.take();
    if (!p) return;
    const now = Date.now();
    recordDeletedMessages(p.d.ids, now, p.uid);
    releaseDeletes(p.d.ids, p.uid);
    this.onFinal(p.d, p.uid, now);
  }
  /** What to put back; null when it's final already. */
  undo(uid: string | null): T | null {
    this.accountIs(uid);
    const p = this.take();
    if (p) releaseDeletes(p.d.ids, p.uid);
    return p ? p.d : null;
  }
  /** Someone else is signed in now: the account before keeps its delete, final. */
  accountIs(uid: string | null): void {
    if (this.pending && this.pending.uid !== uid) this.finish();
  }
  private take() {
    const p = this.pending;
    if (p) clearTimeout(p.timer);
    this.pending = null;
    return p;
  }
}
