/* Every texture is drawn here, in code: 256px squares for the 3D view, shrunk
   to 64px for the pixel view. */

export const LAYER = { white: 0, asphalt: 1, grass: 2, kerb: 3, armco: 4, stone: 5, boards: 6, crowd: 7, check: 8, wheel: 9 };
const N = 256;

let seed = 7;
export function random() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
export function reseed(n) { seed = n; }

function speckle(c, amount, size, tones) {
  for (let i = 0; i < amount; i++) {
    c.fillStyle = tones[Math.floor(random() * tones.length)];
    c.fillRect(Math.floor(random() * N), Math.floor(random() * N), size, size);
  }
}

const PAINT = {
  white(c) { c.fillStyle = '#fff'; c.fillRect(0, 0, N, N); },
  asphalt(c) {
    c.fillStyle = '#56565c'; c.fillRect(0, 0, N, N);
    speckle(c, 5200, 2, ['#4b4b52', '#606067', '#515158', '#66666c']);
    // the darker line everyone drives
    const g = c.createLinearGradient(0, 0, N, 0);
    [[0, 0], [0.2, 0.2], [0.35, 0.05], [0.5, 0.16], [0.65, 0.05], [0.8, 0.2], [1, 0]].forEach((s) => g.addColorStop(s[0], 'rgba(0,0,0,' + s[1] + ')'));
    c.fillStyle = g; c.fillRect(0, 0, N, N);
    c.fillStyle = '#f2f2ee'; c.fillRect(5, 0, 7, N); c.fillRect(N - 12, 0, 7, N);
  },
  grass(c) {
    c.fillStyle = '#4e8f3a'; c.fillRect(0, 0, N, N);
    c.fillStyle = 'rgba(255,255,160,0.10)'; c.fillRect(0, 0, N, N / 2);      // mown stripes
    speckle(c, 3600, 3, ['#478535', '#569940', '#4b8b38', '#5da046', '#427d32']);
  },
  kerb(c) {
    c.fillStyle = '#f4f4f0'; c.fillRect(0, 0, N, N);
    c.fillStyle = '#d5202f'; c.fillRect(0, 0, N, N / 2);
    speckle(c, 500, 3, ['rgba(0,0,0,0.12)']);
  },
  armco(c) {
    c.fillStyle = '#23262b'; c.fillRect(0, 0, N, N);
    for (let r = 0; r < 2; r++) {
      const y = 12 + r * 104;
      ['#8f979f', '#dfe4e8', '#c3cad0', '#8b939b', '#d5dbe0', '#aeb6bd', '#747c84'].forEach((t, i) => { c.fillStyle = t; c.fillRect(0, y + i * 13, N, 13); });
    }
    c.fillStyle = '#5b6168'; c.fillRect(0, 0, 14, N);
    c.fillStyle = '#3d4248'; c.fillRect(14, 0, 4, N);
  },
  stone(c) {
    c.fillStyle = '#6d675f'; c.fillRect(0, 0, N, N);
    for (let r = 0; r < 4; r++) for (let i = -1; i < 3; i++) {
      const v = 128 + random() * 38;
      c.fillStyle = 'rgb(' + v + ',' + (v * 0.95) + ',' + (v * 0.88) + ')';
      c.fillRect(i * 96 + (r % 2) * 48 + 3, r * 64 + 3, 90, 58);
      c.fillStyle = 'rgba(255,255,255,0.16)';
      c.fillRect(i * 96 + (r % 2) * 48 + 3, r * 64 + 3, 90, 5);
    }
    speckle(c, 900, 3, ['rgba(0,0,0,0.12)', 'rgba(255,255,255,0.1)']);
  },
  boards(c) {
    [['VOTEHOUND', '#c2185a', '#fff'], ['ENDORSEMENTS', '#ffcb05', '#000'], ['SYSMON', '#0095d3', '#000'], ['JITLAN', '#000', '#fff']].forEach((b, i) => {
      c.fillStyle = b[1]; c.fillRect(0, i * 64, N, 64);
      c.fillStyle = b[2];
      c.font = '900 40px Anybody, "Arial Black", sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.save(); c.translate(N / 2, i * 64 + 34);
      c.scale(Math.min(1, 236 / c.measureText(b[0]).width), 1);
      c.fillText(b[0], 0, 0); c.restore();
    });
  },
  crowd(c) {
    c.fillStyle = '#22242c'; c.fillRect(0, 0, N, N);
    const coats = ['#23a455', '#c2185a', '#0095d3', '#ffcb05', '#a5dcc4', '#ff4b1f', '#f4f4f0', '#3b3f52'];
    const skin = ['#f0c39c', '#c98d62', '#8d5a3a', '#e2ab82', '#5f3b26'];
    for (let r = 0; r < 4; r++) for (let i = 0; i < 9; i++) {
      const x = i * 28 + 6 + random() * 8, y = r * 64 + 8 + random() * 8;
      c.fillStyle = coats[Math.floor(random() * coats.length)]; c.fillRect(x, y + 20, 22, 36);
      c.fillStyle = skin[Math.floor(random() * skin.length)]; c.fillRect(x + 4, y + 2, 14, 17);
      c.fillStyle = ['#1d1512', '#5a3a1f', '#c9a15a', '#23a455'][Math.floor(random() * 4)]; c.fillRect(x + 3, y, 16, 6);
    }
  },
  check(c) {
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { c.fillStyle = (i + j) % 2 ? '#fff' : '#0b0b0b'; c.fillRect(i * 32, j * 32, 32, 32); }
  },
  wheel(c) {      // five fat spokes with a dark tyre around them
    c.fillStyle = '#131316'; c.fillRect(0, 0, N, N);
    c.translate(N / 2, N / 2);
    c.fillStyle = '#d9dde1'; c.beginPath(); c.arc(0, 0, 86, 0, 7); c.fill();
    c.fillStyle = '#1b1c20'; c.beginPath(); c.arc(0, 0, 76, 0, 7); c.fill();
    c.fillStyle = '#c9ced3';
    for (let i = 0; i < 5; i++) {
      c.rotate(Math.PI * 2 / 5);
      c.beginPath(); c.moveTo(-13, 0); c.lineTo(-23, -80); c.quadraticCurveTo(0, -90, 23, -80); c.lineTo(13, 0); c.fill();
    }
    c.fillStyle = '#25262b'; c.beginPath(); c.arc(0, 0, 20, 0, 7); c.fill();
    c.fillStyle = '#eceff1'; c.beginPath(); c.arc(0, 0, 11, 0, 7); c.fill();
  },
};

