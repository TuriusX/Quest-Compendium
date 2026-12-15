// Data-only handoff. No remote scripts, shell commands, HTML, workflow files or arbitrary URLs.
import {bg3,games,sourceLink} from './games.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';

export const root = 'scripts/guides/illustrated';
export const marker = 'edition-release.json';
export const sha = data => createHash('sha256').update(data).digest('hex');
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const key = /^[a-z][a-z0-9]{0,50}$/;
const digest = /^[0-9a-f]{64}$/;

export function pictures(book, def = bg3) {
  return book.flatMap(c => {
    assert(slug.test(c.slug) && typeof c.slug === 'string');
    const extra = c.steps.filter(s => s.bonus);
    const names = ['hero','1','2','3',...extra.map(s => {
      assert(key.test(s.anchor) && typeof s.anchor === 'string');
      return extra.length === 1 ? 'bonus' : 'bonus-' + s.anchor;
    })];
    return names.map(n => 'assets/' + def.folder + '/' + c.slug + '/' + n + '.webp');
  });
}

function plain(s) {
  assert(typeof s === 'string' && s.trim() && s.length <= 4000 && !/[<>"\u0000-\u001f]/.test(s), 'Expected plain text');
}
function wiki(s) {
  plain(s);
  assert(/^[a-zA-Z0-9_/.'():,#%~-]+$/.test(s));
  plain(decodeURIComponent(s));
}
export function validate(base, candidate, def = bg3) {
  const source = ref => def===bg3 ? wiki(ref) : sourceLink(def,ref);
  // Never let an update silently remove or rewrite the editions shipped in the image.
  assert.deepEqual(candidate.aliases, base.aliases);
  assert.deepEqual(candidate.book.slice(0,base.book.length), base.book);
  assert(candidate.book.length <= 160);
  const keys = new Set(), slugs = new Set(), targets = new Set();
  for (const c of candidate.book) {
    assert(c.slug!==def.pilot && key.test(c.key) && slug.test(c.slug) && !keys.has(c.key) && !slugs.has(c.slug));
    keys.add(c.key); slugs.add(c.slug); targets.add(c.key);
    for (const s of c.steps) {
      assert(s.id === c.key+'-'+s.anchor && !targets.has(s.id));
      targets.add(s.id);
    }
  }
  function links(list) {
    assert(Array.isArray(list));
    for (const [target, label] of list) {
      assert(targets.has(target), 'Unknown chapter or stop');
      plain(label);
    }
  }
  for (const c of candidate.book.slice(base.book.length)) {
    plain(c.key); plain(c.slug); plain(c.name); plain(c.intro);
    if (def===bg3) assert([2,3].includes(c.act));
    else assert(c.act===undefined && c.chart===undefined, 'Use landmarks for this game');
    assert(c.steps.length && c.steps.length <= 100);
    links(c.jump);
    assert(c.refs.length); c.refs.forEach(source);
    if (def===bg3) {
      const [title,...points] = c.chart;
      plain(title);
      for (const axis of [0,1]) assert(new Set(points.map(pt => pt[axis])).size > 1, 'Invalid map scale');
      for (const [x,y,label,id] of points) {
        assert(Number.isFinite(x) && Number.isFinite(y)); plain(label); plain(id);
        assert(targets.has(id.includes('-') ? id : c.key+'-'+id));
      }
    }
    const ids = Object.keys(c.reviewed);
    assert(ids.length && ids.every(id => key.test(id) && digest.test(c.reviewed[id])));
    assert.deepEqual(c.steps.map(s=>s.anchor).filter(a=>Object.hasOwn(c.reviewed,a)), ids);
    assert.deepEqual(c.steps.filter(s=>s.image).map(s=>s.image).sort(), [1,2,3]);
    for (const s of c.steps) {
      plain(s.anchor); assert(key.test(s.anchor));
      for (const field of [s.title,s.area,s.exit]) plain(field);
      source(s.source); links(s.choices);
      assert(s.text.length); s.text.forEach(plain);
      s.stash.forEach(item => { plain(item); assert(s.text.join(' ').includes(item), 'Pickup missing from directions'); });
      if (s.image) plain(s.caption);
      if (s.bonus) plain(s.bonus[1]);
    }
  }
}

export async function readPublic(file,limit) {
  const url = 'https://raw.githubusercontent.com/TuriusX/Quest-Compendium/'+file;
  const r = await fetch(url,{signal:AbortSignal.timeout(25000),redirect:'error',cache:'no-store'});
  assert.equal(r.status,200,'GitHub returned '+r.status+' for '+file);
  const chunks = [];
  let size = 0;
  for await (const chunk of r.body) {
    size += chunk.length;
    assert(size <= limit,'Oversized guide file');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function sync(dir = root, get = readPublic) {
  const plan = JSON.parse(await get('audit-fixes/'+root+'/'+marker, 256000));
  assert.equal(plan.version,1);
  assert(typeof plan.commit === 'string' && /^[0-9a-f]{40}$/.test(plan.commit));
  const at = plan.commit+'/'+root+'/';
  const catalogs = [], images = [], shipped = new Set(), hashes = new Map();
  let chapters = 0, downloaded = 0;
  const extras = games.slice(1);
  if (plan.editions !== undefined)
    assert.deepEqual(Object.keys(plan.editions).sort(),extras.map(d=>d.game).sort());
  for (const def of games) {
    const entry = def===bg3 ? plan : plan.editions?.[def.game];
    const name=def.folder+'.json', file=path.join(dir,name);
    // Legacy markers predate the two new games. Never use one to remove shipped pages.
    if (plan.editions===undefined && def!==bg3) {
      if (fs.existsSync(file)) assert.equal(JSON.parse(fs.readFileSync(file)).book.length,0);
      continue;
    }
    const base = JSON.parse(fs.readFileSync(file));
    const data = await get(at+name, 8_000_000);
    assert.equal(sha(data),entry.catalog);
    const candidate=JSON.parse(data);
    validate(base,candidate,def);
    const files=pictures(candidate.book,def);
    assert.deepEqual(Object.keys(entry.files).sort(),[...files].sort());
    for (const image of files) hashes.set(image,entry.files[image]);
    for (const image of pictures(base.book,def)) shipped.add(image);
    images.push(...files);
    chapters+=candidate.book.length;
    if (candidate.book.length>base.book.length) catalogs.push({file,data});
  }
  for (let i=0; i<images.length; i+=4) {
    await Promise.all(images.slice(i,i+4).map(async name => {
      const dest = path.join(dir,name);
      if (shipped.has(name)) {
        assert.equal(sha(fs.readFileSync(dest)),hashes.get(name), 'Bundled artwork mismatch '+name);
        return;
      }
      const bytes = await get(at+name, 2_000_000);
      assert.equal(sha(bytes),hashes.get(name));
      const pic = sharp(bytes,{limitInputPixels:16_000_000});
      const meta = await pic.metadata();
      assert(meta.format === 'webp' && !meta.pages && meta.width>=320 && meta.height>=160);
      await pic.stats();
      downloaded+=bytes.length;
      assert(downloaded<=128_000_000);
      fs.mkdirSync(path.dirname(dest),{recursive:true});
      fs.writeFileSync(dest,bytes);
    }));
  }
  // The disposable job has no consumers until this returns. Write the catalogue last.
  for (const {file,data} of catalogs) fs.writeFileSync(file,data);
  return {commit:plan.commit, chapters, images:images.length};
}
