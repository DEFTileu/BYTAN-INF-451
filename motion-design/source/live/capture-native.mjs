import puppeteer from 'puppeteer-core';
import {readFile,writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';

const kind=process.argv[2];
if(!['student','curator','staff-student','staff-curator'].includes(kind))throw Error('Expected a recording role');
const isStudent=kind.endsWith('student'),portrait=kind==='student';
const expectedSize=portrait?[1080,1920]:[1920,1080];
const url=isStudent?'http://127.0.0.1:4791/demo/demo-group/results/demo-lesson?questionId=q7&theme=dark':'http://127.0.0.1:4792/?lang=ru';
const browser=await puppeteer.launch({
  headless:true,
  executablePath:process.env.JUZ40_CHROME??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  args:['--no-first-run','--disable-background-networking','--disable-background-timer-throttling','--disable-renderer-backgrounding',
    '--hide-scrollbars','--ignore-gpu-blocklist','--use-angle=metal'],
  protocolTimeout:90000,
});
try{
  const page=await browser.newPage();
  await page.setViewport(portrait?{width:540,height:960,deviceScaleFactor:2}:{width:1280,height:720,deviceScaleFactor:1.5});
  await page.setRequestInterception(true);
  page.on('request',r=>{
    if(new URL(r.url()).origin===new URL(url).origin||r.url().startsWith('data:')||r.url().startsWith('blob:'))void r.continue();
    else void r.abort();
  });
  page.on('pageerror',error=>console.error(kind,error.message));
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(s=>document.documentElement.dataset.demoReady==='true'&&document.querySelector(s),
    {timeout:17000},isStudent?'app-ai-task-review .ai-review__box':'app-ai-report button');
  await page.evaluate(()=>document.fonts.ready.then(()=>true));
  const js=(await readFile(new URL('./motion.js',import.meta.url),'utf8')).replace('export async function run','async function run');
  const output=`work/live-hd-${kind}.mp4`;
  const getFrame=async(format='jpeg')=>{
    const options=format==='jpeg'?{type:format,quality:97,optimizeForSpeed:true}:{type:format,optimizeForSpeed:true};
    return Buffer.from(await page.screenshot(options));
  };
  const proof=await getFrame('png');
  if(proof.readUInt32BE(16)!==expectedSize[0]||proof.readUInt32BE(20)!==expectedSize[1])throw Error('Native viewport size mismatch');
  const encoder=spawn('ffmpeg',['-hide_banner','-v','error','-nostdin','-y','-f','image2pipe','-framerate','30',
    '-c:v','mjpeg','-i','pipe:0','-vf','scale=in_range=full:out_range=limited:out_color_matrix=bt709,format=yuv420p',
    '-c:v','libx264','-preset','veryfast','-crf','14','-threads','2','-color_primaries','bt709','-colorspace','bt709','-color_trc','bt709',
    '-movflags','+faststart',output],{stdio:['pipe','ignore','inherit']});
  const exit=once(encoder,'close');
  let start,previous=await getFrame(),emitted=0,captured=0,state,doneAt;
  async function writeFrame(frame){
    if(!encoder.stdin.write(frame))await once(encoder.stdin,'drain');
    emitted++;
  }
  start=performance.now();
  const timeline=page.evaluate(`(async()=>{${js}\ntry{await run(${JSON.stringify(kind)});}catch{}return window.juzCapture;})()`)
    .then(s=>{state=s;doneAt=performance.now();});
  try{
    while(!doneAt||performance.now()-doneAt<420){
      const before=performance.now();
      const frame=await getFrame();
      captured++;
      const index=Math.max(0,Math.round((before+performance.now()-2*start)*.015));
      while(emitted<index)await writeFrame(previous);
      previous=frame;
    }
    await writeFrame(previous);
    await timeline;
  }finally{
    encoder.stdin.end();
    const [status]=await exit;
    if(status!==0)throw Error('Video encoder failed');
  }
  if(state?.error)throw Error(JSON.stringify(state));
  const text=await page.evaluate(()=>document.body.innerText);
  const outcome=kind==='student'?/Қабылданды|Мақұлданды/i:kind==='staff-student'?/Қаралуда/i:/Одобрено|одобрена/i;
  if(!outcome.test(text))throw Error(kind+' did not reach the expected outcome');
  await writeFile(`work/live-hd-${kind}.json`,JSON.stringify({output,lead:0,frames:emitted,captured,state},null,2));
  console.log(kind,JSON.stringify({frames:emitted,captured,events:state.events}));
}finally{
  await browser.close();
}
