// Single source of timing for the film and the sound mix (imported by the Remotion bundle and render.mjs).
export const BPM = 130, BAR = 240 / BPM, BEAT = BAR / 4;
// scene starts in bars: drop on bar 8, music outro spliced at bar 20
export const BARS = [0, 2, 4, 6, 8, 9, 12, 15, 17, 23];
export const T = BARS.map((x) => x * BAR);
export const DURATION = T.at(-1);
export const MUSIC = {file: 'ramp-it-up.mp3', firstBeat: 0.232, cutBar: 20, outroBar: 48};

const at = (bar, beats = 0) => bar * BAR + beats * BEAT;
export const CUES = [
  [at(0, .1), 'air'], [at(2) - .3, 'whoosh'],
  ...[1, 2, 3, 4].map((k) => [at(2, k), 'tick']), [at(2, 5), 'swish'], [at(2, 5.3), 'pop'], [at(4) - .35, 'whoosh'],
  [at(4, 2), 'swish'], [at(4, 3), 'swish'], [at(4, 5), 'tick'], [at(4, 6), 'pop'],
  [at(6), 'whoosh'], [at(7), 'riser'], [at(8), 'impact'],
  [at(9), 'pop'], [at(9, 1), 'pop'], [at(9, 2), 'pop'], ...Array.from({length: 30}, (_, i) => [at(9, 1.5) + i * .085, 'type']),
  [at(9, 8), 'click'], [at(9, 8.1), 'whoosh'], [at(9, 9), 'pop'], [at(12) - .35, 'whoosh'],
  [at(12, .5), 'swish'], [at(12, 6), 'tick'], [at(12, 8), 'click'], [at(12, 8.05), 'chime'], [at(12, 8.5), 'pop'],
  [at(15), 'swish'], [at(15, 2), 'buzz'], [at(15, 2), 'ding'], [at(15, 4), 'chime'],
  [at(17), 'air'], [at(17, 4), 'air'], [at(17, 11), 'whoosh'], [at(20), 'shimmer'],
];
