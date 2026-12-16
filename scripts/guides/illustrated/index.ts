import fs from 'node:fs';
import path from 'node:path';
import { assets, catalog, checkEdition, sourceIssues, type Step, type Stop } from './catalog';
import { controls } from './labels';
import { actOneGuide, activeChapter } from './actOne';

// Keep this outside <article>. The apps consume the unchanged article, without site JS.
export function illustratedGuide(out: string, language: string, key: string, slug: string,
  steps: readonly Step[], checklist: boolean, enabled?: boolean) {
  if (language !== 'en') return '';
  const chapter = activeChapter(key, slug);
  if (chapter && enabled !== false) return actOneGuide(out, chapter, steps, checklist);
  const edition = catalog.find(e=>e.book.key===key && e.book.slug===slug);
  if (!edition || !(enabled ?? (process.env[edition.flag] === '1'))) return '';
  const {book}=edition;
  // Keep game-specific references linked when only the scene and portrait art is cleared.
  const linkedItems = key === 'elden-ring' && process.env.QC_ER_ITEM_ICONS !== '1';
  const gallery = book.art.map((_,i)=>i).filter(i=>!linkedItems || book.art[i].sheet!=='object');
  const stops=book.stops;
  const issues=[...sourceIssues(edition,steps),...checkEdition(edition).errors];
  if (issues.length) {
    if (enabled===undefined) console.warn('Keeping standard guide', key, slug, issues.join(', '));
    return '';
  }
  const assetRoot = '/assets/illustrated/' + book.key + '/' + book.slug;
  const dest = path.join(out, assetRoot);
  fs.mkdirSync(dest, { recursive: true });
  for (const file of assets(edition)) {
    if (linkedItems && path.basename(file) === edition.sheets.object.file) {
      const previous = path.join(dest,edition.sheets.object.file);
      if (fs.existsSync(previous)) fs.unlinkSync(previous);
      continue;
    }
    if (path.basename(file)===edition.theme) fs.appendFileSync(path.join(dest,'edition.css'),fs.readFileSync(file));
    else fs.copyFileSync(file,path.join(dest,path.basename(file)));
  }
  const ui = controls(language);
  const album = `<button data-album>▧ &nbsp;${ui.gallery}</button>`;
  const check = checklist ? `<a href="#checklist">${ui.checklist}</a>` : '';
  const link = (url: string, title: string) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${title} ↗</a>`;
  const ref = (id: string | number) => typeof id === 'string'
    ? link(id, book.sources.find(([,url])=>url===id)?.[0] || ui.sources)
    : link(edition.roomReference!.replace('{n}',String(id)), ui.reference);
  const credit = (n:number) => book.art[n].sheet === 'object' ? link(book.art[n].creditUrl!,book.itemCredit) : ui.ai;
  function photo(n: number) {
    const {sheet,tile,title} = book.art[n];
    if (linkedItems && sheet === 'object') return '';
    const {columns,rows} = edition.sheets[sheet];
    const x = (tile % columns) * 100 / Math.max(1,columns-1);
    const row = Math.floor(tile / columns);
    const y = row * 100 / Math.max(1,rows-1);
    return `<span role="img" aria-label="${title} · ${sheet==='object'?ui.reference:ui.ai}" class="print ${['detour','roads'].includes(sheet) ? 'scene '+sheet : sheet}" style="background-position:${x}% ${y}%"></span>`;
  }
  const zoom = (n: number) => `<button class="zoom" data-photo="${n}">${photo(n)}</button>`;
  const card = (n: number) => {
    const art = book.art[n];
    if (linkedItems && art.sheet==='object') {
      return `<div class="profile"><div><small>${art.label}</small><h4>${art.title}</h4><p>${art.caption}</p><div class="credit">${link(art.creditUrl!,'View item on Eldenpedia')}</div></div></div>`;
    }
    return `<div class="profile">${zoom(n)}<div><small>${art.label}</small><h4>${art.title}</h4><p>${art.caption}</p>${art.sheet==='object'?`<div class="credit">${credit(n)}</div>`:''}</div></div>`;
  };
  const trips = book.branches ? `<div id="side-trips"><small>${book.tripsIntro}</small><div class="trips">${book.branches.map(b=>
    `<a href="#${b.id}"><span class="trip-art">${photo(b.art)}</span><span>${b.name}<em>${b.goal}</em></span></a>`).join('')}</div></div>` : '';
  const jump = (item:NonNullable<Stop['prerequisite']>) => `<a href="${item.href}">${item.text}</a>`;
  function onward(stop: Stop, i: number) {
    const links = stop.returnToRoad ? book.returns : stop.links;
    if (links) return (stop.finish ? zoom(book.closingScene) : '') + `<div class="fork">${links.map(jump).join('')}</div>`;
    return i+1===stops.length ? zoom(book.closingScene) : `<a class="onward" href="#${stops[i+1].id}">${stops[i+1].room} →</a>`;
  }
  function room(stop: Stop, i: number) {
    const copy = stop.copy.split('\n').map(line => `<p>${line.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</p>`).join('');
    const marker = stop.marker && !/^\d+$/.test(stop.marker) ? stop.marker : String(stop.marker || i+1).padStart(2,'0');
    return `<section class="stop" data-stop="${stop.id}">
      <div class="step-title"><b>${marker}</b><div><small>${stop.room}</small><h3>${stop.title}</h3></div></div>
      ${stop.prerequisite ? jump(stop.prerequisite) : ''}
      <div class="bar"><div class="modes"><button data-mode="scene" aria-pressed="true">${ui.scene}</button><button data-mode="diagram" aria-pressed="false">${ui.directions}</button></div>${album}</div>
      <div data-view="scene">${zoom(stop.scene)}<div class="bar credit">${ui.ai} ${ref(stop.ref)}</div></div>
      <div data-view="diagram" hidden>
        <svg viewBox="0 0 380 210" role="img" aria-label="${stop.room} · ${ui.diagram}">
          <rect x="10" y="13" width="360" height="184" rx="46" fill="none" stroke="#665b74"/>
          <g class="floor">${stop.floor}</g>
          <path d="${stop.path}" stroke="#eed09a" stroke-width="2" stroke-linecap="round" stroke-dasharray="4 5" fill="none"/>
          ${stop.pins.map((p,k)=>`<g data-pin="${k}" transform="translate(${p.x} ${p.y})"><circle r="18"/><text y="5">${k+1}</text></g>`).join('')}
        </svg>
        <div class="pins">${stop.pins.map((p,k)=>`<button data-pin="${k}">${k+1} · ${p.name}</button>`).join('')}</div>
        <div aria-live="polite">${stop.pins.map((p,k)=>`<div data-hint="${k}"><p>${p.hint}</p><div class="bar credit">${ui.diagram} ${ref(p.ref || stop.ref)}</div></div>`).join('')}</div>
      </div>
      <div class="prose">${copy}</div>
      ${stop.portrait == null ? '' : card(stop.portrait)}
      ${stop.compare ? `<div class="pair">${stop.compare.map(card).join('')}</div>` : ''}
      <p class="transition-line">↳ &nbsp;${stop.next}</p>
      ${stop.objects.length ? `<details ${stop.expandItems ? 'open' : ''}><summary>${ui.items} &nbsp; ${stop.objects.map(photo).join('')}</summary>${stop.objects.map(card).join('')}</details>` : ''}
      <details><summary>${stop.help[0]}</summary><p>${stop.help[1]}</p></details>
      ${stop.sourceTitle ? `<details data-notes><summary>${ui.notes} · ${stop.sourceTitle}</summary></details>` : ''}
      ${onward(stop,i)}
    </section>`;
  }
  // Only reviewed, repository-authored copy and SVG go in this template. Never interpolate
  // database fields here. Original content (including edits) is moved as DOM nodes.
  return `<link rel="stylesheet" href="${assetRoot}/edition.css">
  <template id="qc-illustrated" data-order="${Object.keys(edition.reviewed).join(' ')}">
    <div class="qci banner"><small>${book.game} &nbsp; ◆ &nbsp; ${book.region}</small>
      <h1>${book.title}</h1><p>${book.subtitle}</p>
      <div class="buttons"><a href="#${stops[0].id}">${ui.start}</a>${check}${album}</div><span>${ui.ai}</span>
    </div>
    <nav class="qci itinerary" aria-label="${ui.route}"><small>${ui.route}</small>
      ${book.branches ? `<select data-jump aria-label="${ui.route}">
        ${stops.map(s=>`<option value="#${s.id}">${s.marker} · ${s.room}</option>`).join('')}
        <option value="#side-trips">${book.tripsTitle}</option></select>` : ''}
      ${stops.map((s,i)=>`${s.group ? `<small>${s.group}</small>` : ''}<a href="#${s.id}"><b>${s.marker || i+1}</b>${s.room}</a>`).join('')}
      <label><input type="checkbox" data-prefer> ${ui.prefer}</label>
    </nav>
    <div class="qci journey">
      <h2>${book.heading}</h2><p>${book.intro}</p>
      ${trips}
      ${stops.map(room).join('')}
      <details><summary>${ui.sources}</summary><p>${ui.disclosure}</p>${book.sources.map(([name,url])=>link(url,name)).join('<br>')}</details>
      ${key === 'baldur-s-gate-3' ? `<p class="credit">This unofficial guide is permitted under the ${link('https://company.wizards.com/en/legal/fancontentpolicy','Fan Content Policy')}. Wizards of the Coast has not approved or endorsed it. Some materials belong to Wizards of the Coast. © Wizards of the Coast LLC. Game art © Larian Studios.</p>` : ''}
      <h2>${ui.guide}</h2>
    </div>
    <dialog class="qci reader" aria-label="${ui.gallery}">
      <div class="bar"><button data-album>${ui.gallery} · ${gallery.length}</button><button data-close aria-label="${ui.close}">✕</button></div>
      <div data-index><p>${ui.disclosure}</p><div class="tiles">
        ${gallery.map(n=>`<button data-photo="${n}">${photo(n)}${book.art[n].title}<small>${book.art[n].sheet==='object'?book.itemCredit:ui.ai}</small></button>`).join('')}
      </div></div>
      <div data-viewer><div aria-live="polite">
        ${gallery.map(n=>`<div data-page="${n}">${photo(n)}<small>${credit(n)} · ${book.art[n].label}</small><h3>${book.art[n].title}</h3><p>${book.art[n].caption}</p>
          <a href="#${book.stops[book.art[n].stop].id}">${ui.go} · ${book.stops[book.art[n].stop].room} →</a></div>`).join('')}
      </div><div class="bar"><button data-delta="-1">← ${ui.prev}</button><span data-counter></span><button data-delta="1">${ui.next} →</button></div></div>
    </dialog>
  </template><script defer src="${assetRoot}/edition.js"></script>`;
}
