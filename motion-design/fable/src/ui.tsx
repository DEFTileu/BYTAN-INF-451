import React from 'react';
import {Img, staticFile} from 'remotion';
import {C, Check, E, FONT, lerp, seg, sp, Tap} from './lib';
import {SCREEN_H, SCREEN_W} from './Phone';

export const TXT = {
  appeal: 'Екінші тармақ дәптердің соңғы жолында жазылған. Фотоны қайта қарап беріңізші.',
  reply: 'Шешімнің екі тармағы да фотода бар. Балл жаңартылды.',
  read: 'cos(x − y) = 1, cos(x + y) = ½',
};

export const Chip: React.FC<{text: string; color: string; size?: number; solid?: boolean; style?: React.CSSProperties}> = ({
  text,
  color,
  size = 30,
  solid,
  style,
}) => (
  <span
    style={{
      display: 'inline-block',
      font: `700 ${size}px ${FONT}`,
      padding: `${size * 0.28}px ${size * 0.62}px`,
      borderRadius: size,
      color: solid ? '#fff' : color,
      background: solid ? color : `color-mix(in srgb, ${color} 20%, #0b1220)`,
      whiteSpace: 'nowrap',
      ...style,
    }}
  >
    {text}
  </span>
);

// ---------- notebook page (drawn here, handwriting font Caveat) ----------
const Pi = () => (
  <svg viewBox="0 0 20 20" style={{width: '0.5em', height: '0.5em', margin: '0 0.03em', overflow: 'visible'}}>
    <path
      d="M1.5 7.5C5 3.5 14 5.5 18.5 4M7 5.5C7 10 6 14 4 16.5M13 5.5c-.6 4.5-.2 10 3.8 10.3"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);
const hw = (s: string) => s.split('π').flatMap((part, i) => (i ? [<Pi key={i} />, part] : [part]));
const ROWS = [
  '№7   Теңдеулер жүйесі',
  '{  cos x · cos y = 3/4',
  '{  sin x · sin y = 1/4',
  '1)  cos(x – y) = 1,   x – y = 2πn',
  '     cos(x + y) = 1/2,   x + y = ±π/3 + 2πk',
  '2)  x + y = π/3 + 2πk:',
  '     x = π/6 + πk + πn,   y = π/6 + πk – πn',
  '3)  x + y = –π/3 + 2πk:',
  '     x = –π/6 + πk + πn,   y = –π/6 + πk – πn',
];
const rowY = (i: number) => 56 + i * 80;
export const PAPER = {w: 600, h: 800};
export type Mark = {rows: [number, number]; color: string; p: number; label?: string; lp?: number};

export const Paper: React.FC<{marks?: Mark[]; style?: React.CSSProperties}> = ({marks = [], style}) => (
  <div
    style={{
      position: 'relative',
      width: PAPER.w,
      height: PAPER.h,
      borderRadius: 14,
      overflow: 'hidden',
      background:
        'linear-gradient(#c9d6ee 1.5px, transparent 1.5px) 0 16px/40px 40px, linear-gradient(90deg, #c9d6ee 1.5px, transparent 1.5px) 20px 0/40px 40px, linear-gradient(135deg,#fdfcf7,#f1efe6)',
      font: `400 34px 'Caveat', cursive`,
      color: '#1d2a6b',
      ...style,
    }}
  >
    {ROWS.map((r, i) => (
      <div
        key={i}
        style={{
          position: 'absolute',
          left: 34,
          top: rowY(i),
          whiteSpace: 'pre',
          fontWeight: i === 0 ? 700 : 400,
          fontSize: i === 0 ? 40 : 34,
          transform: `rotate(${((i * 37) % 5) * 0.25 - 0.6}deg)`,
          transformOrigin: '0 50%',
        }}
      >
        {hw(r)}
      </div>
    ))}
    {marks.map((m, i) => {
      const top = rowY(m.rows[0]) - 8;
      const h = rowY(m.rows[1]) - rowY(m.rows[0]) + 64;
      return (
        <React.Fragment key={i}>
          <div
            style={{
              position: 'absolute',
              left: 16,
              top,
              width: 568,
              height: h,
              borderRadius: 16,
              border: `4px solid ${m.color}`,
              background: `color-mix(in srgb, ${m.color} 12%, transparent)`,
              clipPath: `inset(0 ${(1 - m.p) * 100}% 0 0 round 16px)`,
            }}
          />
          {m.label && (
            <Chip
              text={m.label}
              color={m.color}
              solid
              size={30}
              style={{
                position: 'absolute',
                right: 8,
                top: top - 24,
                transform: `scale(${m.lp ?? 0})`,
                transformOrigin: '100% 50%',
                boxShadow: '0 6px 16px rgba(0,0,0,.25)',
              }}
            />
          )}
        </React.Fragment>
      );
    })}
  </div>
);

