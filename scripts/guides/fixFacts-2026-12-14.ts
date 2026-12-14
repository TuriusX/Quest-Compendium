/**
 * Two public guide errors found by Codex's product review (Dec 14 2026), checked against sources:
 *
 * 1. Baldur's Gate 3, Nautiloid: the Everburn Blade's "Worth it here" line says "an extra 2d4 fire damage"; it's 1d4
 *    (bg3.wiki/wiki/Everburn_Blade: 2d6 slashing + 1d4 fire). The line lives in the worth list
 *    (gameRecords/baldur-s-gate-3/worth/nautiloid) and the record it was laid over (records/area.nautiloid.x1); both
 *    are corrected, so a re-import keeps the right number.
 * 2. Elden Ring, Limgrave: the walkthrough sent the player to Renna (step 1) before they have Torrent (step 3), though
 *    she only appears once you have Torrent; and it had them give Boc his needle (step 2) before saying how to get the
 *    needle or that Boc is only at the cave once freed from the bush (step 3). Owner edits (guideEdits, laid over the
 *    page at publish, so a rebuild can't undo them) move the Renna visit after Gatefront with the Roundtable Hold
 *    option if she's missed (pcgamer.com/elden-ring-spirit-calling-bell-location), and put the needle step in order
 *    (pcgamer.com/elden-ring-boc-quest). Erdtree's Favor showing Renna's lockout was two items sharing the id "fl1";
 *    publish.ts no longer gives an item another thing's record (entryIds.ts), so it needs no data change.
 *
 *   npx tsx scripts/guides/fixFacts-2026-12-14.ts            shows what would change (reads only)
 *   npx tsx scripts/guides/fixFacts-2026-12-14.ts --apply    writes it (the site shows it at the next publish)
 *
 * 3. Baldur's Gate 3, Nautiloid w4: the Gold Key and the Eldritch Rune are on two bodies, and the reliquary is beside
 *    Shadowheart's pod (bg3.wiki); found reviewing the illustrated-guide pilot.
 *
 * Each change checks the text it replaces is still there; one that's already been made is skipped, and one whose text
 * has changed some other way is reported and left alone.
 */
import { db, arg } from './common';

const APPLY = arg('apply') === 'true';

type Edit = { key?: string; slug: string; path: string; before: string; after: string; label: string };
const EDITS: Edit[] = [
  // Nautiloid w4 (Astra's illustrated-guide review, Dec 14 2026; bg3.wiki Escape the Nautiloid and Gold Key pages): the
  // Gold Key and the Eldritch Rune are on two bodies (X 31 and X 62, Y -355), and the reliquary is beside Shadowheart's pod.
  {
    key: 'baldur-s-gate-3', slug: 'nautiloid', path: 'walkthrough/#w4/text', label: 'Gold Key and Eldritch Rune on two bodies',
    before: 'and instead head east into the adjoining room to loot an Eldritch Rune and a Gold Key from a Dead Thrall.',
    after: 'and instead head east into the adjoining room. The dead thrall near the entrance carries the Gold Key; keep going past the standing pod and search the body at the far east end for the Eldritch Rune.',
  },
  {
    key: 'baldur-s-gate-3', slug: 'nautiloid', path: 'walkthrough/#w4/tip', label: 'The reliquary is beside the pod',
    before: 'In the room east of the pod, the Gold Key unlocks the nearby Elaborate Reliquary Chest,',
    after: 'The Gold Key from the room east of the pod unlocks the Elaborate Reliquary beside Shadowheart\'s pod,',
  },
  {
    slug: 'limgrave', path: 'walkthrough/#w1/text', label: 'Renna after Torrent (moved to Gatefront)',
    before: 'Before leaving the area, you can return to the Church of Elleh at night to meet Renna on the crumbling walls, or head down to the southwest beach southeast of Coastal Cave to find a Nomadic Merchant by his campfire.',
    after: 'Before leaving the area, you can head down to the southwest beach southeast of Coastal Cave to find a Nomadic Merchant by his campfire.',
  },
  {
    slug: 'limgrave', path: 'walkthrough/#w1/warn', label: 'Renna after Torrent (warning moved to Gatefront)',
    before: 'Renna appears on the church walls only at night; failing to speak with her there risks missing the Spirit Calling Bell and Lone Wolf Ashes.',
    after: 'The mounted Tree Sentinel on the road by the church hits far harder than anything else nearby; come back for him once you are stronger.',
  },
  {
    slug: 'limgrave', path: 'walkthrough/#w2/text', label: 'Sewing Needle before Boc',
    before: 'You can also give the needle to Boc at the cave entrance so he can alter garments for you in future regions.',
    after: 'Inside Coastal Cave, defeat the two Demi-Human Chiefs at the end to get the Sewing Needle and the Tailoring Tools. Boc waits at the cave entrance only once you have freed him from the talking bush southeast of Agheel Lake North (next step); come back then and give him the needle so he can alter garments for you in future regions.',
  },
  {
    slug: 'limgrave', path: 'walkthrough/#w3/text', label: 'Renna after Torrent (at Gatefront)',
    before: 'Rest at the Gatefront Site of Grace to meet Melina, who grants you the Spectral Steed Whistle for Torrent and unlocks leveling up.',
    after: 'Rest at the Gatefront Site of Grace to meet Melina, who grants you the Spectral Steed Whistle for Torrent and unlocks leveling up. With Torrent, return to the Church of Elleh, rest until night and talk to Renna on the crumbling walls for the Spirit Calling Bell and Lone Wolf Ashes. If she has stopped appearing, the Twin Maiden Husks at Roundtable Hold sell both once Melina has taken you there.',
  },
];

