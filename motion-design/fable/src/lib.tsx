import React from 'react';
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import music from './music.json';

// Everything is timed in BEATS of the track, so swapping music.json (bpm) retimes the whole film.
export const BEAT_SEC = 60 / music.bpm;
export const BAR = 4;
export const FILM_BEATS = music.filmBars * BAR;
export const FILM_SEC = FILM_BEATS * BEAT_SEC;

export const useBeat = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  return frame / fps / BEAT_SEC;
};

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, p: number) => a + (b - a) * p;

export const E = {
  lin: (x: number) => x,
  out: (x: number) => 1 - Math.pow(1 - x, 3),
  out5: (x: number) => 1 - Math.pow(1 - x, 5),
  in: (x: number) => x * x * x,
  in5: (x: number) => Math.pow(x, 5),
  io: (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
  expo: (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x)),
};

/** 0→1 progress of t between a and b (beats) */
export const seg = (t: number, a: number, b: number, ease: (x: number) => number = E.lin) =>
  ease(clamp((t - a) / (b - a)));

// Closed-form damped spring: no frame stepping, so it is identical at any fps (sub-frame motion blur).
const SPRINGS = {
  snappy: [24, 0.78],
  gentle: [11, 1],
  bouncy: [17, 0.5],
  heavy: [7.5, 0.85],
} as const;
export const sp = (t: number, at: number, kind: keyof typeof SPRINGS = 'snappy') => {
  const s = (t - at) * BEAT_SEC;
  if (s <= 0) return 0;
  const [w, z] = SPRINGS[kind];
  if (z >= 1) return 1 - Math.exp(-w * s) * (1 + w * s);
  const wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * s) * (Math.cos(wd * s) + ((z * w) / wd) * Math.sin(wd * s));
};

/** decaying shake, for impacts */
export const shake = (t: number, at: number, amp: number) => {
  const s = (t - at) * BEAT_SEC;
  if (s < 0) return [0, 0];
  const d = amp * Math.exp(-s * 9);
  return [Math.sin(s * 71) * d, Math.cos(s * 57) * d];
};

export const FONT = "'Manrope Variable', sans-serif";
export const C = {
  light: '#f2f2f4',
  dark: '#0a0c11',
  navy: '#0d1626',
  ink: '#0e0f12',
  card: '#16243a',
  cardIn: '#0e1a2b',
  line: '#27364d',
  blue: '#2f80ff',
  green: '#22c55e',
  red: '#f04b54',
  amber: '#f5b301',
  yellow: '#ffd60a',
  mute: '#8a94a6',
};

/** Apple-style reveal: letters resolve one by one out of blur. `out` blurs them away again. */
export const Reveal: React.FC<{
  text: string;
  t: number;
  at: number;
  out?: number;
  step?: number;
  dur?: number;
  style?: React.CSSProperties;
}> = ({text, t, at, out, step = 0.07, dur = 0.9, style}) => {
  let i = 0;
  return (
    <div style={{whiteSpace: 'pre-wrap', ...style}}>
      {text.split(/(\s+)/).map((word, w) =>
        /^\s+$/.test(word) ? (
          <span key={w}>{word}</span>
        ) : (
          <span key={w} style={{display: 'inline-block', whiteSpace: 'nowrap'}}>
            {[...word].map((ch, k) => {
              const n = i++;
              const p = seg(t, at + n * step, at + n * step + dur, E.out);
              const q = out === undefined ? 0 : seg(t, out + n * step * 0.4, out + n * step * 0.4 + 0.5, E.in);
              const v = p * (1 - q);
              return (
                <span
                  key={k}
                  style={{
                    display: 'inline-block',
                    opacity: v,
                    filter: v > 0.995 ? undefined : `blur(${(1 - v) * 0.16}em)`,
                    transform: `translateY(${(1 - p) * 0.22 - q * 0.15}em) scale(${lerp(0.92, 1, p)})`,
                  }}
                >
                  {ch}
                </span>
              );
            })}
          </span>
        ),
      )}
    </div>
  );
};

type Trans = 'zoom' | 'cut' | 'left' | 'up';

/**
 * A scene between two bar lines. The cut lands exactly on the bar; the outgoing scene whips
 * out just before it and the incoming one settles just after (camera fly-through).
 */
