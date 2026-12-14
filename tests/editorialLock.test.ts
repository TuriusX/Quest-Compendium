import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { catalog, type Step } from '../scripts/guides/illustrated/catalog';
import { closeReview, hold, holdReplacement, lockedEdit, lockedEdition, pendingLine, splitCorrections } from '../scripts/guides/illustrated/editorial';

// No model, credentials or network. Emulate just the transactional store and summary projection.
function memory() {
  const rows = new Map<string, any>();
  const snap = (ref:string) => ({exists:rows.has(ref), data:() => rows.get(ref)});
  const db = {
    collection: (path:string) => ({
      doc: (id:string) => path + '/' + id,
      where: (field:string, op:string, value:string) => ({
        select: (...fields:string[]) => ({limit: (n:number) => ({ get: async () => {
          assert.equal(op, '==');
          const docs = [...rows].filter(([ref, r]) => ref.startsWith(path + '/') && r[field] === value)
            .slice(0,n).map(([,r]) => ({data:()=>Object.fromEntries(fields.map(f=>[f,r[f]]))}));
          return {docs, size:docs.length};
        }})}),
      }),
    }),
    runTransaction: async (work:any) => work({
      get: async (ref:string) => snap(ref),
      create: (ref:string, data:any) => {assert(!rows.has(ref)); rows.set(ref, data);},
      update: (ref:string, data:any) => {assert(rows.has(ref)); rows.set(ref,{...rows.get(ref),...data});},
    }),
  } as unknown as FirebaseFirestore.Firestore;
  return { db, rows };
}

test('one enabled area, both directions of a move, and a mixed correction batch', () => {
  const [bg, er] = catalog;
  process.env[bg.flag] = '0';
  process.env[er.flag] = '1';
  const {key,slug} = er.book;
  assert(!lockedEdition(bg.book.key,bg.book.slug));
  assert(!lockedEdition(key+'--next',slug));
  assert(!lockedEdition('other-game',slug));
  const edit = {key, slug, page:'area', path:'walkthrough/#w3/text'};
  const other = {...edit,slug:'stormveil-castle'};
  assert.equal(lockedEdit([edit,other]),edit);
  assert.equal(lockedEdit([other,edit]),edit);
  assert(!lockedEdit([other,{...edit,page:'entity'},{...edit,path:'items/#fl1/name'}]));
  const fixes = [{g:{entryKind:'step',area:slug}},{g:{entryKind:'step',area:other.slug}},{g:{entryKind:'item',area:slug}}];
  assert.deepEqual(splitCorrections(key,fixes),{held:[fixes[0]],ready:fixes.slice(1)});
  process.env[er.flag]='0';
  assert.deepEqual(splitCorrections(key,fixes).ready,fixes);
});

for (const e of catalog) test(e.book.slug + ' keeps its walkthrough and queues changes only once',async () => {
  const {db,rows} = memory();
  const {key,slug} = e.book;
  const walkthrough: Step[] = JSON.parse(fs.readFileSync('tests/fixtures/illustrated/'+slug+'.json','utf8'));
  const live = {status:'published',walkthrough,flagship:true};
  const original = structuredClone(live);
  process.env[e.flag]='1';
  const review = (steps:Step[]) => holdReplacement(db,key,slug,live,{...live,walkthrough:steps});
  assert(!await review(structuredClone(walkthrough)));
  assert.equal(await pendingLine(db),'');
  for (const field of ['id','title','text','tip','warn']) {
    const changed = structuredClone(walkthrough);
    changed[0][field] = 'private candidate';
    assert(await review(changed));
    assert(await review(changed));
  }
  assert(await review([]));
  assert(await review([...walkthrough].reverse()));
  assert(await holdReplacement(db,key,slug,live,{walkthrough}));
  assert.deepEqual(live,original);
  assert.equal(rows.size,8);
  const line = await pendingLine(db);
  assert(line.includes(slug) && line.includes('8 pending') && !line.includes('private candidate'));
  const unavailable = {collection:db.collection, runTransaction:async()=>{throw Error('offline');}} as any;
  await assert.rejects(holdReplacement(unavailable,key,slug,live,{}), /offline/);
  assert.deepEqual(live,original);
  process.env[e.flag]='0';
  assert(!await review([]));
});

test('pending through the next night, closed once, no replay and no stale decisions',async () => {
  const {db,rows}=memory();
  const e=catalog[1];
  process.env[e.flag]='1';
  const input={col:'contributions' as const,id:'A'};
  rows.set('contributions/A',{status:'checked'});
  const submit=()=>hold(db,e.book,'automatic edit',{after:'proposed'},input);
  const id=await submit();
  assert.equal(rows.get('contributions/A').status,'editorial');
  assert.equal(await submit(),id);
  assert.match(await pendingLine(db),/1 pending/);
  await closeReview(db,id,'dismissed');
  assert.equal(rows.get('contributions/A').status,'dismissed');
  await assert.rejects(hold(db,e.book,'automatic edit',{after:'stale'},input),/Correction changed/);
  await assert.rejects(closeReview(db,id,'applied'),/No pending/);
  await submit();
  assert.equal(await pendingLine(db),'');
  const group={col:'correctionGroups' as const,id:'B'};
  rows.set('correctionGroups/B',{status:'verified'});
  const first=await hold(db,e.book,'player correction',{after:'first'},group);
  const second=await hold(db,e.book,'player correction',{after:'second'},group);
  await closeReview(db,first,'dismissed');
  assert.equal(rows.get('correctionGroups/B').status,'verified');
  await closeReview(db,second,'applied');
  assert.equal(rows.get('correctionGroups/B').status,'applied');
  assert.equal(await pendingLine(db),'');
  for (let i=0; i<12; i++) await hold(db,e.book,'rebuild',{after:'candidate '+i});
  assert.match(await pendingLine(db),/10\+ pending/);
});
