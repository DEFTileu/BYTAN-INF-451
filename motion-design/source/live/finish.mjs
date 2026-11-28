import {readFile,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';

const fps=30,sr=48000,beat=60/157;
const batch=[
  {name:'16-juz40-student-live',takes:['student'],offset:0},
  {name:'17-juz40-curator-live',takes:['curator'],offset:4*beat},
  {name:'18-juz40-staff-live',takes:['staff-student','staff-curator'],offset:8*beat},
];
function ffmpeg(args){
  const r=spawnSync('ffmpeg',['-hide_banner','-nostdin',...args],{encoding:'utf8',maxBuffer:6e6});
  if(r.status!==0)throw Error(r.stderr||String(r.error));
  return r.stderr;
}
function cues(takes){
  let elapsed=0;
  const list=[];
  for(const take of takes){
    for(const event of take.state.events)list.push({...event,t:event.t+elapsed});
    elapsed+=take.frames/fps;
  }
  return list;
}
async function effects(file,duration,markers){
  const frames=Math.round(duration*sr),wav=Buffer.alloc(44+frames*4);
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(2,22);wav.writeUInt32LE(sr,24);
  wav.writeUInt32LE(sr*4,28);wav.writeUInt16LE(4,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(frames*4,40);
  for(const m of markers){
    if(m.t>=duration)continue;
    const start=Math.round(m.t*sr),hasPhoto=m.type==='fixture-photo';
    for(let i=0;i<Math.min(Math.round((hasPhoto?.16:.073)*sr),frames-start);i++){
      const t=i/sr,n=Math.sin(78.233*i+12.11)*9581.447,noise=2*(n-Math.floor(n))-1;
      const tone=Math.sin(2*Math.PI*((hasPhoto?425:830)*t+1.35*(1-Math.exp(-t*145))));
      const sample=Math.round(6500*(tone*.71+noise*.29)*Math.exp(-t*(hasPhoto?56:97))*Math.min(t*1900,1));
      wav.writeInt16LE(sample,44+(start+i)*4);wav.writeInt16LE(sample,46+(start+i)*4);
    }
  }
  await writeFile(file,wav);
}
for(const film of batch){
  if(process.argv[2]&&!film.name.includes(process.argv[2]))continue;
  const data=await Promise.all(film.takes.map(async t=>JSON.parse(await readFile(`work/live-hd-${t}.json`,'utf8'))));
  const duration=data.reduce((sum,d)=>sum+d.frames/fps,0);
  const fx=`work/${film.name}-fx.wav`,audio=`work/${film.name}-mix.wav`;
  const markers=cues(data);
  await effects(fx,duration,markers);
  ffmpeg(['-loglevel','error','-y','-ss',film.offset.toFixed(5),'-i','assets/audio/bow-for-me.flac','-i',fx,
    '-filter_complex',`[0:a]volume=0.69,afade=t=in:d=0.045,afade=t=out:st=${(duration-.45).toFixed(5)}:d=0.45[m];[m][1:a]amix=inputs=2:duration=shortest:normalize=0[out]`,
    '-map','[out]','-ar','48000','-c:a','pcm_f32le',audio]);
  const scan=ffmpeg(['-i',audio,'-af','loudnorm=I=-14:TP=-1.4:LRA=9:print_format=json','-f','null','-']);
  const norm=JSON.parse(scan.slice(scan.lastIndexOf('{'),scan.lastIndexOf('}')+1));
  const af=`loudnorm=I=-14:TP=-1.4:LRA=9:measured_I=${norm.input_i}:measured_TP=${norm.input_tp}:measured_LRA=${norm.input_lra}:measured_thresh=${norm.input_thresh}:offset=${norm.target_offset}:linear=true`;
  let video=data[0].output;
  if(data.length>1){
    video=`work/${film.name}-montage.mp4`;
    const list=`work/${film.name}-concat.txt`;
    await writeFile(list,data.map(t=>`file '${t.output.split('/').at(-1)}'\n`).join(''));
    ffmpeg(['-loglevel','error','-y','-f','concat','-safe','0','-i',list,'-c','copy',video]);
  }
  const output=`out/${film.name}.mp4`;
  ffmpeg(['-loglevel','error','-y','-i',video,'-i',audio,'-map','0:v:0','-map','1:a:0','-c:v','copy',
    '-af',af,'-c:a','aac','-ar','48000','-b:a','320k','-movflags','+faststart',
    '-metadata','title=JUZ40 · AI homework appeals','-metadata','comment=Music: Bow For Me by Tricks & Traps (CC0 1.0). Local demonstration with fictional data.',
    '-t',duration.toFixed(6),output]);
  console.log(output,duration.toFixed(2)+'s',markers.length+' recorded actions');
}
