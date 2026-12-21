import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {flights,questionKey} from '../answerFlights';
import {collectionPrompt,prepareQuestion,scopeOf} from '../askScope';
import {collection,completedAnswer,installmentFor,installments,needsArea,specificTitle} from '../src/utils/askFocus';
import {factsBackedBySearch,factsForPrompt} from '../searchGuard';
import {readChatStream} from '../src/utils/chatStream';

const bundle={activeGame:{name:'FINAL FANTASY X/X-2 HD Remaster',appId:359870}};
const titles=installments(bundle.activeGame.name);
assert.equal(titles.length,2);
assert.equal(specificTitle(titles,'How do I open the map in FFX-2?'),'Final Fantasy X-2');
assert.equal(specificTitle(titles,'Final Fantasy XIV'),undefined);
assert.equal(installments('Mass Effect Legendary Edition').length,3);
assert.equal(collection('An Indie Trilogy'),true);
assert.equal(collection('Mass Effect 2',1328670),false);
// A collection is never refused (audit, Dec 21 2026): with no game picked, it's asked as it is and the answer works it out.
for(const name of ['FINAL FANTASY X/X-2 HD Remaster','Mass Effect Legendary Edition','An Indie Trilogy']){
  const q:any={activeGame:{name,appId:0},tabName:name,question:'How do I beat the first boss?',playthrough:{notes:'n'},history:[{role:'user',text:'Hi'}]};
  const before=structuredClone(q);
  assert.equal(prepareQuestion(q),undefined,name);
  assert.deepEqual(q,before,'nothing the question carries is dropped');
  const scope=scopeOf(q)!;
  assert.equal(scope.name,'');
  assert.equal(scope.guide,null); // no guide of one game for a question that may be about another
  assert.match(collectionPrompt(scope),/collection of several games.*never ask which game/s);
}
assert.match(collectionPrompt(scopeOf(bundle)!),/Final Fantasy X, Final Fantasy X-2/);
assert.match(collectionPrompt(scopeOf({...bundle,question:'Where is the airship in FFX-2?'})!),/selected "Final Fantasy X-2"/);
assert.equal(prepareQuestion({...bundle,audioBase64:'clip',question:''}),undefined);
// Which game the app says: the one named, else the one picked, else the last question's; nothing known is fine.
const last={installment:titles[0],since:5};
assert.equal(installmentFor({titles,question:'Where next?'}),undefined);
assert.equal(installmentFor({titles:[],question:'Where next?'}),undefined);
assert.deepEqual(installmentFor({titles,question:'Where next?',prior:last,now:9}),{installment:titles[0],since:5,fresh:false});
assert.deepEqual(installmentFor({titles,question:'Where next?',picked:titles[1],prior:last,now:9}),{installment:titles[1],since:9,fresh:true});
assert.deepEqual(installmentFor({titles,question:'The map in FFX-2?',picked:titles[0],prior:last,now:9}),{installment:titles[1],since:9,fresh:true});
assert.deepEqual(installmentFor({titles,question:'x',retry:titles[0],picked:titles[1],prior:last,now:9}),{installment:titles[0],since:5,fresh:false});
// A field that isn't text is empty, not an error.
const odd=Object.create(null);
for(const bad of [{activeGame:{name:odd}},{tabName:odd,question:odd},{language:odd,quick:'next',tabName:'Hades'},{...bundle,question:odd,installment:odd},{quick:odd,place:{name:odd}},{history:[null,odd]}])
  assert.doesNotThrow(()=>{scopeOf(bad);prepareQuestion(bad);});
