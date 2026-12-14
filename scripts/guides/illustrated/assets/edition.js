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