export const Scene: React.FC<{
  t: number;
  from: number; // bars
  to: number;
  bg: string;
  enter?: Trans;
  exit?: Trans;
  children: (b: number, len: number) => React.ReactNode; // local beats
}> = ({t, from, to, bg, enter = 'zoom', exit = 'zoom', children}) => {
  const a = from * BAR;
  const z = to * BAR;
  if (t < a || t >= z + 0.35) return null;
  const b = t - a;
  const len = z - a;
  const at = (bb: number) => {
    const pin = enter === 'cut' ? 1 : seg(bb, 0, 1.1, E.expo);
    const pout = exit === 'cut' ? 0 : seg(bb, len - 0.9, len + 0.35, E.in);
    const x = (enter === 'left' ? (1 - pin) * 1500 : 0) - (exit === 'left' ? pout * 1900 : 0);
    const y = (enter === 'up' ? (1 - pin) * 900 : 0) - (exit === 'up' ? pout * 1100 : 0);
    const sc = (enter === 'zoom' ? lerp(0.55, 1, pin) : 1) * (exit === 'zoom' ? 1 + pout * pout * 7 : 1);
    const blur = (enter === 'zoom' ? (1 - pin) * 26 : 0) + (exit === 'zoom' ? pout * 34 : 0);
    return {x, y, sc, blur};
  };
  const now = at(b);
  const prev = at(b - 1 / 60 / BEAT_SEC); // one output frame earlier → velocity for directional blur
  const vx = Math.min(140, Math.abs(now.x - prev.x) * 0.45);
  const vy = Math.min(140, Math.abs(now.y - prev.y) * 0.45);
  const id = `mb${from}`;
  const filter = vx + vy > 0.5 ? `url(#${id})` : now.blur > 0.3 ? `blur(${now.blur}px)` : undefined;
  return (
    <AbsoluteFill style={{background: bg, opacity: enter === 'cut' ? 1 : seg(b, 0, 0.16)}}>
      <svg width="0" height="0" style={{position: 'absolute'}}>
        <filter id={id} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation={`${vx} ${vy}`} />
        </filter>
      </svg>
      <AbsoluteFill style={{transform: `translate(${now.x}px,${now.y}px) scale(${now.sc})`, filter}}>
        {children(b, len)}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/** DOM camera: one perspective for the whole stage, children sit at their own depth (translateZ). */
export const Cam: React.FC<{
  rx?: number;
  ry?: number;
  rz?: number;
  x?: number;
  y?: number;
  z?: number;
  children: React.ReactNode;
}> = ({rx = 0, ry = 0, rz = 0, x = 0, y = 0, z = 0, children}) => (
  <AbsoluteFill style={{perspective: 1700}}>
    <AbsoluteFill
      style={{
        transformStyle: 'preserve-3d',
        transform: `translate3d(${x}px,${y}px,${z}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg)`,
      }}
    >
      {children}
    </AbsoluteFill>
  </AbsoluteFill>
);

/** absolutely positioned block centred on (x, y) of the 1920×1080 stage */
export const At: React.FC<{
  x: number;
  y: number;
  z?: number;
  tf?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}> = ({x, y, z = 0, tf = '', style, children}) => (
  <div
    style={{
      position: 'absolute',
      left: x,
      top: y,
      width: 'max-content',
      transform: `translate(-50%,-50%) translateZ(${z}px) ${tf}`,
      transformStyle: 'preserve-3d',
      ...style,
    }}
  >
    {children}
  </div>
);

export const Vignette: React.FC<{dark?: boolean}> = ({dark}) => (
  <AbsoluteFill
    style={{
      background: dark
        ? 'radial-gradient(ellipse at 50% 42%, rgba(70,100,160,.20), rgba(0,0,0,0) 62%)'
        : 'radial-gradient(ellipse at 50% 40%, rgba(255,255,255,.95), rgba(255,255,255,0) 60%), radial-gradient(ellipse at 50% 120%, rgba(0,0,0,.10), rgba(0,0,0,0) 60%)',
    }}
  />
);

/** finger / pointer tap mark. p: 0→1 press progress */
export const Tap: React.FC<{t: number; at: number; x: number; y: number; size?: number; dark?: boolean}> = ({
  t,
  at,
  x,
  y,
  size = 70,
  dark,
}) => {
  const a = seg(t, at - 0.7, at, E.out);
  const r = seg(t, at, at + 0.9, E.out);
  if (t < at - 0.7 || t > at + 1) return null;
  const col = dark ? '20,24,32' : '255,255,255';
  return (
    <>
      <div
        style={{
          position: 'absolute',
          left: x - size / 2,
          top: y - size / 2 + (1 - a) * 60,
          width: size,
          height: size,
          borderRadius: '50%',
          background: `rgba(${col},.42)`,
          border: `2px solid rgba(${col},.7)`,
          opacity: a * (1 - seg(t, at + 0.25, at + 0.6)),
          transform: `scale(${lerp(1.25, 0.82, seg(t, at - 0.2, at, E.out))})`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: x - size / 2,
          top: y - size / 2,
          width: size,
          height: size,
          borderRadius: '50%',
          border: `3px solid rgba(${col},.8)`,
          opacity: t >= at ? 1 - r : 0,
          transform: `scale(${1 + r * 1.6})`,
        }}
      />
    </>
  );
};

export const Check: React.FC<{size: number; p: number; color?: string}> = ({size, p, color = C.green}) => (
  <svg width={size} height={size} viewBox="0 0 48 48" style={{display: 'block'}}>
    <circle cx="24" cy="24" r="22" fill={color} />
    <path
      d="M14 25l7 7 14-15"
      fill="none"
      stroke="#fff"
      strokeWidth="4.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray="34"
      strokeDashoffset={34 * (1 - p)}
    />
  </svg>
);
