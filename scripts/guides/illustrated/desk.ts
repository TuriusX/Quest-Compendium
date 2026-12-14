import fs from 'node:fs';
import path from 'node:path';
import { assets, catalog } from './catalog';
import type { Plan } from './planning';

const esc=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

export function renderDesk(plans:Plan[]) {
  const jobs=plans.reduce((n,p)=>n+p.jobs.length,0);
  const stops=plans.reduce((n,p)=>n+p.stops.length,0);
  const cards=plans.map((p,i)=>{
    const edition=catalog.find(e=>e.book.key===p.key&&e.book.slug===p.slug);
    const hero=edition && assets(edition).find(f=>path.basename(f)==='hero.webp');
    const cover=hero && fs.existsSync(hero) ? ` style="background-image:linear-gradient(95deg,#101319f7,#10131989 48%,#10131922),url(data:image/webp;base64,${fs.readFileSync(hero).toString('base64')})"` : '';
    return `<details class="guide" ${p.registered?'':'open'}>
      <summary${cover}><span><small>${esc(p.key.replaceAll('-',' '))} &nbsp; / &nbsp; ${p.registered?'Pilot':'Draft'}</small>
      <h2>${esc(p.name)}</h2><span>${p.stops.length} source steps &nbsp; · &nbsp; ${p.registered ? p.art+' illustrations &nbsp; · &nbsp; '+Math.round(p.bytes/1024)+' KiB' : p.jobs.length+' proposed art jobs'}</span></span>
      <span class="status">${p.issues.length?p.issues.length+' to review':'Editorial review'} &nbsp; <b>＋</b></span></summary>
      <div class="inner"><p class="intro">${esc(p.route)}</p>
      <aside>Hero &nbsp; · &nbsp; ${esc(p.hero)} &nbsp; / &nbsp; <a href="https://questcompendium.com/guides/${p.key}/${p.slug}/" target="_blank" rel="noopener">Open published guide ↗</a></aside>
      ${p.issues.length?`<div class="alert"><small>Resolve before release</small>${p.issues.map(s=>`<p>${esc(s)}</p>`).join('')}</div>`:''}
      <h3>Important pickups</h3>
      <p>Check unlocks, permanent upgrades, keys, unique rewards and quest items against an independent source. Include each pickup in the instructions before the player leaves its location.</p>
      ${p.pickups.map(x=>`<p><strong>${esc(x.id)}</strong> · ${esc(x.names.join(' · '))}</p>`).join('')}
      ${p.unlinked.length?`<aside><strong>Items without a step link</strong><p>Check the prose before adding a second mention.</p>${p.unlinked.map(x=>esc(x.name)+(x.id?' ('+esc(x.id)+')':'')).join(' · ')}</aside>`:''}
      <h3>Shot list</h3>
      ${p.stops.map(s=>`<div class="stop"><strong>${esc(s.id)}</strong><div><h4>${esc(s.title)}</h4><small>${esc(s.action)}</small><p>${esc(s.scene)}</p>${s.items.length?`<aside>${esc(s.items.join(' · '))}</aside>`:''}</div><div><small>In-game check</small><p>${esc(s.capture)}</p></div></div>`).join('')}
      ${p.jobs.length?'<h3>Draft art briefs</h3><p>Review these before generating. Your cost estimate counts one image per brief.</p>':''}
      ${p.jobs.map(j=>`<details class="job"><summary>${esc(j.name)} &nbsp; +</summary><p>${esc(j.prompt)}</p></details>`).join('')}
      <details class="job"><summary>Source revisions &nbsp; +</summary><p>Compare these fingerprints with the registry only after checking the text.</p><pre>${esc(JSON.stringify(p.reviewedCandidate,null,2))}</pre></details>
      </div></details>`;
  }).join('');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Illustration review · Quest Compendium</title>
  <style>
  *{box-sizing:border-box}body{margin:0;background:#101117;color:#e8e6ec;font:15px/1.55 system-ui,sans-serif}
  main,header{width:min(1080px,93%);margin:auto}header{padding:24px 0;border-bottom:1px solid #343444;display:flex;justify-content:space-between;align-items:center}
  header span{font:small-caps bold 22px Georgia;color:#fbf2df}small{display:block;color:#eac889;font-size:11px;text-transform:uppercase;font-weight:700;letter-spacing:.13em}
  h1,h2,h3{color:#fff6e7;font:normal 44px/1.1 Georgia;margin:9px 0}h1{margin-top:35px}h2{font-size:32px}h3{font-size:25px;margin:30px 0 14px}h4{margin:0 0 8px;font-size:16px}
  p{color:#cccbd5;margin:5px 0 10px}aside{font-size:13px;color:#aba9bd}a,strong{color:#d6b9ff}
  .cost,.guide{margin:20px 0;border-radius:16px;background:#191b24;border:1px solid #393a49;overflow:hidden}.cost{padding:22px;display:grid;grid-template-columns:1.25fr 1fr 1fr 1fr;gap:18px;align-items:end}
  label{font-size:13px;color:#c0bbc9}input{margin-top:5px;display:block;background:#101117;color:#fff;font-size:16px;border:1px solid #575568;border-radius:8px;width:100%;padding:10px}
  output,.amount{font:27px Georgia;display:block;color:#fbe6be;padding-top:7px}.cost aside{grid-column:1/-1}
  summary{list-style:none;cursor:pointer;display:flex;align-items:center;justify-content:space-between;padding:25px;background:linear-gradient(117deg,#16242a,#333038);background-position:center;background-size:cover;color:white}
  summary::-webkit-details-marker{display:none}.status{border:1px solid #ffffff50;border-radius:22px;padding:6px 12px;background:#12121cde;font-size:13px;white-space:nowrap}
  b{display:inline-block}.guide[open]>summary b{transform:rotate(45deg)}.inner{padding:24px}.intro{font-size:17px;max-width:800px}
  .alert{border-left:3px solid #e9ba6f;background:#332a26;padding:15px;margin:23px 0}.alert p{margin:4px 0}
  .stop{display:grid;grid-template-columns:42px 1fr 1fr;gap:18px;border-top:1px solid #393a49;padding:20px 0}.stop>div:last-child small{color:#a8d7c5}
  .job summary{background:#252632;color:#d9c8f6;padding:12px;border-radius:8px;margin:8px 0}.job p{padding:10px}pre{overflow:auto;font-size:12px}
  footer{color:#a6a5b9;font-size:13px;padding:12px 0 45px}
  @media(max-width:700px){h1{font-size:35px}h2{font-size:26px}header span{font-size:18px}.cost{grid-template-columns:1fr 1fr;padding:16px}.stop{grid-template-columns:28px 1fr;gap:10px}.stop>div:last-child{grid-column:2}summary{align-items:start;flex-direction:column;gap:12px}.inner{padding:16px}.status{align-self:flex-start}}
  </style><header><span>◆ Quest Compendium</span><small>Local review</small></header>
  <main><h1>Illustration review</h1><p>${plans.length} areas &nbsp; / &nbsp; ${stops} source steps &nbsp; / &nbsp; ${plans.reduce((n,p)=>n+p.art,0)} illustrations on file</p>
  <section class="cost"><div><small>New art jobs</small><span class="amount">${jobs}</span></div>
  <label>USD per image sheet<input id="rate" type="number" step="0.01" min="0" placeholder="Enter rate"></label>
  <label>Budget in USD<input id="limit" type="number" step="0.01" min="0" placeholder="Optional"></label>
  <div><small>Estimate</small><output aria-live="polite" id="estimate">—</output></div>
  <aside id="note">Only new art jobs count. Excludes retries, labor, game captures and hosting. No paid requests are made.</aside></section>
  ${cards}<footer>Use illustrations for atmosphere. Confirm directions, exact menus and safe landings in game. An existing image still needs a rights and quality check. This report never publishes or changes a guide.</footer></main>
  <script>
  const price=document.getElementById('rate'), cap=document.getElementById('limit'), result=document.getElementById('estimate');
  function update(){
    if(!price.value || !price.validity.valid || !cap.validity.valid){result.textContent='—';return}
    const cents=${jobs}*Math.round(price.valueAsNumber*100);
    result.textContent='$'+(cents/100).toFixed(2)+(cap.value?(cents>Math.round(cap.valueAsNumber*100)?' · over budget':' · within budget'):'');
  }
  [price,cap].forEach(el=>el.addEventListener('input',update));
  </script></html>`;
}
