import fs from 'node:fs';
import path from 'node:path';
import {copy} from './copy';
import {withDemo} from './demo';
import {showcase} from './showcase';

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

// Inline the shared artwork so a repeat publish also refreshes cached homepage templates.
function homeWordmark(){
  const crest=fs.readFileSync('Marketing_Website_Files/logo.svg','utf8').trim()
    .replace('<svg ', '<svg class="crest" width="50" height="40" ')
    .replace('role="img" aria-label="Quest Compendium"', 'aria-hidden="true"');
  return `<a class="wordmark" href="#top" aria-label="Quest Compendium">${crest}<span>Quest Compendium</span></a>`;
}

// The publisher owns everything between QC markers. Keep the app, account, locale picker,
// guide cards and releases live across repeated builds, including previously published copies with the question form.
export function frontPage(raw:string,lang:string){
  const [tag,title,accent,body,,browse,popular,features,web,prev,next,menu]=copy[lang];
  const up=lang==='en'?'':'../';
  const wordmark=homeWordmark();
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
      ${wordmark}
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
  }else{
    html=html.replace(/<a class="wordmark" href="#top"[^>]*>[\s\S]*?<\/a>/,()=>wordmark);
  }
  // The web app remains a platform link. Strip the old form and its script even on cached builds.
  const get=html.match(/<a class="front-get" href="#download">([\s\S]*?)<\/a>/)?.[1];
  if(!get) throw Error('Homepage download link missing: '+lang);
  html=html.replace(/<!-- QC-HOMEAPP:START -->[\s\S]*?<!-- QC-HOMEAPP:END -->/,'<!-- QC-HOMEAPP:START --><!-- QC-HOMEAPP:END -->')
    .replace(/<!-- QC-HOMETRY:START -->[\s\S]*?<!-- QC-HOMETRY:END -->(?:<a class="front-web"[^>]*>[\s\S]*?<\/a>)?/,
      ()=>'<!-- QC-HOMETRY:START --><a class="front-install" href="#download">'+get+'</a><!-- QC-HOMETRY:END -->');
  return showcase(withDemo(html,lang,up),lang,up)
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
  for(const name of ['er.webp','rosymorn-monastery.webp'])
    fs.copyFileSync(path.join('public/folio',name),path.join(out,'assets',name));
  for(const name of ['dusk.webp','dusk-small.webp','windows-limgrave.webp','front.js','front.css'])
    fs.copyFileSync(path.join(base,name),path.join(out,'assets',name));
  for(const lang of Object.keys(copy)){
    const file=path.join(out,lang==='en'?'':lang,'index.html');
    if(fs.existsSync(file)) fs.writeFileSync(file,frontPage(fs.readFileSync(file,'utf8'),lang));
  }
}
