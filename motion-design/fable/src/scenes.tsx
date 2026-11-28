import React from 'react';
import {AbsoluteFill, Img, staticFile} from 'remotion';
import {At, C, Cam, Check, E, FONT, lerp, Reveal, Scene, seg, shake, sp, Tap, Vignette} from './lib';
import {Phone, Pose} from './Phone';
import {AnalysisCard, Chip, CuratorScreen, LockScreen, Notification, Paper, TXT} from './ui';

const H = (size: number, color: string, extra?: React.CSSProperties): React.CSSProperties => ({
  font: `800 ${size}px ${FONT}`,
  letterSpacing: `${-size * 0.035}px`,
  lineHeight: 1.08,
  color,
  textAlign: 'center',
  ...extra,
});

type S = {t: number};

// 0–2 · the hook
export const S1: React.FC<S> = ({t}) => (
  <Scene t={t} from={0} to={2} bg={C.light} enter="cut">
    {(b) => (
      <>
        <Vignette />
        <Cam z={lerp(-140, 90, b / 8)} ry={lerp(-5, 4, b / 8)} rx={2}>
          <At x={960} y={400}>
            <Reveal text="Балл неге" t={b} at={0.3} style={H(210, C.ink)} />
          </At>
          <At x={960} y={640}>
            <Reveal text="төмен?" t={b} at={1.1} style={H(210, C.red)} />
          </At>
          <At x={1440} y={860} z={160} tf={`rotate(${lerp(-14, -6, sp(b, 4, 'bouncy'))}deg) scale(${sp(b, 4, 'bouncy') * 1.3})`}>
            <div style={{display: 'flex', alignItems: 'center', gap: 28, padding: '26px 44px 26px 30px', borderRadius: 60, background: '#fff', boxShadow: '0 40px 80px -20px rgba(0,0,0,.28), 0 6px 16px rgba(0,0,0,.08)'}}>
              <svg width="120" height="120" viewBox="0 0 120 120">
                <circle cx="60" cy="60" r="48" fill="none" stroke="#eceef2" strokeWidth="13" />
                <circle cx="60" cy="60" r="48" fill="none" stroke={C.red} strokeWidth="13" strokeLinecap="round" strokeDasharray="302" strokeDashoffset={302 * (1 - 0.06 * seg(b, 4.2, 5.2, E.out))} transform="rotate(-90 60 60)" />
              </svg>
              <div>
                <div style={{font: `600 38px ${FONT}`, color: C.mute}}>7-сұрақ</div>
                <div style={{font: `800 84px ${FONT}`, color: C.ink, lineHeight: 1}}>
                  0<span style={{color: C.mute}}>/2</span>
                </div>
              </div>
            </div>
          </At>
        </Cam>
      </>
    )}
  </Scene>
);

