import {writeFile} from 'node:fs/promises';
import {bpm,films} from './timeline.mjs';
import {onBeat} from './audience-timeline.mjs';

const sr=48000;
const tau=2*Math.PI;
const freq=m=>440*2**((m-69)/12);
const tri=x=>2/Math.PI*Math.asin(Math.sin(x));
const clamp=x=>Math.min(1,Math.max(0,x));

export async function writeMusic(file,id,duration){
  const total=duration*sr;
  const l=new Float32Array(total),r=new Float32Array(total);
  const beat=60/bpm;
  const film=films[id];
  let seed=149903+id.length*97;
  function noise(){
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
    return (seed>>>0)/2147483648-1;
  }
  function add(time,length,amp,pan,voice){
    const start=Math.round(time*sr),count=Math.min(Math.round(length*sr),total-start);
    const L=amp*Math.cos((pan+1)*Math.PI/4),R=amp*Math.sin((pan+1)*Math.PI/4);
    for(let i=Math.max(0,-start);i<count;i++){
      const v=voice(i/sr,i);
      l[start+i]+=v*L;r[start+i]+=v*R;
    }
  }
  const progression=[
    {bass:38,chord:[53,57,60,64],riff:[74,69,72,77,76,72,69,65]},
    {bass:34,chord:[53,57,62,65],riff:[74,77,81,79,77,72,69,72]},
    {bass:41,chord:[53,57,60,67],riff:[77,72,76,79,81,79,76,72]},
    {bass:36,chord:[55,60,64,67],riff:[79,76,72,74,77,76,72,67]},
  ];
  function kick(t,amp){
    add(t,.38,amp,0,x=>Math.sin(tau*(49*x+3.0*(1-Math.exp(-x*62))))*
      Math.exp(-x*12)*clamp(x*510));
  }
  function hat(t,amp,pan,open=false){
    let last=0;
    add(t,open?.17:.072,amp,pan,(x)=>{
      const n=noise(),high=n-last;last=n;
      return high*Math.exp(-x*(open?23:75))*clamp(x*880);
    });
  }
  function snare(t,amp){
    let filtered=0;
    add(t,.22,amp,.02,(x)=>{
      const n=noise();filtered=.85*filtered+.15*n;
      return ((n-filtered)*.61*Math.exp(-x*22)+Math.sin(tau*(190*x+.43*(1-Math.exp(-30*x))))*.45*Math.exp(-x*34))*clamp(x*770);
    });
    for(const [offset,pan] of [[.012,-.6],[.026,.54]]){
      add(t+offset,.12,amp*.19,pan,x=>noise()*Math.exp(-x*38)*clamp(x*350));
    }
  }
  function bass(t,m,length,amp){
    const f=freq(m);
    add(t,length,amp,0,x=>{
      const a=clamp(x*78)*clamp((length-x)*22)*Math.exp(-x*1.2);
      return a*(.77*Math.sin(tau*f*x)+tri(tau*f*x)*.39+Math.sin(tau*f*2*x)*.21);
    });
  }
  function pluck(t,m,amp,pan,echo=true){
    const f=freq(m);
    add(t,.72,amp,pan,x=>{
      const p=tau*f*x;
      const body=Math.sin(p+.67*Math.exp(-x*17)*Math.sin(2*p));
      return (body*.67+tri(p*2.002)*.19+Math.sin(p*3.004)*.14*Math.exp(-x*5))*
        clamp(x*193)*Math.exp(-x*6.1);
    });
    if(echo){
      pluck(t+.375,m,amp*.26,-pan,false);
      pluck(t+.75,m,amp*.10,pan*.55,false);
    }
  }
  const bars=Math.ceil(duration/(4*beat));
  for(let bar=0;film.musicOffset===undefined&&bar<bars;bar++){
    const t=bar*4*beat,p=progression[(bar+(id==='guide'?2:0))%4];
    const outro=t>=film.scenes.at(-1)[0];
    const sparse=(['guide','staff'].includes(id)&&bar%4===1)||(id==='launch'&&t>=36&&t<42)||(id==='curator'&&t>=18&&t<26);
    const drive=outro?.51:sparse?.67:1;
    p.chord.forEach((m,i)=>{
      const f=freq(m);
      add(t,.12+4*beat,.061*drive,(i-1.5)*.43,x=>
        (Math.sin(tau*f*x)+.35*tri(tau*f*(1+(i-1.5)*.0017)*x)+.13*Math.sin(tau*f*2.006*x))*
        clamp(x*4.9)*clamp((2.12-x)*3.9)*(.70+.30*Math.sin(tau*.45*x+i)));
    });
    const offsets=['guide','curator'].includes(id)?[0,1.5,2.5,3.5]:[0,.75,1.5,2,2.75,3.5];
    offsets.forEach((b,i)=>bass(t+b*beat,p.bass+(i===offsets.length-1&&bar%2?12:0),.34,.27*drive));
    for(let b=0;b<4;b++){
      if(!(sparse&&b%2)&&!(outro&&b>1))kick(t+b*beat,.54*drive);
      if(b%2===1&&!outro)snare(t+b*beat,.25*drive);
      if(!outro){
        hat(t+b*beat+.255,.095*drive,(b%2?.55:-.54),b===2);
        hat(t+b*beat+.005,.04*drive,-.32);
        if(!sparse&&b%2)hat(t+b*beat+.385,.043,.48);
      }
    }
    const riffSteps=['reel','student'].includes(id)?[0,2,3,5,6,7]:['launch','staff'].includes(id)?[0,1,3,4,6,7]:[0,3,5,7];
    riffSteps.forEach((b,i)=>{
      const n=p.riff[(b+(bar%2?1:0))%p.riff.length]-(id==='curator'?12:0);
      pluck(t+b*beat*.5,n-(sparse?12:0),(.125-(i%3)*.015)*drive,i%2?.29:-.38);
    });
  }
  for(const [t,kind] of film.scenes){
    if(t>=duration)continue;
    if(film.musicOffset!==undefined){
      const cue=film.clicks[kind];
      if(cue!==undefined){
        add(onBeat(t+cue),.077,.115,0,x=>{
          const tone=Math.sin(tau*(610*x+2.0*(1-Math.exp(-x*140))));
          return (tone*.84+noise()*.16)*Math.exp(-x*94)*clamp(x*1200);
        });
      }
      continue;
    }
    if(t>0){
      let low=0;
      add(t-.25,.34,.095,-.25,x=>{
        low=.68*low+.32*noise();
        return (noise()-low)*Math.sin(Math.PI*clamp(x/.34))**2;
      });
      add(t,.47,.15,0,x=>Math.sin(tau*(65*x+1.6*(1-Math.exp(-x*40))))*Math.exp(-x*8)*clamp(x*500));
    }
    if(['end','verdict','result','notify','decide'].includes(kind)||kind.endsWith('-end')){
      [65,69,72,77].forEach((m,i)=>pluck(t+i*.067,m,.125,(i-1.5)*.36));
    }
    if(['photo','upload','capture'].includes(kind)){
      add(t+.25,.12,.22,.24,x=>noise()*Math.exp(-x*60)*clamp(x*1300));
    }
  }
  const wave=Buffer.alloc(44+total*4);
  wave.write('RIFF');wave.writeUInt32LE(wave.length-8,4);wave.write('WAVEfmt ',8);
  wave.writeUInt32LE(16,16);wave.writeUInt16LE(1,20);wave.writeUInt16LE(2,22);
  wave.writeUInt32LE(sr,24);wave.writeUInt32LE(sr*4,28);wave.writeUInt16LE(4,32);
  wave.writeUInt16LE(16,34);wave.write('data',36);wave.writeUInt32LE(total*4,40);
  for(let i=0;i<total;i++){
    const fade=clamp((total-i)/(.7*sr))*clamp(i/(.02*sr));
    wave.writeInt16LE(Math.round(32000*Math.tanh(l[i]*.8)*fade),44+i*4);
    wave.writeInt16LE(Math.round(32000*Math.tanh(r[i]*.8)*fade),46+i*4);
  }
  await writeFile(file,wave);
}
