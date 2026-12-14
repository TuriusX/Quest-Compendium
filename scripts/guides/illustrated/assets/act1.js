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
  const dawn=root.querySelector('[data-dawn]');
  if(dawn) {
    const plaques=[...dawn.querySelectorAll('[data-plaque]')];
    const slot=box=>'qc.bg3.rosymorn.plaque.'+box.dataset.plaque;
    function glow(){
      const n=plaques.filter(box=>box.checked).length;
      dawn.querySelector('[data-glow]').textContent=n===plaques.length
        ?'All four glowing. Open the pouch inside the hidden wall panel for the crest.'
        :n+' of '+plaques.length+' checked';
    }
    for(const box of plaques){
      try{box.checked=localStorage.getItem(slot(box))==='1';}catch{}
      box.addEventListener('change',()=>{
        try{if(box.checked)localStorage.setItem(slot(box),'1');else localStorage.removeItem(slot(box));}catch{}
        glow();
      });
    }
    dawn.querySelector('[data-reset-dawn]').addEventListener('click',()=>{
      for(const box of plaques){box.checked=false;try{localStorage.removeItem(slot(box));}catch{}}
      glow();
    });
    glow();
  }
  const planner=root.querySelector('[data-planner]');
  if(planner) {
    const slots=[...planner.querySelectorAll('[data-plan]')];
    const report=planner.querySelector('[data-report]');
    const pref=i=>'qc.bg3.grym.plan.'+i;
    const picked=name=>picks.find(b=>b.dataset.pick.endsWith('-'+name))?.checked;
    function updatePlan(){
      const needs=new Set();
      const choices=slots.map(s=>s.value).filter(Boolean);
      const ore=['Cliffside','Lava Path'].filter(n=>picked('Mithral Ore ('+n+')')).length;
      if(choices.length>ore)needs.add((choices.length-ore)+' ore');
      slots.forEach(slot=>{
        const name=slot.value, out=slot.closest('div').querySelector('[data-finding]');
        out.replaceChildren();
        if(!name)return;
        const mould=name+' Mould', have=picked(mould);
        const link=document.createElement('a');
        link.href=['Shield','Longsword','Scimitar'].includes(name)?'#rails':'#w6';
        link.textContent=mould+' ↗';
        if(!have)needs.add(mould);
        out.append(name==='Splint'?'Heavy armour':name==='Scale Mail'?'Medium armour':'Adamantine '+name,
          document.createElement('br'),link,document.createElement('br'),have?'✓ Checked':'Not checked yet');
      });
      const veins=document.createElement('a');
      veins.href='#ore';
      veins.textContent='Find the veins';
      report.replaceChildren(ore+' / 2 ore pickups checked · ',veins);
      if(choices.length)report.append(document.createElement('br'),needs.size?'Still unchecked for this plan — '+[...needs].join(', '):'All planned materials checked.');
      if(choices.length===2&&choices[0]===choices[1])report.append(document.createElement('br'),'Use one mould twice. Eject and reinsert it after the first item.');
    }
    slots.forEach((slot,i)=>{
      try {slot.value=localStorage.getItem(pref(i))||'';}catch{}
      slot.addEventListener('change',()=>{
        try {localStorage.setItem(pref(i),slot.value);} catch {}
        updatePlan();
      });
    });
    planner.querySelector('[data-clear]').addEventListener('click',()=>{
      slots.forEach((slot,i)=>{slot.value='';try{localStorage.removeItem(pref(i));}catch{}});
      updatePlan();
    });
    picks.forEach(b=>b.addEventListener('change',updatePlan));
    updatePlan();
  }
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
