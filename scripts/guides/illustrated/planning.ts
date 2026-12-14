import { catalog, checkEdition, fingerprint, sourceIssues, type Step } from './catalog';

type Entry = {id:string; name?:string};
export type Area = {
  kind:'area'; key:string; slug:string; name:string; picture?:unknown;
  walkthrough:(Step & {picture?:unknown; entries?:string[]})[];
  items?:Entry[]; secrets?:Entry[]; sections?:{entries:Entry[]}[];
};
export type Brief = {
  key:string; slug:string; route:string;
  shots:Record<string,{scene:string; capture:string}>;
};

export function planArea(page:Area, brief?:Brief) {
  if (page?.kind!=='area' || !page.name || ![page.key,page.slug].every(s=>typeof s==='string' && /^[a-z0-9-]+$/.test(s))
      || !Array.isArray(page.walkthrough) || !page.walkthrough.length) throw Error('Expected a guide area page.json with a walkthrough');
  const steps=page.walkthrough;
  if(new Set(steps.map(s=>s.id)).size!==steps.length || steps.some(s=>!s.id || !s.title || typeof s.text!=='string'))
    throw Error('Missing or duplicate source steps in '+page.slug);
  if(brief && (brief.key!==page.key || brief.slug!==page.slug || steps.some(s=>!brief.shots[s.id])))
    throw Error('Shot list and guide do not match');
  const edition=catalog.find(e=>e.book.key===page.key && e.book.slug===page.slug);
  const entries=new Map<string,string[]>();
  for(const entry of [...page.items||[],...page.secrets||[],...(page.sections||[]).flatMap(s=>s.entries)]){
    if(entry.id) entries.set(entry.id,[...entries.get(entry.id)||[],entry.name || 'Unnamed entry']);
  }
  const conflicts=[...entries].filter(([,names])=>names.length>1).map(([id,names])=>({id,names}));
  // A missing step link is a review lead, not proof that the prose missed the item.
  const assigned=new Set(steps.flatMap(s=>s.entries||[]));
  const unlinked=(page.items||[]).filter(e=>!e.id || !assigned.has(e.id))
    .map(e=>({id:e.id||'',name:e.name||'Unnamed item'}));
  const pickups=Object.entries(edition?.pickups||{}).map(([id,names])=>({id,names}));
  const issues=edition ? [...checkEdition(edition).errors,...sourceIssues(edition,steps)] : [];
  for(const c of conflicts) issues.push(`${c.id} is shared by ${c.names.join(' and ')}. Confirm the correct ID before attaching art.`);
  const stops=steps.map(s=>{
    const shot=brief?.shots[s.id];
    const approved=edition?.book.stops.find(t=>t.id===s.id);
    const capture=shot?.capture || (/jump|ledge|drop|fork|ladder|shortcut|socket|hidden|switch|console/i.test(s.text)
      ? 'Capture the approach before the decision. Verify the exact landmark in game.' : 'Check whether a capture would help more than a scene.');
    return {
      id:s.id, title:s.title, revision:fingerprint(s),
      action:approved?'On file':s.picture?'Inspect existing image':'Plan illustration',
      scene:shot?.scene || approved?.room || s.title, capture,
      items:(s.entries||[]).flatMap(id=>entries.get(id)?.length===1?entries.get(id)!:[]),
    };
  });
  // One job per proposed image sheet. Existing pictures are review candidates, never auto-approved.
  const jobs:{name:string;prompt:string}[]=[];
  if(!edition && !page.picture) jobs.push({name:'Hero',prompt:`Wide editorial illustration of ${page.name}. Leave the left third quiet for the title. No text or interface.`});
  const newScenes=stops.filter(s=>s.action==='Plan illustration');
  for(let i=0;i<newScenes.length;i+=6){
    const batch=newScenes.slice(i,i+6);
    const grid=batch.length===1?'one landscape':`two columns and ${Math.ceil(batch.length/2)} row(s) of equal landscapes, with any unused tile left empty`;
    jobs.push({name:'Scenes '+(i/6+1),prompt:`Original editorial artwork for ${page.name}, ${grid}. Consistent lighting and palette. Hard cuts, no gutters, words, UI, arrows or maps. In reading order — ${batch.map(s=>s.scene).join(' / ')}.`});
  }
  return {key:page.key,slug:page.slug,name:page.name,route:brief?.route || edition?.book.intro || 'Review prerequisites, decisions and ways back before drafting.',
    hero:edition?'On file':page.picture?'Inspect existing image':'Plan illustration',
    registered:!!edition,art:edition?.book.art.length||0,bytes:edition?checkEdition(edition).bytes:0,
    stops,issues,conflicts,unlinked,pickups,jobs,reviewedCandidate:Object.fromEntries(stops.map(s=>[s.id,s.revision]))};
}
export type Plan=ReturnType<typeof planArea>;

export function budget(jobs:number, rate:number, limit:number) {
  if(![jobs,rate,limit,jobs*rate].every(n=>Number.isSafeInteger(n)&&n>=0)) throw Error('Use nonnegative whole cents');
  return {cents:jobs*rate,over:jobs*rate>limit};
}