// 2–6 · photo of the notebook → AI checks every step
export const S2: React.FC<S> = ({t}) => (
  <Scene t={t} from={2} to={6} bg={C.dark}>
    {(b) => {
      const land = sp(b, 0.2, 'heavy');
      const ph2 = seg(b, 7.4, 9, E.io);
      const scanY = seg(b, 8, 11.8, E.io);
      const bracket = seg(b, 2.4, 3.2, E.out) * (1 - seg(b, 4.5, 5));
      return (
        <>
          <Vignette dark />
          <Cam z={lerp(-160, 80, b / 16)} ry={lerp(7, -5, b / 16)}>
            <At
              x={lerp(520, 500, ph2)}
              y={540 + (1 - land) * 1100}
              tf={`rotateX(${lerp(58, 8, land)}deg) rotateY(${lerp(4, 10, ph2)}deg) rotateZ(${lerp(-16, -5, land) + ph2 * 3}deg) scale(${lerp(1.02, 1.1, ph2)})`}
            >
              <div style={{position: 'relative', boxShadow: '0 60px 120px rgba(0,0,0,.6)'}}>
                <Paper
                  marks={[
                    {rows: [3, 4], color: C.green, p: seg(b, 9.4, 10, E.out), label: 'дұрыс', lp: sp(b, 10, 'bouncy')},
                    {rows: [5, 6], color: C.green, p: seg(b, 10.4, 11, E.out), label: 'дұрыс', lp: sp(b, 11, 'bouncy')},
                    {rows: [7, 8], color: C.amber, p: seg(b, 11.4, 12, E.out), label: 'табылмады', lp: sp(b, 12, 'bouncy')},
                  ]}
                />
                {/* viewfinder brackets + shutter */}
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    style={{
                      position: 'absolute',
                      [i % 2 ? 'right' : 'left']: -26 - (1 - bracket) * 50,
                      [i < 2 ? 'top' : 'bottom']: -26 - (1 - bracket) * 50,
                      width: 70,
                      height: 70,
                      opacity: bracket,
                      [i < 2 ? 'borderTop' : 'borderBottom']: `7px solid ${C.yellow}`,
                      [i % 2 ? 'borderRight' : 'borderLeft']: `7px solid ${C.yellow}`,
                      borderRadius: 10,
                    }}
                  />
                ))}
                {/* AI scan beam */}
                <div
                  style={{
                    position: 'absolute',
                    left: -30,
                    right: -30,
                    top: scanY * 800 - 60,
                    height: 120,
                    opacity: seg(b, 7.9, 8.3) * (1 - seg(b, 11.5, 12)),
                    background: `linear-gradient(rgba(47,128,255,0), rgba(47,128,255,.35) 80%, #8fc0ff 96%, rgba(47,128,255,0))`,
                    mixBlendMode: 'screen',
                  }}
                />
              </div>
            </At>
            <At x={1340} y={430} z={60}>
              <Reveal text={'Шешіміңнің\nфотосын жүкте.'} t={b} at={0.7} out={6.6} style={H(118, '#fff')} />
            </At>
            <At x={1340} y={760} z={140} tf={`scale(${sp(b, 4.15, 'bouncy') * (1 - seg(b, 6.8, 7.3, E.in))})`}>
              <div style={{display: 'flex', alignItems: 'center', gap: 22, padding: '20px 42px 20px 22px', borderRadius: 70, background: '#fff', font: `800 54px ${FONT}`, color: C.ink}}>
                <Check size={84} p={seg(b, 4.3, 4.9, E.out)} />
                Фото жүктелді
              </div>
            </At>
            <At x={1340} y={430} z={60}>
              <Reveal text={'ЖИ әр есепті\nтексереді.'} t={b} at={8} style={H(128, '#fff')} />
            </At>
            <At x={1340} y={770} z={140} tf={`rotate(-4deg) scale(${sp(b, 13, 'bouncy')})`}>
              <div style={{display: 'flex', alignItems: 'center', gap: 26, padding: '22px 30px 22px 44px', borderRadius: 70, background: '#1a1113', boxShadow: `inset 0 0 0 3px ${C.red}`, font: `800 62px ${FONT}`, color: '#fff'}}>
                7-сұрақ
                <Chip text="қате · 0/2" color={C.red} solid size={50} />
              </div>
            </At>
          </Cam>
          <AbsoluteFill style={{background: '#fff', opacity: b >= 4 ? (1 - seg(b, 4, 4.6, E.out)) * 0.9 : 0}} />
        </>
      );
    }}
  </Scene>
);

// 6–10 · you see what the AI read
export const S4: React.FC<S> = ({t}) => (
  <Scene t={t} from={6} to={10} bg={C.light}>
    {(b) => {
      const push = seg(b, 8, 10.5, E.io);
      return (
        <>
          <Vignette />
          <Cam z={lerp(-120, 0, b / 8) + push * 230} y={-push * 70} ry={lerp(13, -7, b / 16)} rx={lerp(7, 2, b / 16)}>
            <At x={300} y={690} z={-320} tf={`rotate(-9deg) scale(.78)`} style={{filter: 'blur(5px)', opacity: 0.9}}>
              <Paper style={{boxShadow: '0 40px 80px rgba(0,0,0,.25)'}} />
            </At>
            <At x={1000} y={670} tf={`scale(${lerp(0.8, 1, sp(b, 0.3, 'gentle'))})`}>
              <AnalysisCard t={b} hi={seg(b, 8, 9.3, E.io)} />
            </At>
          </Cam>
          <Cam z={lerp(-60, 40, b / 16)} ry={lerp(5, -3, b / 16)}>
            <At x={960} y={150} z={80}>
              <Reveal text="ЖИ не оқығанын көресің" t={b} at={0.5} out={7.6} step={0.05} style={H(112, C.ink, {whiteSpace: 'nowrap'})} />
            </At>
            <At x={960} y={150} z={80}>
              <Reveal text="2-тармақ оқылмады" t={b} at={8.4} step={0.05} style={H(124, C.red, {whiteSpace: 'nowrap'})} />
            </At>
            <At x={1500} y={940} z={120} tf={`rotate(-6deg) scale(${sp(b, 12, 'bouncy')})`}>
              <Chip text="Балл: 0/2" color={C.red} solid size={70} style={{boxShadow: '0 30px 60px -10px rgba(240,75,84,.6)'}} />
            </At>
          </Cam>
        </>
      );
    }}
  </Scene>
);

