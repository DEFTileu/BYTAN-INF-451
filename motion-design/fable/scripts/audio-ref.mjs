// DRAFT variant of scripts/audio.mjs: same cue sheet, but the effects are samples cut from reference videos
// (assets/ref-sfx-DRAFT, not licensed — internal listening only) and the music file can be swapped.
// usage: node scripts/audio-ref.mjs [music.json] [out.wav]   (default src/music.json → public/mix-ref.wav)
import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';

const music = JSON.parse(fs.readFileSync(process.argv[2] ?? 'src/music.json', 'utf8'));
const OUT = process.argv[3] ?? 'public/mix-ref.wav';
const film = JSON.parse(fs.readFileSync('src/music.json', 'utf8')); // the picture is cut on this grid
const SR = 48000;
const beat = (60 / film.bpm) * SR;
const bar = beat * 4;
const total = Math.ceil(film.filmBars * bar + 0.25 * SR);
const L = new Float32Array(total);
const R = new Float32Array(total);
const decode = (file, af = []) => {
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', file, ...af, '-ac', '2', '-ar', String(SR), '-f', 'f32le', '-'], {maxBuffer: 1 << 30});
  return new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4);
};

// ---- music: bars of the (optionally time-stretched) track laid end to end on the film grid ----
// music.atempo speeds the source up so its bars match the film's bpm; firstBeatSec is measured after stretching.
const src = decode(music.file, ['-af', `atempo=${music.atempo ?? 1},atrim=start=${music.firstBeatSec}`]);
const XF = Math.round(0.012 * SR);
let pos = 0;
for (const [a, b] of music.segments) {
  const from = Math.round(a * bar), len = Math.round((b - a) * bar);
  for (let i = -XF; i < len + XF; i++) {
    const o = Math.round(pos) + i, s = from + i;
    if (o < 0 || o >= total || s < 0 || s * 2 + 1 >= src.length) continue;
    const g = i < 0 ? (i + XF) / XF / 2 : i < XF ? 0.5 + i / XF / 2 : i >= len ? (len + XF - i) / XF / 2 : i >= len - XF ? 0.5 + (len - i) / XF / 2 : 1;
    L[o] += src[s * 2] * g * (music.gain ?? 0.8);
    R[o] += src[s * 2 + 1] * g * (music.gain ?? 0.8);
  }
  pos += len;
}

// ---- sample effects ----
const cache = {};
const peakNorm = (x) => { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); for (let i = 0; i < x.length; i++) x[i] /= m || 1; return x; };
const smp = (name) => (cache[name] ??= peakNorm(decode(`assets/ref-sfx-DRAFT/${name}.wav`)));
// place a sample; atBeat is the moment the sound should "land", lead (s) shifts the file start earlier
const play = (name, atBeat, gain = 0.4, {lead = 0.06, maxDur = 99, rate = 1, pan = 0} = {}) => {
  const x = smp(name), n = Math.min(Math.floor(x.length / 2 / rate), Math.round(maxDur * SR));
  const o = Math.round(atBeat * beat - lead * SR), fadeN = Math.round(0.02 * SR);
  for (let i = 0; i < n; i++) {
    if (o + i < 0 || o + i >= total) continue;
    const j = Math.floor(i * rate) * 2, f = i > n - fadeN ? (n - i) / fadeN : 1;
    L[o + i] += x[j] * gain * f * Math.min(1, 1 - pan);
    R[o + i] += x[j + 1] * gain * f * Math.min(1, 1 + pan);
  }
};
let seed = 7;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
let wi = 0, pi = 0;
const whoosh = (at, _dur, gain = 0.5) => play(wi++ % 2 ? 'whoosh2' : 'whoosh', at, gain * 0.9, {lead: 0.3});
const click = (at, gain = 0.35) => play('click', at, gain * 1.1, {lead: 0.02});
const pop = (at, gain = 0.4, f = 660) => play(pi++ % 3 === 2 ? 'sparkle' : pi % 2 ? 'pop' : 'pop2', at, gain * 0.9, {rate: Math.min(1.4, Math.max(0.75, f / 660))});
const typing = (from, to) => play('typing', from, 0.45, {lead: 0, maxDur: ((to - from) * beat) / SR});
const swipe = (at, durBeats, gain = 0.22) => play('swipe', at, gain * 2, {lead: 0.1, maxDur: Math.max(0.4, (durBeats * beat) / SR)});
const impact = (at, gain = 0.6) => play('impact', at, gain * 1.2, {lead: 0.02});
const riser = (at, beats) => play('riser', at + beats, 0.45, {lead: 1.6}); // riser ends exactly on the drop
const shutter = (at, gain = 0.5) => play('shutter', at, gain, {lead: 0.02});
const gear = (at, gain = 0.35) => play('gear', at, gain, {lead: 0.02, maxDur: 0.45});
const notify = (at, gain = 0.55) => play('notify', at, gain, {lead: 0.02});
const ding = (at, gain = 0.45) => play('ding', at, gain, {lead: 0.01});
const hann = (x) => Math.sin(Math.PI * x) ** 2;
const buzz = (at) => { // phone vibration stays synthesised
  const o = Math.round(at * beat), n = Math.round(0.42 * SR);
  for (let i = 0; i < n; i++) { const t = i / SR, v = Math.sign(Math.sin(2 * Math.PI * 155 * t)) * 0.09 * hann(Math.min(1, (i / n) * 1.2)) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 22 * t)); if (o + i < total) (L[o + i] += v), (R[o + i] += v); }
};

