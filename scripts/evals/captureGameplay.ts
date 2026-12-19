// Send only synthetic fixture questions to the loopback capture server.
// Start it with QC_EVAL_CAPTURE pointing at a new ignored scratchpad file first.
import {readFileSync} from 'node:fs';
import {cases} from './gameplay';
const path = process.env.QC_EVAL_CAPTURE;
const image = process.env.PHARMACY_JPEG;
if (!path || !image || process.env.K_SERVICE) throw Error('Local capture path and pharmacy image required.');
const shot = 'data:image/jpeg;base64,' + readFileSync(image).toString('base64');
const ids = new Set<string>();
for (const c of cases) {
  if (ids.size) await new Promise(r=>setTimeout(r,9000));
  const res = await fetch('http://127.0.0.1:'+(Number(process.env.QC_PORT)||3000)+'/api/chat', {
    method:'POST', redirect:'error',
    headers:{'Content-Type':'application/json', Authorization:'Bearer guest_dev_local'},
    body:JSON.stringify({captureOnly:true,evalId:c.id,question:c.question,activeGame:{name:c.game},
      place:{name:c.place,confirmed:true},aiMode:'standard',language:'English',history:[],answerModel:'pro',
      isGameRunningLocally:true,markers:false,done:[],playthrough:{choices:[],found:[],notes:''},
      ...('screenshot' in c ? {imageBase64:shot} : {})}),
  });
  if (!res.ok || (await res.json()).text!=='captured') throw Error('Capture failed for '+c.id);
  ids.add(c.id);
  console.log('Captured',c.id);
}
