import assert from 'node:assert/strict';
import {companionRead,companionEdit} from '../companionProgress';
import {withTurn,sharedTurns} from '../src/utils/accountTurns';
import {mergeTabState} from '../src/hooks/tabMerge';
import {buildLogView} from '../src/utils/questLogView';

const game={name:'Test game',appId:2},at=Date.now();
const state=withTurn({tabs:[],deleted:{}},game,{id:'abc',q:'What should I do?',at,answer:'Start at the inn.'},null,at+1,
  {prefix:'d',steps:[{kind:'warning',text:'Wait'},{kind:'step',text:'Find inn'},{kind:'step',text:'Talk to the owner'}]});
const tab=state.tabs[0];tab.questLog={now:'dabc-a'};
const c={mid:'dabc-q',answerId:'dabc-a',tabId:tab.id,index:1,text:'Find inn',done:true};
assert.equal(companionRead(state,game).focus,c.mid);
assert.equal(sharedTurns(tab)[0].answerId,undefined);
const next=companionEdit(state,game,c);
assert.ok(next?.changed);
assert.equal(next.memory[0].text,c.text);
assert.deepEqual(companionRead(next,game).turns[0].doneSteps,[1]);
assert.equal(companionEdit(next,game,c)?.changed,false);
const merged=mergeTabState({tabs:[tab],deleted:{}},{tabs:next.tabs,deleted:{}}).merged.tabs[0];
assert.equal(buildLogView(merged,null,{accent:'',gameKey:''})?.now?.text,'Talk to the owner');
const undo=companionEdit({...next,settings:{gameDone:{[next.key]:next.memory}}},game,{...c,done:false});
assert.ok(undo?.changed);assert.equal(undo.memory.length,0);
assert.deepEqual(companionRead(undo,game).turns[0].doneSteps,[]);
for(const patch of [{mid:'x'},{answerId:'x'},{tabId:'x'},{text:'Wrong step'},{index:0,text:'Wait'},{index:-1}])
  assert.equal(companionEdit(state,game,{...c,...patch}),undefined);
assert.equal(companionEdit(state,{name:'Other game'},c),undefined);
assert.equal(companionEdit({...state,deletedTabs:{[tab.id]:at+100}},game,c),undefined);
assert.equal(companionEdit({...state,tabs:[tab,{...tab,id:'other'}]},game,c),undefined);
const before=withTurn(state,game,{id:'123',q:'Explain?',answer:'An explanation',at:at+200},null,at+201);
const race=companionEdit(before,game,c);
assert.ok(race?.changed);assert.equal(race.tabs[0].messages.length,4);
assert.equal(companionRead(race,game).focus,c.mid);
console.log('Passed: Windows merge, selected goal, checked memory, undo, concurrent answer, retries and stale/ambiguous edits.');
