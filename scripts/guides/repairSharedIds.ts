/**
 * Guide pages where two entries share an id (owner, Dec 14 2026: "repair the shared ids on those 30 pages"). A flagship
 * run numbered its new entries "fl1", "fl2"… again on a page an earlier run had already given those ids (fixed for new
 * runs in entryIds.ts). Everything that finds an entry by id found the first: the walkthrough step, the fact record, the
 * translation, the owner's edits, the tick. So the second showed the first's record (Limgrave: Erdtree's Favor with Renna's
 * lockout) and the first's translated text, and ticking one ticked both.
 *
 * Repair, per page (published pages and staged copies):
 *   - the first entry with an id keeps it (what the page shows today); each later one gets a new id past the page's ids;
 *   - in the walkthrough, a second mention of that id (a later step, or the same step twice) becomes the new id;
 *   - in each translation (guides/{key}/i18n/{lang}), the matching occurrence in the same list is renamed the same way;
 *   - a fact record (gameRecords/{key}/records/area.{slug}.{id}) that is the renamed entry's, by name, moves to its id;
 *   - an owner or automatic edit (guideEdits) aimed at that id whose text is the renamed entry's follows it.
 * The page's updatedAt is left as it is, so the translations aren't redone (no cost). A renamed entry starts unticked
 * (its tick was shared with the other). Pictures chosen for an entry stay on the first.
 *
 *   npx tsx scripts/guides/repairSharedIds.ts                          what would change (reads only)
 *   npx tsx scripts/guides/repairSharedIds.ts --apply --backup DIR     every changed document saved to DIR first, then written
 *   options: --only KEY   one guide
 * The site shows it at the next publish.
 */
import fs from 'fs';
import path from 'path';
import { db, arg } from './common';
import { recordFits } from './entryIds';

const APPLY = arg('apply') === 'true';
const ONLY = arg('only') && arg('only') !== 'true' ? arg('only')! : '';
const BACKUP = arg('backup') && arg('backup') !== 'true' ? arg('backup')! : '';
const SECTIONS = ['items', 'secrets', 'enemies', 'shops', 'fights'] as const;
type Section = (typeof SECTIONS)[number];
type Rename = { section: Section; nth: number; from: string; to: string; name: string };

/** The renames a page needs: every entry after the first with an id gets a new one. */
export function planRenames(page: any): Rename[] {
  const all: { section: Section; nth: number; id: string; name: string }[] = [];
  for (const s of SECTIONS) {
    const seenHere = new Map<string, number>();
    for (const e of Array.isArray(page?.[s]) ? page[s] : []) {
      const id = String(e?.id || '');
      if (!id) continue;
      const nth = seenHere.get(id) || 0;
      seenHere.set(id, nth + 1);
      all.push({ section: s, nth, id, name: String(e?.name || e?.text || '').slice(0, 80) });
    }
  }
  const used = new Set(all.map((x) => x.id));
  let n = 0;
  for (const id of used) { const m = /^fl(\d+)$/.exec(id); if (m) n = Math.max(n, Number(m[1])); }
  const first = new Set<string>();
  const out: Rename[] = [];
  for (const x of all) {
    if (!first.has(x.id)) { first.add(x.id); continue; }
    do n++; while (used.has(`fl${n}`));
    used.add(`fl${n}`);
    // nth counts the entries with this id left in the list once the earlier renames are made (renames go in order).
    const before = out.filter((r) => r.section === x.section && r.from === x.id).length;
    out.push({ section: x.section, nth: x.nth - before, from: x.id, to: `fl${n}`, name: x.name });
  }
  return out;
}

/** A list with the nth occurrence (within that list) of an id renamed. */
export function renameNth<T extends { id?: unknown }>(list: T[] | undefined, id: string, nth: number, to: string): T[] | undefined {
  if (!Array.isArray(list)) return list;
  let k = -1;
  return list.map((e) => (e && String(e.id) === id && ++k === nth ? { ...e, id: to } : e));
}

const norm = (s: unknown) => String(s || '').toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * The walkthrough with one mention of `from` pointed at `to`: the step whose words name the renamed entry and not the
 * one keeping the id, when exactly one does; otherwise the mention numbered `skip` (0 = the first, in step order).
 */
export function renameInSteps(steps: any[] | undefined, from: string, to: string, skip: number, name = '', keptName = ''): any[] | undefined {
  if (!Array.isArray(steps)) return steps;
  const n = norm(name), k = norm(keptName);
  if (n && n !== k) {
    const words = (st: any) => norm([st?.title, st?.text, st?.tip, st?.warn].join(' '));
    const hits: number[] = [];
    let at = 0;
    steps.forEach((st) => (Array.isArray(st?.entries) ? st.entries : []).forEach((id: string) => {
      if (id !== from) return;
      const w = words(st);
      if (w.includes(n) && !(k && w.includes(k))) hits.push(at);
      at++;
    }));
    if (hits.length === 1 && at > 1) skip = hits[0];
  }
  let seen = 0;
  return steps.map((st) => {
    if (!Array.isArray(st?.entries)) return st;
    return { ...st, entries: st.entries.map((id: string) => (id === from && seen++ === skip ? to : id)) };
  });
}

