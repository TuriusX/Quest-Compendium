import {test} from 'node:test';
import assert from 'node:assert/strict';
import {extractSteps} from '../steps';
import {sharedTurns} from '../src/utils/accountTurns';
import {accountPick,backedPicks} from '../actionPicks';
import {verifiedIcon,enrichPick} from '../itemLibrary';
import {buildLogView,isCuriosityQuestion,isNowQuestion} from '../src/utils/questLogView';
import {cleanFocus,chapterExcerpt,verifiedStarts} from '../visualSteps';
import { actionContext, actionGear, actionVisual, besideVideo, asksForAction, beforeChoice } from '../src/questAction';
const tasks=[
  {kind:'step',text:'Pick up the Check-in Key',pick:{name:'Check-in Key',kind:'progression' as const}},
  {kind:'warning',text:'Watch the charging enemy'},
  {kind:'step',text:'Take the Boxcutter',pick:{name:'Boxcutter',kind:'progression' as const}}
];
assert.equal(asksForAction("I'm standing by Arron and want something for a throwing build. What's the one thing to buy here and what does it do?"),true);
assert.equal(asksForAction("What does the Ring of Flinging do?"),false);
assert.equal(asksForAction("What should I buy and why is it good?"),true);
assert.equal(asksForAction("What is the story behind the tower?"),false);
assert.equal(asksForAction("I want to buy an extra spell slot at the hub. Who sells it?"),true);
assert.equal(asksForAction("Should I shoot the rope or is there a safer way?"),true);
assert.equal(asksForAction("What do I get for the gold edition?"),false);
assert.equal(asksForAction("What can I use this for?"),false);
const risky=[tasks[1],tasks[0],tasks[2]];
assert.equal(beforeChoice(risky,1),true);
assert.equal(beforeChoice(risky,2),false);
assert.equal(beforeChoice(tasks,0),false);
const context=actionContext(tasks,'General Store',['Open the Underpass gate']);
assert.deepEqual(context?.actions,['Pick up the Check-in Key','Take the Boxcutter']);
assert.deepEqual(context?.completed,['Open the Underpass gate']);
assert.equal(context?.item,'Check-in Key');
const clip={kind:'video',start:114,seconds:231,actionStarts:{0:114,1:142}};
assert.equal(actionVisual(clip,tasks,2)?.start,142);
assert.equal(actionVisual(clip,tasks,0)?.start,114);
assert.equal(actionVisual(clip,tasks,1),undefined);
assert.equal(actionVisual({...clip,actionStarts:{0:114}},tasks,2),undefined);
assert.equal(actionVisual({...clip,actionStarts:{0:114,1:999}},tasks,2),undefined);
const image={kind:'picture',actionItem:'Check-in Key'};
assert.equal(actionVisual(image,tasks,0),image);
assert.equal(actionVisual(image,tasks,2),undefined);
assert.equal(actionVisual(image,tasks,0),image); // undo
assert.equal(actionContext(tasks)?.place,undefined);
assert.equal(actionContext(tasks,'  Market ')?.place,'Market');
const earlier=[{id:'old',name:'Underpass Key'}];
assert.deepEqual(actionGear(tasks[0],earlier).map(g=>g.name),['Check-in Key']);
assert.deepEqual(actionGear(tasks[2],[]).map(g=>g.name),['Boxcutter']);
const real={id:'old',name:'Boxcutter',card:{rid:'here',pic:'local'}};
assert.deepEqual(actionGear(tasks[2],[real],{rid:'other',pic:'icon'}),[real]);
assert.deepEqual(actionGear(tasks[2],[{...real,elsewhere:true}]),[]);
assert.equal(actionGear(tasks[2],[{...real,card:{rid:'closed',picHidden:true}}],{rid:'other',pic:'icon'})[0].card?.rid,'closed');

