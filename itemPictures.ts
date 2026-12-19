// Rank candidates for verification, never as proof of identity. Guide galleries
// often use lazy loading, different punctuation, and a separate caption.
function decode(value:string) {
  return value.replace(/&amp;/gi,'&').replace(/&#0?39;|&apos;|&rsquo;/gi,"'").replace(/&quot;/gi,'"');
}
const words=(s:string)=>decode(s).normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
const compact=(s:string)=>words(s).join('');
const attr=(s:string,name:string)=>decode(s.match(new RegExp('\\s'+name+'\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27)','i'))?.slice(1).find(Boolean)||'');
const junk=/(?:^|[\W_])(?:logo|avatar|author|favicon|sprite-sheet|banner|placeholder|spacer|emoji|gravatar|button|site-icon)(?:[\W_]|$)|\.(?:svg|gif)(?:$|\?)/i;
function imageUrl(s:string,base:string) {
  if(!s || s.length>2000 || s.startsWith('#'))return '';
  try {
    const u=new URL(s,base);
    return u.protocol==='https:' && !u.username && !u.password && !junk.test(u.pathname) ? u.href : '';
  } catch {return '';}
}
export function itemPictures(html:string,subject:string,base:string,n=3) {
  const name=compact(subject);
  if(!name)return [];
  const images=new Map<string,number>();
  const add=(url:string,score:number)=>{if(url && score>(images.get(url)||0))images.set(url,score);};
  for(const m of html.matchAll(/<img\b[^>]*>/gi)){
    const tag=m[0];
    const candidates=(attr(tag,'data-srcset')||attr(tag,'srcset')).split(',').map(s=>s.trim().split(/\s+/))
      .sort((a,b)=>(parseInt(b[1])||0)-(parseInt(a[1])||0));
    const url=[attr(tag,'data-src'),attr(tag,'data-lazy-src'),candidates[0]?.[0],attr(tag,'src')]
      .map(v=>imageUrl(v,base)).find(Boolean);
    if(!url)continue;
    let path=new URL(url).pathname;
    try{path=decodeURIComponent(path);}catch{continue;}
    const file=path.split('/').pop()||'';
    const after=html.slice(m.index!+tag.length,m.index!+tag.length+600).split(/<img\b/i)[0];
    const caption=after.match(/<figcaption\b[^>]*>([\s\S]*?)<\/figcaption>/i)?.[1]?.replace(/<[^>]+>/g,' ')||'';
    const alt=attr(tag,'alt')||attr(tag,'title');
    const label=[alt,caption,file].map(compact);
    const hit=label.some(s=>s.includes(name));
    const nearby=after.replace(/<[^>]+>/g,' ').trim().slice(0,180);
    if(!hit && !compact(nearby).includes(name))continue;
    add(url,(label[0]===name ? 12 : hit ? 8 : 1)+(label[2].includes(name)?3:0)+
      (/(?:^|[\W_])(?:icon|inventory|unfaded)(?:[\W_]|$)/i.test(file)?2:0));
  }
  return [...images].sort((a,b)=>b[1]-a[1]).slice(0,n).map(([url])=>url);
}

// An item displayed by itself in a pickup prompt can be reused only if
// the verifier also read its exact name. Preserve upgrades and variants.
export function matchesPickupLabel(name:string,label:unknown) {
  const text=(s:string)=>decode(s).normalize('NFKC').toLowerCase().replace(/(\p{L})[‐‑–-](?=\p{L})/gu,'$1').replace(/\s+/gu,'');
  return typeof label==='string' && !!text(name) && text(label)===text(name);
}
export function pickupBox(name:string, label:unknown, box:unknown) {
  if(!matchesPickupLabel(name,label) || !Array.isArray(box) ||
    box.length!==4 || !box.every(x=>Number.isInteger(x) && x>=0 && x<=1000))return;
  const [y,x,bottom,right]=box;
  if(bottom-y<24 || right-x<24 || bottom-y>650 || right-x>650)return;
  return {y,x,bottom,right};
}
