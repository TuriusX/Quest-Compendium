// Both jobs load the same immutable content before importing the publisher or the editorial hold.
import {spawnSync} from 'node:child_process';
import {games} from './games.mjs';
import {sync} from './release.mjs';
const [command,...args] = process.argv.slice(2);
if (games.some(g=>process.env[g.flag] === '1') && process.env.QC_GUIDE_RELEASES === '1') {
  const result = await sync();
  console.log('Verified GitHub guide content', result.commit, result.chapters,'chapters,', result.images,'images');
}
const child = spawnSync(command,args,{stdio:'inherit'});
if (child.error) throw child.error;
process.exitCode = child.status ?? 1;
