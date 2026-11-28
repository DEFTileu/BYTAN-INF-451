// Shared UI sound design: original synthesis, no samples. Returns a 48 kHz stereo 16-bit WAV buffer.
// ---- sound design: soft UI cues only (original synthesis, no samples) ----
export function synth(cues,duration,peakTo){
  const sr=48000,n=Math.ceil(duration*sr),L=new Float32Array(n),R=new Float32Array(n);
  let seed=1;const rnd=()=>((seed=(seed*16807)%2147483647)/2147483647)*2-1;
  const add=(t0,len,fn,pan=0)=>{const s=Math.floor(t0*sr);for(let i=0;i<len*sr&&s+i<n;i++){const v=fn(i/sr);L[s+i]+=v*(1-pan)/1;R[s+i]+=v*(1+pan)/1;}};
  const tone=(t0,f0,f1,len,g,decay)=>{let ph=0;add(t0,len,t=>{const f=f1+(f0-f1)*Math.exp(-t*40);ph+=2*Math.PI*f/sr;return Math.sin(ph)*g*Math.exp(-t*decay)*Math.min(1,t*800);});};
  const noise=(t0,len,g,shape,lo=.02,hi=.3,pan=0)=>{let y=0,y2=0;add(t0,len,t=>{const k=t/len,a=lo+(hi-lo)*Math.sin(Math.PI*k);y+=a*(rnd()-y);y2+=a*(y-y2);return y2*g*shape(k);},pan);};
  const bell=k=>Math.sin(Math.PI*k)**2;
  for(const [t,type] of cues){
    if(type==='air')noise(t,.55,.35,bell,.01,.12);
    if(type==='whoosh')noise(t,.7,.55,k=>bell(k)*(1-k*.3),.02,.32,.2);
    if(type==='swish')noise(t,.38,.45,bell,.04,.4,-.2);
    if(type==='pop')tone(t,1500,620,.14,.32,38);
    if(type==='tick')tone(t,2600,2300,.05,.16,90);
    if(type==='type'){tone(t,2200+rnd()*500,1900,.03,.05,140);noise(t,.012,.12,k=>1-k,.3,.5);}
    if(type==='click'){tone(t,320,120,.08,.4,55);noise(t,.012,.35,k=>1-k,.4,.6);}
    if(type==='ding'){tone(t,1046.5,1046.5,.9,.16,5);tone(t+.11,1568,1568,1.1,.14,4.5);}
    if(type==='chime'){for(const [d,f,g] of [[0,1318.5,.15],[.07,1975.5,.12],[.14,2637,.07]])tone(t+d,f,f,1.6,g,3.2);}
    if(type==='buzz'){add(t,.4,s=>Math.tanh(4*Math.sin(2*Math.PI*165*s))*.07*Math.min(1,s*60)*(1-s/.4)*(.6+.4*Math.sin(2*Math.PI*24*s)));}
    if(type==='riser'){let ph=0;const len=60/130*4;add(t,len,s=>{const k=s/len;ph+=2*Math.PI*(180+620*k*k)/sr;return Math.sin(ph)*.1*k*k;});noise(t,len,.5,k=>k*k*k,.01,.45);}
    if(type==='impact'){tone(t,95,42,1.1,.9,3.2);noise(t,.5,.8,k=>(1-k)**3,.25,.45);}
    if(type==='shimmer'){for(const [d,f] of [[0,1760],[.12,2217],[.24,2637],[.36,3520]])tone(t+d,f,f,2,.05,2.2);noise(t,1.6,.1,bell,.3,.5);}
    if(type==='swell'){let ph=0,ph2=0;add(t,3.2,s=>{ph+=2*Math.PI*110/sr;ph2+=2*Math.PI*164.8/sr;const e=Math.min(1,s/1)*Math.exp(-Math.max(0,s-1)*1.6);return (Math.sin(ph)+.6*Math.sin(ph2))*.16*e;});noise(t+.2,2.4,.12,bell,.15,.35);}
  }
  // small room: two cross-fed delays
  for(const [buf,other,d] of [[L,R,0.043],[R,L,0.061]]){const D=Math.floor(d*sr);for(let i=D;i<n;i++)buf[i]+=.22*other[i-D];}
  let peak=0;for(let i=0;i<n;i++)peak=Math.max(peak,Math.abs(L[i]),Math.abs(R[i]));
  const gain=peak?peakTo/peak:1;
  const b=Buffer.alloc(44+n*4);
  b.write('RIFF',0);b.writeUInt32LE(36+n*4,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);
  b.writeUInt32LE(sr,24);b.writeUInt32LE(sr*4,28);b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*4,40);
  for(let i=0;i<n;i++){b.writeInt16LE(Math.round(Math.max(-1,Math.min(1,L[i]*gain))*32767),44+i*4);b.writeInt16LE(Math.round(Math.max(-1,Math.min(1,R[i]*gain))*32767),46+i*4);}
  return b;
}
