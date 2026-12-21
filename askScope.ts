import {collection, installments, specificTitle, focusText, needsArea} from './src/utils/askFocus';

const guides: Record<string,string>={
  'Final Fantasy X':'final-fantasy-x-x-2-hd-remaster',
  'Mass Effect 1':'mass-effect-1-legendary-edition',
  'Mass Effect 2':'mass-effect-2-legendary-edition',
  'Kingdom Hearts Final Mix':'kingdom-hearts-final-mix',
  'Kingdom Hearts II Final Mix':'kingdom-hearts-ii-final-mix'
};

/** A field that should be text: anything else sent there counts as empty. */
const str=(v:unknown)=>typeof v==='string'?v:typeof v==='number'?String(v):'';

export function scopeOf(b:any){
  const game=str(b.activeGame?.name)||str(b.tabName);
  const appId=Number(b.activeGame?.appId);
  if(!collection(game,appId))return null;
  const titles=installments(game,appId);
  const given=typeof b.installment==='string'?b.installment.replace(/[\r\n<>]/g,' ').trim().slice(0,80):'';
  const name=specificTitle(titles,str(b.question)) || ((titles.length&&!titles.includes(given))?'':given);
  return {game,name,titles,guide:titles.includes(name)?guides[name]||null:null};
}

/** What the answer is told about a collection: the one game it's for, or how to work out which. */
export function collectionPrompt(s:NonNullable<ReturnType<typeof scopeOf>>){
  if(s.name)return 'The player selected '+JSON.stringify(s.name)+' in '+JSON.stringify(s.game)+'. Verify facts against this installment and edition only. Never mix the games or assume a starting location.';
  return JSON.stringify(s.game)+' is a collection of several games'+(s.titles.length?' ('+s.titles.join(', ')+')':'')+'. Work out which one the question is about from its words, the screenshot, the conversation and where the player is, and answer fully for that game and edition only, naming it. If nothing settles it, answer for the most likely one and say which game the answer is for. Never mix the games, and never ask which game instead of answering.';
}

export function labelsOf(language:unknown) {
  return focusText(({'Spanish':'es','Brazilian Portuguese':'pt','German':'de','French':'fr','Russian':'ru','Japanese':'ja','Korean':'ko','Simplified Chinese':'zh'} as Record<string,string>)[str(language)]||'en');
}

// Handle stale shortcuts from older clients before routing, transcription or generation.
export function prepareQuestion(b:any):string|undefined {
  const labels=labelsOf(b.language);
  const scope=scopeOf(b);
  // (A collection with no game known is answered all the same: collectionPrompt.)
  if(scope?.name){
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
  }else if(b.quick&&needsArea({game:str(b.tabName),question:str(b.question),quick:str(b.quick),
      photo:!!b.imageBase64,place:str(b.place?.name),voice:!!b.audioBase64,objective:b.quick==='next'&&!!b.objective})){
    return labels.where+' '+labels.help;
  }
}
