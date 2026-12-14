// Offline only. Never import common.ts, publisher, credentials or model clients here.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { parseArgs } from 'node:util';
import { assets, catalog, checkEdition } from './catalog';
import { budget, planArea, type Area, type Brief } from './planning';
import { renderDesk } from './desk';

async function run() {
  const {values,positionals:[command,...files]}=parseArgs({
    allowPositionals:true, options:{
      out:{type:'string'}, brief:{type:'string'}, 'unit-cents':{type:'string'}, 'budget-cents':{type:'string'}
    }
  });
  if (!['plan','check'].includes(command) || (command==='plan' && (!files.length || !values.out)))
    throw Error('Expected check [page.json ...] or plan page.json ... --out <new folder> [--brief shots.json]');
  if(command==='check'){
    for(const e of catalog){
      const {errors,bytes}=checkEdition(e);
      for(const file of assets(e).filter(f=>f.endsWith('.webp'))){
        try {
          const img=sharp(file);
          const {format,width,height}=await img.metadata();
          await img.stats();
          if(format!=='webp'||!width||!height) errors.push('Invalid WebP '+path.basename(file));
        } catch { errors.push('Cannot decode '+path.basename(file)); }
      }
      console.log(e.book.title,bytes,'bytes',errors.length?errors:'assets and route OK');
      if(errors.length) process.exitCode=1;
    }
  }
  const brief:Brief|undefined=values.brief?JSON.parse(fs.readFileSync(values.brief,'utf8')):undefined;
  let used=false;
  const seen=new Set<string>();
  const plans=files.map(file=>{
    const area:Area=JSON.parse(fs.readFileSync(file,'utf8'));
    const id=area.key+'/'+area.slug;
    if(seen.has(id)) throw Error('Duplicate page '+id);
    seen.add(id);
    const match=brief && brief.key===area.key && brief.slug===area.slug;
    if(match) used=true;
    const p=planArea(area,match?brief:undefined);
    console.log(id,p.stops.length,'steps,',p.jobs.length,'new art jobs');
    for(const issue of p.issues) console.log('  REVIEW',issue);
    if(command==='check' && (!p.registered || p.issues.length)) process.exitCode=1;
    return {plan:p,source:area.walkthrough.map(({id,title,text,tip,warn})=>({id,title,text,tip,warn}))};
  });
  if(brief&&!used) throw Error('No page matches the supplied brief');
  if(command==='check') return;
  const jobs=plans.reduce((n,p)=>n+p.plan.jobs.length,0);
  const unit=values['unit-cents'], cap=values['budget-cents'];
  if(unit!=null || cap!=null){
    if(!unit || !cap) throw Error('Give both --unit-cents and --budget-cents');
    const quote=budget(jobs,Number(unit),Number(cap));
    console.log('Estimated',quote.cents,'cents for',jobs,'image sheets');
    if(quote.over) throw Error('Over budget. No plan written.');
  }
  const dir=path.resolve(values.out!);
  if(fs.existsSync(dir)) throw Error('Choose a new folder to preserve earlier reviews');
  const report=renderDesk(plans.map(x=>x.plan));
  fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,'review.html'),report,{flag:'wx'});
  fs.writeFileSync(path.join(dir,'plan.json'),JSON.stringify(plans.map(x=>x.plan),null,2)+'\n',{flag:'wx'});
  // Compare the post-edit source with the reviewed fixtures before updating fingerprints.
  // Never auto-approve a changed page or write anything into the repository.
  for(const {plan,source} of plans){
    const folder=path.join(dir,'source',plan.key);
    fs.mkdirSync(folder,{recursive:true});
    fs.writeFileSync(path.join(folder,plan.slug+'.json'),JSON.stringify(source,null,2)+'\n',{flag:'wx'});
  }
  // Keep art direction editable outside the renderer. Never import a draft as trusted markup.
  for(const {plan:p} of plans.filter(x=>!x.plan.registered)){
    const draft:Brief={key:p.key,slug:p.slug,route:p.route,
      shots:Object.fromEntries(p.stops.map(s=>[s.id,{scene:s.scene,capture:s.capture}]))};
    const folder=path.join(dir,'briefs',p.key);
    fs.mkdirSync(folder,{recursive:true});
    fs.writeFileSync(path.join(folder,p.slug+'.json'),JSON.stringify(draft,null,2)+'\n',{flag:'wx'});
  }
  console.log('Saved review.html and plan.json. No API calls or publication.');
}
run().catch(e=>{ console.error(e.message); process.exitCode=1; });
