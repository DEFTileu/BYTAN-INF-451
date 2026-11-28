// Builds public/mix.wav: the music edit on the bar grid of src/music.json + sound effects
// synthesised here (no third-party samples), normalised to -14 LUFS / -1.5 dBTP.
import {execFileSync, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import music from '../src/music.json' with {type: 'json'};

const SR = 48000;
const beat = (60 / music.bpm) * SR;
const bar = beat * 4;
const total = Math.ceil(music.filmBars * bar + 0.25 * SR);
const L = new Float32Array(total);
const R = new Float32Array(total);

// ---- music: bars of the track laid end to end, 12 ms crossfade at each splice ----
const pcm = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(music.firstBeatSec), '-i', music.file, '-ac', '2', '-ar', String(SR), '-f', 'f32le', '-'], {maxBuffer: 1 << 30});
const src = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4);
const XF = Math.round(0.012 * SR);
let pos = 0;
for (const [a, b] of music.segments) {
  const from = Math.round(a * bar);
  const len = Math.round((b - a) * bar);
  for (let i = -XF; i < len + XF; i++) {
    const o = Math.round(pos) + i;
    const s = from + i;
    if (o < 0 || o >= total || s < 0 || s * 2 + 1 >= src.length) continue;
    const g = i < 0 ? (i + XF) / XF / 2 : i < XF ? 0.5 + i / XF / 2 : i >= len ? (len + XF - i) / XF / 2 : i >= len - XF ? 0.5 + (len - i) / XF / 2 : 1;
    L[o] += src[s * 2] * g * 0.8;
    R[o] += src[s * 2 + 1] * g * 0.8;
  }
  pos += len;
}

// ---- synthesised effects ----
let seed = 7;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32) * 2 - 1;
const put = (atBeat, dur, fn, pan = 0) => {
  const o = Math.round(atBeat * beat);
  const n = Math.round(dur * SR);
  for (let i = 0; i < n; i++) {
    if (o + i < 0 || o + i >= total) continue;
    const v = fn(i / SR, i / n);
    const p = typeof pan === 'function' ? pan(i / n) : pan;
    L[o + i] += v * Math.min(1, 1 - p);
    R[o + i] += v * Math.min(1, 1 + p);
  }
};
// state-variable band-pass over white noise
const noiseBand = (freq, q = 1.2) => {
  let lo = 0;
  let bd = 0;
  return (x) => {
    const f = 2 * Math.sin((Math.PI * Math.min(freq(x), 9000)) / SR);
    const hi = rnd() - lo - bd / q;
    bd += f * hi;
    lo += f * bd;
    return bd;
  };
};
const hann = (x) => Math.sin(Math.PI * x) ** 2;
const whoosh = (at, dur = 0.7, gain = 0.5, f0 = 300, f1 = 3200) => {
  const nb = noiseBand((x) => f0 + (f1 - f0) * Math.sin(Math.PI * x) ** 1.5);
  put(at - (dur * 0.5 * SR) / beat, dur, (_, x) => nb(x) * hann(x) * gain, (x) => x * 1.2 - 0.6);
};
const click = (at, gain = 0.35, f = 1900) => put(at, 0.06, (t) => (Math.sin(2 * Math.PI * f * t) + rnd() * 0.3) * Math.exp(-t * 110) * gain);
const pop = (at, gain = 0.4, f = 660) => put(at, 0.16, (t) => Math.sin(2 * Math.PI * (f * (1 + 0.7 * Math.exp(-t * 40))) * t) * Math.exp(-t * 26) * gain);
const bell = (at, f, gain = 0.3, dur = 1.1) =>
  put(at, dur, (t) => (Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(2 * Math.PI * f * 2.01 * t) + 0.2 * Math.sin(2 * Math.PI * f * 3.02 * t)) * Math.exp(-t * 5.5) * Math.min(1, t * 400) * gain);
const typing = (from, to) => {
  for (let b = from; b < to; b += 0.14 + Math.abs(rnd()) * 0.07) click(b, 0.11 + Math.abs(rnd()) * 0.06, 2300 + rnd() * 500);
};
const swipe = (at, durBeats, gain = 0.22) => {
  const nb = noiseBand((x) => 1500 + 3500 * x, 2);
  put(at, (durBeats * beat) / SR, (_, x) => nb(x) * hann(x) * gain, (x) => x - 0.5);
};
const impact = (at, gain = 0.6) => {
  put(at, 1.6, (t) => Math.sin(2 * Math.PI * (38 * t + (70 / 14) * (1 - Math.exp(-t * 14)))) * Math.exp(-t * 3.2) * gain);
  const nb = noiseBand(() => 900, 0.7);
  put(at, 0.5, (t, x) => nb(x) * Math.exp(-t * 14) * gain * 0.6);
};
const riser = (at, beats, gain = 0.42) => {
  const nb = noiseBand((x) => 400 + 6500 * x * x, 1.6);
  put(at, (beats * beat) / SR, (t, x) => (nb(x) * 0.8 + Math.sin(2 * Math.PI * (220 * t + 330 * t * x)) * 0.25) * x * x * gain, (x) => Math.sin(x * 20) * 0.3);
};
const buzz = (at) => put(at, 0.42, (t, x) => Math.sign(Math.sin(2 * Math.PI * 155 * t)) * 0.09 * hann(Math.min(1, x * 1.2)) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 22 * t)));

