(() => {
  const nav=document.querySelector('.front-nav');
  if(!nav) return;
  function close(except){
    for(const item of nav.querySelectorAll('details[open]')) if(item!==except) item.open=false;
  }
  document.addEventListener('click',e=>close(e.target.closest('a')?null:e.target.closest('details')));
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'){nav.querySelector('details[open] summary')?.focus();close();}
  });
  // Keep all nine descriptions readable when JS is off.
  for (const item of document.querySelectorAll('#features>.grid>div')) {
    const title=item.querySelector('h3');
    if(!title) continue;
    const entry=document.createElement('details'), summary=document.createElement('summary');
    const icon=item.querySelector('svg,i');
    if(icon) summary.append(icon);
    summary.append(title.textContent);
    title.remove();
    entry.append(summary,...Array.from(item.childNodes));
    item.replaceWith(entry);
  }
  const shelf=document.querySelector('.front-shelf + .grid');
  if(!shelf?.firstElementChild)return;
  const [back,forward]=nav.ownerDocument.querySelectorAll('.front-shelf [data-slide]');
  const update=()=>{
    const end=shelf.scrollWidth-shelf.clientWidth;
    back.hidden=forward.hidden=end<2;
    back.disabled=shelf.scrollLeft<=1;
    forward.disabled=shelf.scrollLeft>=end-1;
  };
  for(const b of [back,forward]) b.addEventListener('click',()=>{
    const gap=parseFloat(getComputedStyle(shelf).columnGap)||0;
    const width=shelf.firstElementChild.getBoundingClientRect().width+gap;
    shelf.scrollBy({left:width*Number(b.dataset.slide),behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});
  });
  shelf.addEventListener('scroll',update,{passive:true});
  window.addEventListener('resize',update);
  update();
})();
