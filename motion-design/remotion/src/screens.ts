// Phone screen contents drawn on a 2D canvas each frame (used as a texture on the 3D phone).
// Coordinates are in "points" of a 396×834 screen; the canvas is rendered at SCALE for sharpness.
import {continueRender, delayRender, staticFile} from 'remotion';
import {clamp, eio, eo, mix, p} from './lib';
import {BEAT as b} from './timeline.mjs';

export const PW = 396, PH = 834, SCALE = 2.2;
const F = '"Manrope Variable", sans-serif';

const images: Record<string, HTMLImageElement> = {};
export function preloadImages() {
  const handle = delayRender('phone screen images + fonts');
  const load = (key: string, src: string) => new Promise<void>((res, rej) => {
    const img = new Image();
    img.onload = () => { images[key] = img; res(); };
    img.onerror = rej;
    img.src = src;
  });
  Promise.all([
    load('notebook', staticFile('juz40-demo-notebook.png')),
    load('logo', staticFile('logo-new-black.svg')),
    ...['400', '600', '700', '800'].map((w) => document.fonts.load(`${w} 40px "Manrope Variable"`)),
  ]).then(() => continueRender(handle));
}

function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath(); c.roundRect(x, y, w, h, r);
}
function text(c: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, weight: number, color: string, align: CanvasTextAlign = 'left') {
  c.font = `${weight} ${size}px ${F}`; c.fillStyle = color; c.textAlign = align; c.textBaseline = 'alphabetic'; c.fillText(s, x, y);
}
function statusBar(c: CanvasRenderingContext2D, color: string) {
  text(c, '9:41', 44, 42, 17, 700, color);
  c.fillStyle = color;
  [5, 8, 11, 14].forEach((h, i) => { rr(c, 292 + i * 6, 38 - h, 4, h, 1); c.fill(); });
  c.globalAlpha = .5; c.strokeStyle = color; c.lineWidth = 1.4; rr(c, 322, 27, 26, 12, 3.5); c.stroke(); rr(c, 349.5, 30.5, 2, 5, 1); c.fill(); c.globalAlpha = 1;
  rr(c, 324.5, 29.5, 18, 7, 1.6); c.fill();
  c.fillStyle = '#000'; rr(c, 139, 11, 118, 34, 17); c.fill(); // dynamic island
}
function homeBar(c: CanvasRenderingContext2D, color: string) { c.fillStyle = color; rr(c, 128, PH - 14, 140, 5, 3); c.fill(); }
function cover(c: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number, r: number, fy = .35) {
  c.save(); rr(c, x, y, w, h, r); c.clip();
  const s = Math.max(w / img.width, h / img.height), iw = img.width * s, ih = img.height * s;
  c.drawImage(img, x + (w - iw) / 2, y + (h - ih) * fy, iw, ih); c.restore();
}
function wrap(c: CanvasRenderingContext2D, s: string, x: number, y: number, maxW: number, lh: number) {
  let line = '';
  for (const word of s.split(' ')) {
    const test = line ? line + ' ' + word : word;
    if (c.measureText(test).width > maxW && line) { c.fillText(line, x, y); y += lh; line = word; } else line = test;
  }
  c.fillText(line, x, y);
}
function whiteLogo(size: number) {
  const img = images.logo, o = document.createElement('canvas');
  o.width = size; o.height = size * img.height / img.width;
  const c = o.getContext('2d')!; c.drawImage(img, 0, 0, o.width, o.height);
  c.globalCompositeOperation = 'source-in'; c.fillStyle = '#fff'; c.fillRect(0, 0, o.width, o.height);
  return o;
}

