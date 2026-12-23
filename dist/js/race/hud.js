/* What sits on top of the picture. First person gets a pixel cockpit and a
   status bar, painted a few hundred pixels wide; third person gets real SVG. */
import { track, sample, clamp, START } from './track.js';
import { LAPS, MPH } from './sim.js';

export const BAR = 32;          // height of the status bar, in fat pixels

export function clockText(t) {
  const tenths = Math.floor(t * 10 + 1e-6), m = Math.floor(tenths / 600), s = Math.floor(tenths / 10) % 60;
  return m + ':' + (s < 10 ? '0' : '') + s + '.' + tenths % 10;
}

/* 5x7 letters, a row per digit, in base 32 */
const FONT = {
  0: 'ehjlphe', 1: '4c4444e', 2: 'eh1248v', 3: 'v2421he', 4: '26aiv22', 5: 'vgu11he', 6: '68guhhe', 7: 'v124888', 8: 'ehhehhe', 9: 'ehhf12c',
  A: 'ehhvhhh', B: 'uhhuhhu', C: 'ehggghe', D: 'sihhhis', E: 'vgguggv', F: 'vgguggg', G: 'ehgnhhf', H: 'hhhvhhh', I: 'e44444e', J: '72222ic', K: 'hikokih', L: 'ggggggv', M: 'hrllhhh',
  N: 'hhpljhh', O: 'ehhhhhe', P: 'uhhuggg', Q: 'ehhhlid', R: 'uhhukih', S: 'fgge11u', T: 'v444444', U: 'hhhhhhe', V: 'hhhhha4', W: 'hhhllla', X: 'hha4ahh', Y: 'hhha444', Z: 'v1248gv',
  ':': '0cc0cc0', '.': '00000cc', '/': '01248g0', '!': '4444404', ' ': '0000000',
};
function type(c, text, x, y, size, tone, shade) {
  [...text].forEach((ch, n) => [...(FONT[ch] || FONT[' '])].forEach((row, r) => {
    const bits = parseInt(row, 32);
    c.fillStyle = Array.isArray(tone) ? tone[Math.min(tone.length - 1, Math.floor(r / 7 * tone.length))] : tone;
    for (let b = 0; b < 5; b++) if (bits & (16 >> b)) {
      if (shade) { const f = c.fillStyle; c.fillStyle = shade; c.fillRect(x + (n * 6 + b) * size + 1, y + r * size + 1, size, size); c.fillStyle = f; }
      c.fillRect(x + (n * 6 + b) * size, y + r * size, size, size);
    }
  }));
}
const wide = (text, size) => text.length * 6 * size - size;
const RED = ['#ff6a4a', '#f0281e', '#d01414', '#8e0a0a'];

/* the figure eight, scaled into a w x h box; returns a mapper */
function mapper(w, h, pad) {
  const xs = track.S.map((s) => s.x), zs = track.S.map((s) => s.z), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const k = Math.min((w - pad * 2) / (x1 - x0), (h - pad * 2) / (z1 - z0));
  return (p) => [w / 2 + (p.x - (x0 + x1) / 2) * k, h / 2 + (p.z - (z0 + z1) / 2) * k];
}