const picked={...bundle,guideKey:'wrong',installment:titles[1],quick:'gear',place:{name:'Airship'},done:['Other game']};
assert.equal(prepareQuestion(picked),undefined);
assert.equal(picked.activeGame.name,'Final Fantasy X-2');
assert.equal(picked.guideKey,null);
assert.deepEqual(picked.done,[]);
assert.equal(scopeOf({...bundle,installment:titles[0]})?.guide,'final-fantasy-x-x-2-hd-remaster');
const other={game:'Other',question:'',quick:'missable'};
assert.ok(needsArea(other));
assert.ok(!needsArea({...other,photo:true}));
assert.ok(!needsArea({...other,place:'Market'}));
assert.ok(!needsArea({...other,quick:undefined,question:'How do I leave the airship?'}));
assert.match(prepareQuestion(other)!,/Where/);
assert.equal(prepareQuestion({...other,generalAdvice:true}),undefined);
assert.match(prepareQuestion({quick:'after',history:[{role:'user',text:'Question'}]})!,/first/);
assert.equal(prepareQuestion({quick:'after',history:[{role:'assistant',text:'Answer'}]}),undefined);
const message={role:'assistant',text:'Follow the path.'};
assert.ok(completedAnswer(message));
for(const patch of [{role:'user'},{chat:true},{isStreaming:true},{signInNudge:true},{modelUsed:'Limit Reached'},{modelUsed:'Offline Fallback'},{text:' '}])assert.ok(!completedAnswer({...message,...patch}));
const answer='The pilot opens the map only after landing.';
const claim={subject:'pilot',fact:answer};
assert.deepEqual(factsBackedBySearch([claim,{subject:'pilot',fact:'The pilot opens the map.'},{subject:'pilot',fact:'The pilot flies the ship.'}],[answer]),[claim]);
assert.equal(factsForPrompt([{...claim,kind:'npc',at:1,confirmations:1,firstAt:1,sources:['ref']}]),'');
assert.equal(factsForPrompt([{...claim,kind:'npc',at:1,confirmations:1,firstAt:1,sources:['ref'],evidence:'grounded',disputed:true}]),'');

const state=new Map<string,any>();
let queue=Promise.resolve();
const tx={get:(ref:any)=>ref.get(),set:(ref:any,data:any)=>state.set(ref.id,structuredClone(data)),delete:(ref:any)=>state.delete(ref.id)};
const db:any={collection:()=>({doc:(id:string)=>({id,get:async()=>({exists:state.has(id),data:()=>structuredClone(state.get(id))})})}),
  runTransaction:(fn:any)=>{const promise=queue.then(()=>fn(tx));queue=promise.then(()=>{});return promise;}};
const api=flights(db,'guest-a'), second=flights(db,'guest-a'), stranger=flights(db,'guest-b');
const q={question:'Where is the key?',activeGame:{name:'Example'},askId:randomUUID()};
assert.equal(questionKey('a',q),questionKey('a',{...q,question:' WHERE is  THE Key?  '}));
for(const patch of [{place:{name:'Port'}},{activeGame:{name:'Other'}},{installment:'Second'},{history:[message]},{audioBase64:'clip'}])
  assert.notEqual(questionKey('a',q),questionKey('a',{...q,...patch}));
const [first,duplicate]=await Promise.all([api.claim(q),second.claim({...q,askId:randomUUID()})]);
assert.ok(first);
assert.equal(duplicate,null);
assert.ok(!JSON.stringify([...state]).includes('Where is'));
assert.ok(!await stranger.cancel(q.askId));
assert.equal(await first.cancelled(),false);
assert.ok(await second.cancel(q.askId));
assert.equal(await first.cancelled(),true);
await first.release();
const later=await api.claim({...q,askId:randomUUID()});
assert.ok(later);
await first.release();
assert.equal(await later.cancelled(),false);
// The store can't be read: the answer isn't thrown away.
const get=db.collection().doc;
const offline:any={...db,collection:()=>({doc:(id:string)=>({...get(id),get:async()=>{throw Error('unavailable');}})}),runTransaction:(fn:any)=>fn({get:async()=>({exists:false,data:()=>undefined}),set:()=>{},delete:()=>{}})};
assert.equal(await (await flights(offline,'guest-c').claim({...q,askId:randomUUID()}))!.cancelled(),false);
await later.release();
assert.equal(state.size,0);
const stream=(body:string)=>new Response(body,{headers:{'content-type':'application/x-ndjson'}});
const partial='{"t":"text","add":"Still writing"}\n';
assert.equal((await readChatStream(stream(partial),()=>{})).status,502);
assert.equal((await readChatStream(stream(partial+'{"t":"done","status":409,"code":"stopped"}'),()=>{})).status,409);
console.log('Ask scope, evidence, cancellation and duplicate checks passed');