// Curator reviews the appeal and sets the score (t = seconds into the scene)
export function drawCurator(c: CanvasRenderingContext2D, t: number) {
  c.fillStyle = '#0E1626'; c.fillRect(0, 0, PW, PH);
  statusBar(c, '#fff');
  let item = 0;
  const reveal = (draw: () => void) => {
    const k = eo(p(t, .6 * b + item++ * b / 4, .5));
    c.save(); c.globalAlpha = k; c.translate(0, (1 - k) * 20); draw(); c.restore();
  };
  reveal(() => text(c, '‹ Нәтижелер', 22, 92, 15, 600, '#7E8BA8'));
  reveal(() => text(c, '7-сұрақ · Апелляция', 22, 126, 27, 800, '#fff'));
  reveal(() => text(c, 'Айбар Демо · Тригонометрия', 22, 150, 14, 600, '#7E8BA8'));
  reveal(() => cover(c, images.notebook, 22, 166, 352, 196, 18));
  const box = (y: number, h: number, label: string, body: () => void) => reveal(() => {
    c.fillStyle = 'rgba(255,255,255,.06)'; rr(c, 22, y, 352, h, 18); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.08)'; c.lineWidth = 1; c.stroke();
    text(c, label, 36, y + 24, 13, 600, '#7E8BA8'); body();
  });
  box(374, 70, 'ЖИ фотодан оқығаны', () => text(c, 'cos(x − y) = 1, cos(x + y) = ½', 36, 426, 18, 650, '#fff'));
  box(456, 94, 'Студент жазды', () => { c.font = `600 17px ${F}`; c.fillStyle = '#fff'; wrap(c, 'Екінші тармақ дәптердің соңғы жолында жазылған.', 36, 506, 322, 23); });
  reveal(() => {
    text(c, 'Балл', 22, 600, 19, 700, '#fff');
    c.fillStyle = 'rgba(255,255,255,.1)'; rr(c, 280, 566, 52, 52, 14); c.fill();
    const roll = eio(p(t, 6 * b, .45));
    c.save(); rr(c, 280, 566, 52, 52, 14); c.clip();
    ['0', '1', '2'].forEach((d, i) => text(c, d, 306, 604 + (i - roll * 2) * 52, 30, 800, '#fff', 'center'));
    c.restore();
    text(c, '/ 2', 342, 603, 24, 700, '#7E8BA8');
  });
  reveal(() => {
    c.strokeStyle = 'rgba(255,255,255,.22)'; c.lineWidth = 1.5; rr(c, 22, 640, 171, 56, 28); c.stroke();
    text(c, 'Қабылдамау', 107.5, 674, 17, 700, '#C9D1E3', 'center');
    const press = t > 8 * b - .06 ? 1 - .08 * Math.sin(Math.PI * p(t, 8 * b - .06, .2)) : 1;
    c.save(); c.translate(288.5, 668); c.scale(press, press);
    const g = eo(p(t, 8 * b, .4)) * (.75 + .25 * Math.cos((t - 8 * b) * 2 * Math.PI / b));
    if (t > 8 * b) { c.shadowColor = `rgba(40,194,81,${.8 * g})`; c.shadowBlur = 26; c.strokeStyle = `rgba(40,194,81,${g})`; c.lineWidth = 3; rr(c, -90, -33, 180, 66, 33); c.stroke(); c.shadowBlur = 0; }
    c.fillStyle = '#28C251'; rr(c, -85.5, -28, 171, 56, 28); c.fill();
    text(c, 'Қабылдау', 0, 6, 17, 800, '#fff', 'center');
    c.restore();
  });
  homeBar(c, 'rgba(255,255,255,.8)');
}

// Student lock screen; the JUZ40 notification lands at 2 beats
export function drawLock(c: CanvasRenderingContext2D, t: number, notify: number) {
  const g = c.createRadialGradient(80, 60, 10, 160, 300, 900);
  g.addColorStop(0, '#8DB2FF'); g.addColorStop(.3, '#3D5FE0'); g.addColorStop(.62, '#1C2266'); g.addColorStop(1, '#0A0C22');
  c.fillStyle = g; c.fillRect(0, 0, PW, PH);
  statusBar(c, '#fff');
  text(c, 'Сенбі, 28 қараша', PW / 2, 122, 20, 600, 'rgba(255,255,255,.9)', 'center');
  text(c, '9:41', PW / 2, 228, 108, 700, '#fff', 'center');
  const n = notify;
  if (n > 0) {
    c.save(); c.globalAlpha = clamp(n * 3);
    c.translate(PW / 2, 346 + mix(-280, 0, n)); c.scale(mix(.88, 1, n), mix(.88, 1, n)); c.translate(-PW / 2, -346);
    c.shadowColor = 'rgba(0,0,0,.25)'; c.shadowBlur = 24; c.shadowOffsetY = 8;
    c.fillStyle = 'rgba(246,246,250,.9)'; rr(c, 12, 300, 372, 92, 28); c.fill();
    c.shadowColor = 'transparent';
    const ig = c.createLinearGradient(26, 321, 76, 371); ig.addColorStop(0, '#4C8DFF'); ig.addColorStop(1, '#1F62E0');
    c.fillStyle = ig; rr(c, 26, 321, 50, 50, 13); c.fill();
    const logo = whiteLogo(96); c.drawImage(logo, 33, 346 - (logo.height / logo.width * 36) / 2, 36, logo.height / logo.width * 36);
    text(c, 'JUZ40', 88, 334, 13, 800, '#6E6E78'); text(c, 'қазір', 368, 334, 13, 600, '#6E6E78', 'right');
    text(c, 'Апелляция қабылданды', 88, 357, 17, 800, '#111114');
    text(c, '7-сұрақ · балл жаңартылды: 2/2', 88, 379, 14.5, 550, '#4A4A52');
    c.restore();
  }
  c.fillStyle = 'rgba(0,0,0,.3)'; [[66, PH - 84], [330, PH - 84]].forEach(([x, y]) => { c.beginPath(); c.arc(x, y, 26, 0, Math.PI * 2); c.fill(); });
  homeBar(c, 'rgba(255,255,255,.85)');
}
