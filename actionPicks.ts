import type {QuestStep} from './steps';
import {focusItem} from './src/focusItem';
import {visiblePart} from './answerStream';
import {itemName} from './itemLibrary';

type Fact={subject?:string;kind?:string;status?:string};
const plain=(s:string)=>s.replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/[*_\x60~]/g,'').replace(/\s+/g,' ').trim();
const field=(s:unknown,max:number)=>typeof s==='string' && s.length<=max && !/[<>{}\r\n]|https?:/i.test(s)?plain(s):'';

// The model may supply a display name and a short quote, never an image URL,
// link, card ID or source. These picks live on the step, not the public area.
export function actionPick(step:QuestStep, raw:any, answer:string) {
  const visible=visiblePart(answer);
  const prose=plain(visible);
  let name=field(raw?.item,90);
  // Older step format. Only infer a single emphasized acquisition target if
  // it occurs verbatim in BOTH the label and the action.
  if(!name && /^(?:buy|purchase|acquire|collect|take|pick up|obtain)\s/i.test(step.label||'')){
    const matches=[...visible.matchAll(/\*\*([^*\n]{2,90})\*\*/g)].map(m=>field(m[1],90))
      .filter(n=>n && focusItem(step.label||'',[{name:n}]) && focusItem(step.text,[{name:n}]));
    if(new Set(matches).size===1)name=matches[0];
  }
  if(step.kind!=='step' || name.length<2 || !focusItem(plain(step.text),[{name}]) ||
      !focusItem(prose,[{name}])) return;
  // A partial name must not silently pick the base icon for an upgrade.
  const suffix=itemName(step.text).split(itemName(name))[1] || '';
  if(/^\s*(?:\+\d+|\[\d+\])/.test(suffix))return;
  const effect=field(raw?.effect,180);
  return {name,kind:raw?.itemKind==='progression'?'progression' as const:'gear' as const,
    ...(effect && prose.includes(effect)?{effect}:{})};
}

// The account route takes steps from a device, not directly from the answer
// parser. Revalidate the name and effect and never sync an image or a link.
export function accountPick(step:QuestStep, value:unknown, answer:string) {
  if(!value || typeof value!=='object')return;
  const {name,kind,effect}=value as Partial<NonNullable<QuestStep['pick']>>;
  if(!field(name,90))return;
  return actionPick(step,{item:name,itemKind:kind,effect},answer);
}

// A grounded item in the action is still useful when the optional field was omitted.
// Never convert a later reward, a warning or a disputed record into a pick.
export function backedPicks(steps:QuestStep[],answer:string,facts:Fact[]): QuestStep[] {
  const blocked=new Set(facts.filter(f=>f.status==='disputed').map(f=>itemName(f.subject||'')));
  const items=facts.filter(f=>f.kind==='item' && !blocked.has(itemName(f.subject||'')))
    .map(f=>({name:field(f.subject,90)})).filter(f=>f.name);
  return steps.map(s=>{
    if(s.pick) {
      if(!blocked.has(itemName(s.pick.name))) return s;
      const {pick,...rest}=s;
      return rest;
    }
    if(s.kind!=='step')return s;
    const hits=items.filter(f=>focusItem(plain(s.text),[f]));
    if(hits.length!==1)return s;
    const pick=actionPick(s,{item:hits[0].name},answer);
    return pick?{...s,pick}:s;
  });
}
