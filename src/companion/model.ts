import {tabTime, withoutDeletedMessages, cleanTombstones} from '../hooks/tabMerge';
import {liveTabs, withTurn, newTab, erasedAt} from '../utils/accountTurns';
import {buildLogView} from '../utils/questLogView';
import {doneForRequest, setStepDone, type DoneItem} from '../utils/progressMemory';
import type {GameTab, ChatMessage, QuestStep} from '../types';
import type {Game,Turn,Place} from '../web/webApi';

export type Shelf={tabs:GameTab[],deletedTabs?:Record<string,number>,erasedGames?:Record<string,number>,settings?:{gameDone?:Record<string,DoneItem[]>}};
export const keyOf=(tab:GameTab)=>(tab.memoryKey||tab.activeSteamGame?.name||tab.name).trim().toLowerCase();
export const apiGame=(tab:GameTab):Game=>({name:tab.activeSteamGame?.name||tab.name,appId:Number(tab.activeSteamGame?.appId)||0,guideKey:tab.guideKey||undefined});
export function games(data:Shelf){
  const deleted=cleanTombstones(data.deletedTabs);
  return liveTabs({tabs:data.tabs||[],deleted}).map(t=>withoutDeletedMessages(t,deleted))
    .filter(t=>t.name && Array.isArray(t.messages)).sort((a,b)=>tabTime(b)-tabTime(a));
}
export function answers(t:GameTab){
  return t.messages.filter(m=>m.role==='assistant' && !m.isStreaming && !m.aside && m.text?.trim() && m.modelUsed!=='Limit Reached')
    .sort((a,b)=>b.timestamp-a.timestamp);
}
export function focus(t:GameTab){
  const all=answers(t);
  const current=all.find(m=>m.id===t.questLog?.now) || all.find(m=>m.steps?.some(s=>s.kind!=='warning'));
  const view=buildLogView({...t,questLog:{...t.questLog,now:current?.id}},null,{gameKey:t.id,accent:'#f6cf8c'}) || {now:null,done:null,watch:null,checklist:[]};
  return {current,view,latest:all[0]};
}
export function stepId(row:{id:string}){return Number(row.id.slice(row.id.lastIndexOf(':')+1))}
export const doneFor=(state:Shelf,tab:GameTab)=>doneForRequest(state.settings?.gameDone?.[keyOf(tab)]);
export type Change={tab:string,answer:string,index:number,text:string,value:boolean};
export type Track={tab:string,answer:string,previous?:string};
export function track(s:Shelf,c:Track){
  const tab=games(s).find(t=>t.id===c.tab);
  const m=tab&&answers(tab).find(x=>x.id===c.answer);
  if(!m?.steps?.some(x=>x.kind!=='warning')||tab.questLog?.now!==c.previous||s.tabs.filter(t=>t.id===c.tab).length!==1)throw Error('Objective changed.');
  const active={...tab,questLog:{...tab.questLog,now:c.answer}};
  if(!focus(active).view.checklist?.length) throw Error('Objective is no longer in this area.');
  return {...s,tabs:s.tabs.map(t=>t.id===tab.id?{...t,questLog:active.questLog,lastActive:Math.max(tabTime(t)+1,Date.now())}:t)};
}
const checkError='This step changed on another device. Review your log and try again.';
export function tick(state:Shelf,c:Change,now=Date.now()){
  const tab=games(state).find(t=>t.id===c.tab);
  if(!tab || state.tabs.filter(t=>t.id===c.tab).length!==1) throw Error(checkError);
  const msg=answers(tab).find(m=>m.id===c.answer),step=msg?.steps?.[c.index];
  if(!msg || !step || step.kind==='warning'||step.text!==c.text || !focus(tab).view.checklist?.some(s=>s.id==='s:'+msg.id+':'+c.index))throw Error(checkError);
  const marked=new Set(msg.doneSteps||[]);
  if(c.value===marked.has(c.index))return state;
  if(c.value)marked.add(c.index);else marked.delete(c.index);
  const raw=state.tabs.find(t=>t.id===tab.id)!;
  const updated={...raw,questLog:{...raw.questLog,now:msg.id},lastActive:Math.max(now,tabTime(raw)+1),messages:raw.messages.map(m=>m.id!==msg.id?m:{...m,doneSteps:[...marked].sort((a,b)=>a-b)})};
  const key=keyOf(tab),old=state.settings?.gameDone;
  const memory=setStepDone(old?.[key],step.text,c.value);
  return {...state,tabs:state.tabs.map(t=>t.id===tab.id?updated:t),settings:{...state.settings,gameDone:{...old,[key]:memory}}};
}
export function append(state:Shelf,tab:GameTab,turn:Turn,place?:Place,now=Date.now()){
  if(!turn.answer?.trim())throw Error('No completed answer');
  const prior=games(state).find(t=>t.id===tab.id);
  if(!prior||turn.at<=erasedAt(state.erasedGames,apiGame(tab)))throw Error('That playthrough is no longer available.');
  // Keep the exact playthrough (two saves can have the same Steam ID).
  const result=withTurn({tabs:[prior],deleted:cleanTombstones(state.deletedTabs)},apiGame(tab),turn,
    prior.place?.name===tab.place?.name ? place||null : null,Math.max(now,tabTime(prior)+1),{steps:turn.steps,title:turn.title,model:turn.model});
  const next=result.tabs.find(t=>t.id===tab.id);
  if(!next || !next.messages.some(m=>m.id==='w'+turn.id+'-a')) throw Error('Could not attach answer.');
  return {...state,tabs:state.tabs.map(t=>t.id===tab.id?next:t)};
}
export function blank(game:Game){
  const t=newTab(game,Date.now());
  if(game.guideKey)t.guideKey=game.guideKey;
  return t;
}
export function example(deck=false):GameTab{
  const g=deck?{name:'Elden Ring',appId:1245620}:{name:'Baldur’s Gate 3',appId:1086940};
  const steps:QuestStep[]=deck?[
    {kind:'step',label:'Find the Grafted Blade Greatsword',text:'Defeat the Leonine Misbegotten at the end of Castle Morne.',where:'Castle Morne · Beyond the fog gate',pick:{kind:'gear',name:'Grafted Blade Greatsword',effect:'Oath of Vengeance raises all attributes by 5 temporarily.'}},
    {kind:'step',text:'Take the sword back to Edgar',where:'Castle Morne · Ramparts'}]:
    [{kind:'step',label:'Buy the Ring of Flinging',text:'Buy the Ring of Flinging from Arron at the entrance to the Hollow.',where:'Arron · Near the entrance',pick:{kind:'gear',name:'Ring of Flinging',effect:'Throw attacks deal an extra 1d4 damage.'}},
    {kind:'step',label:'Equip the ring',text:'Give the ring to the party member who throws weapons.',where:'Inventory · Ring slot'}];
  const q=deck?'Where do I get the sword in Castle Morne?':'Is there a good ring for a throwing build here?';
  const answer=deck?'Head down to the **beach behind Castle Morne**. Cross the narrow bridge to the fog gate and defeat the Leonine Misbegotten. The sword is awarded when the fight ends.':'Look for **Arron** just inside the Hollow. Open trade and buy the **Ring of Flinging** before leaving the grove.\n\nIt adds **1d4 damage** to throws. It’s a great fit for Karlach if she’s using thrown weapons.';
  const r=withTurn({tabs:[],deleted:{}},g,{id:'example',q,answer,at:100},{name:deck?'Castle Morne':'The Hollow'},110,
    {title:deck?'The sword of Castle Morne':'A ring for your thrower',steps,prefix:deck?'d':'demo'});
  const t=r.tabs[0];t.id=deck?'demo-er':'demo-bg';t.guideKey=deck?'elden-ring':'baldur-s-gate-3';
  if(!deck)t.questLog={now:t.messages[1].id};
  return t;
}