async function main() {
  const guides = (await db().collection('guides').get()).docs.filter((d) => !ONLY || d.id === ONLY || d.id === `${ONLY}--next`);
  let pages = 0, renamed = 0, recMoved = 0, editsMoved = 0, trFixed = 0;
  const backup: Record<string, unknown> = {};
  const writes: (() => Promise<unknown>)[] = [];
  for (const g of guides) {
    const areas = await g.ref.collection('areas').get();
    const i18n = await g.ref.collection('i18n').get();
    const tr = new Map(i18n.docs.map((d) => [d.id, d.data() as any]));
    const trChanged = new Set<string>();
    const baseKey = g.id.replace(/--next$/, '');
    for (const a of areas.docs) {
      const page: any = a.data();
      const plan = planRenames(page);
      if (!plan.length) continue;
      pages++;
      console.log(`${g.id}/${a.id} (${page.status || '?'}):`);
      const next: any = {};
      for (const s of SECTIONS) if (Array.isArray(page[s])) next[s] = page[s];
      let steps = page.walkthrough;
      for (const r of plan) {
        renamed++;
        next[r.section] = renameNth(next[r.section], r.from, r.nth, r.to);
        // Mentions of the id in the walkthrough: the first stays with the entry that keeps it; the next one left goes to
        // this entry (so with three entries, the second and third mentions go to the second and third).
        const before = JSON.stringify(steps);
        const keptName = (page[r.section] || []).find((e: any) => String(e?.id) === r.from)?.name;
        steps = renameInSteps(steps, r.from, r.to, 1, r.name, keptName);
        const stepMoved = JSON.stringify(steps) !== before;
        console.log(`  ${r.section} "${r.name}": ${r.from} -> ${r.to}${stepMoved ? ' (and its walkthrough mention)' : ''}`);
        // Translations: the same occurrence in the same list.
        for (const [lang, t] of tr) {
          const ta = t?.areas?.[a.id];
          if (!ta || !Array.isArray(ta[r.section])) continue;
          const was = JSON.stringify(ta[r.section]);
          ta[r.section] = renameNth(ta[r.section], r.from, r.nth, r.to);
          if (JSON.stringify(ta[r.section]) !== was) { trChanged.add(lang); trFixed++; }
        }
        // The fact record, when it's the renamed entry's.
        if (g.id === baseKey) {
          const recs = db().collection('gameRecords').doc(baseKey).collection('records');
          const oldRef = recs.doc(`area.${a.id}.${r.from}`);
          const rec: any = (await oldRef.get()).data();
          if (rec && recordFits(rec.name, r.name) && !recordFits(rec.name, keptName)) {
            recMoved++;
            console.log(`    record area.${a.id}.${r.from} ("${rec.name}") moves to area.${a.id}.${r.to}`);
            backup[`gameRecords/${baseKey}/records/area.${a.id}.${r.from}`] = rec;
            writes.push(() => recs.doc(`area.${a.id}.${r.to}`).set({ ...rec, origin: { ...(rec.origin || {}), entry: r.to } }));
            writes.push(() => oldRef.delete());
          }
          // Edits aimed at the id whose text is the renamed entry's.
          const edits = await db().collection('guideEdits').where('key', '==', baseKey).where('slug', '==', a.id).get();
          const renamedEntry = (page[r.section] || []).filter((e: any) => String(e?.id) === r.from)[r.nth];
          for (const d of edits.docs) {
            const e: any = d.data();
            if (!String(e.path || '').includes(`#${r.from}`)) continue;
            const text = JSON.stringify(renamedEntry || {});
            const firstText = JSON.stringify((page[r.section] || []).find((x: any) => String(x?.id) === r.from) || {});
            const mine = (e.before && text.includes(e.before)) || (e.after && text.includes(e.after));
            const theirs = (e.before && firstText.includes(e.before)) || (e.after && firstText.includes(e.after));
            if (mine && !theirs) {
              editsMoved++;
              console.log(`    edit ${d.id} (${e.path}) follows it`);
              backup[`guideEdits/${d.id}`] = e;
              writes.push(() => d.ref.set({ path: String(e.path).replace(`#${r.from}`, `#${r.to}`) }, { merge: true }));
            }
          }
        }
      }
      backup[`guides/${g.id}/areas/${a.id}`] = page;
      // (updatedAt left as it is: the translations aren't redone.)
      writes.push(() => a.ref.update({ ...next, ...(page.walkthrough ? { walkthrough: steps } : {}) }));
    }
    for (const lang of trChanged) {
      backup[`guides/${g.id}/i18n/${lang}`] = (await g.ref.collection('i18n').doc(lang).get()).data();
      const areasNow = tr.get(lang).areas;
      writes.push(() => g.ref.collection('i18n').doc(lang).update({ areas: areasNow }));
    }
  }
  console.log(`\n${pages} page(s), ${renamed} entr${renamed === 1 ? 'y' : 'ies'} renamed, ${trFixed} translated entr${trFixed === 1 ? 'y' : 'ies'}, ${recMoved} record(s) moved, ${editsMoved} edit(s) moved; ${writes.length} write(s).`);
  if (!APPLY) { console.log('Dry run: nothing written (--apply --backup DIR to write).'); return; }
  if (!BACKUP) throw new Error('--apply needs --backup DIR (every changed document is saved there first)');
  fs.mkdirSync(BACKUP, { recursive: true });
  const file = path.join(BACKUP, `repairSharedIds-${Date.now()}.json`);
  fs.writeFileSync(file, JSON.stringify(backup));
  console.log(`Backup: ${file}`);
  for (const w of writes) await w();
  console.log('Written.');
}

if (process.argv[1] && /repairSharedIds/.test(process.argv[1])) main().then(() => process.exit(0), (e) => { console.error(e?.message || e); process.exit(1); });
