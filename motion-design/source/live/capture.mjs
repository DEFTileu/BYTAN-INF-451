import puppeteer from 'puppeteer-core';
import {readFile,writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';

const kind=process.argv[2];
if(!['student','curator','staff-student','staff-curator'].includes(kind))throw Error('Expected a recording role');
const isStudent=kind.endsWith('student');
const portrait=kind==='student';
const url=isStudent?'http://127.0.0.1:4791/demo/demo-group/results/demo-lesson?questionId=q7&theme=dark':'http://127.0.0.1:4792/?lang=ru';
const browser=await puppeteer.launch({
  headless:true,
  executablePath:process.env.JUZ40_CHROME??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  args:['--no-first-run','--disable-background-networking','--disable-background-timer-throttling','--disable-renderer-backgrounding',
    '--disable-features=Translate,OptimizationHints','--hide-scrollbars','--ignore-gpu-blocklist','--use-angle=metal'],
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
  const script=(await readFile(new URL('./motion.js',import.meta.url),'utf8')).replace('export async function run','async function run');
  const output=`work/live-take-${kind}.webm`;
  const recorder=await page.screencast({path:output,fps:30,quality:14});
  const started=performance.now();
  let lead,state;
  try{
    await new Promise(resolve=>setTimeout(resolve,150));
    lead=(performance.now()-started)/1000;
    state=await page.evaluate(`(async()=>{${script}\ntry{await run(${JSON.stringify(kind)});}catch{}return window.juzCapture;})()`);
    await new Promise(resolve=>setTimeout(resolve,440));
  }finally{
    await recorder.stop();
  }
  if(state?.error)throw Error(JSON.stringify(state));
  const text=await page.evaluate(()=>document.body.innerText);
  const expected=kind==='student'?/Қабылданды|Мақұлданды/i:kind==='staff-student'?/Қаралуда/i:/Одобрено|одобрена/i;
  if(!expected.test(text))throw Error(kind+' did not reach the expected outcome');
  await writeFile(`work/live-take-${kind}.json`,JSON.stringify({output,lead,state},null,2));
  console.log(kind,JSON.stringify({lead,events:state.events}));
}finally{
  await browser.close();
}
