// Read-only unless explicitly recording the outcome of a manual review.
import { db } from '../common';
import { reviews, closeReview } from './editorial';

async function main() {
  const [verb = 'list', id, ...extra] = process.argv.slice(2);
  if (verb === 'list' && !id) {
    const queue = await reviews(db()).where('status','==','pending').select('key','slug','at','source').get();
    for (const d of queue.docs.sort((a,b) => a.data().at - b.data().at)) {
      const p = d.data();
      console.log(d.id, new Date(p.at).toISOString(), p.key + '/' + p.slug, p.source);
    }
    console.log(queue.size, 'awaiting editorial review');
    return;
  }
  if (!/^[a-f0-9]{64}$/.test(id || '') || extra.length || !['show','applied','dismissed'].includes(verb))
    throw Error('Use list, show ID, applied ID or dismissed ID. Record applied only after publishing the reviewed correction.');
  if (verb === 'applied' || verb === 'dismissed') {
    await closeReview(db(), id, verb);
    console.log('Recorded', verb, 'for', id, 'without changing the website.');
    return;
  }
  const row = (await reviews(db()).doc(id).get()).data();
  if (!row) throw Error('No proposal with this ID');
  console.log(JSON.stringify({...row, detail:JSON.parse(row.detail)}, null, 2));
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
