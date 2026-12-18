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

// A local, illustrated walkthrough. Only load an image after a player chooses a demo.
;(()=>{
  const dialog=document.getElementById('qc-trial'), open=document.querySelector('.trial-open');
  if(!dialog?.showModal || !open) return;
  const games=dialog.querySelectorAll('[data-game]');
  const scenes=dialog.querySelectorAll('[data-scene]');
  function choose(game){
    for(const button of games) button.setAttribute('aria-pressed',String(button.dataset.game===game));
    for(const scene of scenes){
      scene.hidden=scene.dataset.scene!==game;
      const img=scene.querySelector('img');
      if(!scene.hidden && !img.hasAttribute('src')) img.src=img.dataset.src;
    }
    dialog.scrollTop=0;
  }
  for(const button of games) button.onclick=()=>choose(button.dataset.game);
  for(const scene of scenes){
    const reveal=scene.querySelector('[data-reveal]'), answer=scene.querySelector('[data-answer]');
    reveal.onclick=()=>{
      reveal.hidden=true;
      answer.hidden=false;
      answer.focus({preventScroll:true});
      if(answer.getBoundingClientRect().top>dialog.getBoundingClientRect().bottom-85)
        answer.scrollIntoView({block:'nearest'});
    };
    scene.onchange=()=>{
      const done=scene.querySelectorAll('input:checked').length;
      scene.querySelector('[aria-live]').textContent=done+' / '+scene.querySelectorAll('input').length;
    };
  }
  function start(game){
    choose(game);
    if(!dialog.open) dialog.showModal();
    dialog.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
  }
  const deepLink=()=>location.hash.match(/^#demo-(elden|bg3)$/)?.[1];
  function follow(){
    const game=deepLink();
    if(game) start(game);
    else if(dialog.open) dialog.close();
  }
  open.hidden=false;
  open.onclick=()=>start('elden');
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{
    if(deepLink()) history.replaceState(history.state,'',location.pathname+location.search);
    open.focus({preventScroll:true});
  });
  window.addEventListener('hashchange',follow);
  follow();
})();

// The screenshots are ordinary links so visitors can inspect the full-size panels.
;(()=>{
  const picker=document.querySelector('.show-choices');
  if(picker){
    picker.hidden=false;
    const buttons=picker.querySelectorAll('[data-platform]');
    function show(platform){
      for(const b of buttons) b.setAttribute('aria-pressed',String(b.dataset.platform===platform));
      for(const item of document.querySelectorAll('.showcase [data-preview]'))
        item.hidden=item.dataset.preview!==platform;
    }
    for(const b of buttons) b.onclick=()=>show(b.dataset.platform);
    if(/Steam Deck|SteamDeck/i.test(navigator.userAgent)) show('deck');
  }
  const btn=document.querySelector('[data-install-copy]');
  const zip=document.querySelector('#steam-deck code');
  const status=document.querySelector('[data-install-status]');
  if(btn && zip && status){
    btn.hidden=false;
    btn.onclick=async()=>{
      try{
        await navigator.clipboard.writeText(zip.textContent.trim());
        status.textContent=btn.dataset.done;
      }catch{
        const range=document.createRange();
        range.selectNodeContents(zip);
        const selection=window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        status.textContent=btn.dataset.fallback;
      }
    };
  }
  if(location.hash==='#qc-app') location.replace('#download');
})();
