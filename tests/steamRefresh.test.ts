import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { refreshSteam, refreshTabSteam, shouldPollSteam } from '../src/utils/steamRefresh';
import type { GameTab, SteamGameData } from '../src/types';
const {createSteamCheck} = createRequire(import.meta.url)('../electron/steamRunning.cjs');

const game: SteamGameData = {name:'Game', appId:7, patchNotes:['p'], achievements:[
  {apiname:'a', name:'One', description:'n', unlocked:true,tier:'gold'},
  {apiname:'b', name:'Two', description:'n', unlocked:false,tier:'bronze'}
]};
const rows = game.achievements!.map(a=>({...a}));
const tabs = [{id:'tab', activeSteamGame:game}] as GameTab[];
assert.equal(refreshSteam(game,rows,['p']),game);
assert.equal(refreshTabSteam(tabs,'tab',game,rows),tabs);
assert.equal(refreshTabSteam(tabs,'other',game,rows),tabs);
assert.equal(refreshTabSteam(tabs,'tab',{...game,appId:8},rows),tabs);
assert.notEqual(refreshSteam(game,rows,['updated']),game);
rows[0].unlocked=false;
assert.equal(refreshSteam(game,rows),game);
rows[1].unlocked=true;
const changed=refreshTabSteam(tabs,'tab',game,rows);
assert.notEqual(changed,tabs);
assert.deepEqual(changed[0].activeSteamGame?.achievements?.map(a=>a.unlocked),[true,true]);
assert.equal(refreshTabSteam(changed,'tab',game,rows),changed);
assert.equal(shouldPollSteam(true,false,false),false);
assert.equal(shouldPollSteam(true,false,true),true);
assert.equal(shouldPollSteam(true,true,false),true);
assert.equal(shouldPollSteam(false,false,false),true);
const seen:number[]=[];
const capture=(n:number)=>seen.push(n);
const results=[123,123,456,0];
const check=createSteamCheck(()=>()=>results.shift(),()=>assert.fail('unexpected fallback'));
for (let i=0;i<4;i++) check(capture);
assert.deepEqual(seen,[123,123,456,0]);
for(const load of [()=>{throw Error()},()=>()=>null,()=>()=>{throw Error()}]){
  let calls=0;
  let finish:(n:number)=>void=()=>assert.fail();
  const poll=createSteamCheck(load,(cb:typeof finish)=>{calls++;finish=cb});
  poll(capture);poll(capture);
  assert.equal(calls,1);finish(78);assert.equal(seen.at(-1),78);
  poll(capture);assert.equal(calls,2);finish(0);
}
console.log('Steam refresh, unlocks, tab changes, inactive games and poll fallback passed.');
