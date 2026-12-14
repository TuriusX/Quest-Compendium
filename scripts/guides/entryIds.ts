/**
 * Entry ids on a guide page (Dec 14 2026, Limgrave: two flagship runs each numbered their new entries "fl1", "fl2", so
 * the page had two "fl1" items. The page looks up an item's checked record and its tick by id, so Erdtree's Favor showed
 * the Spirit Calling Bell's lockout, and ticking one ticked the other).
 */

/** New entries renumbered past every id the page already has ("fl3", "fl4" after an existing "fl1", "fl2"). */
export function freshNewIds<T extends { entry: { id: string } }>(news: T[], taken: Iterable<string>): T[] {
  const used = new Set([...taken].map(String));
  let n = 0;
  for (const id of used) {
    const m = /^fl(\d+)$/.exec(id);
    if (m) n = Math.max(n, Number(m[1]));
  }
  return news.map((x) => {
    if (!used.has(x.entry.id)) { used.add(x.entry.id); return x; }
    do n++; while (used.has(`fl${n}`));
    used.add(`fl${n}`);
    return { ...x, entry: { ...x.entry, id: `fl${n}` } };
  });
}

const norm = (s: unknown) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/**
 * The record belongs to this entry: an entry with a name only takes a record of the same thing (names equal, or one
 * contains the other: "Spirit Calling Bell" / "Spirit Calling Bell & Lone Wolf Ashes"). An entry without a name (a
 * secret's text) keeps its record as before.
 */
export function recordFits(recordName: unknown, entryName: unknown): boolean {
  const a = norm(recordName), b = norm(entryName);
  if (!b || !a) return true;
  return a === b || a.includes(b) || b.includes(a);
}