// ---------- «ЖИ талдауы» card, rebuilt from the real JUZ40 dark UI ----------
export const AnalysisCard: React.FC<{t: number; hi: number}> = ({t, hi}) => {
  const typed = TXT.read.slice(0, Math.round(seg(t, 1.6, 3.6) * TXT.read.length));
  const words = ['ЖИ', 'бірінші', 'тармақты', 'оқыды.', 'Теріс', 'таңбаға', 'сәйкес'];
  const tail = 'екінші шешім жолы фотодан танылмады.';
  const w = (i: number) => seg(t, 4.2 + i * 0.16, 4.7 + i * 0.16, E.out);
  return (
    <div
      style={{
        width: 1120,
        padding: 44,
        borderRadius: 44,
        background: C.card,
        boxShadow: '0 60px 120px -30px rgba(10,20,40,.55), 0 12px 30px rgba(10,20,40,.25)',
        font: `500 40px ${FONT}`,
        color: '#fff',
      }}
    >
      <div style={{display: 'flex', alignItems: 'center', gap: 22, marginBottom: 30}}>
        <span style={{font: `800 46px ${FONT}`, color: C.blue}}>ЖИ талдауы</span>
        <Chip text="Қате" color="#ff7b82" size={30} style={{transform: `scale(${sp(t, 5.6, 'bouncy')})`}} />
      </div>
      <div style={{background: C.cardIn, borderRadius: 30, padding: '34px 38px'}}>
        <div style={{color: C.mute, fontSize: 30, marginBottom: 10}}>ЖИ фотодан оқығаны</div>
        <div style={{fontSize: 50, fontWeight: 600, height: 66, whiteSpace: 'nowrap'}}>
          {typed}
          <span style={{opacity: t > 1.4 && t < 4 ? 1 : 0, color: C.blue}}>|</span>
        </div>
        <div style={{height: 2, background: C.line, margin: '28px 0'}} />
        <div style={{color: C.mute, fontSize: 30, marginBottom: 10, opacity: seg(t, 3.8, 4.2)}}>ЖИ түсіндірмесі</div>
        <div style={{lineHeight: 1.38}}>
          {words.map((x, i) => (
            <span key={i} style={{opacity: w(i)}}>
              {x}{' '}
            </span>
          ))}
          <span
            style={{
              opacity: w(7),
              color: hi > 0.5 ? '#111' : '#fff',
              fontWeight: 700,
              backgroundImage: `linear-gradient(${C.yellow},${C.yellow})`,
              backgroundRepeat: 'no-repeat',
              backgroundSize: `${hi * 100}% 100%`,
              boxDecorationBreak: 'clone',
              WebkitBoxDecorationBreak: 'clone',
              padding: '2px 10px',
              margin: '0 -10px',
              borderRadius: 10,
            }}
          >
            {tail}
          </span>
        </div>
      </div>
    </div>
  );
};

// ---------- phone screens (laid out in the SCREEN_W × SCREEN_H box) ----------
const StatusBar: React.FC<{color?: string}> = ({color = '#fff'}) => (
  <>
    <div style={{position: 'absolute', left: 56, top: 26, font: `700 30px ${FONT}`, color}}>18:30</div>
    <div style={{position: 'absolute', left: SCREEN_W / 2 - 88, top: 20, width: 176, height: 50, borderRadius: 25, background: '#000'}} />
    <div style={{position: 'absolute', right: 52, top: 30, width: 50, height: 24, borderRadius: 8, border: `2.5px solid ${color}`, opacity: 0.9}}>
      <div style={{position: 'absolute', inset: 3, right: 12, borderRadius: 3, background: color}} />
    </div>
    <div style={{position: 'absolute', left: SCREEN_W / 2 - 100, bottom: 14, width: 200, height: 8, borderRadius: 4, background: color, opacity: 0.85}} />
  </>
);

