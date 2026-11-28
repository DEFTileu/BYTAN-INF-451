// Apple-style JUZ40 film, rendered frame by frame in Chrome.
// v2 (default): film2.html, music "Ramp It Up" (Mixkit Free License) cut to its 130 BPM grid,
//   motion blur from 6 sub-frames per frame, UI sound cues under the music → out/20-juz40-apple-music.mp4
// v1: --v1 → film.html, UI sounds only → out/19-juz40-apple-style.mp4
// partial: node source/apple/render.mjs from 36.9 (re-render the tail, keep earlier frames)
// stills: node source/apple/render.mjs stills 1 5 [--v1] → work/apple/still-*.png
import {mkdir,rm,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import puppeteer from 'puppeteer-core';
import {synth} from './sfx.mjs';

const argv=process.argv.slice(2),v1=argv.includes('--v1');
const [mode,...args]=argv.filter(a=>a!=='--v1');
const here=r=>fileURLToPath(new URL(r,import.meta.url));
const work=here('../../work/apple'),frames=`${work}/frames`;
const out=here(v1?'../../out/19-juz40-apple-style.mp4':'../../out/20-juz40-apple-music.mp4');
const music=here('../../assets/audio/ramp-it-up.mp3');
const WORKERS=4,SUB=v1?1:6,SHUTTER=.5; // sub-frames per frame, shutter as a fraction of a frame

const browser=await puppeteer.launch({
  executablePath:process.env.JUZ40_CHROME??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless:true,args:['--allow-file-access-from-files','--no-first-run','--hide-scrollbars','--force-color-profile=srgb'],
});
async function openPage(){
  const page=await browser.newPage();
  page.on('pageerror',e=>console.error(e));
  await page.setViewport({width:1920,height:1080});
  await page.goto(new URL(v1?'film.html':'film2.html',import.meta.url).href);
  await page.evaluate(()=>window.ready);
  return page;
}
function ffmpeg(a){const r=spawnSync('ffmpeg',['-hide_banner','-v','error','-y',...a],{stdio:'inherit'});if(r.status!==0)throw Error('ffmpeg failed');}
try{
  await mkdir(work,{recursive:true});
  if(mode==='stills'){
    const page=await openPage();
    for(const t of args.map(Number)){
      await page.evaluate(t=>seek(t),t);
      await page.screenshot({path:`${work}/still-${t}.png`});
    }
  }else{
    const pages=[];for(let i=0;i<(mode==='encode'?1:WORKERS);i++)pages.push(await openPage());
    const film=await pages[0].evaluate(()=>window.film);
    // 'encode' reuses work/apple/frames; 'from S' re-renders only frames from second S, then encodes
    if(mode!=='encode'){
    const from=mode==='from'?Math.floor(+args[0]*film.FPS)*SUB:0;
    if(!from){await rm(frames,{recursive:true,force:true});await mkdir(frames);}
    const total=Math.round(film.DURATION*film.FPS)*SUB;
    let next=from,done=0;
    await Promise.all(pages.map(async page=>{
      for(let i;(i=next++)<total;){
        const f=Math.floor(i/SUB),k=i%SUB;
        const t=Math.max(0,(f+(SUB>1?((k+.5)/SUB-.5)*SHUTTER:0))/film.FPS);
        await page.evaluate(t=>seek(t),t);
        await page.screenshot({path:`${frames}/${String(i).padStart(6,'0')}.jpg`,type:'jpeg',quality:95});
        if(++done%1000===0)console.log(`${done}/${total}`);
      }
    }));
    }
    const sfx=`${work}/sfx${v1?'':'2'}.wav`;
    await writeFile(sfx,synth(film.sfx,film.DURATION,v1?.6:.5));
    const video=['-framerate',String(film.FPS*SUB),'-i',`${frames}/%06d.jpg`];
    const vf=`[0:v]tmix=frames=${SUB},select=eq(mod(n\\,${SUB})\\,${SUB-1}),setpts=N/${film.FPS}/TB[v];`;
    const enc=['-c:v','libx264','-preset','slow','-crf','15','-pix_fmt','yuv420p','-profile:v','high','-movflags','+faststart','-c:a','aac','-b:a','192k'];
    if(v1)ffmpeg([...video,'-i',sfx,...enc,'-shortest',out]);
    else{
      // music: bars 0–20 from the first downbeat, then the track's own outro (bar 48) for the remaining bars
      const beat0=.232,cut=20*film.BAR,rest=film.DURATION-cut;
      const af=vf+`[1]atrim=${beat0}:${beat0+cut},asetpts=PTS-STARTPTS,afade=t=out:st=${cut-.015}:d=0.015[a];`+
        `[1]atrim=${beat0+48*film.BAR}:${beat0+48*film.BAR+rest},asetpts=PTS-STARTPTS,afade=t=in:d=0.015,afade=t=out:st=${rest-1.2}:d=1.2[b];`+
        `[a][b]concat=n=2:v=0:a=1,aresample=48000[m];[2]volume=1[s];[m][s]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[out]`;
      ffmpeg([...video,'-i',music,'-i',sfx,'-filter_complex',af,'-map','[v]','-map','[out]','-r',String(film.FPS),...enc,'-t',String(film.DURATION),out]);
    }
    console.log(out);
  }
}finally{await browser.close();}
