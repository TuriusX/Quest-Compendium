// Site-only enhancement. The app receives a complete static article with native links and details.
export const checklistJS = String.raw`(function(){
  var root=document.querySelector('[data-checklist]');
  if(!root)return;
  var ns='qc-missables:v1:'+root.dataset.checklist+':';
  var cards=Array.from(root.querySelectorAll('[data-card]')), stops=Array.from(root.querySelectorAll('[data-stop]'));
  var input=root.querySelector('[type=search]'),hide=root.querySelector('[data-hide]'),clear=root.querySelector('[data-clear]');
  var empty=root.querySelector('[data-empty]'),progress=root.querySelector('progress'),notice=root.querySelector('[data-save]');
  var offline=function(){notice.textContent='Storage unavailable. Changes will last only for this visit.';};
  var normal=function(t){return t.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');};
  var paint=function(){
    var q=normal(input.value),done=0,shown=0;
    cards.forEach(function(el){
      var checked=el.querySelector('input').checked;
      el.toggleAttribute('data-done',checked);
      el.querySelector('.mark span').textContent=checked?'Done · uncheck to undo':'Mark done';
      if(checked)done++;
      el.hidden=!!((hide.checked&&checked)||(q&&!el.searchKey.includes(q)));
      if(!el.hidden)shown++;
    });
    stops.forEach(function(stop){
      stop.hidden=!stop.querySelector('[data-card]:not([hidden])');
      var d=stop.querySelector('details');
      if(!d)return;
      d.hidden=!d.querySelector('[data-card]:not([hidden])');
      if(q&&!d.hidden&&!d.open){d.open=true;d.dataset.auto='1';}
      if(!q&&d.dataset.auto){d.open=false;delete d.dataset.auto;}
    });
    progress.max=cards.length; progress.value=done;
    root.querySelector('[data-count]').textContent=done+' of '+cards.length+' done';
    empty.hidden=shown>0;
    empty.textContent=done===cards.length&&hide.checked?'All done. Show everything to review your route.':'No matching stops. Try another name or show everything.';
    clear.hidden=!q&&!hide.checked;
  };
  cards.forEach(function(el){
    var box=el.querySelector('input'), key=ns+el.dataset.card,stop=el.closest('section');
    el.searchKey=normal(stop.querySelector('h2').textContent+stop.querySelector('.path').textContent+stop.querySelector('.advice').textContent+el.textContent);
    try{box.checked=localStorage.getItem(key)==='1';}catch(e){offline();}
    box.addEventListener('change',function(){
      try{if(box.checked)localStorage.setItem(key,'1');else localStorage.removeItem(key);}catch(e){offline();}
      paint();
      if(el.hidden){var next=cards.slice(cards.indexOf(el)+1).find(function(c){return !c.hidden&&!c.closest('details:not([open])');});(next?next.querySelector('input'):clear).focus();}
    });
  });
  window.addEventListener('storage',function(e){
    if(e.key&&!e.key.startsWith(ns))return;
    cards.forEach(function(el){if(!e.key||ns+el.dataset.card===e.key)el.querySelector('input').checked=e.newValue==='1';});
    paint();
  });
  var show=function(){input.value='';hide.checked=false;paint();};
  input.addEventListener('input',paint);hide.addEventListener('change',paint);
  clear.addEventListener('click',function(){show();input.focus();});
  root.querySelectorAll('.rail a').forEach(function(a){a.addEventListener('click',show);});
  window.addEventListener('hashchange',function(){var target=stops.find(function(s){return '#'+s.id===location.hash;});if(target&&target.hidden){show();target.scrollIntoView();}});
  paint();root.setAttribute('data-ready','');
})();`;
