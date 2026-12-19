// Offline. No keys, external services, live player data or automatic routing changes.
import {readFileSync} from 'node:fs';
import {cases,review,type Replay} from './gameplay';
if (!process.argv[2]) {
  console.table(cases);
} else {
  const rows: Replay[] = readFileSync(process.argv[2], 'utf8').trim().split(/\r?\n/).map(line=>JSON.parse(line));
  if (rows.some(r=>!cases.some(c=>c.id===r.id))) throw Error('Unknown fixture');
  for (const c of cases) {
    const matches=rows.filter(x=>x.id===c.id);
    const flags=matches.length===1 ? review(matches[0]) : ['missing or duplicate'];
    console.log(c.id, flags.join(', ') || 'no automatic flags', c.reference);
    if(flags.length) process.exitCode=1;
  }
}
