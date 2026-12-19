import assert from 'node:assert/strict';
import {test} from 'node:test';
import sharp from 'sharp';
import {IMAGE_LIMIT,IMAGE_RESERVE,IMAGE_OUTPUT,canReserve,imageCharge,imageMonth,reservePicture} from '../itemImageBudget';
import {allowedPictureUrl,groundedItem,verifiedArtwork,verifyCandidate} from '../itemImageCheck';
import {profileId} from '../itemLibrary';

// Serialize test transactions, just as Firestore does for a contended
// month document. There is no real account, network or model in these tests.
function fixture(){
  const rows=new Map<string,any>([['config/itemImageChecks',{enabled:true,limitMicros:IMAGE_LIMIT}]]);
  const doc=(s:string):any=>({path:s,collection:(child:string)=>doc(s+'/'+child),doc:(child:string)=>doc(s+'/'+child)});
  let tail=Promise.resolve();
  const db:any={collection:doc,doc,runTransaction:(fn:any)=>{
    const work=tail.then(()=>fn({
      getAll:async(...refs:any[])=>refs.map(r=>({exists:rows.has(r.path),get:(k:string)=>rows.get(r.path)?.[k]})),
      create:(ref:any,data:any)=>{assert.ok(!rows.has(ref.path));rows.set(ref.path,data)},
      set:(ref:any,data:any)=>rows.set(ref.path,data),
      update:(ref:any,data:any)=>rows.set(ref.path,{...rows.get(ref.path),...data})
    }));
    tail=work.catch(()=>undefined);
    return work;
  }};
  return {rows,db};
}
const date=Date.parse('2026-12-20T12:00:00Z');
const monthly='itemCheckMonths/'+imageMonth(date);
const metered={usageMetadata:{promptTokenCount:1300,candidatesTokenCount:80,thoughtsTokenCount:100}};

test('one monthly ceiling across simultaneous games, no duplicates or arbitrarily large overrides',async()=>{
  const {db,rows}=fixture();
  rows.set(monthly,{usedMicros:IMAGE_LIMIT-2*IMAGE_RESERVE});
  const requests=await Promise.all(Array.from({length:30},(_,i)=>reservePicture('game'+i,'Lens',date,db)));
  assert.equal(requests.filter(Boolean).length,2);
  assert.equal(rows.get(monthly).usedMicros,IMAGE_LIMIT);
  const finish=requests[0]!;
  await Promise.all([finish(metered,true),finish(metered,true)]);
  assert.equal(rows.get(monthly).usedMicros,IMAGE_LIMIT-IMAGE_RESERVE+imageCharge(metered));
  assert.equal(await reservePicture('game0','lens',date,db),undefined);
  assert.equal(await reservePicture('game3','Lens',date,db),undefined);
  assert.ok(await reservePicture('game0','lens',Date.parse('2027-01-01T00:00:00Z'),db));
  assert.equal(canReserve(true,2_000_000,IMAGE_LIMIT-1),false);
  for(const used of [NaN,-10,undefined,.4])assert.equal(canReserve(true,IMAGE_LIMIT,used),false);
});

test('same normalized name reserves once, a lost response never refunds, off switch and shared cards win',async()=>{
  const {db,rows}=fixture();
  const jobs=await Promise.all(['Moon','moon',' MOON '].map(s=>reservePicture('world',s,date,db)));
  assert.equal(jobs.filter(Boolean).length,1);
  await jobs.find(Boolean)!(undefined,false);
  assert.equal(rows.get(monthly).usedMicros,IMAGE_RESERVE);
  assert.equal(imageCharge({usageMetadata:{}}),IMAGE_RESERVE);
  rows.set('gameRecords/world/cards/'+profileId('Key'),{picHidden:true});
  assert.equal(await reservePicture('world','Key',date,db),undefined);
  rows.get('config/itemImageChecks').enabled=false;
  assert.equal(await reservePicture('world','Garden',date,db),undefined);
  rows.delete('config/itemImageChecks');
  assert.equal(await reservePicture('world','Another',date,db),undefined);
});

test('only the current search-backed action and a permitted source qualify',()=>{
  const steps=[{kind:'warning'},{kind:'step',pick:{name:'Moon'}},{kind:'step',pick:{name:'Key'}}];
  assert.equal(groundedItem(steps,['The Moon is here.']),'Moon');
  assert.equal(groundedItem(steps,['Moonveil and Key']),undefined);
  assert.equal(groundedItem([],['Moon']),undefined);
  assert.ok(allowedPictureUrl('https://bonus-action.com/guides/guide'));
  assert.ok(allowedPictureUrl('https://game.wiki.gg/wiki/Lens'));
  for(const url of ['http://bg3.wiki/x','https://example.com/x','https://bonus-action.com.other.com','https://bg3.wiki:8443/a','https://user@bg3.wiki/'])assert.equal(allowedPictureUrl(url,true),false);
  const row={ok:true,confidence:'high',matchesGame:true,kind:'pickup',label:'Key',itemBox:[200,220,440,600]};
  for(const patch of [{matchesGame:false},{kind:'scene'},{label:'Key +1'},{confidence:'low'},{itemBox:[0,0,1000,1000]}])
    assert.equal(verifiedArtwork('Key',{...row,...patch},Buffer.alloc(1)),undefined);
});

test('one timed model request with no search tool, full reservation kept on timeout and no retry',async()=>{
  const {db,rows}=fixture();
  const bytes=await sharp({create:{width:300,height:180,channels:3,background:'black'}}).png().toBuffer();
  let calls=0,saves=0;
  const run=(name:string,fail:boolean)=>verifyCandidate('World',name,bytes,()=>({models:{generateContent:async(r:any)=>{
    calls++;
    assert.equal(r.config.maxOutputTokens,IMAGE_OUTPUT);
    assert.equal(r.config.httpOptions.retryOptions.attempts,1);
    assert.equal(r.config.tools,undefined);
    assert.ok(r.contents[0].parts[1].inlineData.data);
    if(fail)throw Error('timeout');
    return {...metered,text:JSON.stringify({ok:true,matchesGame:true,confidence:'high',kind:'icon',label:name})};
  }}} as any),()=>reservePicture('world',name,date,db),async()=>{saves++;return true});
  await assert.rejects(run('Blade',true),/timeout/);
  await run('Blade',false);
  assert.equal(calls,1);
  assert.equal(rows.get(monthly).usedMicros,IMAGE_RESERVE);
  await run('Key',false);
  assert.equal(saves,1);
  assert.equal(rows.get(monthly).usedMicros,IMAGE_RESERVE+imageCharge(metered));
});