/** Curator reviews the appeal. b = local beats of the scene. Cues: photo 3, types score 6, types reply 6.6–7.7, approve 8. */
export const CuratorScreen: React.FC<{b: number}> = ({b}) => {
  const scroll = seg(b, 2.6, 4.2, E.io);
  const done = sp(b, 8.15, 'snappy');
  const press = seg(b, 7.85, 8, E.out) - seg(b, 8, 8.3, E.out);
  const ps = 520 / 600;
  return (
    <div style={{position: 'absolute', inset: 0, background: 'linear-gradient(#0f1b2e,#0b1422)', font: `500 30px ${FONT}`, color: '#fff'}}>
      <StatusBar />
      <div style={{position: 'absolute', left: 40, top: 100, right: 40}}>
        <div style={{color: C.blue, fontSize: 28, fontWeight: 600}}>‹ Апелляциялар</div>
        <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 12}}>
          <div style={{font: `800 46px ${FONT}`}}>7-сұрақ</div>
          <div style={{position: 'relative'}}>
            <Chip text="Қаралуда" color="#6fa8ff" size={26} style={{opacity: 1 - done}} />
            <Chip text="Қабылданды" color={C.green} size={26} solid style={{position: 'absolute', right: 0, top: 0, opacity: done, transform: `scale(${lerp(0.7, 1, done)})`, transformOrigin: '100% 50%'}} />
          </div>
        </div>
        <div style={{display: 'flex', alignItems: 'center', gap: 16, marginTop: 26}}>
          <div style={{width: 60, height: 60, borderRadius: 30, background: '#22406e', display: 'grid', placeItems: 'center', font: `700 24px ${FONT}`}}>АД</div>
          <div>
            <div style={{fontWeight: 700, fontSize: 30}}>Айбар Демо</div>
            <div style={{color: C.mute, fontSize: 22}}>27.11.2026 · 17:05</div>
          </div>
        </div>
        <div style={{marginTop: 20, background: C.card, borderRadius: 26, padding: '22px 26px', fontSize: 29, lineHeight: 1.34}}>{TXT.appeal}</div>
      </div>
      <div style={{position: 'absolute', left: 40, top: 566, width: 520, height: 300, borderRadius: 26, overflow: 'hidden', boxShadow: '0 0 0 3px rgba(255,255,255,.08)'}}>
        <div style={{transform: `translateY(${-scroll * (800 * ps - 300)}px) scale(${ps})`, transformOrigin: '0 0'}}>
          <Paper marks={[{rows: [7, 8], color: C.green, p: seg(b, 4.1, 5, E.out), label: '2-тармақ', lp: sp(b, 4.7, 'bouncy')}]} />
        </div>
      </div>
      {/* same fields as the real curator form (homework-ai-review): score input «[ ] / 2», reply textarea, Қабылдамау / Қабылдау */}
      <div style={{position: 'absolute', left: 40, right: 40, top: 884}}>
        <div style={{fontSize: 26, fontWeight: 600, color: C.mute}}>Есеп үшін балл <span style={{color: C.red}}>*</span></div>
        <div style={{display: 'flex', alignItems: 'center', gap: 16, marginTop: 10, font: `700 40px ${FONT}`}}>
          <div style={{width: 120, height: 70, borderRadius: 18, border: `3px solid ${b >= 5.9 && b < 6.6 ? C.blue : '#2b3a55'}`, background: C.card, display: 'flex', alignItems: 'center', padding: '0 22px'}}>
            <span style={{display: 'inline-block', transform: `scale(${b >= 6.1 ? lerp(1.4, 1, sp(b, 6.1, 'bouncy')) : 1})`, color: b >= 6.1 ? C.green : undefined}}>{b >= 6.1 ? '2' : ''}</span>
            {b >= 5.9 && b < 6.6 && Math.floor(b * 4) % 2 === 0 && <span style={{width: 3, height: 40, background: '#fff', marginLeft: 3}} />}
          </div>
          <span style={{color: C.mute}}>/ 2</span>
        </div>
        <div style={{fontSize: 26, fontWeight: 600, color: C.mute, marginTop: 18}}>Оқушыға жауап <span style={{color: C.red}}>*</span></div>
        <div style={{marginTop: 10, height: 92, borderRadius: 18, border: `3px solid ${b >= 6.6 && b < 7.85 ? C.blue : '#2b3a55'}`, background: C.card, padding: '12px 18px', fontSize: 22, lineHeight: 1.3}}>
          {b < 6.6 ? <span style={{color: '#5d6b86'}}>Неге қабылдайтыныңызды не қабылдамайтыныңызды жазыңыз</span> : TXT.reply.slice(0, Math.round(TXT.reply.length * seg(b, 6.6, 7.7)))}
        </div>
      </div>
      <div style={{position: 'absolute', left: 40, right: 40, top: 1160, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18}}>
        <div style={{height: 84, borderRadius: 24, border: '3px solid #5a2a31', color: '#ff8a8f', display: 'grid', placeItems: 'center', font: `700 30px ${FONT}`}}>Қабылдамау</div>
        <div style={{height: 84, borderRadius: 24, background: C.blue, display: 'grid', placeItems: 'center', font: `800 32px ${FONT}`, transform: `scale(${1 - press * 0.08})`, boxShadow: `0 0 ${done * (1 - seg(b, 8.2, 9.5)) * 90}px ${C.blue}`}}>Қабылдау</div>
      </div>
      {/* curator's reply slides up after approval */}
      <div style={{position: 'absolute', left: 24, right: 24, bottom: 24, transform: `translateY(${(1 - sp(b, 8.6, 'gentle')) * 420}px)`, background: '#12301f', border: `3px solid ${C.green}`, borderRadius: 34, padding: '26px 28px', display: 'flex', gap: 20, alignItems: 'center'}}>
        <Check size={72} p={seg(b, 8.9, 9.5, E.out)} />
        <div style={{fontSize: 29, lineHeight: 1.3, fontWeight: 600, flex: 1}}>{TXT.reply}</div>
      </div>
      <Tap t={b} at={3} x={300} y={760} />
      <Tap t={b} at={5.9} x={100} y={965} />
      <Tap t={b} at={8} x={450} y={1202} />
    </div>
  );
};