export function createCockpit() {
  const cv = document.createElement('canvas'), c = cv.getContext('2d');
  const noise = [];
  for (let i = 0; i < 400; i++) noise.push(Math.random());
  let face = { look: 0, until: 0 };

  function size(w, h) { if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } }

  function dial(x, y, r, turn, red) {
    c.fillStyle = '#8d8f94'; c.beginPath(); c.arc(x, y, r + 1.2, 0, 7); c.fill();
    c.fillStyle = '#0a0a0c'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    c.fillStyle = '#e8e8e2';
    for (let i = 0; i <= 8; i++) { const a = (135 + 270 * i / 8) * Math.PI / 180; if (red && i > 6) c.fillStyle = '#ff4b1f'; c.fillRect(Math.round(x + Math.cos(a) * (r - 2) - 0.5), Math.round(y + Math.sin(a) * (r - 2) - 0.5), 1, 1); }
    const a = (135 + 270 * clamp(turn, 0, 1)) * Math.PI / 180;
    c.strokeStyle = '#ff4b1f'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * (r - 2), y + Math.sin(a) * (r - 2)); c.stroke();
  }

  function helmet(x, y, race, now) {          // the driver, in the middle of the status bar
    const p = race.player;
    let gaze = Math.abs(p.steer) > 0.35 ? Math.sign(p.steer) * 2 : face.look;
    if (now > face.until) { face = { look: [0, 0, -2, 2][Math.floor(Math.random() * 4)], until: now + 900 }; }
    const hurt = p.hit > 0.15, won = race.result === 1;
    c.fillStyle = '#1b1512'; c.fillRect(x - 15, y, 30, 30);
    c.fillStyle = race.hex; c.fillRect(x - 11, y + 2, 22, 25); c.fillRect(x - 13, y + 6, 26, 18);
    c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(x - 9, y + 3, 9, 2);
    c.fillStyle = '#fff'; c.fillRect(x - 2, y + 2, 4, 7);
    c.fillStyle = '#e0a982'; c.fillRect(x - 10, y + 11, 20, 9);                // eyes, through the visor
    c.fillStyle = '#b57a55'; c.fillRect(x - 10, y + 11, 20, 2); c.fillRect(x - 1 + gaze / 2, y + 14, 2, 5);
    if (hurt) {
      c.fillStyle = '#3a1a12'; [-6, 4].forEach((o) => { c.fillRect(x + o - 1, y + 14, 4, 1); c.fillRect(x + o, y + 15, 2, 1); });
    } else {
      c.fillStyle = '#fff'; c.fillRect(x - 8, y + 14, 6, 3); c.fillRect(x + 2, y + 14, 6, 3);
      c.fillStyle = '#20130e'; c.fillRect(x - 6 + gaze, y + 14, 2, 3); c.fillRect(x + 4 + gaze, y + 14, 2, 3);
      if (p.v > 55 || won) { c.fillRect(x - 9, y + 12, 7, 1); c.fillRect(x + 2, y + 12, 7, 1); }
    }
    c.fillStyle = '#17171a'; c.fillRect(x - 11, y + 20, 22, 7);
    c.fillStyle = '#4a4a50'; for (let i = -8; i < 9; i += 4) c.fillRect(x + i, y + 22, 2, 3);
  }

  function bar(race, w, h, now) {
    const y = h - BAR, p = race.player, narrow = w < 280;
    for (let i = 0, n = 0; i < w; i += 4) for (let j = 0; j < BAR; j += 4) { const v = 74 + Math.floor(noise[n++ % 397] * 20); c.fillStyle = 'rgb(' + v + ',' + (v - 6) + ',' + (v - 14) + ')'; c.fillRect(i, y + j, 4, 4); }
    c.fillStyle = '#a59c8d'; c.fillRect(0, y, w, 1); c.fillStyle = '#2b2620'; c.fillRect(0, h - 1, w, 1);
    const cells = [['MPH', String(Math.round(Math.abs(p.v) * MPH))], ['PLACE', race.place + '/' + race.cars.length], null, ['LAP', clamp(p.lap, 1, LAPS) + '/' + LAPS]];
    if (!narrow) cells.push(['TIME', clockText(race.time)]);
    const face = 34, each = (w - face) / (cells.length - 1), before = 2;
    cells.forEach((cell, i) => {
      if (!cell) return;
      const x0 = i < before ? each * i : face + each * (i - 1), mid = Math.round(x0 + each / 2), size = 2;
      c.fillStyle = '#2b2620'; c.fillRect(Math.round(x0 + each) - (i === before - 1 ? 0 : 1), y, 1, BAR);
      type(c, cell[1], Math.round(mid - wide(cell[1], size) / 2), y + 4, size, RED, '#220404');
      type(c, cell[0], Math.round(mid - wide(cell[0], 1) / 2), y + 22, 1, '#d8cfbd', '#2b2620');
    });
    helmet(Math.round(each * before + face / 2), y + 1, race, now);
  }

  function map(race, w) {
    const mw = w < 280 ? 74 : 92, mh = 48, at = mapper(mw, mh, 4), ox = w - mw - 4, oy = w < 280 ? 34 : 4;     // under the buttons on a phone
    c.fillStyle = '#120a08'; c.fillRect(ox - 1, oy - 1, mw + 2, mh + 2);
    c.fillStyle = '#d06a28';
    track.S.forEach((s, i) => { if (i % 3) return; const q = at(s); c.fillRect(Math.round(ox + q[0]), Math.round(oy + q[1]), 1, 1); });
    race.rivals.concat(race.player).forEach((o) => { const q = at(o); c.fillStyle = o.player ? '#fff' : o.hex; c.fillRect(Math.round(ox + q[0]) - 1, Math.round(oy + q[1]) - 1, 3, 3); });
  }

  /* pixels: { w, h } of the whole picture; calm: no bobbing */
  function draw(race, w, h, now, message, calm) {
    size(w, h);
    c.clearRect(0, 0, w, h);
    const p = race.player, floor = h - BAR, mid = w / 2;
    const shake = calm ? 0 : p.v / 66 * Math.sin(now / 38) * 0.8 + (p.grass && p.v > 3 ? Math.sin(now / 21) * 2 : 0);
    const oy = Math.round(shake + (p.brake && p.v > 5 ? 2 : 0) + p.hit * 5), ox = Math.round(-p.steer * 3), S = Math.min(1, w / 300);

    // front wings and bonnet, in the car's colour
    const wingTop = floor - 74 * S + oy;
    c.fillStyle = race.hex;
    c.beginPath(); c.moveTo(-10, floor); c.lineTo(-10, wingTop + 22);
    c.bezierCurveTo(mid - 150 * S, wingTop - 4, mid - 108 * S, wingTop - 6, mid - 84 * S, wingTop + 14 * S);
    c.bezierCurveTo(mid - 40 * S, wingTop + 24 * S, mid + 40 * S, wingTop + 24 * S, mid + 84 * S, wingTop + 14 * S);
    c.bezierCurveTo(mid + 108 * S, wingTop - 6, mid + 150 * S, wingTop - 4, w + 10, wingTop + 22);
    c.lineTo(w + 10, floor); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.28)';
    [-1, 1].forEach((s) => { c.beginPath(); c.ellipse(mid + s * 116 * S, wingTop + 5 * S, 17 * S, 2.6 * S, s * 0.08, 0, 7); c.fill(); });
    c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(0, wingTop + 25 * S, w, 60);

    // dashboard and its five dials
    const dash = floor - 47 * S + oy;
    c.fillStyle = '#17151a';
    c.beginPath(); c.moveTo(-2, floor + 4); c.lineTo(-2, dash + 12); c.quadraticCurveTo(mid - 96 * S, dash + 6, mid - 78 * S, dash);
    c.quadraticCurveTo(mid, dash - 9 * S, mid + 78 * S, dash); c.quadraticCurveTo(mid + 96 * S, dash + 6, w + 2, dash + 12); c.lineTo(w + 2, floor + 4); c.fill();
    c.fillStyle = '#322e36'; c.fillRect(0, Math.round(dash + 16 * S) + 6, w, 1);
    const v = Math.abs(p.v) / 72, dy = dash + 17 * S;
    dial(mid - 62 * S, dy + 3, 9 * S, 0.55); dial(mid + 62 * S, dy + 3, 9 * S, race.time / 60 % 1);
    dial(mid - 36 * S, dy, 12.5 * S, 0.4 + Math.sin(now / 900) * 0.02); dial(mid + 36 * S, dy, 12.5 * S, v);
    dial(mid, dy - 1, 17 * S, p.revs / 10, true);

    // wheel and gloves
    c.save();
    c.translate(mid + ox, floor + 24 * S + oy); c.rotate(p.steer * 0.85);
    const R = 60 * S;
    c.lineCap = 'butt';
    c.strokeStyle = '#08080a'; c.lineWidth = 10 * S; c.beginPath(); c.arc(0, 0, R, 0, 7); c.stroke();
    c.strokeStyle = '#3c3a42'; c.lineWidth = 3 * S; c.beginPath(); c.arc(0, 0, R - 1.5 * S, 0, 7); c.stroke();
    c.fillStyle = '#ffcb05'; c.fillRect(-3 * S, -R - 5 * S, 6 * S, 10 * S);
    c.strokeStyle = '#9b9da3'; c.lineWidth = 7 * S;
    [0.12, Math.PI - 0.12, Math.PI / 2].forEach((a) => { c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * R * 0.95, Math.sin(a) * R * 0.95); c.stroke(); });
    c.fillStyle = '#121215'; c.beginPath(); c.arc(0, 0, 17 * S, 0, 7); c.fill();
    [-1, 1].forEach((s) => {
      c.save(); c.rotate(s * 1.02); c.translate(0, -R); c.scale(S * s, S);
      // four fingers over the rim, a thumb inside it, a cuff and a sleeve
      const blob = (tone, x, y, a, b, turn) => { c.fillStyle = tone; c.beginPath(); c.ellipse(x, y, a, b, turn || 0, 0, 7); c.fill(); };
      c.fillStyle = '#26242c'; c.beginPath(); c.moveTo(4, -13); c.lineTo(17, 8); c.lineTo(52, 2); c.lineTo(40, -30); c.fill();
      blob('#1d1712', 0, -2, 15, 14); blob('#8a5729', 0, -2, 14, 13);
      c.fillStyle = '#6f4522'; c.save(); c.rotate(0.95); c.fillRect(-9, -17, 18, 5); c.restore();
      for (let i = 0; i < 4; i++) { blob('#1d1712', -9 + i * 5.6, 3, 3.6, 8.6); blob('#c98d50', -9 + i * 5.6, 2.4, 2.7, 7.6); blob('#e0aa6c', -9 + i * 5.6, -1, 1.6, 2.6); }
      blob('#1d1712', -13, 6, 4, 8, 0.5); blob('#b57a44', -13, 6, 3, 7, 0.5);
      c.restore();
    });
    c.restore();

    map(race, w);
    bar(race, w, h, now);
    if (message) {
      const fit = Math.max(1, Math.min(message.length < 4 ? 6 : 3, Math.floor((w - 12) / (message.length * 6))));
      type(c, message.toUpperCase(), Math.round(mid - wide(message, fit) / 2), Math.round((h - BAR) * (w < 280 ? 0.34 : 0.2)), fit, RED, '#1a0303');
    }
    return cv;
  }
  return { draw, canvas: cv };
}

