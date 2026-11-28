// Full render: node scripts/render.mjs [--sub=4] [--from=<bar> --to=<bar>] [--out=path]
// 1) soundtrack (scripts/audio.mjs)  2) Remotion at 60×sub fps  3) ffmpeg averages the sub-frames
// into real motion blur, adds fine grain against banding, muxes H.264 + AAC 48 kHz.
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import music from '../src/music.json' with {type: 'json'};

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) ?? `=${d}`).split('=')[1];
const sub = Number(arg('sub', 6));
const out = arg('out', '../out/30-juz40-fable.mp4');
const barSec = 240 / music.bpm;
const fromBar = Number(arg('from', 0));
const toBar = Number(arg('to', music.filmBars));
const f0 = Math.round(fromBar * barSec * 60) * sub;
const f1 = Math.min(Math.ceil(music.filmBars * barSec * 60), Math.round(toBar * barSec * 60)) * sub - 1;
const run = (cmd, args) => execFileSync(cmd, args, {stdio: 'inherit'});

if (!process.argv.includes('--keep-audio') || !fs.existsSync('public/mix.wav')) run('node', ['scripts/audio.mjs']);
fs.mkdirSync('tmp', {recursive: true});
const raw = `tmp/sub${sub}-${f0}-${f1}.mp4`;
run('npx', ['remotion', 'render', 'src/index.ts', 'Film', raw, `--props=${JSON.stringify({sub, audio: false})}`, `--frames=${f0}-${f1}`, '--muted', '--crf=10', '--log=error', `--concurrency=${arg('concurrency', 8)}`]);
const blur = sub > 1 ? `tmix=frames=${sub},select='not(mod(n+1\\,${sub}))',setpts=N/(60*TB),` : '';
run('ffmpeg', ['-v', 'error', '-y', '-i', raw, '-ss', String(f0 / sub / 60), '-i', 'public/mix.wav',
  '-vf', `${blur}noise=alls=2:allf=t,format=yuv420p`, '-r', '60', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17',
  '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
  '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-ac', '2', '-shortest', '-movflags', '+faststart', out]);
console.log('written', out);
