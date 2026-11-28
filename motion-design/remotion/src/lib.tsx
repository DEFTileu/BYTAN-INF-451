import React from 'react';
import {Easing, spring} from 'remotion';

export const clamp = (x: number, a = 0, c = 1) => Math.min(c, Math.max(a, x));
export const p = (t: number, a: number, d: number) => clamp((t - a) / d);
export const mix = (a: number, c: number, k: number) => a + (c - a) * k;

// motion-foundations tokens (easing curves) adapted to frame-driven video
const smooth = Easing.bezier(0.22, 1, 0.36, 1);
const inOut = Easing.inOut(Easing.cubic);
export const eo = (x: number) => smooth(clamp(x));
export const eio = (x: number) => inOut(clamp(x));
export const ei = (x: number) => clamp(x) ** 3;

// spring presets in one map (motion-foundations rule: no inline spring configs)
export const SPRINGS = {
  snappy: {damping: 20, stiffness: 200},
  gentle: {damping: 13, stiffness: 105},
  bouncy: {damping: 9, stiffness: 120},
  smooth: {damping: 200},
} as const;
export const sp = (t: number, start: number, fps: number, cfg: keyof typeof SPRINGS = 'gentle') =>
  spring({frame: Math.max(0, (t - start) * fps), fps, config: SPRINGS[cfg]});

export type Pos = {x?: number; y?: number; z?: number; s?: number; r?: number; rx?: number; ry?: number; o?: number; bl?: number};
export const at = ({x = 0, y = 0, z = 0, s = 1, r = 0, rx = 0, ry = 0, o = 1, bl = 0}: Pos): React.CSSProperties => ({
  position: 'absolute', left: '50%', top: '50%',
  transform: `translate(-50%,-50%) translate3d(${x}px,${y}px,${z}px) rotateX(${rx}deg) rotateY(${ry}deg) rotate(${r}deg) scale(${s})`,
  opacity: o, filter: bl > 0.05 ? `blur(${bl}px)` : undefined,
});

// Per-character blur reveal. "*blue:word" colours that word and the ones after it.
export const Reveal: React.FC<{
  text: string; t: number; start: number; out?: number; ws?: number[]; stagger?: number;
  pos?: Pos; style?: React.CSSProperties;
}> = ({text, t, start, out = 99, ws, stagger = 0.022, pos = {}, style}) => {
  let cls = '', i = 0;
  const words = text.trim().split(/\s+/).map((raw) => {
    const m = raw.match(/^\*(\w+):(.*)$/);
    if (m) { cls = m[1]; raw = m[2]; }
    return {w: raw, color: cls ? `var(--${cls})` : undefined};
  });
  return (
    <div style={{...at(pos), whiteSpace: 'nowrap', ...style}}>
      {words.map(({w, color}, wi) => (
        <span key={wi} style={{display: 'inline-block', marginRight: wi < words.length - 1 ? '.22em' : 0, color}}>
          {[...w].map((ch, j) => {
            const begin = ws ? (ws[wi] ?? start) + j * stagger : start + i * stagger;
            const a = eo(p(t, begin, 0.6)), z = eio(p(t, out + i * 0.01, 0.3));
            const blur = (1 - a) * 14 + z * 14;
            i++;
            return (
              <span key={j} style={{
                display: 'inline-block', opacity: a * (1 - z), filter: blur > 0.05 ? `blur(${blur}px)` : undefined,
                transform: `translateY(${(1 - a) * 0.42 - z * 0.2}em) scale(${0.9 + 0.1 * a})`,
              }}>{ch}</span>
            );
          })}
        </span>
      ))}
    </div>
  );
};