const at = (o: any, path: string): unknown => path.split('/').reduce((x: any, seg) => (x == null ? x : seg.startsWith('#') ? (Array.isArray(x) ? x.find((y: any) => y && String(y.id) === seg.slice(1)) : undefined) : x[seg]), o);

async function ownerEdits() {
  for (const e of EDITS) {
    const key = e.key || 'elden-ring';
    const page = (await db().collection('guides').doc(key).collection('areas').doc(e.slug).get()).data();
    const live = (await db().collection('guideEdits').where('key', '==', key).where('slug', '==', e.slug).where('status', '==', 'live').get()).docs.map((d) => d.data() as any);
    const field = String(at(page, e.path) ?? '');
    const made = live.some((x) => x.path === e.path && x.after === e.after) || field.includes(e.after);
    if (made) { console.log(`  skip (already made): ${e.slug} ${e.path}`); continue; }
    if (!field.includes(e.before)) { console.log(`  LEFT ALONE (text changed): ${e.slug} ${e.path}: "${field.slice(0, 160)}"`); continue; }
    console.log(`  ${APPLY ? 'edit' : 'would edit'}: ${e.slug} ${e.path}\n    - ${e.before}\n    + ${e.after}`);
    if (APPLY) await db().collection('guideEdits').add({ key, slug: e.slug, page: 'area', lang: 'en', path: e.path, before: e.before, after: e.after, label: `${e.label} (Codex review, Dec 14 2026)`, status: 'live', by: 'owner', createdAt: Date.now() });
  }
}

async function everburn() {
  const key = 'baldur-s-gate-3';
  const fix = (s: unknown) => String(s ?? '').replace(/\b2d4 fire damage\b/, '1d4 fire damage');
  const worthRef = db().collection('gameRecords').doc(key).collection('worth').doc('nautiloid');
  const worth: any = (await worthRef.get()).data();
  const entries: any[] = Array.isArray(worth?.entries) ? worth.entries : [];
  const i = entries.findIndex((x) => /everburn blade/i.test(String(x?.name || '')));
  if (i < 0) console.log('  LEFT ALONE: no Everburn Blade in worth/nautiloid');
  else if (!/2d4 fire/.test(String(entries[i].fields?.why || ''))) console.log(`  skip (already right): worth/nautiloid: "${entries[i].fields?.why}"`);
  else {
    console.log(`  ${APPLY ? 'edit' : 'would edit'}: worth/nautiloid Everburn Blade fields.why\n    - ${entries[i].fields.why}\n    + ${fix(entries[i].fields.why)}`);
    if (APPLY) { const next = entries.slice(); next[i] = { ...next[i], fields: { ...next[i].fields, why: fix(next[i].fields.why) } }; await worthRef.set({ entries: next }, { merge: true }); }
  }
  const recRef = db().collection('gameRecords').doc(key).collection('records').doc('area.nautiloid.x1');
  const rec: any = (await recRef.get()).data();
  if (!rec) console.log('  LEFT ALONE: no record area.nautiloid.x1');
  else if (!/2d4 fire/.test(String(rec.fields?.why || ''))) console.log(`  skip (already right): records/area.nautiloid.x1: "${rec.fields?.why}"`);
  else {
    console.log(`  ${APPLY ? 'edit' : 'would edit'}: records/area.nautiloid.x1 fields.why\n    - ${rec.fields.why}\n    + ${fix(rec.fields.why)}`);
    if (APPLY) await recRef.set({ fields: { why: fix(rec.fields.why) }, updatedAt: Date.now() }, { merge: true });
  }
}

console.log(APPLY ? 'Applying the Dec 14 corrections:' : 'Dry run (nothing written; --apply to write):');
await everburn();
await ownerEdits();
process.exit(0);