/* Third person: numbers, a rev counter like the one on the home page, a map. */
const SVG = 'http://www.w3.org/2000/svg';
function el(name, attrs, parent) {
  const n = document.createElementNS(SVG, name);
  Object.keys(attrs).forEach((k) => n.setAttribute(k, attrs[k]));
  if (parent) parent.appendChild(n);
  return n;
}
export function createBoard(root) {
  const q = (name) => root.querySelector('[data-hud="' + name + '"]');
  const out = { place: q('place'), lap: q('lap'), time: q('time') };

  const dial = el('svg', { viewBox: '0 0 300 300' }, q('dial'));
  el('circle', { cx: 150, cy: 150, r: 149, class: 'race__rim' }, dial);
  el('circle', { cx: 150, cy: 150, r: 139, fill: '#000' }, dial);
  for (let i = 0; i <= 50; i++) {
    const a = (135 + 270 * i / 50) * Math.PI / 180, r = i % 5 ? 124 : 112;
    el('line', { x1: 150 + Math.cos(a) * 133, y1: 150 + Math.sin(a) * 133, x2: 150 + Math.cos(a) * r, y2: 150 + Math.sin(a) * r, stroke: i >= 42 ? '#ff4b1f' : '#fff', 'stroke-width': i % 5 ? 2.5 : 6 }, dial);
    if (i % 10 === 0) el('text', { x: 150 + Math.cos(a) * 90, y: 150 + Math.sin(a) * 90, class: 'dial-num', 'font-size': 30 }, dial).textContent = i / 5;
  }
  const hand = el('path', { d: 'M122 146 L150 143 L276 148 L276 152 L150 157 L122 154 Z', fill: '#ff4b1f' }, dial);
  el('circle', { cx: 150, cy: 150, r: 20, fill: '#000', stroke: '#fff', 'stroke-width': 4 }, dial);
  const speed = el('text', { x: 150, y: 226, class: 'dial-num', 'font-size': 42 }, dial);
  el('text', { x: 150, y: 266, class: 'race__unit' }, dial).textContent = 'mph';

  const map = el('svg', { viewBox: '0 0 220 116' }, q('map')), at = mapper(220, 116, 10);
  const line = (list) => list.map((s, i) => (i ? 'L' : 'M') + at(s).map((v) => v.toFixed(1)).join(' ')).join('');
  el('path', { d: line(track.S) + 'Z', class: 'race__road race__road--edge' }, map);
  el('path', { d: line(track.S) + 'Z', class: 'race__road' }, map);
  const bridge = track.S.slice(track.over - 12, track.over + 13);
  el('path', { d: line(bridge), class: 'race__road race__road--edge' }, map);
  el('path', { d: line(bridge), class: 'race__road' }, map);
  const st = sample(START), a = at({ x: st.x + st.tz * 26, z: st.z - st.tx * 26 }), b = at({ x: st.x - st.tz * 26, z: st.z + st.tx * 26 });
  el('path', { d: 'M' + a + 'L' + b, stroke: '#ff4b1f', 'stroke-width': 3 }, map);
  const dots = [];

  return {
    reset(race) {
      dots.splice(0).forEach((d) => d.n.remove());
      race.rivals.concat(race.player).forEach((o) => dots.push({ o, n: el('circle', { r: o.player ? 6.5 : 4.5, fill: o.hex, stroke: '#fff', 'stroke-width': o.player ? 2.5 : 1.2 }, map) }));
    },
    update(race) {
      const p = race.player;
      out.place.textContent = race.place + '/' + race.cars.length;
      out.lap.textContent = clamp(p.lap, 1, LAPS) + '/' + LAPS;
      out.time.textContent = clockText(race.time);
      speed.textContent = Math.round(Math.abs(p.v) * MPH);
      hand.setAttribute('transform', 'rotate(' + (135 + 27 * p.revs) + ' 150 150)');
      dots.forEach((d) => { const q2 = at(d.o); d.n.setAttribute('cx', q2[0]); d.n.setAttribute('cy', q2[1]); });
    },
  };
}
