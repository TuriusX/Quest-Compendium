import {collection, installments, specificTitle, focusText, needsArea} from './src/utils/askFocus';

const guides: Record<string,string>={
  'Final Fantasy X':'final-fantasy-x-x-2-hd-remaster',
  'Mass Effect 1':'mass-effect-1-legendary-edition',
  'Mass Effect 2':'mass-effect-2-legendary-edition',
  'Kingdom Hearts Final Mix':'kingdom-hearts-final-mix',
  'Kingdom Hearts II Final Mix':'kingdom-hearts-ii-final-mix'
};

export function scopeOf(b:any){
  const game=String(b.activeGame?.name||b.tabName||'');
  const appId=Number(b.activeGame?.appId);
  if(!collection(game,appId))return null;
  const titles=installments(game,appId);
  const given=typeof b.installment==='string'?b.installment.replace(/[\r\n<>]/g,' ').trim().slice(0,80):'';
  const name=specificTitle(titles,String(b.question||'')) || ((titles.length&&!titles.includes(given))?'':given);
  return {game,name,guide:titles.includes(name)?guides[name]||null:null};
}

export function labelsOf(language:string) {
  return focusText(({'Spanish':'es','Brazilian Portuguese':'pt','German':'de','French':'fr','Russian':'ru','Japanese':'ja','Korean':'ko','Simplified Chinese':'zh'} as Record<string,string>)[language]||'en');
}

// Handle stale shortcuts from older clients before routing, transcription or generation.
export function prepareQuestion(b:any):string|undefined {
  const labels=labelsOf(b.language);
  const scope=scopeOf(b);
  if(scope){
    if(!scope.name)return labels.game+' '+scope.game;
    // The collection's Steam id, playthrough and guide hint all describe multiple games.
    b.installment=scope.name;
    b.activeGame={name:scope.name};
    b.tabName=scope.name;
    b.guideKey=scope.guide;
    delete b.playthrough;
    delete b.guideDone;
    b.done=[]; b.achievements=[]; b.news=[];
  }
  if(b.quick==='after'&&(!Array.isArray(b.history)||!b.history.some((m:any)=>m?.role==='assistant'&&typeof m.text==='string'&&m.text.trim())))return labels.first;
  if(b.generalAdvice===true){
    b.place=null; b.history=[]; b.done=[];
    delete b.objective; delete b.guideDone; delete b.playthrough;
  }else if(b.quick&&needsArea({game:b.tabName,question:String(b.question||''),quick:b.quick,
      photo:!!b.imageBase64,place:String(b.place?.name||''),voice:!!b.audioBase64,objective:b.quick==='next'&&!!b.objective})){
    return labels.where+' '+labels.help;
  }
}
