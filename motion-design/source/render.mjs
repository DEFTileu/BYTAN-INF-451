import {createWriteStream} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import puppeteer from 'puppeteer-core';
import {films,fps} from './timeline.mjs';
import {writeMusic} from './score.mjs';

const [id='all',action,...args]=process.argv.slice(2);
const selected=id==='audiences'?['student','curator','staff']:id==='all'?['reel','launch','guide']:[id];
if(selected.some(key=>!films[key]))throw Error('Usage: node source/render.mjs [audiences|student|curator|staff|all|reel|launch|guide] [stills TIMES...|sample]');

const path=relative=>fileURLToPath(new URL(relative,import.meta.url));
const browser=await puppeteer.launch({
  executablePath:process.env.JUZ40_CHROME??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  userDataDir:path('../work/chrome-profile'),
  headless:true,
  args:['--allow-file-access-from-files','--no-first-run','--disable-background-networking',
    '--disable-component-update','--disable-sync','--disable-default-apps','--ignore-gpu-blocklist','--use-angle=metal'],
  protocolTimeout:120000,
});
function ffmpeg(args,quiet=false){
  const process=spawnSync('ffmpeg',['-hide_banner','-nostdin',...args],{encoding:'utf8'});
  if(process.status!==0)throw Error(process.stderr||String(process.error));
  if(!quiet)console.log(process.stderr.trim());
  return process.stderr;
}
try{
  const page=await browser.newPage();
  page.on('pageerror',e=>console.error(e));
  page.on('console',m=>{if(m.type()==='error')console.error(m.text());});
  await page.goto(new URL('frame.html',import.meta.url).href);
  await page.waitForFunction(()=>window.renderReady,{timeout:10000});
  await mkdir(path('../work'),{recursive:true});
  await mkdir(path('../out'),{recursive:true});
  for(const key of selected){
    const film=films[key];
    await page.evaluate(key=>window.prepare(key),key);
    if(action==='stills'){
      const times=args.length?args.map(Number):film.scenes.map(([start],i)=>i?(start+(film.scenes[i+1]?.[0]??film.duration))/2:1);
      for(const t of times){
        const png=await page.evaluate(t=>window.still(t),t);
        await writeFile(path(`../work/${key}-${t}.png`),Buffer.from(png,'base64'));
      }
      continue;
    }
    const duration=action==='sample'?2:film.duration;
    const raw=path(`../work/${key}.h264`);
    let wav=path(`../work/${key}.wav`);
    const config=await page.evaluate(()=>window.beginEncode());
    console.log(`${key} ${film.width}×${film.height} / ${fps} fps / ${duration} s / ${config.hardwareAcceleration}`);
    const stream=createWriteStream(raw);
    const close=once(stream,'close');
    try{
      const frames=duration*fps;
      for(let first=0;first<frames;first+=fps*2){
        const last=Math.min(first+fps*2,frames);
        const data=await page.evaluate(([first,last])=>window.encodeBatch(first,last),[first,last]);
        if(!stream.write(Buffer.from(data,'base64')))await once(stream,'drain');
        if(last%(fps*8)===0||last===frames)console.log(`${key} ${last/fps}/${duration}s`);
      }
      await page.evaluate(()=>window.closeEncode());
    }finally{
      stream.end();
      await close;
    }
    await writeMusic(wav,key,duration);
    if(film.musicOffset!==undefined){
      const mix=path(`../work/${key}-mix.wav`);
      ffmpeg(['-loglevel','error','-y','-ss',String(film.musicOffset),
        '-i',path('../assets/audio/flying-temple.flac'),'-i',wav,
        '-filter_complex',`[0:a]volume=0.68,afade=t=in:st=0:d=0.055,afade=t=out:st=${duration-.45}:d=0.45[bed];[bed][1:a]amix=inputs=2:duration=shortest:normalize=0[a]`,
        '-map','[a]','-t',String(duration),'-ar','48000','-c:a','pcm_f32le',mix]);
      wav=mix;
    }
    const scan=ffmpeg(['-i',wav,'-af','loudnorm=I=-16:TP=-1.5:LRA=10:print_format=json','-f','null','-'],true);
    const input=JSON.parse(scan.slice(scan.lastIndexOf('{'),scan.lastIndexOf('}')+1));
    const norm=`loudnorm=I=-16:TP=-1.5:LRA=10:measured_I=${input.input_i}:measured_TP=${input.input_tp}:measured_LRA=${input.input_lra}:measured_thresh=${input.input_thresh}:offset=${input.target_offset}:linear=true`;
    const output=path(action==='sample'?`../work/${key}-sample.mp4`:`../out/${film.file}.mp4`);
    ffmpeg(['-loglevel','warning','-y','-r',String(fps),'-i',raw,'-channel_layout','stereo','-i',wav,
      '-map','0:v:0','-map','1:a:0','-c:v','copy','-bsf:v',`setts=ts=N:duration=1:time_base=1/${fps}`,'-af',norm,'-ar','48000','-c:a','aac','-b:a','320k',
      '-movflags','+faststart','-t',String(duration),output]);
    console.log(output);
  }
}finally{
  await browser.close();
}