// cue sheet — same moments as scripts/audio.mjs (beats of the film, 4 per bar)
const S = (barNo) => barNo * 4;
for (const cut of [2, 6, 10, 17, 20, 22, 24]) whoosh(S(cut), 0.75, 0.5);
pop(4, 0.4, 520);
shutter(S(2) + 4, 0.6), pop(S(2) + 4.2, 0.3, 780); // photo taken
swipe(S(2) + 8, 3.6, 0.1);
pop(S(2) + 10, 0.35, 700), pop(S(2) + 11, 0.35, 790), pop(S(2) + 12, 0.38, 470), pop(S(2) + 13, 0.5, 330);
typing(S(6) + 1.6, S(6) + 3.6);
pop(S(6) + 5.6, 0.3, 420), swipe(S(6) + 8, 1.3), pop(S(6) + 12, 0.45, 360);
riser(S(11), 4);
impact(S(12));
swipe(S(12) + 1, 0.75, 0.3), click(S(12) + 1, 0.3), click(S(12) + 1.75, 0.3);
whoosh(S(12) + 4.5, 0.5, 0.3), click(S(12) + 6, 0.55), whoosh(S(14) - 0.4, 0.9, 0.5);
typing(S(14) + 0.7, S(14) + 4.4);
whoosh(S(14) + 5.1, 0.4, 0.3), pop(S(14) + 5.5, 0.35, 880), click(S(14) + 7, 0.55), whoosh(S(14) + 8.1, 0.5, 0.3);
// curator (real form): tap the score field, type «2», type the reply, approve = click + ding
click(S(17) + 3, 0.4), pop(S(17) + 4.7, 0.3, 880), click(S(17) + 5.9, 0.4), typing(S(17) + 6.05, S(17) + 6.25), typing(S(17) + 6.6, S(17) + 7.7);
click(S(17) + 8, 0.6), ding(S(17) + 8.12), pop(S(17) + 9, 0.4, 520);
// student notification
notify(S(20) + 2), buzz(S(20) + 2);
whoosh(S(20) + 4.1, 0.4, 0.3), pop(S(20) + 5, 0.45, 620);
swipe(S(22) + 4, 0.9, 0.2);
impact(S(24), 0.35);

const knee = (x) => (Math.abs(x) < 0.7 ? x : Math.sign(x) * (0.7 + 0.28 * Math.tanh((Math.abs(x) - 0.7) / 0.28)));
for (let i = 0; i < total; i++) (L[i] = knee(L[i])), (R[i] = knee(R[i]));
const fade = Math.round(1.3 * SR);
for (let i = 0; i < fade; i++) { const g = i / fade; L[total - 1 - i] *= g; R[total - 1 - i] *= g; }

const raw = Buffer.alloc(total * 8);
for (let i = 0; i < total; i++) { raw.writeFloatLE(L[i], i * 8); raw.writeFloatLE(R[i], i * 8 + 4); }
const tmp = 'public/.mix-ref-raw.f32';
fs.writeFileSync(tmp, raw);
const inp = ['-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', tmp];
const target = 'I=-14:TP=-2:LRA=11';
const pass1 = spawnSync('ffmpeg', ['-hide_banner', ...inp, '-af', `loudnorm=${target}:print_format=json`, '-f', 'null', '-'], {encoding: 'utf8'}).stderr;
const m = JSON.parse(pass1.slice(pass1.lastIndexOf('{'), pass1.lastIndexOf('}') + 1));
execFileSync('ffmpeg', ['-v', 'error', '-y', ...inp, '-af', `loudnorm=${target}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`, '-ar', String(SR), '-c:a', 'pcm_s24le', OUT]);
fs.unlinkSync(tmp);
console.log(`${OUT} ${(total / SR).toFixed(2)} s`);
