// Enhance just the published website. Leave the source DOM alone if the expected layout changed.
(() => {
  const template = document.querySelector('#qc-illustrated');
  const article = document.querySelector('main article');
  const walk = article?.querySelector('#walkthrough');
  const side = article?.parentElement.querySelector('aside > div');
  // The owner editor maps clicks to original paragraphs. Keep its source view intact.
  if (!template || !walk || !side || !window.HTMLDialogElement ||
      document.querySelector('script[src^="/_qc/e.js"]') ||
      getComputedStyle(document.documentElement).getPropertyValue('--qci-ready').trim() !== '1') return;

  const root = template.content;
  const banner = root.querySelector('.banner');
  const nav = root.querySelector('.itinerary');
  const route = root.querySelector('.journey');
  const dialog = root.querySelector('dialog');
  const stops = [...route.querySelectorAll('[data-stop]')];
  const rows = [...walk.querySelectorAll(':scope > ol > li[id]')];
  const byId = new Map(stops.map(stop => [stop.dataset.stop, stop]));
  const order = template.dataset.order || stops.map(s=>s.dataset.stop).join(' ');
  if (!rows.length || byId.size !== stops.length || rows.map(r=>r.id).join(' ') !== order ||
      rows.some(row => !byId.get(row.id)?.querySelector('[data-notes]'))) return;

  function mode(stop, value) {
    stop.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === value));
    stop.querySelectorAll('[data-view]').forEach(v => v.hidden = v.dataset.view !== value);
  }
  function pin(stop, value) {
    stop.querySelectorAll('button[data-pin]').forEach(b => b.setAttribute('aria-pressed', b.dataset.pin === value));
    stop.querySelectorAll('g[data-pin]').forEach(g => g.classList.toggle('selected', g.dataset.pin === value));
    stop.querySelectorAll('[data-hint]').forEach(h => h.hidden = h.dataset.hint !== value);
  }
  const preference = nav.querySelector('[data-prefer]');
  function applyPreference() {
    stops.forEach(s => mode(s, preference.checked ? 'diagram' : 'scene'));
  }
  const key = 'qc.illustrated.directions';
  try { preference.checked = localStorage.getItem(key) === '1'; } catch { /* private browsing */ }
  preference?.addEventListener('change', () => {
    applyPreference();
    try { localStorage.setItem(key, preference.checked ? '1' : '0'); } catch { /* session only */ }
  });
  if (preference) applyPreference();

  const pages = [...dialog.querySelectorAll('[data-page]')];
  let page = null;
  function show(index) {
    page = index;
    dialog.querySelector('[data-index]').hidden = index !== null;
    dialog.querySelector('[data-viewer]').hidden = index === null;
    pages.forEach((p,i) => p.hidden = i !== index);
    dialog.querySelector('[data-counter]').textContent = (index + 1) + ' / ' + pages.length;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    if (!dialog.contains(document.activeElement) || document.activeElement.closest('[hidden]')) {
      dialog.querySelector('[data-close]').focus({preventScroll:true});
    }
  }
  function advance(delta) {
    if (page !== null) show((page + delta + pages.length) % pages.length);
  }
  dialog.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') advance(-1);
    if (e.key === 'ArrowRight') advance(1);
  });
  let start;
  dialog.addEventListener('touchstart', e => { start = e.touches.length === 1 ? e.touches[0] : null; }, {passive:true});
  dialog.addEventListener('touchend', e => {
    if (!start || e.touches.length) return;
    const dx = e.changedTouches[0].clientX - start.clientX;
    const dy = e.changedTouches[0].clientY - start.clientY;
    if (Math.abs(dx) > Math.max(65, Math.abs(dy)*1.6)) advance(dx < 0 ? 1 : -1);
    start = null;
  }, {passive:true});
  function click(event) {
    const el = event.target.closest('button, a, [data-pin]');
    if (!el) return;
    const data = el.dataset;
    if ('mode' in data) mode(el.closest('.stop'), data.mode);
    if ('pin' in data) pin(el.closest('.stop'), data.pin);
    if ('album' in data) show(null);
    if ('photo' in data) {
      const index = pages.findIndex(p => p.dataset.page === data.photo);
      if (index >= 0) show(index);
    }
    if ('delta' in data) advance(Number(data.delta));
    if ('close' in data || (dialog.contains(el) && el.matches('a'))) dialog.close();
  }
  for (const el of [banner, route, dialog]) el.addEventListener('click', click);

  // Preserve every deep link and the original guide notes, including images, edits and tips.
  stops.forEach(stop => {
    pin(stop, '0');
    stop.id = stop.dataset.stop;
  });
  rows.forEach((row,i) => {
    const stop = byId.get(row.id);
    row.removeAttribute('id');
    const list = document.createElement('ol');
    // Approved player suggestions are inserted as siblings after their anchor.
    const extras = [];
    for (let node = row.nextElementSibling; node && node !== rows[i+1]; node = node.nextElementSibling) {
      extras.push(node);
    }
    list.append(row);
    stop.querySelector('[data-notes]').append(list);
    stop.querySelector('[data-notes]').after(...extras);
  });
  route.id = walk.id;
  walk.remove();
  const title = article.querySelector('h1');
  if (title) banner.querySelector('h1').replaceWith(title);
  article.parentElement.before(banner);
  article.prepend(route);
  document.body.append(dialog);

  // Only the enhanced English visitor view. Move live nodes to retain event handlers,
  // progress, fragment identifiers, notes and links in the original article.
  function organizeReference() {
    const parts = Array.from(article.children);
    const end = parts.findIndex(el => el.matches('[data-qc-ask],#up-next'));
    const limit=end<0 ? parts.findLastIndex(el=>el.matches('section,details'))+1 : end;
    const heading = route.querySelector(':scope > h2:last-child');
    if (!heading || limit < 2) return;
    const items = parts.slice(1,limit).filter(el=>!el.matches('script,template,[data-resume],a.qc-site-only'));
    // The recommended list repeats some checklist IDs. Give each one a single
    // destination, carrying over the recommendation's extra rarity and effect.
    for(const row of article.querySelectorAll('#worth-it .qc-check[id]')){
      const dest=article.querySelector('#checklist #'+CSS.escape(row.id));
      const name=row.querySelector('strong');
      const title=dest?.querySelector('strong');
      if(!name||!title||name.textContent!==title.textContent)continue;
      const content=title.parentElement;
      const extra=Array.from(name.parentElement.children).filter(node=>!content.textContent.includes(node.textContent));
      title.after(...extra);
      const link=document.createElement('a');
      link.href='#'+dest.id;
      link.textContent=name.textContent+' →';
      link.className='ref-shortcut';
      row.replaceWith(link);
    }
    // Several legacy choice tables restart at c1 mid-table. Keep the first link stable.
    for(const row of article.querySelectorAll('#choices tr[id]')){
      if(document.getElementById(row.id)===row)continue;
      const base=row.id;
      for(let i=2;document.getElementById(row.id)!==row;i++)row.id=base+'-'+i;
    }
    const groups = [
      ['Items & secrets','checklist items dont-miss secrets worth-it before-you-leave','M3 8l4-5h10l4 5-9 13L3 8Zm0 0h18M9 8l3 13 3-13'],
      ['Fights & enemies','fights enemies','M3 3l4 1 12 13-2 2L4 7Zm12 17 5-5m-2 3 3 3M21 3l-4 1-3 4m7-5-1 4-4 4M9 15l-6 6m1-6 5 5'],
      ['Choices & people','choices shops people quests','M6 3a3 3 0 1 0 .01 0M18 3a3 3 0 1 0 .01 0M6 9v12m0-3q0-5 6-5t6-4'],
      ['Tips & achievements','tips achievements','M6 3h12v5a6 6 0 0 1-12 0Zm0 2H2q0 7 5 6m11-6h4q0 7-5 6m-5 3v6m-5 1h10'],
      ['Area overview','','M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2Zm6-2v16m6-14v16']
    ];
    const make=(tag,text='')=>{const el=document.createElement(tag);el.textContent=text;return el;};
    const box=make('section'), header=make('div'), results=make('p'), field=make('input');
    box.id='area-reference';
    heading.textContent='Area reference';
    const back=make('a','↑ Walkthrough');
    back.href='#walkthrough';
    header.append(heading,back);
    field.type='search';
    field.placeholder='Search items, enemies, choices and more';
    field.setAttribute('aria-label','Search area reference');
    results.setAttribute('role','status');
    results.hidden=true;
    box.append(header,field,results);
    const jump=make('a',heading.textContent);
    jump.href='#'+box.id;
    banner.querySelector('.buttons')?.append(jump);
    route.after(box);
    const picker=nav.querySelector('[data-jump]');
    if(picker)picker.add(new Option(heading.textContent,jump.hash));
    const panes=[];
    for(const el of items){
      if(el.matches('nav[aria-label="On this page"]')) { el.hidden=true;continue; }
      const group=groups.find(g=>el.id && g[1].split(' ').includes(el.id))||groups.at(-1);
      (group.nodes??=[]).push(el);
    }
    for(const group of groups){
      if(!group.nodes)continue;
      const panel=make('details'), title=make('summary'), words=make('span');
      const titles=group.nodes.map(el=>el.querySelector('h2,summary')?.textContent.trim()).filter(Boolean);
      const name=group.nodes.length===1 && titles.length?titles[0]:group[0];
      title.innerHTML='<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="'+group[2]+'"/></svg>';
      words.append(make('b',name));
      if(titles.length>1) words.append(make('small',[...new Set(titles)].join(' · ')));
      title.append(words);
      panel.append(title,...group.nodes);
      panes.push(panel);
      box.append(panel);
    }
    const normalize=t=>t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f’']/g,'').trim();
    const index=panes.map(panel=>({panel,sections:Array.from(panel.children).slice(1).map(el=>({
      el,text:normalize(el.textContent),rows:Array.from(el.querySelectorAll('tbody tr,.qc-check,li')).filter(row=>!row.parentElement.closest('tr,.qc-check,li'))
    }))}));
    let restore;
    function filter(){
      const q=normalize(field.value);
      if(q && !restore)restore=panes.filter(p=>p.open);
      let found=0;
      for(const {panel,sections} of index){
        const all=!q||normalize(panel.firstElementChild.querySelector('b').textContent).includes(q);
        for(const {el,text,rows} of sections){
          const duplicate=el.id==='worth-it' && [...el.querySelectorAll('.ref-shortcut')].some(a=>normalize(a.textContent).includes(q));
          el.classList.toggle('ref-hide',!all&&(!text.includes(q)||duplicate));
          const match=rows.filter(row=>normalize(row.textContent).includes(q));
          for(const row of rows)row.classList.toggle('ref-hide',!all && match.length>0 && !match.includes(row));
          if(q && !el.classList.contains('ref-hide') && el.matches('details'))el.open=true;
        }
        panel.hidden=sections.every(s=>s.el.classList.contains('ref-hide'));
        if(!panel.hidden)found++;
        if(q)panel.open=!panel.hidden;
        else if(restore)panel.open=restore.includes(panel);
      }
      if(!q)restore=null;
      results.hidden=!q||!!found;
      results.textContent='No matches in the area reference. Try a shorter name or check the walkthrough.';
    }
    field.addEventListener('input',filter);
    function reveal(){
      const target=document.getElementById(location.hash.slice(1));
      if(!target||!article.contains(target))return;
      if(box.contains(target)&&field.value){field.value='';filter();}
      for(let el=target;el&&el!==article;el=el.parentElement) if(el.matches('details'))el.open=true;
      if(box.contains(target))target.scrollIntoView();
    }
    addEventListener('hashchange',reveal);
    document.addEventListener('click',e=>{
      const link=e.target.closest('a[href^="#"]');
      if(!link)return;
      if(link.hash===location.hash)requestAnimationFrame(reveal);
    });
    reveal();
  }
  organizeReference();
  const desktop = matchMedia('(min-width:1024px)');
  function positionNav() {
    if (desktop.matches) side.prepend(nav);
    else route.querySelector('.stop').before(nav);
  }
  positionNav();
  desktop.addEventListener('change', positionNav);
  const links = [...nav.querySelectorAll('a')];
  const jump = nav.querySelector('[data-jump]');
  jump?.addEventListener('change', () => {
    if (!jump.value) return;
    if (location.hash === jump.value) document.getElementById(jump.value.slice(1))?.scrollIntoView();
    else location.hash = jump.value;
  });
  let queued = false;
  function highlight() {
    queued = false;
    const i = Math.max(0, stops.filter(s => s.getBoundingClientRect().top < innerHeight * 0.38).length - 1);
    if (jump && jump.selectedIndex !== i) jump.selectedIndex = i;
    links.forEach((a,k) => k === i ? a.setAttribute('aria-current','step') : a.removeAttribute('aria-current'));
  }
  window.addEventListener('scroll', () => {
    if (!queued) { queued = true; requestAnimationFrame(highlight); }
  }, {passive:true});
  highlight();
  if (location.hash && !location.hash.includes(':~:')) {
    const target = document.getElementById(location.hash.slice(1));
    if (target && article.contains(target)) {
      const notes = target.closest('[data-notes]');
      if (notes) notes.open = true;
      target.scrollIntoView();
    }
  }
})();
