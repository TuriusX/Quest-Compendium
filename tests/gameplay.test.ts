import {test} from 'node:test';
import assert from 'node:assert/strict';
import {needsEvidence, hasEvidence, checkDraft, evidenceError} from '../answerEvidence';
import {PRO_RULES} from '../searchPolicy';
import {extractSteps} from '../steps';
import {cases,review} from '../scripts/evals/gameplay';
import {questionType} from '../src/utils/questionType';
import {collectStream} from '../answerStream';
import {reviewedItems} from '../guideErrata';

const log = (body:string, ...steps:object[]) => body+'\n<qc-steps>'+JSON.stringify(steps)+'</qc-steps>';
const response = (query:string,uri:string) => ({candidates:[{groundingMetadata:{
  webSearchQueries:[query], groundingChunks:[{web:{uri}}]
}}]});
const good = response('game route','https://example.org/route');
const bad = response('game route','');

test('progression, new releases and missed quest consequences require evidence, normal lookups can stream',()=>{
  for(const c of cases) assert.ok(needsEvidence(questionType(c.question,null),c.question,c.game==='Silver Pines'),c.id);
  assert.ok(needsEvidence('missable','',false));
  for(const question of ['Should I pull the lever or is there a safer way?', 'Is it safe to break the seal?', '¿Hay una ruta más segura?', 'もっと安全な方法は？']){
    assert.ok(needsEvidence('general',question,false),question);
    assert.ok(!needsEvidence('general',question,false,false));
  }
  assert.ok(!needsEvidence('general','Where is the safe in the bank?',false));
  assert.ok(needsEvidence('general','Help',true));
  assert.ok(!needsEvidence('location','Where is the town square?',false));
  assert.ok(!needsEvidence('general','What does this item do?',false));
  assert.match(PRO_RULES(true),/finish at arrival/);
  assert.match(PRO_RULES(true),/cover all requested stages fully/);
});

test('exhausted search allowances keep the normal no-search path, even on a new release',()=>{
  for (const newRelease of [false,true]) {
    assert.equal(needsEvidence('missable','What can I miss here?',newRelease,false), false);
    assert.equal(needsEvidence('missable','What can I miss here?',newRelease,true), true);
  }
});

test('no self-certification, source metadata and query must belong to the same draft', async()=>{
  assert.ok(!hasEvidence({text:'I searched <qc-facts>[]</qc-facts>'}));
  assert.ok(!hasEvidence(response(' ', 'https://example.org')));
  assert.ok(!hasEvidence(response('query','invalid')));
  const retry=async()=>{throw Error('unexpected retry')};
  assert.equal(await checkDraft(good,retry),good);
  assert.equal(await checkDraft(bad,async()=>good),good);
  let attempts=0;
  assert.equal(await checkDraft(bad,async()=>{attempts++;return response('', 'https://example.org')}),null);
  assert.equal(attempts,1);
  assert.equal(await checkDraft(bad,async()=>null),null);
  const streamed=await collectStream((async function*(){ yield {text:'draft'}; yield good; })(),()=>{});
  assert.equal(hasEvidence(streamed),true);
  assert.equal(new Set(['English','Spanish','French','German','Brazilian Portuguese','Japanese','Russian','Korean','Simplified Chinese'].map(evidenceError)).size,9);
});

test('a log cannot turn partial pickups into the full amount for an upgrade',()=>{
  for (const [amount,verb] of [[9,'upgrade your weapon to'],[8,'to reach']] as const) {
    const body='You need **12 Smithing Stone [1]** total to reach +3. Collect the local nodes first.';
    const [s]=extractSteps(log(body,{label:'Get '+amount,where:'Mine',text:'Collect the '+amount+'x Smithing Stone [1] nodes '+verb+' +3'})).steps;
    assert.match(s.text,/12 Smithing Stone \[1\] total/);
    assert.ok(!s.where && !s.label);
  }
  const partial='Gather 8 Crystal Fragments in the first mine';
  const mixed='Gather 8 Crystal Fragments to reach +4';
  const steps=extractSteps(log('You need 12 Crystal Fragments total to reach +3.',{text:partial},{text:mixed})).steps;
  assert.deepEqual(steps.map(s=>s.text),[partial,mixed]);
});

test('a longer pickup quote cannot send the player back after taking an item',()=>{
  const detail='Head left and take the Glass Lens from the desk.';
  const pick={kind:'step',text:'Head left and take the Glass Lens',item:'Glass Lens',itemKind:'progression',detail};
  const next={kind:'step',text:'Unlock the hidden door',requires:'take the Glass Lens from the desk'};
  assert.equal(extractSteps(log(detail,{...pick},next)).steps[1].text,next.text);
  const other='Use the Glass Lens at the statue';
  assert.equal(extractSteps(log(detail+' '+other+'.',pick,{...next,requires:other})).steps[1].text,other+' → '+next.text);
  assert.equal(extractSteps(log(detail,next)).steps[0].text,next.requires+' → '+next.text);
});

test('only copy prerequisites and totals from visible prose, preserve ordering, no duplication',()=>{
  const text='Open the west gate', pre='Pull the ceiling lever';
  assert.equal(extractSteps(log(pre+', then open the west gate.',{text})).steps[0].text,pre+' → '+text);
  assert.equal(extractSteps(log('Use the red key. Open the west gate.',{text,requires:'Use the red key'})).steps[0].text,'Use the red key → '+text);
  assert.equal(extractSteps(log(pre+'. '+text,{text:pre},{text,requires:pre})).steps[1].text,text);
  assert.equal(extractSteps(log('Go north.<qc-facts>Pull the ceiling lever</qc-facts>',{text,requires:pre,total:'99 gems'})).steps[0].text,text);
  const total='Necesitas 15 fragmentos en total';
  assert.equal(extractSteps(log(total+'.',{text:'Recoge 5 fragmentos',total})).steps[0].text,total);
});

test('correct only the stale warning, preserving updated sources and unrelated games',()=>{
  const old = { name: "True Soul Nere's Head", lockout:'burning the corpse with heavy fire/acid or dropping Nere into lava prevents harvesting the head' };
  const newer = {...old,lockout:'New reviewed wording'};
  const [fixed,kept]=reviewedItems('baldur-s-gate-3','grymforge',[old,newer]);
  assert.match(fixed.lockout,/outside lava prevents Speak with Dead but leaves the head intact/);
  assert.equal(kept,newer);
  assert.equal(reviewedItems('other','grymforge',[old])[0],old);
  assert.notEqual(old.lockout,fixed.lockout);
  const action='Spare Patches at low HP and buy the Shackle';
  assert.equal(extractSteps(log('Fight Patches, spare him, and reload.',{text:action,requires:'spare him'})).steps[0].text,action);
});

test('offline review detects missing checks, withheld answers, later solutions and incomplete logs',()=>{
  assert.equal(new Set(cases.map(c=>c.id)).size,10);
  const row={id:'back' as const,raw:log('Head right to motel, then left to underpass.',{text:'Go to the motel'}),accepted:true,finalSearches:1,sources:1};
  assert.deepEqual(review(row),[]);
  assert.deepEqual(review({...row,accepted:false}),['withheld']);
  assert.deepEqual(review({...row,raw:row.raw+' 2311',finalSearches:0}),['no source','later puzzle']);
  assert.ok(review({...row,id:'limgrave'}).includes('log total'));
  assert.ok(review({...row,id:'desolate'}).includes('gate'));
});
