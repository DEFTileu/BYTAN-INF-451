// Final render: Remotion at 60×SUB fps → average SUB sub-frames into 60 fps motion blur,
// mix the music (cut to its bar grid) with the synthesised UI cues, normalise to −14 LUFS.
// usage: node render.mjs [SUB=10]   → ../out/21-juz40-remotion.mp4
import {spawnSync} from 'node:child_process';
import {mkdir, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {synth} from '../source/apple/sfx.mjs';
import {BAR, CUES, DURATION, MUSIC} from './src/timeline.mjs';

const SUB = Number(process.argv[2] ?? 10);
const here = (r) => fileURLToPath(new URL(r, import.meta.url));
const work = here('../work/remotion'), raw = `${work}/raw-${SUB}x.mp4`, sfx = `${work}/sfx.wav`;
const out = here('../out/21-juz40-remotion.mp4');
const run = (cmd, args) => { const r = spawnSync(cmd, args, {stdio: 'inherit', cwd: here('.')}); if (r.status !== 0) throw Error(`${cmd} failed`); };

await mkdir(work, {recursive: true});
run('npx', ['remotion', 'render', 'src/index.ts', 'Juz40', raw, '--gl=angle', '--concurrency=8', '--crf=12', '--muted',
  `--props=${JSON.stringify({sub: SUB})}`, '--log=error']);
await writeFile(sfx, synth(CUES, DURATION, .5));

const cut = MUSIC.cutBar * BAR, rest = DURATION - cut, b0 = MUSIC.firstBeat, outro = b0 + MUSIC.outroBar * BAR;
const fc = `[0:v]tmix=frames=${SUB},select=eq(mod(n\\,${SUB})\\,${SUB - 1}),setpts=N/60/TB[v];` +
  `[1]atrim=${b0}:${b0 + cut},asetpts=PTS-STARTPTS,afade=t=out:st=${cut - .015}:d=0.015[a];` +
  `[1]atrim=${outro}:${outro + rest},asetpts=PTS-STARTPTS,afade=t=in:d=0.015,afade=t=out:st=${rest - 1.2}:d=1.2[b];` +
  `[a][b]concat=n=2:v=0:a=1,aresample=48000[m];[m][2]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[au]`;
run('ffmpeg', ['-hide_banner', '-v', 'error', '-y', '-i', raw, '-i', here(`public/${MUSIC.file}`), '-i', sfx, '-filter_complex', fc,
  '-map', '[v]', '-map', '[au]', '-r', '60', '-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-pix_fmt', 'yuv420p', '-profile:v', 'high',
  '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '192k', '-t', String(DURATION), out]);
console.log(out);
