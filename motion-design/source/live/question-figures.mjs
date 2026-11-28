// Figures for the fictional demo questions (?ai=mix): drawn as SVG, rendered to PNG by Chrome.
// usage: node source/live/question-figures.mjs → work/live-*/src/assets/demo-q/*.png
import puppeteer from 'puppeteer-core';
import {mkdir, copyFile} from 'node:fs/promises';

const W = 600, H = 300, ink = '#1b2433', blue = '#2f6fe4', red = '#e0484f', grid = '#e3e8f0';
const axes = (ox, oy, x0, x1, y0, y1) => `<path d="M${x0} ${oy}H${x1}" stroke="${ink}" stroke-width="2" marker-end="url(#a)"/><path d="M${ox} ${y0}V${y1}" stroke="${ink}" stroke-width="2" marker-end="url(#a)"/>`;
const defs = `<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${ink}"/></marker></defs>`;
const T = (x, y, s, o = '') => `<text x="${x}" y="${y}" font-size="20" fill="${ink}" ${o}>${s}</text>`;
const plot = (f, a, b, sx, sy, ox, oy, color, clip = 1e9) => {
  let d = '', pen = false;
  for (let i = 0; i <= 400; i++) {
    const x = a + ((b - a) * i) / 400, y = f(x), px = ox + x * sx, py = oy - y * sy;
    if (!Number.isFinite(y) || Math.abs(y) > clip) { pen = false; continue; }
    d += `${pen ? 'L' : 'M'}${px.toFixed(1)} ${py.toFixed(1)}`; pen = true;
  }
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="3"/>`;
};
const P = Math.PI;
const figs = {
  // q1: 2 sin x − 1 = 0 → unit circle, line y = 1/2 cuts it at π/6 and 5π/6
  q1: (() => { const cx = 300, cy = 160, r = 120, y = cy - r / 2, dx = r * Math.cos(P / 6);
    return axes(cx, cy, 140, 460, 290, 20) + `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${blue}" stroke-width="3"/>` +
      `<path d="M150 ${y}H450" stroke="${red}" stroke-width="2" stroke-dasharray="7 6"/>` +
      `<circle cx="${cx + dx}" cy="${y}" r="6" fill="${red}"/><circle cx="${cx - dx}" cy="${y}" r="6" fill="${red}"/>` +
      T(cx + dx + 10, y - 10, 'π/6') + T(cx - dx - 58, y - 10, '5π/6') + T(458, y + 6, 'y = ½') + T(cx + r + 6, cy + 24, '1') + T(cx + 8, cy - r - 4, 'y') + T(458, cy + 24, 'x'); })(),
  // q3: tg x = √3 → graph of y = tg x on (−π/2, π/2) and line y = √3, intersection at π/3
  q3: (() => { const ox = 300, oy = 160, sx = 95, sy = 38;
    return axes(ox, oy, 120, 480, 290, 20) + plot(Math.tan, -P / 2 + 0.02, P / 2 - 0.02, sx, sy, ox, oy, blue, 3.6) +
      `<path d="M130 ${oy - Math.sqrt(3) * sy}H470" stroke="${red}" stroke-width="2" stroke-dasharray="7 6"/>` +
      `<circle cx="${ox + (P / 3) * sx}" cy="${oy - Math.sqrt(3) * sy}" r="6" fill="${red}"/>` + T(ox + (P / 3) * sx + 10, oy - Math.sqrt(3) * sy + 26, 'π/3') + T(476, oy - Math.sqrt(3) * sy + 6, 'y = √3') + T(ox + 10, 34, 'y = tg x'); })(),
  // q5: cos x = −1 → graph of y = cos x on [−π, 3π], touches y = −1 at x = π (+2πn)
  q5: (() => { const ox = 160, oy = 150, sx = 40, sy = 80;
    return axes(ox, oy, 20, 580, 280, 30) + plot(Math.cos, -P, 3 * P, sx, sy, ox, oy, blue) +
      `<path d="M30 ${oy + sy}H570" stroke="${red}" stroke-width="2" stroke-dasharray="7 6"/>` +
      [-P, P, 3 * P].map((x) => `<circle cx="${ox + x * sx}" cy="${oy + sy}" r="6" fill="${red}"/>`).join('') +
      T(ox + P * sx - 8, oy + sy + 28, 'π') + T(ox + 3 * P * sx - 18, oy + sy + 28, '3π') + T(40, oy + sy - 10, 'y = −1') + T(ox + 10, 46, 'y = cos x'); })(),
  // q9: right triangle C = 90°, AC = 4, BC = 3, AB = 5 → sin A = 3/5
  q9: `<path d="M120 250H440V70Z" fill="#eef3fd" stroke="${ink}" stroke-width="3"/><path d="M416 250V226H440" fill="none" stroke="${ink}" stroke-width="2"/>` +
    T(96, 262, 'A') + T(450, 262, 'C') + T(450, 66, 'B') + T(270, 282, '4') + T(452, 166, '3') + T(258, 146, '5') +
    `<path d="M168 250A48 48 0 0 0 162 226" fill="none" stroke="${red}" stroke-width="2.5"/>`,
  // q11: sin x = cos x → both graphs on [0, 2π], intersections at π/4 and 5π/4
  q11: (() => { const ox = 70, oy = 150, sx = 72, sy = 100;
    return axes(ox, oy, 40, 560, 270, 30) + plot(Math.sin, 0, 2 * P, sx, sy, ox, oy, blue) + plot(Math.cos, 0, 2 * P, sx, sy, ox, oy, red) +
      [P / 4, (5 * P) / 4].map((x) => `<circle cx="${ox + x * sx}" cy="${oy - Math.sin(x) * sy}" r="6" fill="${ink}"/>`).join('') +
      T(ox + (P / 4) * sx - 12, oy - Math.sin(P / 4) * sy - 14, 'π/4') + T(ox + ((5 * P) / 4) * sx - 20, oy - Math.sin((5 * P) / 4) * sy + 30, '5π/4') +
      `<text x="462" y="252" font-size="20" fill="${blue}">y = sin x</text><text x="462" y="278" font-size="20" fill="${red}">y = cos x</text>`; })(),
};

const out = new URL('../../work/live-student/src/assets/demo-q/', import.meta.url).pathname;
await mkdir(out, {recursive: true});
const browser = await puppeteer.launch({headless: true, executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const page = await browser.newPage();
await page.setViewport({width: W, height: H, deviceScaleFactor: 2});
for (const [id, body] of Object.entries(figs)) {
  await page.setContent(`<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="font-family:'Times New Roman',serif;font-style:italic;display:block;background:#fff">${defs}<rect width="${W}" height="${H}" fill="#fff"/>${body}</svg></body>`);
  await page.screenshot({path: `${out}${id}.png`});
  const curator = new URL(`../../work/live-curator/src/assets/demo-q/`, import.meta.url).pathname;
  await mkdir(curator, {recursive: true});
  await copyFile(`${out}${id}.png`, `${curator}${id}.png`);
}
await browser.close();
console.log(Object.keys(figs).join(' '), '→', out);
