import {voiceEnd,rmsOf} from '../utils/voiceEnd';
import {speechChunks,spokenAnswer} from '../utils/spokenAnswer';

export function speak(text:string, finish:(error?:string)=>void){
  if(!window.speechSynthesis){finish('Reading aloud is unavailable in this browser.');return ()=>{}}
  const chunks=speechChunks(spokenAnswer(text));let active=true;
  const next=()=>{
    if(!active)return;
    const words=chunks.shift();
    if(!words){finish();return;}
    const u=new SpeechSynthesisUtterance(words);
    u.onend=next;u.onerror=()=>{if(active)finish('Tap Listen to start playback again.')};
    speechSynthesis.speak(u);
  };
  next();return ()=>{active=false;speechSynthesis.cancel()};
}
export function photo(file:File):Promise<string>{
  if(!file.type.startsWith('image/')||file.size>20e6)throw Error('Choose an image under 20 MB.');
  return new Promise((resolve,reject)=>{
    const url=URL.createObjectURL(file),img=new Image();
    img.onerror=()=>{URL.revokeObjectURL(url);reject(Error('Could not read this photo.'))};
    img.onload=()=>{
      URL.revokeObjectURL(url);
      try{
        const c=document.createElement('canvas'),scale=Math.min(1,1600/Math.max(img.width,img.height));
        c.width=Math.round(img.width*scale);c.height=Math.round(img.height*scale);
        c.getContext('2d')!.drawImage(img,0,0,c.width,c.height);resolve(c.toDataURL('image/jpeg',.83));
      }catch{reject(Error('Could not prepare this photo.'))}
    };img.src=url;
  });
}
export async function listen(abort:AbortSignal,auto:boolean,ready:(end:()=>void)=>void):Promise<string>{
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error('Voice requires HTTPS or localhost and microphone permission.');
  const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});
  let ctx:AudioContext|undefined,timer:number|undefined;
  try{
    if(abort.aborted)return '';
    const r=new MediaRecorder(stream),parts:Blob[]=[];
    ctx=new AudioContext();const meter=ctx.createAnalyser();ctx.createMediaStreamSource(stream).connect(meter);
    const samples=new Float32Array(meter.fftSize),judge=voiceEnd();
    return await new Promise<string>((resolve,reject)=>{
      const stop=()=>{if(r.state==='recording')r.stop()};
      abort.addEventListener('abort',stop,{once:true});
      r.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
      r.onerror=()=>reject(Error('Recording interrupted.'));
      r.onstop=()=>{
        if(abort.aborted){resolve('');return}
        if(!parts.length||!judge.spoke()){reject(Error('No speech detected. Try again closer to the microphone.'));return;}
        const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(Error('Could not read recording.'));
        reader.readAsDataURL(new Blob(parts,{type:r.mimeType||'audio/webm'}));
      };
      r.start();ready(stop);
      timer=window.setInterval(()=>{
        meter.getFloatTimeDomainData(samples);const result=judge(rmsOf(samples),performance.now());
        if(result==='nothing'||result==='end'&&auto||abort.aborted)stop();
      },50);
      const limit=setTimeout(stop,45000);r.addEventListener('stop',()=>clearTimeout(limit),{once:true});
    });
  } finally{
    clearInterval(timer);stream.getTracks().forEach(t=>t.stop());void ctx?.close().catch(()=>{});
  }
}
