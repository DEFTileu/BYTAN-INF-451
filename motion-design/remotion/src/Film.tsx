import React from 'react';
import {AbsoluteFill, Img, Sequence, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import '@fontsource-variable/manrope';
import {Pos, Reveal, at, clamp, ei, eio, eo, mix, p, sp} from './lib';
import {Phone3D} from './Phone3D';
import {drawCurator, drawLock} from './screens';
import {BEAT as b, T} from './timeline.mjs';

const C = {ink: '#111114', gray: '#8A8A93', blue: '#2F7BF6', red: '#FF3B30', green: '#28C251', amber: '#FFD60A'};
const vars = {'--blue': C.blue, '--red': C.red, '--green': C.green} as React.CSSProperties;
const BG = {
  light: 'radial-gradient(110% 95% at 50% 42%,#F7F7F9 0%,#E1E1E6 100%)',
  dark: 'radial-gradient(110% 95% at 50% 42%,#1D1E23 0%,#08080A 100%)',
  navy: 'radial-gradient(110% 95% at 50% 30%,#1A2745 0%,#060B16 100%)',
};
const big: React.CSSProperties = {fontWeight: 800, fontSize: 120, letterSpacing: '-.045em', lineHeight: 1.05};
const kk: React.CSSProperties = {fontWeight: 760, fontSize: 54, letterSpacing: '-.03em'};
const card: React.CSSProperties = {color: C.ink, background: '#F8F8FA', borderRadius: 40, boxShadow: 'inset 0 1px 0 #fff,0 40px 100px rgba(0,0,0,.2),0 10px 24px rgba(0,0,0,.08)'};
const shadow = '0 44px 120px rgba(0,0,0,.3),0 12px 28px rgba(0,0,0,.14)';
const Check: React.FC<{size: number; dash?: number}> = ({size, dash = 0}) => (
  <svg width={size} height={size} viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#fff" strokeWidth={3.1} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={22} strokeDashoffset={dash} /></svg>
);

type Cam = {x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number};
const Scene: React.FC<{bg: string; cam: Cam; blur?: number; opacity?: number; children: React.ReactNode; outside?: React.ReactNode}> = ({bg, cam, blur = 0, opacity = 1, children, outside}) => (
  <AbsoluteFill style={{background: bg, perspective: 1700, overflow: 'hidden', opacity, filter: blur > .2 ? `blur(${blur}px)` : undefined, fontFamily: '"Manrope Variable",sans-serif', color: C.ink, ...vars}}>
    <div style={{position: 'absolute', inset: 0, transformStyle: 'preserve-3d',
      transform: `translate3d(${cam.x ?? 0}px,${cam.y ?? 0}px,${cam.z ?? 0}px) rotateX(${cam.rx ?? 0}deg) rotateY(${cam.ry ?? 0}deg) rotateZ(${cam.rz ?? 0}deg)`}}>
      {children}
    </div>
    {outside}
  </AbsoluteFill>
);
const useT = () => { const f = useCurrentFrame(), {fps} = useVideoConfig(); return {t: f / fps, fps}; };
const flyOut = (t: number, d: number) => ei(p(t, d - .36, .36));
const flyIn = (t: number) => 1 - eo(p(t, 0, .7));
const box = (pos: Pos, style: React.CSSProperties, children?: React.ReactNode) => <div style={{...at(pos), ...style}}>{children}</div>;

// 1 · hook
const S1: React.FC<{d: number}> = ({d}) => {
  const {t} = useT(), f = flyOut(t, d);
  return (
    <Scene bg={BG.light} blur={f * 18} opacity={1 - p(t, d - .12, .12)} cam={{ry: mix(-9, 6, eio(p(t, 0, d))), rx: 3, z: mix(0, 160, p(t, 0, d)) + 1500 * f}}>
      <Reveal text="Балл неге *red:төмен?" t={t} start={.12} ws={[.12, .35, 2 * b]} pos={{y: -10}} style={big} />
    </Scene>
  );
};

// 2 · widget → «Қате» pill, ring fills on four beats
const S2: React.FC<{d: number}> = ({d}) => {
  const {t, fps} = useT(), fi = flyIn(t), f = flyOut(t, d);
  const a = sp(t, .08, fps), m = eio(p(t, 5 * b, .45)), tilt = sp(t, 6 * b, fps, 'bouncy');
  const red = p(t, 5 * b + .25, .3);
  let fill = 0; for (let k = 1; k <= 4; k++) fill += .25 * eio(p(t, k * b - .08, .24));
  const done = t > 4 * b + .1, ao = p(t, 5 * b - .05, .2), bi = eo(p(t, 5 * b + .2, .35));
  return (
    <Scene bg={BG.dark} blur={Math.max(fi * fi, f) * 18} cam={{z: -1100 * fi + 1700 * f, ry: mix(12, -6, eio(p(t, 0, d))), rx: mix(8, 2, p(t, 0, d))}}>
      <div style={{...card, ...at({y: mix(70, -30, a), s: mix(.6, 1, a), o: clamp(a * 2), bl: (1 - clamp(a * 1.4)) * 20, r: -5 * tilt, z: 60 * tilt}),
        overflow: 'hidden', width: mix(600, 340, m), height: mix(220, 116, m), borderRadius: mix(46, 58, m),
        background: m > .5 ? `rgb(255,${Math.round(mix(248, 226, red))},${Math.round(mix(250, 223, red))})` : '#F8F8FA'}}>
        <div style={{position: 'absolute', left: 42, top: '50%', display: 'flex', alignItems: 'center', gap: 36, transform: 'translateY(-50%)', opacity: 1 - ao, filter: ao > 0 ? `blur(${8 * ao}px)` : undefined}}>
          <svg width={140} height={140} viewBox="0 0 132 132">
            <circle cx={66} cy={66} r={54} fill="none" stroke="#E2E2E8" strokeWidth={13} />
            <circle cx={66} cy={66} r={54} fill="none" stroke={done ? C.red : '#3AA0FF'} strokeWidth={13} strokeLinecap="round" transform="rotate(-90 66 66)" strokeDasharray={339.3} strokeDashoffset={339.3 * (1 - fill)} />
            <text x={66} y={78} textAnchor="middle" fontSize={34} fontWeight={800} fill={C.ink} opacity={done ? 1 : .25} fontFamily="Manrope Variable">0/2</text>
          </svg>
          <div><div style={{fontSize: 48, fontWeight: 800, letterSpacing: '-.03em'}}>7-сұрақ</div>
            <div style={{fontSize: 27, fontWeight: 600, color: C.gray, marginTop: 4}}>{done ? 'Тексерілді' : 'ЖИ тексеріп жатыр…'}</div></div>
        </div>
        <div style={{position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 18, opacity: bi, filter: bi < 1 ? `blur(${(1 - bi) * 10}px)` : undefined}}>
          <span style={{width: 28, height: 28, borderRadius: '50%', background: C.red}} />
          <span style={{fontSize: 56, fontWeight: 800, letterSpacing: '-.03em', color: '#C4111B'}}>Қате</span>
        </div>
      </div>
      <Reveal text="ЖИ әр есепті тексереді" t={t} start={.3} out={d - .5} pos={{y: 260, z: -80}} style={{...kk, color: '#fff'}} />
    </Scene>
  );
};

// 3 · the real «ЖИ талдауы» block with parallax depth
const S3: React.FC<{d: number}> = ({d}) => {
  const {t, fps} = useT(), fi = flyIn(t);
  const mv = eio(p(t, 2 * b, .6)), u = sp(t, 2 * b, fps), tl = eio(p(t, 2 * b, 1.1)), ph = sp(t, 3 * b, fps);
  const h = eo(p(t, 5 * b, .4)), tg = sp(t, 6 * b, fps, 'bouncy');
  return (
    <Scene bg={BG.light} blur={fi * fi * 18} cam={{z: -900 * fi, ry: mix(-11, 9, eio(p(t, 0, d))), rx: mix(6, 2, p(t, 0, d))}}>
      <Reveal text="ЖИ не *blue:оқығанын көресің" t={t} start={.05} pos={{y: mix(0, -400, mv), z: mix(0, -120, mv), s: mix(1, .56, mv)}} style={{...big, fontSize: 108}} />
      <div style={at({x: 150, y: mix(520, 30, u), ry: mix(-38, 0, tl), rx: mix(20, 0, tl), o: clamp(u * 3)})}>
        <Img src={staticFile('ui-review-crop.png')} style={{display: 'block', width: 900, borderRadius: 30, boxShadow: shadow}} />
        <div style={{position: 'absolute', left: 20, top: 72, width: 860, height: 136, borderRadius: 22, border: `4px solid ${C.amber}`, boxShadow: '0 0 44px rgba(255,214,10,.6)',
          opacity: h * (.78 + .22 * Math.cos((t - 5 * b) * 2 * Math.PI / b)), transform: `scale(${mix(1.08, 1, h)})`}} />
      </div>
      {box({x: mix(-1150, -560, ph), y: 40, z: 170, r: mix(-16, -6, ph), o: clamp(ph * 3)}, {background: '#fff', padding: 12, borderRadius: 24, boxShadow: shadow},
        <Img src={staticFile('juz40-demo-notebook.png')} style={{display: 'block', width: 270, borderRadius: 14}} />)}
      {box({x: -560, y: -215, z: 260, s: mix(.4, 1, tg), o: clamp(tg * 2), bl: (1 - clamp(tg * 2)) * 12, r: -4}, {background: '#FFE1DE', color: '#C4111B', fontWeight: 800, fontSize: 30, padding: '16px 28px', borderRadius: 999, whiteSpace: 'nowrap', letterSpacing: '-.02em', boxShadow: shadow}, '2-тармақ оқылмады')}
    </Scene>
  );
};

// 4 · wall of real screens, builds into the drop
const WALL = [0, 2, 3, 5, 6, 7, 8, 9];
const S4: React.FC<{d: number}> = ({d}) => {
  const {t} = useT(), acc = ei(p(t, d - b, b)), scroll = t * 120 + acc * 900, dim = eo(p(t, 4 * b - .15, .5));
  return (
    <Scene bg={BG.dark} blur={acc * 10} cam={{z: mix(-200, 250, eio(p(t, 0, d))) + 900 * acc}}
      outside={<>
        <div style={{position: 'absolute', inset: 0, background: 'radial-gradient(60% 60% at 50% 50%,rgba(8,8,10,.82),rgba(8,8,10,.55))', opacity: .15 + .85 * dim}} />
        <Reveal text="Келіспейсің бе?" t={t} start={4 * b} stagger={.03} pos={{y: -10, s: 1 + .05 * p(t, 4 * b, d - 4 * b)}} style={{...big, color: '#fff'}} />
      </>}>
      <div style={{...at({rx: 30, r: -14, y: -80}), width: 2300, height: 1600, filter: acc > .02 ? `brightness(${1 + acc * .6})` : undefined}}>
        {Array.from({length: 7}, (_, c) => (
          <div key={c} style={{position: 'absolute', top: 0, left: c * 360, width: 330, display: 'flex', flexDirection: 'column', gap: 30,
            transform: `translateY(${(c % 2 ? -1 : 1) * scroll - (c % 2 ? 0 : 500)}px)`}}>
            {Array.from({length: 6}, (_, r) => <Img key={r} src={staticFile(`wall/${WALL[(c * 3 + r) % WALL.length]}.jpg`)} style={{width: 330, height: 587, borderRadius: 26, display: 'block', boxShadow: '0 20px 50px rgba(0,0,0,.5)'}} />)}
          </div>
        ))}
      </div>
    </Scene>
  );
};

// 5 · DROP
const S5: React.FC<{d: number}> = ({d}) => {
  const {t, fps} = useT(), hit = sp(t, 0, fps, 'gentle'), w = eo(p(t, 0, .3)), dd = sp(t, .2, fps, 'bouncy');
  const dot = (s: React.CSSProperties) => <i style={{position: 'absolute', width: 20, height: 20, borderRadius: '50%', background: C.amber, border: '3px solid #09090B', transform: `scale(${dd})`, ...s}} />;
  return (
    <Scene bg={BG.dark} cam={{z: mix(260, 0, hit), ry: mix(4, -3, p(t, 0, d)), rx: 2}}>
      <div style={at({y: -20})}>
        <div style={{position: 'absolute', inset: '-16px -34px', background: C.amber, borderRadius: 12, clipPath: `inset(0 ${100 - 100 * w}% 0 0 round 12px)`}} />
        {dot({left: -44, top: -26})}{dot({right: -44, bottom: -26})}
        <div style={{position: 'relative'}}><Reveal text="Апелляция бер." t={t} start={.02} stagger={.012} style={{...big, fontSize: 136, position: 'relative', left: 0, top: 0, transform: 'none', color: C.ink}} /></div>
      </div>
    </Scene>
  );
};

// 6 · appeal form widgets → «Қаралуда»
const TYPED = 'Екінші тармақ дәптердің соңғы жолында жазылған. Фотоны қайта қарап беріңізші.';
const S6: React.FC<{d: number}> = ({d}) => {
  const {t, fps} = useT(), f = flyOut(t, d);
  const col = eio(p(t, 8 * b + .1, .4)), cs = 1 - .8 * col, co = 1 - col, cb = col * 20;
  const a = sp(t, 0, fps), ph = sp(t, b, fps), bt = sp(t, 2 * b, fps), pl = sp(t, 9 * b, fps, 'bouncy'), ok = sp(t, 2 * b, fps, 'bouncy');
  const n = Math.round(TYPED.length * p(t, 1.5 * b, 2.6)); // typewriter = string slicing (remotion text-animations rule)
  const caret = t < 8 * b && Math.floor(t / b * 2) % 2 === 0 ? '|' : '';
  const press = t > 8 * b - .06 ? 1 - .09 * Math.sin(Math.PI * p(t, 8 * b - .06, .2)) : 1, rp = eo(p(t, 8 * b, .7));
  return (
    <Scene bg="#EDEDF0" blur={f * 18} cam={{ry: mix(-13, 9, eio(p(t, 0, d))), rx: mix(10, 4, p(t, 0, d)), z: -200 + 1700 * f}}>
      <div style={{position: 'absolute', left: -1200, top: -900, width: 4320, height: 2880, transform: 'translateZ(-300px)', backgroundColor: '#EDEDF0',
        backgroundImage: 'linear-gradient(#D7D7DD 2px,transparent 2px),linear-gradient(90deg,#D7D7DD 2px,transparent 2px)', backgroundSize: '60px 60px'}} />
      {box({x: mix(-270, 0, col), y: mix(mix(380, -70, a), 0, col), ry: mix(24, 0, a), s: cs, o: clamp(a * 3) * co, bl: cb}, {...card, width: 800, height: 340, padding: '38px 46px'}, <>
        <div style={{fontSize: 22, fontWeight: 600, color: C.gray}}>Түсіндірме *</div>
        <div style={{fontSize: 37, fontWeight: 650, letterSpacing: '-.02em', lineHeight: 1.32, marginTop: 16, height: 150}}>{TYPED.slice(0, n) + caret}</div>
        <div style={{position: 'absolute', right: 42, bottom: 28, fontSize: 20, fontWeight: 600, color: C.gray}}>{n}/1000</div>
      </>)}
      {box({x: mix(mix(1100, 480, ph), 0, col), y: mix(-80, 0, col), z: mix(180, 0, col), r: mix(18, 7, ph), s: cs, o: clamp(ph * 3) * co, bl: cb}, {background: '#fff', padding: 12, borderRadius: 24, boxShadow: shadow}, <>
        <Img src={staticFile('juz40-demo-notebook.png')} style={{display: 'block', width: 260, borderRadius: 14}} />
        <div style={{position: 'absolute', right: -24, top: -24, width: 68, height: 68, borderRadius: '50%', background: C.green, display: 'flex', alignItems: 'center', justifyContent: 'center', transform: `scale(${ok})`, boxShadow: '0 8px 20px rgba(40,194,81,.4)'}}><Check size={36} /></div>
      </>)}
      {box({x: mix(-270, 0, col), y: mix(mix(420, 190, bt), 0, col), z: mix(90, 0, col), s: cs * press, o: clamp(bt * 3) * co, bl: cb}, {width: 330, height: 96, borderRadius: 999, background: C.blue, color: '#fff', fontSize: 38, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', letterSpacing: '-.02em', boxShadow: '0 18px 40px rgba(47,123,246,.4)'}, 'Жіберу')}
      {box({x: -270, y: 190, z: 90, s: 1 + .5 * rp, o: t > 8 * b ? (1 - rp) * .8 : 0}, {width: 330, height: 96, borderRadius: 999, border: `3px solid ${C.blue}`})}
      {box({y: -40, z: 80, s: mix(.3, 1, pl), o: clamp(pl * 2), bl: (1 - clamp(pl * 2)) * 16}, {...card, height: 116, padding: '0 56px', borderRadius: 999, display: 'flex', alignItems: 'center', gap: 22}, <>
        <span style={{width: 26, height: 26, borderRadius: '50%', background: C.blue, transform: `scale(${1 + .3 * Math.max(0, Math.cos((t - 9 * b) * 2 * Math.PI / b))})`}} />
        <span style={{fontSize: 56, fontWeight: 800, letterSpacing: '-.03em', color: C.blue}}>Қаралуда</span>
      </>)}
      <Reveal text="Түсіндірме жаз, фото тірке" t={t} start={.25} out={8 * b - .2} pos={{y: 395, z: 40}} style={kk} />
      <Reveal text="Апелляция кураторға жіберілді" t={t} start={9.5 * b} pos={{y: 120, z: 40}} style={kk} />
    </Scene>
  );
};

// 7 · curator sets the score on a 3D phone
const S7: React.FC<{d: number}> = ({d}) => {
  const {t, fps} = useT(), fi = flyIn(t);
  const a = sp(t, .5 * b, fps, 'gentle'), tl = eio(p(t, .5 * b, 1.7)), ch = sp(t, 8.5 * b, fps, 'bouncy');
  return (
    <Scene bg={BG.navy} blur={fi * fi * 18} cam={{z: -1000 * fi, ry: mix(-7, 6, eio(p(t, 0, d))), rx: mix(6, 2, p(t, 0, d))}}
      outside={<>
        <Phone3D draw={(c) => drawCurator(c, t)} pos={{x: 420, y: mix(1450, 0, a), z: 0, rx: mix(-24, -5, tl), ry: mix(-38, -17, tl) + 12 * p(t, 2, 3.4), rz: mix(-9, 0, tl), s: 1}} />
        <div style={{...card, ...at({x: 140, y: 240, r: -5, s: mix(.4, 1, ch), o: clamp(ch * 3), bl: (1 - clamp(ch * 2)) * 12}), padding: '20px 30px', borderRadius: 30, display: 'flex', alignItems: 'center', gap: 16, whiteSpace: 'nowrap', fontFamily: '"Manrope Variable"'}}>
          <div style={{width: 46, height: 46, borderRadius: '50%', background: C.green, display: 'flex', alignItems: 'center', justifyContent: 'center'}}><Check size={26} /></div>
          <div><div style={{fontSize: 18, fontWeight: 600, color: C.gray}}>Балл</div><div style={{fontSize: 40, fontWeight: 800, letterSpacing: '-.03em', lineHeight: 1}}>2 / 2</div></div>
        </div>
      </>}>
      <Reveal text="Куратор фото мен" t={t} start={.1} pos={{x: -430, y: -70, z: -40}} style={{...big, fontSize: 74, color: '#fff'}} />
      <Reveal text="талдауды қарайды" t={t} start={.4} pos={{x: -430, y: 18, z: -40}} style={{...big, fontSize: 74, color: '#fff'}} />
      <Reveal text="*green:Соңғы сөз — куратордікі" t={t} start={8 * b + .2} pos={{x: -430, y: 130, z: -40}} style={{...kk, fontSize: 46}} />
    </Scene>
  );
};

// 8 · notification lands on the student's phone → «Қабылданды»
const S8: React.FC<{d: number}> = ({d}) => {
  const {t, fps} = useT();
  const a = sp(t, 0, fps, 'gentle'), tl = eio(p(t, 0, 1.5)), n = sp(t, 2 * b, fps, 'snappy'), c = sp(t, 4 * b - .1, fps, 'bouncy');
  const buzz = t > 2 * b && t < 2 * b + .4 ? Math.sin((t - 2 * b) * 95) * 7 * (1 - p(t, 2 * b, .4)) : 0;
  const beat = 1 + .06 * Math.max(0, Math.sin(Math.PI * p((t - 4 * b) % b, 0, .2))) * (t > 5 * b ? 1 : 0), gl = p(t, 4 * b, 1);
  return (
    <Scene bg={BG.light} opacity={1 - p(t, d - .25, .25)} cam={{ry: mix(7, -4, eio(p(t, 0, d))), rx: 3, z: mix(0, 110, p(t, 0, d))}}
      outside={<Phone3D draw={(cx) => drawLock(cx, t, n)} pos={{x: -340 + buzz, y: mix(1450, 20, a), rx: mix(-20, -6, tl), ry: mix(38, 18, tl) - 7 * p(t, 1, d), rz: mix(8, 0, tl)}} />}>
      {box({x: 360, y: -120, z: 40, s: .8 + 1.4 * gl, o: t > 4 * b ? (1 - gl) * .9 : 0}, {width: 200, height: 200, borderRadius: '50%', background: 'rgba(40,194,81,.5)', filter: 'blur(30px)'})}
      {box({x: 360, y: -120, z: 60, s: c * beat, o: clamp(c * 3)}, {width: 180, height: 180, borderRadius: '50%', background: 'radial-gradient(circle at 35% 30%,#62E383,#1FA544)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 28px 64px rgba(31,165,68,.42)'},
        <Check size={100} dash={22 * (1 - eo(p(t, 4 * b + .1, .45)))} />)}
      <Reveal text="Қабылданды" t={t} start={4.6 * b} pos={{x: 360, y: 60, z: 30}} style={{...big, fontSize: 96, color: C.green}} />
    </Scene>
  );
};

// 9 · message → logo
const S9: React.FC<{d: number}> = ({d}) => {
  const {t} = useT(), zt = ei(p(t, 11 * b, b)), L = t - 12 * b, l = eo(p(L, 0, 1.1));
  const cam = L < 0 ? {ry: mix(-6, 4, eio(p(t, 0, 12 * b))), rx: 2, z: mix(0, 140, p(t, 0, 12 * b)) + 1600 * zt} : {ry: mix(3, -2, eio(p(L, 0, d - 12 * b))), z: mix(0, 60, p(L, 0, d - 12 * b))};
  return (
    <Scene bg={BG.light} blur={L < 0 ? zt * 18 : 0} opacity={1 - p(t, d - .5, .5)} cam={cam}>
      {L < 0 ? <>
        <Reveal text="ЖИ тексереді." t={t} start={.05} pos={{y: -80}} style={{...big, color: '#A1A1AA'}} />
        <Reveal text="*blue:Адам шешеді." t={t} start={4 * b} pos={{y: 52}} style={big} />
      </> : <>
        <div style={{...at({y: -50, z: mix(-400, 0, l), s: 1 + .02 * p(L, 1, 4), o: l, bl: (1 - l) * 16}), width: 480, height: 215, background: C.ink,
          WebkitMask: `url(${staticFile('logo-new-black.svg')}) center/contain no-repeat`, mask: `url(${staticFile('logo-new-black.svg')}) center/contain no-repeat`}} />
        <Reveal text="Ашық тексеру. Әділ балл." t={L} start={2 * b} pos={{y: 120}} style={{...kk, fontSize: 42, color: '#55555E'}} />
      </>}
    </Scene>
  );
};

const SCENES = [S1, S2, S3, S4, S5, S6, S7, S8, S9];
export const Film: React.FC = () => {
  const {fps} = useVideoConfig();
  return (
    <AbsoluteFill style={{background: '#000'}}>
      {SCENES.map((S, i) => {
        const from = Math.round(T[i] * fps), to = Math.round(T[i + 1] * fps);
        return <Sequence key={i} from={from} durationInFrames={to - from}><S d={(to - from) / fps} /></Sequence>;
      })}
    </AbsoluteFill>
  );
};
