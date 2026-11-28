// Screenshots of every AI-report variant from the live demo UI (fictional data, ?ai=mix|pending|error).
// Needs both demo servers: student on :4791, curator on :4792 (npx ng serve in work/live-student, work/live-curator).
// usage: node source/live/capture-ai-reports.mjs  → assets/ai-reports/
import puppeteer from 'puppeteer-core';
import {mkdir} from 'node:fs/promises';

const out = new URL('../../assets/ai-reports/', import.meta.url).pathname;
await mkdir(out, {recursive: true});
const VERDICT = {q1: 'correct', q2: 'wrong', q3: 'unreadable', q4: 'blank', q5: 'not-submitted', q6: 'wrong-file', q7: 'wrong-appeal',
  q8: 'platform-error', q9: 'not-checked', q10: 'not-found', q11: 'correct-short', q12: 'not-graded'};
const browser = await puppeteer.launch({headless: true, executablePath: process.env.JUZ40_CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  args: ['--no-first-run', '--hide-scrollbars'], protocolTimeout: 90000});
const page = await browser.newPage();
page.on('pageerror', (e) => console.error('pageerror', e.message));
const shots = [];
async function shoot(url, ready, name, viewport, crop) {
  await page.setViewport(viewport);
  await page.goto(url, {waitUntil: 'domcontentloaded'});
  await page.waitForFunction((s) => document.documentElement.dataset.demoReady === 'true' && document.querySelector(s), {timeout: 20000}, ready);
  await page.evaluate(() => document.fonts.ready);
  await new Promise((r) => setTimeout(r, 700)); // let entry animations settle
  await page.screenshot({path: `${out}${name}.png`});
  shots.push(name);
  if (crop && name.startsWith('student')) { // same screen scrolled so the AI report fills the view (each state looks different)
    await page.$eval(crop, (el) => el.scrollIntoView({block: 'center'}));
    await new Promise((r) => setTimeout(r, 300));
    await page.screenshot({path: `${out}${name}-report.png`});
    shots.push(name + '-report');
  }
  if (crop) {
    const el = await page.$(crop);
    await el.scrollIntoView();
    await el.screenshot({path: `${out}${name}-box.png`});
    shots.push(name + '-box');
  }
}
const phone = {width: 540, height: 960, deviceScaleFactor: 2};
for (const theme of ['dark', 'light']) {
  for (const [q, v] of Object.entries(VERDICT)) {
    const n = q.slice(1).padStart(2, '0');
    await shoot(`http://127.0.0.1:4791/demo/demo-group/results/demo-lesson?questionId=${q}&theme=${theme}&ai=mix`,
      'app-ai-task-review .ai-review', `student-${theme}-${n}-${v}`, phone, 'app-ai-task-review .ai-review');
  }
  for (const s of ['pending', 'error'])
    await shoot(`http://127.0.0.1:4791/demo/demo-group/results/demo-lesson?questionId=q7&theme=${theme}&ai=${s}`,
      'app-ai-task-review .ai-review', `student-${theme}-report-${s}`, phone, 'app-ai-task-review .ai-review');
}
const desk = {width: 1280, height: 720, deviceScaleFactor: 1.5};
if (!process.env.STUDENT_ONLY) {
await shoot('http://127.0.0.1:4792/?lang=kk&ai=mix', 'app-ai-report button', 'curator-summary-mix', desk, 'app-ai-report');
await shoot('http://127.0.0.1:4792/?lang=kk', 'app-ai-report button', 'curator-summary-story', desk, 'app-ai-report');
}
await browser.close();
console.log(shots.length, 'shots →', out);
