// Contact sheet of chosen beats: node scripts/stills.mjs <outDir> <beat> <beat> ...   (beats of the track, 4 per bar)
import {bundle} from '@remotion/bundler';
import {renderStill, selectComposition, openBrowser} from '@remotion/renderer';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import music from '../src/music.json' with {type: 'json'};

const [out, ...beats] = process.argv.slice(2);
fs.mkdirSync(out, {recursive: true});
const serveUrl = await bundle({entryPoint: 'src/index.ts'});
const inputProps = {audio: false};
const chromiumOptions = {gl: 'angle'};
const browser = await openBrowser('chrome', {chromiumOptions});
const composition = await selectComposition({serveUrl, id: 'Film', inputProps, puppeteerInstance: browser, chromiumOptions});
let i = 0;
for (const b of beats) {
  const frame = Math.min(composition.durationInFrames - 1, Math.round((Number(b) * 60 * 60) / music.bpm));
  await renderStill({composition, serveUrl, frame, inputProps, puppeteerInstance: browser, chromiumOptions, imageFormat: 'jpeg', jpegQuality: 90, output: `${out}/s${String(i++).padStart(3, '0')}.jpg`});
}
await browser.close({silent: true});
const cols = Math.min(4, beats.length);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `${out}/s%03d.jpg`, '-vf', `scale=960:-1,tile=${cols}x${Math.ceil(beats.length / cols)}`, '-q:v', '3', `${out}/sheet.jpg`]);
console.log('sheet', `${out}/sheet.jpg`);
