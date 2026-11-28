// Renders the fictional notebook pages: flat scans 1800×2400 (PNG) and desk photos 2700×3600 (JPG).
// usage: node source/notebooks/render.mjs → assets/student-work/
import puppeteer from 'puppeteer-core';
import {mkdir} from 'node:fs/promises';

const here = new URL('.', import.meta.url).pathname, out = new URL('../../assets/student-work/', import.meta.url).pathname;
await mkdir(out, {recursive: true});
const browser = await puppeteer.launch({headless: true, executablePath: process.env.JUZ40_CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  args: ['--allow-file-access-from-files']});
const page = await browser.newPage();
for (const v of ['correct', 'wrong', 'appeal', 'blurry', 'blank', 'other'])
  for (const mode of ['flat', 'photo']) {
    if (v === 'blurry' && mode === 'flat') continue; // a blurred scan makes no sense; blur is a photo problem
    const [w, h] = mode === 'flat' ? [600, 800] : [900, 1200];
    await page.setViewport({width: w, height: h, deviceScaleFactor: 3});
    await page.goto(`file://${here}notebook.html?v=${v}&mode=${mode}`);
    await page.waitForSelector('body[data-ready]');
    const file = `${out}${v}-${mode}.${mode === 'flat' ? 'png' : 'jpg'}`;
    await page.screenshot(mode === 'flat' ? {path: file} : {path: file, type: 'jpeg', quality: 90});
    console.log(file.split('/').pop());
  }
await browser.close();
