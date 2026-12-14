(() => {
  const root=document.querySelector('.qc-act.journey');
  if (!root) return;
  const query=root.querySelector('#qc-find input'),results=query.nextElementSibling;
  const normalize=s=>s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g,'');
  const entries=Array.from(results.children,a=>[a,normalize(a.textContent)]);
  const empty=document.createElement('p');
  empty.textContent='No matching stop. Try a shorter name.';
  results.append(empty);
  query.addEventListener('input',()=>{
    const q=normalize(query.value);
    let count=0;
    for(const [a,name] of entries) {
      a.hidden=!name.includes(q);
      if(!a.hidden) count++;
    }
    empty.hidden=count>0;
    results.hidden=!q;
    results.scrollTop=0;
  });
  document.querySelector('.qci.banner a[href="#qc-find"]')?.addEventListener('click',()=>query.focus({preventScroll:true}));
  const picks=Array.from(root.querySelectorAll('[data-pick]'));
  const groups=[...root.querySelectorAll('.qc-picks')];
  const key=b=>'qc.bg3.pick.'+b.dataset.pick;
  function tally(){
    for(const g of groups) g.querySelector('summary span').textContent=g.querySelectorAll(':checked').length+' / '+g.querySelectorAll('input').length;
  }
  for(const b of picks) {
    try { b.checked=localStorage.getItem(key(b))==='1'; } catch {}
    b.addEventListener('change',()=>{
      for(const x of picks) if(key(x)===key(b)) x.checked=b.checked;
      try { if(b.checked)localStorage.setItem(key(b),'1');else localStorage.removeItem(key(b)); } catch {}
      tally();
    });
  }
  tally();
  const moon=root.querySelector('.qci-turns');
  if(!moon)return;
  const turns=['North','North','East','West','South','South','East'];
  let i=0;
  function refresh(){
    moon.querySelector('p').textContent=i===7?'7 of 7 complete · Check the doorway':'Turn '+(i+1)+' of 7 · '+turns[i];
    moon.querySelectorAll('b').forEach(el=>el.classList.toggle('active',el.textContent===turns[i]));
    moon.querySelector('[data-turn="1"]').disabled=i===7;
    moon.querySelector('[data-turn="-1"]').disabled=i===0;
  }
  moon.querySelectorAll('button').forEach(btn=>btn.addEventListener('click',()=>{
    const d=Number(btn.dataset.turn);
    i=d?Math.min(7,Math.max(0,i+d)):0;
    refresh();
  }));
  refresh();
})();