// 24×20 wall of AI-report screens (dark/light themes); light screens (#) draw a big check mark in view
const WALL = [
  '........................',
  '........................',
  '........................',
  '........................',
  '........................',
  '.................##.....',
  '................##......',
  '...............##.......',
  '........##....##........',
  '.........##..##.........',
  '..........####..........',
  '...........#............',
  '........................',
  '........................',
  '........................',
  '........................',
  '........................',
  '........................',
  '........................',
  '........................',
];
// 10–12 · the wall of real screens, the question, the build-up
export const S5: React.FC<S> = ({t}) => (
  <Scene t={t} from={10} to={12} bg="#05070b">
    {(b) => (
      <>
        <AbsoluteFill style={{perspective: 1500}}>
          <div
            style={{
              position: 'absolute',
              left: 1261 - (24 * 356 - 38) / 2,
              top: 487 - (20 * 603 - 38) / 2,
              display: 'grid',
              gridTemplateColumns: 'repeat(24, 318px)',
              gap: 38,
              transformOrigin: '50% 50%',
              transform: `scale(.5) rotateX(40deg) rotateZ(-20deg) translate3d(${-b * 70 - Math.pow(Math.max(0, b - 4), 2) * 34}px, ${b * 34}px, ${Math.pow(Math.max(0, b - 4), 2) * 16}px)`,
              opacity: 0.62,
            }}
          >
            {WALL.join('').split('').map((px, i) => (
              <Img key={i} src={staticFile(`wall-reports/${(px === '#' ? 14 : 0) + ((i * 5) % 14)}.jpg`)} style={{width: 318, height: 565, borderRadius: 30, boxShadow: '0 30px 60px rgba(0,0,0,.6)'}} />
            ))}
          </div>
        </AbsoluteFill>
        <AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 50%, rgba(5,7,11,.72) 0%, rgba(5,7,11,.25) 55%, rgba(5,7,11,.85) 100%)'}} />
        <At x={960} y={540} tf={`scale(${lerp(0.94, 1.1, b / 8)})`}>
          <Reveal text="Келіспейсің бе?" t={b} at={0.4} step={0.06} style={H(205, '#fff', {whiteSpace: 'nowrap', textShadow: '0 10px 60px rgba(0,0,0,.7)'})} />
        </At>
      </>
    )}
  </Scene>
);

// 12–14 · THE DROP
export const S6: React.FC<S> = ({t}) => (
  <Scene t={t} from={12} to={14} bg="#000" enter="cut" exit="cut">
    {(b) => {
      const slam = seg(b, 0, 0.6, E.expo);
      const [sx, sy] = shake(b, 0, 26);
      const box = seg(b, 1, 1.75, E.io);
      const m = seg(b, 4, 4.9, E.io); // marker box → real UI button
      const press = seg(b, 5.85, 6, E.out) - seg(b, 6, 6.3, E.out);
      const grow = seg(b, 6.5, 8, E.in5);
      const w = lerp(1700, 1040, m);
      const h = lerp(290, 230, m);
      const label: React.CSSProperties = {...H(200, '#fff', {whiteSpace: 'nowrap'}), position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)'};
      return (
        <>
          <At x={960 + sx} y={540 + sy} tf={`scale(${lerp(3.2, 1, slam) * lerp(1, 1.04, b / 8) * (1 - press * 0.06) * (1 + grow * 26)})`} style={{filter: slam < 1 ? `blur(${(1 - slam) * 46}px)` : undefined}}>
            <div style={{position: 'relative', width: w, height: h}}>
              <div style={{...label, opacity: 1 - m}}>Апелляция бер.</div>
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  borderRadius: lerp(18, 115, m),
                  background: `color-mix(in srgb, ${grow > 0.2 ? C.light : C.blue} ${Math.max(m, grow) * 100}%, ${C.yellow})`,
                  clipPath: `inset(0 ${(1 - box) * 100}% 0 0 round ${lerp(18, 115, m)}px)`,
                  overflow: 'hidden',
                }}
              >
                <div style={{...label, color: '#000', opacity: 1 - m}}>Апелляция бер.</div>
                <div style={{...label, font: `800 104px ${FONT}`, letterSpacing: -2, opacity: m * (1 - grow * 4)}}>Апелляция беру</div>
              </div>
              {[0, 1].map((i) => (
                <div key={i} style={{position: 'absolute', left: i ? '100%' : 0, top: i ? '100%' : 0, width: 30, height: 30, margin: -15, borderRadius: 15, background: C.yellow, boxShadow: '0 0 0 6px #000', transform: `scale(${sp(b, i ? 1.75 : 1, 'bouncy') * (1 - m)})`}} />
              ))}
            </div>
          </At>
          <Tap t={b} at={6} x={1120} y={590} size={110} />
          <AbsoluteFill style={{background: '#fff', opacity: (1 - seg(b, 0, 0.7, E.out)) * 0.85}} />
        </>
      );
    }}
  </Scene>
);