test('a concrete shopping request survives an explanatory follow-up',()=>{
  const q="What's the one thing to buy here and what does it do?";
  assert.equal(isNowQuestion(q),true);
  assert.equal(isCuriosityQuestion(q),false);
  assert.equal(isCuriosityQuestion('What does this spear do?'),true);
});

test('a step-only card must match the action and visible answer, even with no guide',()=>{
  const pick=(item:string,text:string,answer:string,effect='')=>extractSteps(answer+'\n<qc-steps>'+JSON.stringify([{kind:'step',item,text,effect,pic:'invalid'}])+'</qc-steps>').steps[0]?.pick;
  assert.deepEqual(pick('Memory Stone','Buy a Memory Stone for 3,000 Runes','Buy the **Memory Stone**. Adds a spell slot.','Adds a spell slot.'),{name:'Memory Stone',kind:'gear',effect:'Adds a spell slot.'});
  assert.equal(pick('Memory Stone','Buy a Memory Stone','Find the merchant.'),undefined);
  assert.equal(pick('Ring','Buy Ringmaster','Buy Ringmaster'),undefined);
  assert.equal(pick('Hammer','Buy Hammer +1','Buy Hammer +1'),undefined);
  assert.equal(pick('Stone','Take Stone [2]','Take Stone [2]'),undefined);
  assert.equal(pick('Stone [2]','Take Stone [2]','Take Stone [2]')?.name,'Stone [2]');
  const old={kind:'step',text:'Buy the Memory Stone from the merchant',label:'Buy Memory Stone'};
  const saved=extractSteps('Buy the **Memory Stone**.\n<qc-steps>'+JSON.stringify([old])+'</qc-steps>');
  assert.equal(saved.steps[0]?.pick?.name,'Memory Stone');
  assert.equal(pick('Tonic','Find the sword','Find the sword, then buy a Tonic.'),undefined);
  assert.equal(pick('銀の鍵','銀の鍵を入手する','銀の鍵を入手する。','Invented')?.name,'銀の鍵');
  assert.equal(pick('銀の鍵','銀の鍵を入手する','銀の鍵を入手する。','Invented')?.effect,undefined);
  const s=[{kind:'step' as const,text:'Recover the Grappling Claw'}];
  const f={subject:'Grappling Claw',kind:'item'};
  assert.equal(backedPicks(s,s[0].text,[f])[0].pick?.name,f.subject);
  assert.equal(backedPicks(s,s[0].text,[{...f,status:'disputed'}])[0].pick,undefined);
});
test('an immediate consequence stays above a choice until checked, then returns on undo',()=>{
  const steps=[{kind:'warning',label:'Noise',text:'Breaking the seal alerts the guards.'},
    {kind:'choice',text:'Use the side door or break the seal.'},{kind:'step',text:'Speak to the merchant.'}];
  const view=(doneSteps:number[])=>buildLogView({id:'t',name:'Example',messages:[
    {id:'q',role:'user',text:'Is it safe?'},{id:'a',role:'assistant',text:'Use the side door.',steps,doneSteps}],
    questLog:{now:'a'}} as any,null,{gameKey:'example',accent:'#abc'});
  assert.equal(view([])?.watch?.before,true);
  assert.equal(view([])?.watch?.text,steps[0].text);
  assert.equal(view([1])?.watch,null);
  assert.equal(view([])?.watch?.before,true);
});
test('account transfers keep a grounded pick, dropping links and mismatched fields',()=>{
  const step={kind:'step' as const,text:'Take the Signal Lens'};
  const answer='Take the Signal Lens. It reveals the path.';
  const pick={name:'Signal Lens',kind:'progression' as const,effect:'It reveals the path.'};
  const clean=accountPick(step,{...pick,pic:'other',url:'https://example.org'},answer);
  assert.deepEqual(clean,pick);
  assert.equal(accountPick(step,{...pick,name:'Other Lens'},answer),undefined);
  assert.equal(accountPick(step,pick,'Find the tower.'),undefined);
  assert.equal(accountPick(step,{...pick,effect:'Made up'},answer)?.effect,undefined);
  const messages=[{id:'a',role:'user',text:'What should I get?'},{role:'assistant',text:answer,steps:[{...step,pick:clean}]}];
  assert.deepEqual(sharedTurns({messages} as any)[0].steps?.[0]?.pick,pick);
});
test('only identified icons cross rooms, retaining the original report ID',()=>{
  const name='Red Key',pic='a'.repeat(32),page={title:name,url:'https://example.org/key',site:'Wiki'};
  const candidate={rid:'source',pic,name,page,icon:true,progression:true};
  const current={id:'local',name,kind:'progression',where:'North door'};
  assert.equal(verifiedIcon(name,[candidate])?.rid,'source');
  assert.equal(verifiedIcon(name,[candidate,{...candidate,picHidden:true}]),undefined);
  assert.equal(verifiedIcon(name,[{...candidate,disputed:true}]),undefined);
  assert.equal(verifiedIcon(name,[{...candidate,icon:false}]),undefined);
  assert.equal(verifiedIcon(name+' +1',[candidate]),undefined);
  const conflict={...candidate,rid:'south',pic:'b'.repeat(32)};
  assert.equal(verifiedIcon(name,[candidate,conflict]),undefined);
  assert.equal(enrichPick(current,'game','door',name,[candidate,conflict]).card,undefined);
  assert.equal(enrichPick(current,'game','door',name,[candidate]).card?.rid,'source');
  assert.equal(enrichPick(current,'game','door',name,[candidate]).where,'North door');
  assert.equal(enrichPick(current,'game','door',name,[{...candidate,icon:false}]).card,undefined);
});
test('late chapters reach ranking but unverified or duplicate offsets never reach the log',()=>{
  const desc='intro '.repeat(500)+'\n0:41 Pharmacy - Underpass Key\n1:14 Rodney’s Store\n2:46 Motel Ledger';
  assert.match(chapterExcerpt(desc,'Pharmacy key'),/0:41 Pharmacy/);
  assert.ok(chapterExcerpt(desc,'Pharmacy').length<=600);
  assert.deepEqual(verifiedStarts(114,231,4,[{index:1,start:142,verified:true},{index:2,start:120,verified:true},{index:3,start:200,verified:false}]),{'0':114,'1':142});
  assert.deepEqual(verifiedStarts(5,90,2,[{index:1,start:6,verified:true},{index:1,start:7,verified:true}]),{'0':5});
  assert.equal(cleanFocus({actions:[],place:'old'}),undefined);
  assert.equal(cleanFocus({...context,completed:Array(10).fill('x')})?.completed.length,3);
});

assert.equal(besideVideo(tasks[2],[real]),true);
assert.equal(besideVideo(tasks[0],[real]),false);
assert.equal(besideVideo(tasks[2],[{...real,card:{...real.card,picHidden:true}}]),false);
assert.equal(besideVideo(tasks[2],earlier),false);

// Playing folds only an identical same-step illustration into item details.
import { sameStepIcon } from '../src/focusItem';
const iconPath='/api/wiki-pic/0123456789abcdef0123456789abcdef';
const ring={name:'Ring of Flinging',card:{pic:iconPath}};
const buy='Buy the Ring of Flinging';
assert.equal(sameStepIcon(buy,[ring],'https://example.test'+iconPath),true);
assert.equal(sameStepIcon('Buy a torch',[ring],iconPath),false);
assert.equal(sameStepIcon(buy,[{...ring,elsewhere:true}],iconPath),false);
assert.equal(sameStepIcon(buy,[ring],iconPath.slice(0,-1)+'0'),false);
assert.equal(sameStepIcon(buy,[{...ring,card:{...ring.card,picHidden:true}}],iconPath),false);
assert.equal(sameStepIcon(buy,[ring],'https://example.test/ring.webp'),false);
