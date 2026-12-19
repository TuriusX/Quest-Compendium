import { type Note, routes } from './missableNotes';
import { checklistCSS } from './missableStyle';
import { checklistJS } from './missableScript';

export type Row = { slug:string; area:string; e:{ id:string; name:string; where?:string; how?:string; lockout?:string } };
const esc = (v:string) => v.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const badges = {miss:'One visit', recover:'Can return or recover', choice:'Decision', extra:'Optional'};
const symbols: Record<Note['icon'],string> = {
  book:'M5 10Q16 7 24 15Q32 7 43 10V38Q33 35 24 42Q15 35 5 38ZM24 15V42M10 17L18 19M10 23L18 25M10 29L18 31M30 20L38 17M30 26L38 23M30 32L38 29',
  gem:'M4 18L14 8H34L44 18L24 42ZM4 18H44M14 8L16 18L24 42L32 18L34 8M16 18L24 8L32 18',
  chip:'M10 10H38V38H10ZM17 17H31V31H17ZM17 4V10M24 4V10M31 4V10M17 38V44M24 38V44M31 38V44M4 17H10M4 24H10M4 31H10M38 17H44M38 24H44M38 31H44',
  blade:'M15 27L32 7L43 5L41 16L21 33ZM18 30L38 10M10 25L23 38M14 32L6 40L9 43L17 35M5 38L11 44',
  gun:'M4 16H28L33 20H40V26H29L26 30H20L17 37H10L13 26H4ZM40 21H45V25H40M11 16V11H23V16M13 26H23M10 21H20M26 21H29',
  armor:'M16 6Q24 17 32 6L43 12L40 21L34 18L35 37L24 43L13 37L14 18L8 21L5 12ZM14 22L24 28L34 22M24 28V42M14 30L24 36L34 30M16 6L24 20L32 6',
  ring:'M14 16A15 15 0 1 0 34 16M19 20A10 10 0 1 0 29 20M13 11L18 5H30L35 11L24 23ZM13 11H35M24 5V23',
  bag:'M14 15L10 6L18 9L24 5L30 9L38 6L34 15M16 17Q-4 39 14 42H34Q52 39 32 17ZM12 16H36M24 23V36M18 29H30',
};
function card(note:Note){
  const ref = note.refs[0];
  const id = [ref.slug,ref.id,ref.name].join('/');
  return `<div class="loot ${note.level}" data-card="${esc(id)}">
    <header><svg class="sigil" aria-hidden="true" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round"><path d="${symbols[note.icon]}"/></svg>
    <div><div class="badge">${badges[note.level]}</div><h3>${esc(note.title)}</h3></div></header>
    <p class="end"><strong>${note.level==='choice'?'Your choice':note.level==='miss'?'Before you leave':'If you miss it'}</strong> · ${esc(note.deadline)}</p><p>${esc(note.how)}</p>
    <div class="mark mjs"><label><input autocomplete="off" type="checkbox" aria-label="Done · ${esc(note.title)}"><span>Mark done</span></label></div></div>`;
}
export function checklistFor(key:string,rows:Row[]|undefined,enabled:boolean){
  const route = enabled && Object.hasOwn(routes,key) ? routes[key] : undefined;
  if (!route || !rows?.length) return;
  const rowAt = new Map(rows.map(r=>[r.slug+'/'+r.e.id,r]));
  const reviewed = new Set<Row>();
  for(const stop of route.stops) for(const note of stop.cards) for(const ref of note.refs){
    const r = rowAt.get(ref.slug+'/'+ref.id);
    // Disputed rows never enter the list. Don't republish advice for a removed or reassigned item.
    if(!r || r.e.name!==ref.name) return;
    reviewed.add(r);
  }
  const other = rows.filter(r=>!reviewed.has(r));
  return {route, other, rowAt};
}
type Checklist = NonNullable<ReturnType<typeof checklistFor>>;
export function leaveLink(list:Checklist|undefined, slug:string){
  const stop = list?.route.stops.find(s=>s.cards.some(c=>c.refs.some(r=>r.slug===slug)));
  return stop ? `<a href="../missables/#stop-${stop.slug}" class="block mt-2 text-[#a87ffb] hover:underline">Before you leave · ${esc(stop.label)} checklist →</a>` : '';
}
export function renderChecklist(list:Checklist, key:string, game:string, art:string, others:string, actions:string) {
  const {route,other,rowAt}=list;
  const nav=route.stops.map((s,i)=>`<a href="#stop-${s.slug}"><span>${String(i+1).padStart(2,'0')}</span>${esc(s.label)}</a>`).join('');
  const chapters=route.stops.map((s,i)=>{
    const links = new Map(s.cards.flatMap(n=>n.refs).map(r=>[r.slug,rowAt.get(r.slug+'/'+r.id)!.area]));
    const extra=s.cards.filter(c=>c.level==='extra');
    return `<section id="stop-${s.slug}" data-stop>
      <div class="eyebrow">Stop ${String(i+1).padStart(2,'0')} / ${esc(s.label)}</div>
      <h2>${esc(s.place)}</h2>
      <p class="advice">${esc(s.tip)}</p>
      <div class="deck">${s.cards.filter(c=>c.level!=='extra').map(card).join('')}</div>
      ${extra.length?`<details><summary>Supplies and side trips · ${extra.length}</summary><div class="deck">${extra.map(card).join('')}</div></details>`:''}
      <div class="path"><span>Walkthrough</span>${[...links].map(([slug,name])=>`<a href="../${esc(slug)}/">${esc(name)} ↗</a>`).join('')}</div></section>`;
  }).join('');
  const more=other.length ? `<details><summary>More entries from the area guides · ${other.length}</summary>${other.map(r=>`<p class="advice"><a href="../${esc(r.slug)}/#e-${esc(r.e.id)}">${esc(r.e.name)} · ${esc(r.area)}</a> ${esc([r.e.where,r.e.how,r.e.lockout].filter(Boolean).join(' '))}</p>`).join('')}</details>` : '';
  return `<article class="qcm ${route.color} min-w-0 w-full max-w-5xl mx-auto" data-checklist="${esc(key)}">
    <style>${checklistCSS}</style>
    <p class="crumb qc-site-only"><a href="../../">Guides</a> / <a href="../">${esc(game)}</a> / Missables</p>
    <div class="banner">${art}<div class="brief"><div class="eyebrow">Before you leave &nbsp; / &nbsp; ${route.stops.length} stops</div>
    <h1>${esc(route.title)}</h1><b>${esc(route.headline)}</b><p>${esc(route.intro)}</p></div></div>
    <nav class="rail" aria-label="Jump to a location">${nav}</nav>
    <div class="tools mjs"><b data-count aria-live="polite"></b>
    <input type="search" aria-label="Find an item or location" placeholder="Find an item or location">
    <label><input type="checkbox" data-hide>Hide completed</label><button type="button" data-clear hidden>Show everything</button>
    <progress value="0" max="1" aria-label="Checklist progress"></progress></div>
    <p class="note mjs" data-save>Progress stays in this browser.</p><p class="advice mjs" role="status" data-empty hidden></p>
    ${chapters}${more}
    <div class="foot"><a href="../">All areas</a>${others}</div>
    <details><summary>Sources and further reading</summary><div class="path">${route.sources.map(([name,url])=>`<a rel="noopener noreferrer" href="${esc(url)}">${esc(name)} ↗</a>`).join('')}</div></details>
    <div class="qc-site-only"><h2>Continue in Quest Compendium</h2>${actions}</div>
  </article><script>${checklistJS}</script>`;
}