// 14–17 · write the explanation, attach the photo, send → «Қаралуда»
export const S7: React.FC<S> = ({t}) => (
  <Scene t={t} from={14} to={17} bg={C.light} enter="cut" exit="left">
    {(b) => {
      const inn = sp(b, 0, 'gentle');
      const typed = TXT.appeal.slice(0, Math.round(seg(b, 0.7, 4.4) * TXT.appeal.length));
      const fly = sp(b, 5, 'snappy');
      const press = seg(b, 6.85, 7, E.out) - seg(b, 7, 7.3, E.out);
      const m = seg(b, 7.6, 8.5, E.io); // card → pill
      return (
        <>
          <Vignette />
          <Cam z={lerp(-80, 60, b / 12)} ry={lerp(5, -3, b / 12) * (1 - m)}>
            <At x={lerp(590, 960, m)} y={lerp(550, 440, m)} tf={`scale(${lerp(1.14, 1, m)}) rotateY(${lerp(22, 7, inn) * (1 - m)}deg) rotateX(${4 * (1 - m)}deg) translateY(${(1 - inn) * 500}px)`}>
              <div style={{position: 'relative', width: lerp(900, 700, m), height: lerp(660, 170, m), borderRadius: lerp(46, 85, m), background: `color-mix(in srgb, #fff ${m * 100}%, ${C.card})`, boxShadow: '0 60px 120px -30px rgba(10,20,40,.5), 0 12px 30px rgba(10,20,40,.2)', overflow: 'hidden'}}>
                <div style={{position: 'absolute', left: 0, top: 0, width: 900, height: 660, padding: 44, boxSizing: 'border-box', opacity: 1 - seg(m, 0, 0.4), color: '#fff', font: `500 32px ${FONT}`}}>
                  <div style={{font: `800 40px ${FONT}`}}>7-тапсырма бойынша апелляция</div>
                  <div style={{color: C.mute, fontSize: 26, margin: '26px 0 10px'}}>Түсіндірме</div>
                  <div style={{height: 236, borderRadius: 24, background: C.cardIn, boxShadow: `inset 0 0 0 3px ${C.blue}`, padding: '22px 26px', boxSizing: 'border-box', fontSize: 36, lineHeight: 1.36}}>
                    {typed}
                    <span style={{color: C.blue, opacity: b < 4.6 ? 1 : 0}}>|</span>
                  </div>
                  <div style={{display: 'flex', alignItems: 'center', gap: 22, marginTop: 28}}>
                    <div style={{width: 120, height: 120, borderRadius: 22, border: `3px dashed ${C.line}`, boxSizing: 'border-box'}} />
                    <div style={{color: C.mute, fontSize: 30}}>Фото қосу</div>
                    <div style={{flex: 1}} />
                    <div style={{padding: '24px 34px', borderRadius: 24, background: '#22334d', font: `700 32px ${FONT}`}}>Бас тарту</div>
                    <div style={{padding: '24px 46px', borderRadius: 24, background: C.blue, font: `800 34px ${FONT}`, transform: `scale(${1 - press * 0.1})`}}>Жіберу</div>
                  </div>
                </div>
                <div style={{position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 30, opacity: seg(m, 0.5, 1), font: `800 78px ${FONT}`, color: C.ink, whiteSpace: 'nowrap'}}>
                  <svg width="84" height="84" viewBox="0 0 84 84" style={{transform: `rotate(${b * 200}deg)`}}>
                    <circle cx="42" cy="42" r="33" fill="none" stroke="#dfe3ea" strokeWidth="11" />
                    <circle cx="42" cy="42" r="33" fill="none" stroke={C.blue} strokeWidth="11" strokeLinecap="round" strokeDasharray="70 300" />
                  </svg>
                  Қаралуда
                </div>
              </div>
              {/* photo thumbnail flies into the slot */}
              <div style={{position: 'absolute', left: 44, top: 435, width: 120, height: 120, opacity: Math.min(1, fly * 4) * (1 - seg(m, 0, 0.3)), transform: `translate3d(${(1 - fly) * 900}px, ${(1 - fly) * -420}px, ${(1 - fly) * 420}px) rotate(${(1 - fly) * 24}deg) scale(${lerp(3.4, 1, fly)})`}}>
                <div style={{width: 120, height: 120, borderRadius: 22, overflow: 'hidden', boxShadow: '0 20px 40px rgba(0,0,0,.4)'}}>
                  <Paper style={{transform: 'scale(.2)', transformOrigin: '0 0'}} />
                </div>
                <div style={{position: 'absolute', right: -16, top: -16, transform: `scale(${sp(b, 5.5, 'bouncy')})`}}>
                  <Check size={46} p={seg(b, 5.6, 6, E.out)} />
                </div>
              </div>
            </At>
            <At x={1490} y={450} z={90}>
              <Reveal text={'Түсіндірме\nжаз,'} t={b} at={0.5} out={7.2} style={H(116, C.ink)} />
            </At>
            <At x={1490} y={760} z={90}>
              <Reveal text="фото тірке." t={b} at={4.7} out={7.2} style={H(116, C.blue, {whiteSpace: 'nowrap'})} />
            </At>
            <At x={960} y={720} z={60}>
              <Reveal text={'Апелляция кураторға\nжіберілді'} t={b} at={8.4} step={0.04} style={H(104, C.ink)} />
            </At>
          </Cam>
          <Tap t={b} at={7} x={928} y={735} size={90} />
        </>
      );
    }}
  </Scene>
);

