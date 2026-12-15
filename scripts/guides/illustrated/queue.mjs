import assert from 'node:assert/strict';
import {games} from './games.mjs';

// Use only actual navigation links. The sitemap also lists NPCs, items and other articles.
export function areaLinks(html) {
  return [...new Set(Array.from(html.matchAll(/<a\b[^>]*\sdata-area-link="([a-z0-9-]+)"/g),m=>m[1]))];
}

export function progress(areas, books) {
  const rows=games.map(def=>{
    const slugs=areas[def.game];
    assert(slugs.length>=def.minimum, 'Missing public areas for '+def.game);
    const done=new Set(books[def.game].map(c=>c.slug));
    if(def.pilot) done.add(def.pilot);
    for(const slug of done) assert(slugs.includes(slug),'Missing public area '+def.game+'/'+slug);
    const missing=slugs.filter(slug=>!done.has(slug));
    return {game:def.game,total:slugs.length,remaining:missing.length,next:missing[0]};
  });
  return {rows,next:rows.find(r=>r.remaining>0)??null};
}