export function drawTextures(size) {
  reseed(7);
  return Object.keys(LAYER).map((name) => {
    const big = document.createElement('canvas');
    big.width = big.height = N;
    const c = big.getContext('2d');
    PAINT[name](c);
    if (size === N) return big;
    const small = document.createElement('canvas'), s = small.getContext('2d');
    small.width = small.height = size;
    s.imageSmoothingQuality = 'high';
    s.drawImage(big, 0, 0, size, size);
    return small;
  });
}

/* Sky, 360 degrees around and from the horizon (bottom) up to overhead (top). */
export const SKIES = {
  day:  { sky: ['#2c7fd0', '#6fb4ea', '#d5ecf7'], hills: ['#9db9cc', '#7fa294', '#5c8a5e'], cloud: '255,255,255',
          sun: [0.55, 0.62, 0.42], light: [1.75, 1.6, 1.32], up: [0.62, 0.74, 0.92], down: [0.30, 0.34, 0.22], fog: '#cfe5f0', thick: 0.0016, night: 0 },
  dusk: { sky: ['#14123f', '#4a2f8f', '#f58a5c'], hills: ['#6d4a8c', '#463574', '#262452'], cloud: '255,160,140',
          sun: [-0.6, 0.30, 0.72], light: [0.95, 0.5, 0.42], up: [0.34, 0.32, 0.66], down: [0.16, 0.12, 0.24], fog: '#8a5a8a', thick: 0.0022, night: 1 },
  doom: { sky: ['#2a0f0c', '#7a2a16', '#d9772e'], hills: ['#7c4a35', '#563226', '#33201b'], cloud: '60,20,12',
          sun: [0.5, 0.6, 0.4], light: [1, 1, 1], up: [1, 1, 1], down: [1, 1, 1], fog: '#1c100c', thick: 0, night: 0 },
};

export function drawSky(name, w, h) {
  const def = SKIES[name], cv = document.createElement('canvas'), c = cv.getContext('2d');
  cv.width = w; cv.height = h;
  reseed(23);
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, def.sky[0]); g.addColorStop(0.55, def.sky[1]); g.addColorStop(0.95, def.sky[2]);
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  if (def.night) for (let i = 0; i < 260; i++) { c.fillStyle = 'rgba(255,255,255,' + (0.3 + random() * 0.6) + ')'; const s = w / 1400; c.fillRect(random() * w, random() * h * 0.55, s, s); }
  // clouds: rows of flat-bottomed puffs
  for (let i = 0; i < 26; i++) {
    const x = random() * w, y = h * (0.28 + random() * 0.44), s = h * (0.02 + random() * 0.035);
    c.fillStyle = 'rgba(' + def.cloud + ',' + (0.35 + random() * 0.4) + ')';
    for (let j = 0; j < 9; j++) {
      const px = x + (j - 4) * s * 1.5, r = s * (1.4 - Math.abs(j - 4) * 0.22) * (0.7 + random() * 0.6);
      [-w, 0, w].forEach((o) => { c.beginPath(); c.ellipse(px + o, y, r * 1.5, r * 0.6, 0, Math.PI, 0); c.fill(); });
    }
  }
  // three ranges of hills; whole waves only, so the ends meet
  def.hills.forEach((tone, n) => {
    const waves = [3 + n, 7 + n * 2, 17 + n * 5, 41, 83].map((f, i) => [f, random() * 6.3, [1, 0.6, 0.35, 0.13, 0.07][i]]);
    c.fillStyle = tone; c.beginPath(); c.moveTo(0, h);
    for (let x = 0; x <= w; x++) {
      let v = 0;
      waves.forEach((f) => { v += (n < 2 ? 1 - 2 * Math.abs(Math.sin(x / w * Math.PI * f[0] + f[1])) : Math.sin(x / w * 2 * Math.PI * f[0] + f[1])) * f[2]; });
      c.lineTo(x, h * ([0.86, 0.915, 0.965][n] - v * [0.045, 0.028, 0.012][n]));
    }
    c.lineTo(w, h); c.fill();
  });
  return cv;
}