// 17–20 · curator, on a phone: looks at the photo, sets 0 → 2, taps «Қабылдау»
export const S8: React.FC<S> = ({t}) => (
  <Scene t={t} from={17} to={20} bg={`radial-gradient(ellipse at 70% 40%, #17305a, ${C.navy} 70%)`} enter="left">
    {(b) => {
      const inn = sp(b, 0, 'heavy');
      const p1 = seg(b, 2.2, 3.4, E.io); // lean in to the photo
      const p2 = seg(b, 5, 5.9, E.io); // lean in to the score
      const back = seg(b, 8.5, 10, E.io); // pull back
      const k = p2 * (1 - back);
      const pose: Pose = {
        x: lerp(1.55, 1.42, k),
        y: lerp(lerp(-0.02, 0.36, p1 * (1 - back)), 1.32, k),
        s: lerp(lerp(1.9, 2.3, p1 * (1 - back)), 2.75, k),
        ry: lerp(-1.5, -0.42, inn) + p1 * 0.14 + k * 0.1 - back * 0.1 + Math.sin(b * 0.5) * 0.03,
        rx: 0.07 + Math.cos(b * 0.4) * 0.02,
        rz: lerp(0.12, 0.02, inn),
      };
      return (
        <>
          <Phone pose={pose} tone="dark" shadow={0.45}>
            <CuratorScreen b={b} />
          </Phone>
          <div style={{position: 'absolute', left: 110, top: 330, width: 900}}>
            <Reveal text={'Куратор фото мен\nталдауды қарайды'} t={b} at={0.6} out={7.6} step={0.04} style={H(92, '#fff', {textAlign: 'left'})} />
          </div>
          <div style={{position: 'absolute', left: 110, top: 280, width: 900}}>
            <Reveal text={'Соңғы сөз —\nкуратордікі.'} t={b} at={8.2} step={0.05} style={H(124, '#fff', {textAlign: 'left'})} />
          </div>
          <div style={{position: 'absolute', left: 110, top: 610, display: 'flex', alignItems: 'center', gap: 26, font: `800 110px ${FONT}`, transform: `scale(${sp(b, 9, 'bouncy')})`, transformOrigin: '0 50%'}}>
            <span style={{color: C.red, textDecoration: 'line-through', opacity: 0.8}}>0/2</span>
            <span style={{color: C.mute}}>→</span>
            <span style={{color: C.green}}>2/2</span>
          </div>
        </>
      );
    }}
  </Scene>
);

