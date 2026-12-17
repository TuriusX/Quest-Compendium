import fs from 'node:fs';
import path from 'node:path';
import {copy} from './copy';

const paths={
  stars:'M10 3q.8 8 8 9-7.2.9-8 9-.8-8-8-9 7.2-1 8-9Z M19 2v6m-3-3h6 M20 17v4m-2-2h4',
  book:'M12 6C9 4 6 4 2 4v14c4 0 7 0 10 2 3-2 6-2 10-2V4c-4 0-7 0-10 2Zm0 0v14',
  windows:'M2 3h9v8H2zM13 3h9v8h-9zM2 13h9v8H2zM13 13h9v8h-9z',
  web:'M22 12a10 10 0 1 0-20 0 10 10 0 1 0 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20Z',
  deck:'M12 5a7 7 0 1 1 0 14a7 7 0 1 1 0-14ZM12 1a11 11 0 1 1 0 22',
  download:'M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5',
  prev:'M15 5l-7 7 7 7',next:'M9 5l7 7-7 7',menu:'M3 5h18M3 12h18M3 19h18',
};
const icon=(key:keyof typeof paths)=>`<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.7" fill="none"><path d="${paths[key]}"${key==='windows'?' fill="currentColor" stroke="none"':''}/></svg>`;
const crest=`<svg class="crest" width="46" height="40" xmlns="http://www.w3.org/2000/svg" viewBox="-5 -6 684 532" aria-hidden="true"><defs><clipPath id="inner"><path d="M279 18C404 18 467 114 467 230C467 362 379 465 240 465C126 465 69 373 69 253C69 122 150 18 279 18Z"/></clipPath><mask id="gap" x="-5" y="-6" width="690" height="540" maskUnits="userSpaceOnUse"><rect x="-5" y="-6" width="690" height="540" fill="white"/><path d="M317 253C316 265 304 276 271 288C245 297 240 299 241 305C242 318 310 318 312 329C313 342 259 345 210 363C143 387 153 426 245 457C339 490 386 526 475 517C555 510 622 473 672 433C586 484 504 494 392 452C307 420 222 405 222 384C222 366 330 358 330 329C330 309 252 311 252 303C252 297 281 290 302 277C318 270 322 264 317 253Z" fill="black" stroke="black" stroke-width="8"/></mask><mask id="mountains" maskUnits="userSpaceOnUse" x="0" y="0" width="520" height="480"><rect width="520" height="480" fill="white"/><path d="M0 262L73 237L133 217L151 231L178 250L191 248L224 272L253 261L280 268L303 264L313 261L316 256L320 261L342 269L365 258L385 243L397 245L424 228L453 239L520 218V490H0Z" fill="black"/></mask></defs><g><g clip-path="url(#inner)"><g mask="url(#mountains)"><path id="far" fill="currentColor" d="M0 246L75 218L101 207L110 210L139 195L179 222L203 213L236 244L250 242L287 255L316 250L349 253L382 225L397 228L423 208L448 220L477 205L520 219V490H0Z"/></g><path id="tower" fill="currentColor" d="M269 262L274 239L278 245L279 230L282 244L286 243L287 228L290 214L293 235L298 237L298 219L302 224L302 186L307 196L311 190L316 142L321 190L325 196L330 186L330 225L333 222L335 231L337 216L340 235L340 247L344 240L346 251L350 245L352 265L330 270L318 263L316 260L313 265L302 269L286 268Z"/><path id="star" fill="currentColor" d="M298 67C300 81 303 84 316 86C303 88 300 91 298 105C296 91 293 88 280 86C293 84 296 81 298 67Z"/></g><path id="ring" fill-rule="evenodd" mask="url(#gap)" fill="currentColor" d="M258 0C402 0 516 94 516 226C516 373 383 476 240 476C94 476 0 377 0 245C0 113 122 0 258 0ZM279 18C404 18 467 114 467 230C467 362 379 465 240 465C126 465 69 373 69 253C69 122 150 18 279 18Z"/><path id="road" fill="currentColor" d="M317 253C316 265 304 276 271 288C245 297 240 299 241 305C242 318 310 318 312 329C313 342 259 345 210 363C143 387 153 426 245 457C339 490 386 526 475 517C555 510 622 473 672 433C586 484 504 494 392 452C307 420 222 405 222 384C222 366 330 358 330 329C330 309 252 311 252 303C252 297 281 290 302 277C318 270 322 264 317 253Z"/></g></svg>`;