// cue sheet, in beats of the film (4 per bar) — mirrors src/scenes.tsx
const S = (barNo) => barNo * 4;
for (const cut of [2, 6, 10, 17, 20, 22, 24]) whoosh(S(cut), 0.75, 0.5);
pop(4, 0.4, 520);
// S2 photo + AI check
click(S(2) + 4, 0.5, 900), click(S(2) + 4.12, 0.4, 700), pop(S(2) + 4.2, 0.3, 780);
swipe(S(2) + 8, 3.6, 0.1);
pop(S(2) + 10, 0.35, 700), pop(S(2) + 11, 0.35, 790), pop(S(2) + 12, 0.38, 470), pop(S(2) + 13, 0.5, 330);
// S4 analysis
typing(S(6) + 1.6, S(6) + 3.6);
pop(S(6) + 5.6, 0.3, 420), swipe(S(6) + 8, 1.3), pop(S(6) + 12, 0.45, 360);
// S5 → drop
riser(S(11), 4);
impact(S(12));
swipe(S(12) + 1, 0.75, 0.3), click(S(12) + 1, 0.3), click(S(12) + 1.75, 0.3);
whoosh(S(12) + 4.5, 0.5, 0.3, 500, 2000), click(S(12) + 6, 0.55, 1500), whoosh(S(14) - 0.4, 0.9, 0.5, 200, 2600);
// S7 form
typing(S(14) + 0.7, S(14) + 4.4);
whoosh(S(14) + 5.1, 0.4, 0.3, 800, 3000), pop(S(14) + 5.5, 0.35, 880), click(S(14) + 7, 0.55, 1500), whoosh(S(14) + 8.1, 0.5, 0.3, 400, 1800);
// S8 curator
click(S(17) + 3, 0.4), pop(S(17) + 4.7, 0.3, 880), click(S(17) + 6, 0.45, 1300), click(S(17) + 7, 0.45, 1640);
click(S(17) + 8, 0.6, 1500), bell(S(17) + 8.12, 1046.5, 0.22), bell(S(17) + 8.45, 1568, 0.22), pop(S(17) + 9, 0.4, 520);
// S9 notification
bell(S(20) + 2, 1318.5, 0.3, 0.9), bell(S(20) + 2.28, 1760, 0.3, 1.2), buzz(S(20) + 2);
whoosh(S(20) + 4.1, 0.4, 0.3, 700, 2600), pop(S(20) + 5, 0.45, 620);
// S10, S11
swipe(S(22) + 4, 0.9, 0.2);
put(S(24), 2.4, (t) => Math.sin(2 * Math.PI * 55 * t) * Math.exp(-t * 2.4) * 0.5);

// soft-knee limiter so the drop's impact cannot clip the bus
const knee = (x) => (Math.abs(x) < 0.7 ? x : Math.sign(x) * (0.7 + 0.28 * Math.tanh((Math.abs(x) - 0.7) / 0.28)));
for (let i = 0; i < total; i++) (L[i] = knee(L[i])), (R[i] = knee(R[i]));

// tail fade
const fade = Math.round(1.3 * SR);
for (let i = 0; i < fade; i++) {
  const g = i / fade;
  L[total - 1 - i] *= g;
  R[total - 1 - i] *= g;
}

// ---- write + loudness-normalise (two-pass, linear) ----
fs.mkdirSync('public', {recursive: true});
const raw = Buffer.alloc(total * 8);
for (let i = 0; i < total; i++) {
  raw.writeFloatLE(L[i], i * 8);
  raw.writeFloatLE(R[i], i * 8 + 4);
}
const tmp = 'public/.mix-raw.f32';
fs.writeFileSync(tmp, raw);
const inp = ['-f', 'f32le', '-ar', String(SR), '-ac', '2', '-i', tmp];
const target = 'I=-14:TP=-2:LRA=11';
const pass1 = spawnSync('ffmpeg', ['-hide_banner', ...inp, '-af', `loudnorm=${target}:print_format=json`, '-f', 'null', '-'], {encoding: 'utf8'}).stderr;
const m = JSON.parse(pass1.slice(pass1.lastIndexOf('{'), pass1.lastIndexOf('}') + 1));
execFileSync('ffmpeg', ['-v', 'error', '-y', ...inp, '-af', `loudnorm=${target}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`, '-ar', String(SR), '-c:a', 'pcm_s24le', 'public/mix.wav']);
fs.unlinkSync(tmp);
console.log(`mix.wav ${(total / SR).toFixed(2)} s · measured ${m.input_i} LUFS / ${m.input_tp} dBTP before normalisation`);