// 20–22 · the student's lock screen
export const S9: React.FC<S> = ({t}) => (
  <Scene t={t} from={20} to={22} bg={C.light}>
    {(b) => {
      const inn = sp(b, 0, 'heavy');
      const buzz = b >= 2 ? Math.exp(-(b - 2) * 3.2) : 0;
      const pose: Pose = {
        x: lerp(0, -1.55, seg(b, 3.5, 4.7, E.io)) + Math.sin(b * 46) * 0.014 * buzz,
        y: lerp(-1.7, -0.02, inn),
        s: lerp(2.05, 1.9, seg(b, 3.5, 4.7, E.io)),
        rx: lerp(0.75, 0.08, inn),
        ry: lerp(0.75, 0.36, inn) - b * 0.012,
        rz: -0.03 + Math.sin(b * 46 + 1) * 0.006 * buzz,
      };
      const pop = sp(b, 4, 'snappy');
      return (
        <>
          <Vignette />
          <Phone pose={pose} tone="silver" shadow={0.22}>
            <LockScreen b={b} at={2} />
          </Phone>
          <At x={lerp(900, 1320, pop)} y={lerp(450, 380, pop)} tf={`scale(${lerp(0.4, 1, pop)})`} style={{opacity: Math.min(1, pop * 5)}}>
            <Notification scale={1.78} glass="#fff" ink={C.ink} sub="7-сұрақ · Балл 0/2 → 2/2" />
          </At>
          <At x={1310} y={720} tf={`scale(${sp(b, 5, 'bouncy')})`}>
            <div style={{display: 'flex', alignItems: 'center', gap: 30, font: `800 132px ${FONT}`, letterSpacing: -4, color: C.green, whiteSpace: 'nowrap'}}>
              <Check size={116} p={seg(b, 5.1, 5.8, E.out)} />
              Қабылданды
            </div>
          </At>
        </>
      );
    }}
  </Scene>
);

// 22–24 · the message
export const S10: React.FC<S> = ({t}) => (
  <Scene t={t} from={22} to={24} bg={C.dark}>
    {(b) => (
      <>
        <Vignette dark />
        <Cam z={lerp(-120, 110, b / 8)} ry={lerp(3, -3, b / 8)}>
          <At x={960} y={410}>
            <Reveal text="ЖИ тексереді." t={b} at={0.3} step={0.06} style={H(190, '#7d8696', {whiteSpace: 'nowrap'})} />
          </At>
          <At x={960} y={650} z={70}>
            <Reveal text="Адам шешеді." t={b} at={2} step={0.06} style={H(190, '#fff', {whiteSpace: 'nowrap'})} />
          </At>
          <At x={960} y={775} z={70}>
            <div style={{width: 1180, height: 16, borderRadius: 8, background: C.blue, clipPath: `inset(0 ${(1 - seg(b, 4, 4.9, E.io)) * 100}% 0 0 round 8px)`}} />
          </At>
        </Cam>
      </>
    )}
  </Scene>
);

// 24–end · logo on the last hit
export const S11: React.FC<S> = ({t}) => (
  <Scene t={t} from={24} to={26} bg={C.light} exit="cut">
    {(b) => (
      <>
        <Vignette />
        <Cam z={lerp(-60, 50, b / 6)}>
          <At x={960} y={470} tf={`scale(${lerp(1.5, 1, seg(b, 0, 1.4, E.expo))})`} style={{filter: `blur(${(1 - seg(b, 0, 1, E.out)) * 30}px)`, opacity: seg(b, 0, 0.6)}}>
            <Img src={staticFile('logo-new-black.svg')} style={{width: 620}} />
          </At>
          <At x={960} y={760}>
            <Reveal text="Ашық тексеру. Әділ балл." t={b} at={1} step={0.045} style={H(84, C.ink, {whiteSpace: 'nowrap'})} />
          </At>
        </Cam>
      </>
    )}
  </Scene>
);
