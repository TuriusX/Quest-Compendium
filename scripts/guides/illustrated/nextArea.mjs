import fs from 'node:fs';
import {games} from './games.mjs';
import {areaLinks, progress} from './queue.mjs';

const site='https://questcompendium.com/guides/';
const areas={}, books={};
for (const {game,folder} of games) {
  const response=await fetch(site+game+'/',{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(25000)});
  if (!response.ok) throw Error(game+' index returned '+response.status);
  areas[game]=areaLinks(await response.text());
  books[game]=JSON.parse(fs.readFileSync(new URL(folder+'.json',import.meta.url))).book;
}
const {rows,next}=progress(areas,books);
for(const row of rows) console.log(row.game,row.remaining,'of',row.total,'areas remaining');
console.log(next?'Next after live verification: '+site+next.game+'/'+next.next+'/':'All catalogued. Verify live before closing the queue.');