export const AppIcon: React.FC<{size: number}> = ({size}) => (
  <div style={{width: size, height: size, borderRadius: size * 0.24, background: `linear-gradient(145deg,#3d8bff,#1557d6)`, display: 'grid', placeItems: 'center', flex: 'none'}}>
    <Img src={staticFile('logo-white.svg')} style={{width: size * 0.74}} />
  </div>
);

export const Notification: React.FC<{scale?: number; glass?: string; ink?: string; sub?: string}> = ({scale = 1, glass = 'rgba(255,255,255,.22)', ink = '#fff', sub}) => (
  <div style={{width: 552 * scale, borderRadius: 40 * scale, padding: 24 * scale, background: glass, backdropFilter: 'blur(30px) saturate(1.6)', boxShadow: `inset 0 0 0 ${1.5 * scale}px rgba(255,255,255,.28), 0 ${20 * scale}px ${50 * scale}px rgba(0,0,0,.22)`, display: 'flex', gap: 20 * scale, alignItems: 'center', color: ink, font: `500 ${27 * scale}px ${FONT}`}}>
    <AppIcon size={88 * scale} />
    <div style={{flex: 1, minWidth: 0}}>
      <div style={{display: 'flex', justifyContent: 'space-between', opacity: 0.75, fontSize: 24 * scale, fontWeight: 600}}>
        <span>JUZ40</span>
        <span>қазір</span>
      </div>
      <div style={{font: `800 ${33 * scale}px ${FONT}`, margin: `${2 * scale}px 0`, whiteSpace: 'nowrap'}}>Апелляция қабылданды</div>
      <div style={{opacity: 0.85}}>{sub ?? '7-сұрақ · Балл 2/2'}</div>
    </div>
  </div>
);

/** Student lock screen. The notification lands at beat `at`. */
export const LockScreen: React.FC<{b: number; at: number}> = ({b, at}) => {
  const n = sp(b, at, 'bouncy');
  return (
    <div style={{position: 'absolute', inset: 0, background: 'radial-gradient(120% 70% at 20% 100%, #58a0ff 0%, rgba(47,128,255,0) 60%), radial-gradient(110% 60% at 100% 0%, #7b5cff 0%, rgba(123,92,255,0) 55%), linear-gradient(#0c2a66,#071433)', color: '#fff', font: `600 34px ${FONT}`}}>
      <StatusBar />
      <div style={{position: 'absolute', left: 0, right: 0, top: 130, textAlign: 'center', opacity: 0.85}}>жұма, 27 қараша</div>
      <div style={{position: 'absolute', left: 0, right: 0, top: 160, textAlign: 'center', font: `700 200px ${FONT}`, letterSpacing: -6}}>18:30</div>
      <div style={{position: 'absolute', left: 24, top: 470, opacity: Math.min(1, n * 3), transform: `translateY(${(1 - n) * -160}px) scale(${lerp(0.8, 1, n)})`}}>
        <Notification />
      </div>
    </div>
  );
};

export {SCREEN_H, SCREEN_W};
