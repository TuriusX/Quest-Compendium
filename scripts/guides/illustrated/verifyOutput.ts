import fs from 'node:fs';
import path from 'node:path';
import { catalog, sourceIssues, type Step } from './catalog';
import { matches, editions } from './actOne';

// Losing an edition changes no URLs, so it passes the site's sitemap check.
// Compare the actual English output with the same post-edit steps players see.
export function verifyIllustratedPage(root:string, game:string, slug:string, reviewed:(steps:Step[])=>boolean) {
  const where = game + '/' + slug;
  const dir = path.join(root,'guides',where);
  const fail = (why:string):never => { throw new Error('Illustrated guide '+where+': '+why+'. Check the publisher revision before deploying.'); };
  const read = (name:string) => {
    const file = path.join(dir,name);
    return fs.existsSync(file) ? fs.readFileSync(file,'utf8') : fail('missing '+name);
  };
  const steps = JSON.parse(read('page.json')).walkthrough;
  if (!Array.isArray(steps)) return fail('invalid walkthrough');
  const html = read('index.html');
  const template = html.match(/<template id="qc-illustrated" data-order="([^"]*)">/);
  if (!reviewed(steps)) {
    if (html.includes('id="qc-illustrated"')) fail('outdated illustrated text');
    return 'fallback';
  }
  if (!template || template[1] !== steps.map(s=>s.id).join(' ')) fail('missing or incomplete edition');
  const prefix = '/assets/illustrated/'+where+'/';
  for (const asset of ['edition.css','edition.js','hero.webp']) {
    if (asset !== 'hero.webp' && !html.includes(prefix+asset)) fail('unlinked '+asset);
    const file = path.join(root,prefix,asset);
    if (!fs.existsSync(file) || !fs.statSync(file).size) fail('missing '+asset);
  }
  return 'illustrated';
}

export function verifyIllustratedOutput(root:string) {
  const results = [];
  for (const e of catalog) if (process.env[e.flag] === '1') {
    results.push(verifyIllustratedPage(root,e.book.key,e.book.slug,s=>!sourceIssues(e,s).length));
  }
  for (const {def,routes} of editions) if (process.env[def.flag] === '1') {
    for (const c of routes.book) {
      results.push(verifyIllustratedPage(root,def.game,c.slug,s=>matches(c,s)));
    }
  }
  if (results.length) console.log('Illustrated guides checked before upload:',results.length,'including',results.filter(x=>x==='fallback').length,'source fallbacks');
}