// The publisher owns everything between QC markers. Keep the app, account, locale picker,
// guide cards and releases live across repeated builds, including when siteAsk turns off.
export function frontPage(raw:string,lang:string){
  const [tag,title,accent,body,ask,browse,popular,features,web,prev,next,menu]=copy[lang];
  const up=lang==='en'?'':'../';
  let html=raw;
  if(!html.includes('data-qc-front')){
    const from=(re:RegExp,source=raw)=>{
      const m=source.match(re);
      if(!m) throw Error('Homepage template has changed: '+lang+' '+re);
      return m[0];
    };
    const nav=from(/<nav\b[^>]*>[\s\S]*?<\/nav>/);
    const header=from(/<header data-qc-hero[\s\S]*?<\/header>/);
    const section=(id:string)=>from(new RegExp('<section id="'+id+'"[^>]*>[\\s\\S]*?</section>'));
    const oldLinks=Array.from(nav.matchAll(/<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g));
    const anchor=(url:string)=>oldLinks.find(m=>m[1]===url)![2];
    const guide=oldLinks.find(m=>m[1].includes('guides/'))!;
    const links=`<a href="${guide[1]}">${guide[2]}</a><a href="#features">${features}</a><a href="#pricing">${anchor('#pricing')}</a><a href="#faq">${anchor('#faq')}</a>`;
    const controls=from(/<!-- QC-LANGS:START -->[\s\S]*?<!-- QC-ACCOUNT:END -->/,nav);
    const top=`<nav class="front-nav" aria-label="${menu}"><div class="front-width">
      <a class="wordmark" href="#top">${crest}<span>Quest Compendium</span></a>
      <div class="front-links">${links}</div>
      <div class="front-tools">${controls}
        <a class="front-get" href="#download">${icon('download')}${anchor('#download')}</a>
        <details class="front-menu"><summary aria-label="${menu}">${icon('menu')}</summary><div>${links}<a href="#download">${anchor('#download')}</a><a href="#steam-deck">Steam Deck</a></div></details>
      </div>
    </div></nav>`;
    const store=from(/https:\/\/apps\.microsoft\.com\/detail\/[^"]+/,header);
    const app=from(/https:\/\/quest-compendium-[^"]+\?from=home/,header);
    const deck=from(/href="[^"]*steam-deck\/"/,header);
    const tryButton=from(/<!-- QC-HOMETRY:START -->[\s\S]*?<!-- QC-HOMETRY:END -->/,header);
    const tool=from(/<!-- QC-HOMEAPP:START -->[\s\S]*?<!-- QC-HOMEAPP:END -->/,header);
    const hero=`<header class="front-hero">
      <picture><source media="(max-width:740px)" srcset="${up}assets/dusk-small.webp"><img src="${up}assets/dusk.webp" width="2042" height="770" alt="" fetchpriority="high"></picture>
      <div class="front-width"><div class="front-copy">
        <p class="front-kicker"><span aria-hidden="true">✦</span> ${tag}</p>
        <h1>${title} <em>${accent}</em></h1>
        <p class="front-intro">${body}</p>
        <div class="front-actions">${tryButton}<a class="front-web" href="${app}">${icon('stars')}${web}</a>
          <a class="front-browse" href="${guide[1]}">${icon('book')}${browse}</a>
        </div>
        <div class="platforms"><a href="${store}">${icon('windows')}Windows</a><a ${deck}>${icon('deck')}Steam Deck</a><a href="${app}">${icon('web')}${web}</a></div>
      </div></div>
    </header>`;
    const guides=section('guides'), help=section('guide-in-app');
    html=html.replace(/(<!-- Features -->\s*<section )/, '$1id="features" ').replace(/(<!-- How it works -->\s*<section )/,'$1id="how-to" ').replace('<body ', '<body data-qc-front ').replace('<main id="main">','<main id="main" data-qc-hero>')
      .replace(nav,()=>top).replace(guides,'').replace(help,'')
      .replace(header,()=>hero+'\n'+guides+'\n<div class="front-help front-width">'+help+tool+'</div>')
      .replace('</head>',`<link rel="stylesheet" href="${up}assets/front.css"><script defer src="${up}assets/front.js"></script>\n</head>`);
  }
  return html
    .replace(/(<a class="wordmark" href="#top">)<svg[\s\S]*?<\/svg>/, (_,tag)=>tag+crest)
    .replace(/<!-- QC-HOMETRY:START -->[\s\S]*?<!-- QC-HOMETRY:END -->/,block=>block.includes('href="#qc-app"')?
      `<!-- QC-HOMETRY:START --><a class="qa-try" href="#qc-app">${icon('stars')}${ask}</a><!-- QC-HOMETRY:END -->`:block)
    .replace(/<!-- QC-GUIDES:START -->[\s\S]*?<!-- QC-GUIDES:END -->/,block=>{
      if(block.includes('front-shelf')||!block.includes('<h2')) return block;
      const more=block.match(/<a href="[^"]*guides\/[^"]*"[^>]*>[^<]+<\/a>/)?.[0];
      if(!more) return block;
      return block.replace(/<div class="flex[\s\S]*?(?=<div class="grid )/,()=>`<div class="front-shelf"><h2>${popular}</h2>
        <div>${more}<button hidden type="button" aria-label="${prev}" data-slide="-1">${icon('prev')}</button><button hidden type="button" aria-label="${next}" data-slide="1">${icon('next')}</button></div></div>`);
    });
}

export function writeFrontPages(out:string){
  const base=path.resolve('scripts/guides/front');
  for(const name of ['dusk.webp','dusk-small.webp','front.js','front.css'])
    fs.copyFileSync(path.join(base,name),path.join(out,'assets',name));
  for(const lang of Object.keys(copy)){
    const file=path.join(out,lang==='en'?'':lang,'index.html');
    if(fs.existsSync(file)) fs.writeFileSync(file,frontPage(fs.readFileSync(file,'utf8'),lang));
  }
}
