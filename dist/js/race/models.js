/* Geometry, all built in code. One vertex layout for everything:
   position 3, normal 3, uv 2, texture layer 1, colour 3, finish 1, paint 1.
   finish: 0 matt, above 0 glossy, below 0 glows. paint: 1 takes the car's colour. */
import { track, sample, place, index, clamp, lerp, smooth, HALF, START } from './track.js';
import { LAYER, random, reseed } from './textures.js';

export const FLOATS = 14;

export function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

class Mesh {
  constructor() { this.v = []; }
  vert(p, n, uv, m) { this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1], m.layer || 0, m.rgb[0], m.rgb[1], m.rgb[2], m.finish || 0, m.paint || 0); }
  /* corners in order; the normal follows from them unless given */
  quad(p, m, uv, normals) {
    uv = uv || [[0, 0], [1, 0], [1, 1], [0, 1]];
    let n = normals;
    if (!n) { const f = normal(p[0], p[1], p[2], p[3]); n = [f, f, f, f]; }
    [0, 1, 2, 0, 2, 3].forEach((i) => this.vert(p[i], n[i], uv[i], m));
  }
  box(x0, y0, z0, x1, y1, z1, m) {
    const P = (x, y, z) => [x ? x1 : x0, y ? y1 : y0, z ? z1 : z0];
    this.quad([P(0, 0, 1), P(1, 0, 1), P(1, 1, 1), P(0, 1, 1)], m);
    this.quad([P(1, 0, 0), P(0, 0, 0), P(0, 1, 0), P(1, 1, 0)], m);
    this.quad([P(1, 0, 1), P(1, 0, 0), P(1, 1, 0), P(1, 1, 1)], m);
    this.quad([P(0, 0, 0), P(0, 0, 1), P(0, 1, 1), P(0, 1, 0)], m);
    this.quad([P(0, 1, 1), P(1, 1, 1), P(1, 1, 0), P(0, 1, 0)], m);
    this.quad([P(0, 0, 0), P(1, 0, 0), P(1, 0, 1), P(0, 0, 1)], m);
  }
  /* a grid of points [row][column], shaded smooth; look(row, column) gives each face its material */
  loft(g, look, flip) {
    const R = g.length, C = g[0].length;
    const n = g.map((row, r) => row.map((p, c) => {
      const a = g[Math.max(r - 1, 0)][c], b = g[Math.min(r + 1, R - 1)][c], d = row[Math.max(c - 1, 0)], e = row[Math.min(c + 1, C - 1)];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [e[0] - d[0], e[1] - d[1], e[2] - d[2]];
      return unit(flip ? cross(w, u) : cross(u, w));
    }));
    for (let r = 0; r < R - 1; r++) for (let c = 0; c < C - 1; c++) {
      const m = look(r, c);
      if (!m) continue;
      this.quad([g[r][c], g[r + 1][c], g[r + 1][c + 1], g[r][c + 1]], m, null, m.flat ? null : [n[r][c], n[r + 1][c], n[r + 1][c + 1], n[r][c + 1]]);
    }
  }
  data() { return new Float32Array(this.v); }
}

function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function unit(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
function normal(a, b, c, d) { return unit(cross([c[0] - a[0], c[1] - a[1], c[2] - a[2]], [d[0] - b[0], d[1] - b[1], d[2] - b[2]])); }

/* --- The 911 --------------------------------------------------------------- */
// z runs from the tail (-2.12) to the nose (+2.12).
const AXLE = [1.2, -1.14], ARCH = 0.39, WHEEL = 0.33;
function curve(points) {      // smooth through [z, value], z descending or ascending
  return (z) => {
    let i = 0;
    while (i < points.length - 2 && z > points[i + 1][0]) i++;
    const p = (j) => points[clamp(j, 0, points.length - 1)], a = p(i), b = p(i + 1), t = clamp((z - a[0]) / (b[0] - a[0]), 0, 1);
    const m0 = (b[1] - p(i - 1)[1]) / (b[0] - p(i - 1)[0] || 1) * (b[0] - a[0]), m1 = (p(i + 2)[1] - a[1]) / (p(i + 2)[0] - a[0] || 1) * (b[0] - a[0]);
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * a[1] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * b[1] + (t3 - t2) * m1;
  };
}
const width = curve([[-2.12, 0.66], [-1.98, 0.8], [-1.6, 0.9], [-1.14, 0.94], [-0.6, 0.87], [0, 0.835], [0.6, 0.84], [1.2, 0.865], [1.7, 0.81], [1.98, 0.68], [2.12, 0.5]]);
const wing = curve([[-2.12, 0.6], [-1.95, 0.74], [-1.6, 0.85], [-1.14, 0.9], [-0.6, 0.88], [0, 0.87], [0.6, 0.875], [1.2, 0.87], [1.62, 0.8], [1.95, 0.64], [2.12, 0.46]]);
const deck = curve([[-2.12, 0.58], [-1.95, 0.76], [-1.6, 0.88], [-1.14, 0.96], [-0.6, 0.95], [0, 0.95], [0.6, 0.92], [0.95, 0.86], [1.4, 0.75], [1.8, 0.62], [2.0, 0.53], [2.12, 0.44]]);
const sill = curve([[-2.12, 0.36], [-1.9, 0.25], [-1.5, 0.2], [0, 0.2], [1.5, 0.2], [1.95, 0.22], [2.12, 0.28]]);
const roof = curve([[-1.86, 0.84], [-1.5, 1.0], [-1.1, 1.14], [-0.6, 1.25], [-0.15, 1.295], [0.22, 1.265], [0.42, 1.19], [0.7, 1.02], [0.98, 0.85]]);
const roofHalf = curve([[-1.86, 0.46], [-1.1, 0.54], [-0.6, 0.575], [0.1, 0.575], [0.42, 0.56], [0.98, 0.64]]);
const cabinHalf = curve([[-1.86, 0.52], [-1.1, 0.68], [-0.6, 0.76], [0.2, 0.765], [0.6, 0.755], [0.98, 0.7]]);

const COAT = { rgb: [1, 1, 1], paint: 1, finish: 0.55 }, BLACK = { rgb: rgb('#101013'), finish: 0.1 };
const GLASS = { rgb: rgb('#10151b'), finish: 0.9 }, CHROME = { rgb: rgb('#c9ced2'), finish: 0.5 };
const LAMP = { rgb: rgb('#fff6d8'), finish: -1.5 };
export const TAIL = { rgb: rgb('#ff1b22'), finish: -0.75 };

function stations(from, to, n, extra) {
  const z = [];
  for (let i = 0; i <= n; i++) z.push(lerp(from, to, i / n));
  return z.concat(extra || []).sort((a, b) => a - b).filter((v, i, a) => !i || v - a[i - 1] > 0.004);
}

export function buildCar() {
  const m = new Mesh();
  const arches = [];
  AXLE.forEach((a) => { for (let i = -5; i <= 5; i++) arches.push(a + ARCH * Math.sin(i / 5 * Math.PI / 2)); });
  const zs = stations(-2.12, 2.12, 40, arches);
  const skirt = (z) => {
    let y = sill(z) + 0.05;
    AXLE.forEach((a) => { const d = Math.abs(z - a); if (d < ARCH) y = Math.max(y, WHEEL + Math.sqrt(ARCH * ARCH - d * d)); });
    return y;
  };
  [1, -1].forEach((side) => {
    // columns: centre underneath, out along the floor, up the flank, over the wing, to the centre of the lid
    const g = zs.map((z) => {
      const w = width(z), t = wing(z), d = deck(z), b = skirt(z), mid = Math.max(b + 0.01, lerp(sill(z), t, 0.55)), top = Math.max(mid + 0.01, t - 0.1);
      return [[0, sill(z), z], [w * 0.7, sill(z), z], [w * 0.97, b, z], [w, mid, z], [w * 0.975, top, z], [w * 0.88, Math.max(top, t - 0.022), z], [w * 0.74, Math.max(top, t + 0.004), z],
        [w * 0.6, lerp(t, d, 0.5) - 0.004, z], [w * 0.36, d - 0.008, z], [0, d, z]].map((p) => [p[0] * side, p[1], p[2]]);
    });
    m.loft(g, (r, c) => (c < 2 ? BLACK : COAT), side > 0);

    // close the nose and the tail
    [g[0], g[g.length - 1]].forEach((end, i) => {
      const n = [0, 0, i ? 1 : -1], z = end[0][2];
      for (let c = 1; c < 9; c++) m.quad([end[c], end[c + 1], [0, end[c + 1][1], z], [0, end[c][1], z]], c < 2 ? BLACK : COAT, null, [n, n, n, n]);
    });

    // the cabin
    const cz = stations(-1.86, 0.98, 34);
    const cab = cz.map((z) => {
      const y0 = Math.min(wing(z), deck(z)) - 0.05, y1 = roof(z), hi = roofHalf(z), lo = cabinHalf(z), base = Math.max(y0, Math.min(deck(z) - 0.01, y1 - 0.02));
      const at = (t) => [lerp(lo, hi, t), lerp(base, y1 - 0.045, t), z];
      return [[lo + 0.01, y0, z], at(0), at(0.14), at(0.84), [hi * 0.97, y1 - 0.03, z], [hi * 0.82, y1 - 0.006, z], [hi * 0.4, y1, z], [0, y1 + 0.004, z]].map((p) => [p[0] * side, p[1], p[2]]);
    });
    m.loft(cab, (r, c) => {
      const z = (cz[r] + cz[r + 1]) / 2;
      if (c === 2 && z < 0.55 && z > -1.18 && Math.abs(z + 0.42) > 0.035) return GLASS;       // side windows, one pillar
      if (c >= 5 && z > 0.36 && z < 0.93) return GLASS;                                        // windscreen
      if (c >= 5 && z < -0.72 && z > -1.42) return GLASS;                                      // rear window
      if (c >= 6 && z <= -1.42 && Math.round(z * 24) % 2) return BLACK;                        // engine lid grille
      return COAT;
    }, side > 0);

    // round lamps, leaned back on the wings
    const L = [side * 0.59, 0.66, 1.80], ring = 16;
    for (let i = 0; i < ring; i++) {
      const a = i / ring * Math.PI * 2, b = (i + 1) / ring * Math.PI * 2;
      const at = (r, t, push) => { const u = Math.cos(t) * r, v = Math.sin(t) * r; return [L[0] + u, L[1] + v * 0.88 + push * 0.45, L[2] - v * 0.47 + push * 0.9]; };
      const back = at(0.15, a, -0.22), back2 = at(0.15, b, -0.22);
      m.quad([back, back2, at(0.137, b, 0.03), at(0.137, a, 0.03)], COAT);
      m.quad([at(0.137, a, 0.03), at(0.137, b, 0.03), at(0.112, b, 0.04), at(0.112, a, 0.04)], CHROME);
      m.quad([at(0.112, a, 0.04), at(0.112, b, 0.04), at(0, b, 0.065), at(0, a, 0.065)], LAMP);
    }
    // bumpers' black corners, indicators, exhausts, mirrors
    m.box(side * 0.5 - 0.1, 0.4, 1.95, side * 0.5 + 0.1, 0.45, 2.075, { rgb: rgb('#ff8a1f'), finish: -0.5 });
    m.box(side * 0.42 - 0.05, 0.25, -2.16, side * 0.42 + 0.05, 0.32, -1.95, CHROME);
    m.box(Math.min(side * 0.8, side * 0.98), 0.9, 0.52, Math.max(side * 0.8, side * 0.98), 1.0, 0.62, COAT);
    // door shut lines and handle
    [[0.5, 0.012], [-0.5, 0.012]].forEach((q) => {
      const w = width(q[0]) + 0.004;
      m.quad([[side * w, 0.32, q[0] - q[1]], [side * w, 0.32, q[0] + q[1]], [side * w * 0.985, 0.78, q[0] + q[1]], [side * w * 0.985, 0.78, q[0] - q[1]]], BLACK);
    });
    m.box(Math.min(side * 0.82, side * 0.855), 0.71, -0.42, Math.max(side * 0.82, side * 0.855), 0.735, -0.24, BLACK);
  });
  // grille slot, number plates, tail light strip, ducktail
  m.box(-0.36, 0.3, 2.0, 0.36, 0.36, 2.125, BLACK);
  m.box(-0.62, 0.34, -2.135, 0.62, 0.4, -2.0, BLACK);
  m.box(-0.2, 0.415, -2.14, 0.2, 0.515, -2.05, { rgb: rgb('#f4f4f0') });
  m.box(-0.66, 0.53, -2.13, 0.66, 0.615, -1.98, TAIL);
  const tail = [];
  for (let i = 0; i <= 12; i++) {
    const x = lerp(-0.76, 0.76, i / 12), e = Math.abs(x) / 0.76, up = 0.945 - e ** 4 * 0.13;
    tail.push([[x, 0.83, -1.5], [x, 0.875, -1.78], [x, up, -2.06], [x, up - 0.03, -2.075], [x, 0.7, -1.98]]);
  }
  m.loft(tail, (r, c) => (c === 3 ? BLACK : COAT));
  return m.data();
}

export function buildWheel() {
  const m = new Mesh(), tyre = { rgb: rgb('#17171a') }, face = { rgb: [1, 1, 1], layer: LAYER.wheel, finish: 0.25 }, n = 22, w = 0.115;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, P = (t, x, r) => [x, Math.sin(t) * r, Math.cos(t) * r];
    const uv = (t, r) => [0.5 + Math.cos(t) * r / WHEEL * 0.5, 0.5 + Math.sin(t) * r / WHEEL * 0.5];
    const up = [P(a, 0, 1), P(b, 0, 1)];
    m.quad([P(a, -w, WHEEL), P(b, -w, WHEEL), P(b, w, WHEEL), P(a, w, WHEEL)], tyre, null, [up[0], up[1], up[1], up[0]]);
    [1, -1].forEach((s) => m.quad([P(a, s * w, WHEEL), P(b, s * w, WHEEL), P(b, s * w, 0), P(a, s * w, 0)], face, [uv(a, WHEEL), uv(b, WHEEL), uv(b, 0), uv(a, 0)], [[s, 0, 0], [s, 0, 0], [s, 0, 0], [s, 0, 0]]));
  }
  return m.data();
}
export const HUBS = [[0.755, WHEEL, AXLE[0]], [-0.755, WHEEL, AXLE[0]], [0.81, WHEEL, AXLE[1]], [-0.81, WHEEL, AXLE[1]]];

/* --- Trees ------------------------------------------------------------------ */
function tree(m, x, y, z, size, kind, tones) {
  const bark = { rgb: rgb('#5b4130') }, spin = random() * 6;
  const cone = (y0, y1, r0, r1, n, mat, lumpy) => {
    for (let i = 0; i < n; i++) {
      const a = spin + i / n * Math.PI * 2, b = spin + (i + 1) / n * Math.PI * 2, P = (t, r, h) => [x + Math.cos(t) * r, h, z + Math.sin(t) * r];
      m.quad([P(b, r0, y0), P(a, r0, y0), P(a, r1, y1), P(b, r1, y1)], mat(i));
    }
  };
  const h = 7 * size, leaf = (i) => ({ rgb: tones[i % tones.length] });
  if (kind) {            // fir: three stacked skirts
    cone(y - 0.3, y + h * 0.2, 0.22 * size, 0.2 * size, 5, () => bark);
    cone(y + h * 0.14, y + h * 0.56, 1.9 * size, 0.55 * size, 8, leaf);
    cone(y + h * 0.4, y + h * 0.8, 1.45 * size, 0.35 * size, 8, leaf);
    cone(y + h * 0.66, y + h * 1.12, 1.0 * size, 0, 8, leaf);
  } else {               // broadleaf: a faceted ball on a trunk
    cone(y - 0.3, y + h * 0.45, 0.26 * size, 0.17 * size, 6, () => bark);
    const c = [0.36, 0.5, 0.68, 0.86, 0.98], r = [0.9, 2.05, 2.35, 1.6, 0].map((v) => v * size);
    for (let i = 0; i < 4; i++) cone(y + h * c[i], y + h * c[i + 1], r[i], r[i + 1], 9, (j) => leaf(j + i));
  }
}
const FIR = ['#24583a', '#2b6641', '#1f4e34'].map(rgb), LEAF = ['#4f8f34', '#5da03c', '#447f2d', '#69ab45'].map(rgb), GOLD = ['#d9902a', '#e5a336', '#c97b22'].map(rgb);
export function buildTree(kind) {
  const m = new Mesh();
  reseed(5);
  tree(m, 0, 0, 0, 1, kind === 1, kind === 1 ? FIR : kind === 2 ? GOLD : LEAF);
  return m.data();
}

function plantTrees() {
  const list = [], b = 380;
  reseed(91);
  for (let tries = 0; tries < 2600 && list.length < 300; tries++) {
    const x = lerp(-b, b + 130, random()), z = lerp(-250, 270, random());
    const clear = track.S.every((s) => Math.hypot(s.x - x, s.z - z) > 17.5);
    if (!clear || list.some((t) => Math.hypot(t.x - x, t.z - z) < 6)) continue;
    // woods on one side, scattered trees on the other
    if (Math.sin(x / 46) + Math.cos(z / 38) < -0.1 && random() < 0.75) continue;
    const st = place(START, 0);
    if (Math.hypot(st.x - x, st.z - z) < 62) continue;
    list.push({ x, z, size: 0.8 + random() * 0.75, kind: random() < 0.55 ? 1 : random() < 0.8 ? 0 : 2 });
  }
  return list;
}
export const TREES = plantTrees();
export function buildForest() {
  const m = new Mesh();
  reseed(5);
  TREES.forEach((t) => tree(m, t.x, 0, t.z, t.size, t.kind === 1, t.kind === 1 ? FIR : t.kind === 2 ? GOLD : LEAF));
  return m.data();
}

/* --- The circuit ------------------------------------------------------------ */
export function buildWorld() {
  const m = new Mesh(), { S, count, step } = track, W = { rgb: [1, 1, 1] };
  const mat = (layer, tone, finish) => ({ rgb: tone || [1, 1, 1], layer, finish: finish || 0 });
  const grass = mat(LAYER.grass), road = mat(LAYER.asphalt, null, 0.04), kerb = mat(LAYER.kerb), rail = mat(LAYER.armco, null, 0.2), stone = mat(LAYER.stone), boards = mat(LAYER.boards);
  const at = (i, d, y) => { const s = S[index(i)]; return [s.x - s.tz * d, s.y + (y || 0), s.z + s.tx * d]; };
  const drop = (i, d, y) => { const p = at(i, d); return [p[0], y, p[2]]; };

  const up = [0, 1, 0], ups = [up, up, up, up];
  // open country
  for (let x = -900; x < 1000; x += 100) for (let z = -900; z < 900; z += 100) {
    m.quad([[x, -0.12, z + 100], [x + 100, -0.12, z + 100], [x + 100, -0.12, z], [x, -0.12, z]], mat(LAYER.grass, [0.92, 0.95, 0.88]), [[0, 10], [10, 10], [10, 0], [0, 0]], ups);
  }

  for (let i = 0; i < count; i++) {
    const a = S[i], b = S[index(i + 1)], j = i + 1, high = Math.max(a.y, b.y) > 0.25, bridge = a.over < 19.5;
    const v0 = i * step / 14, v1 = j * step / 14;
    m.quad([at(i, HALF), at(i, -HALF), at(j, -HALF), at(j, HALF)], road, [[1, v0], [0, v0], [0, v1], [1, v1]], ups);
    [1, -1].forEach((side) => {
      const order = (q) => (side > 0 ? q : [q[1], q[0], q[3], q[2]]);
      // kerbs on the bends, grass, then the barrier
      const bend = Math.max(Math.abs(a.k), Math.abs(b.k)) > 0.0062, inner = bend ? HALF + 1.1 : HALF;
      if (bend) m.quad(order([at(i, side * (HALF + 1.1), 0.09), at(i, side * HALF, 0.01), at(j, side * HALF, 0.01), at(j, side * (HALF + 1.1), 0.09)]), kerb, order([[1, i / 2], [0, i / 2], [0, j / 2], [1, j / 2]]), ups);
      const g = high ? mat(LAYER.stone, [0.8, 0.8, 0.82]) : grass;
      m.quad(order([at(i, side * a.edge), at(i, side * inner), at(j, side * inner), at(j, side * b.edge)]), g,
        order([[a.edge / 10, i * step / 10], [inner / 10, i * step / 10], [inner / 10, j * step / 10], [b.edge / 10, j * step / 10]]), ups);
      const sign = !high && side * a.k < -0.0045 && a.under > 40;       // hoardings on the outside of the bends
      const tall = sign ? 1.25 : 0.95, face = sign ? boards : high ? stone : rail;
      const p = [at(i, side * a.edge, -0.1), at(j, side * b.edge, -0.1), at(j, side * b.edge, tall), at(i, side * a.edge, tall)];
      let uv = [[i * step / 3, 1], [j * step / 3, 1], [j * step / 3, 0], [i * step / 3, 0]];
      if (sign) {     // one board every four samples
        const n = Math.floor(i / 4) % 4, u0 = (i % 4) / 4, u1 = u0 + 0.25, t = n / 4 + 0.004, bt = n / 4 + 0.246, f = side > 0 ? (u) => 1 - u : (u) => u;
        uv = [[f(u0), bt], [f(u1), bt], [f(u1), t], [f(u0), t]];
      }
      const inward = [a.tz * side, 0, -a.tx * side], outward = inward.map((n) => -n);
      const back = sign ? mat(LAYER.white, [0.25, 0.25, 0.27]) : face;
      const q = [p[0], p[1], p[2], p[3]];
      m.quad(q, face, uv, [inward, inward, inward, inward]);
      const out = (pt) => [pt[0] - inward[0] * 0.18, pt[1], pt[2] - inward[2] * 0.18];
      m.quad([out(p[0]), out(p[1]), out(p[2]), out(p[3])], back, uv, [outward, outward, outward, outward]);
      m.quad([p[3], p[2], out(p[2]), out(p[3])], sign ? back : mat(LAYER.white, [0.72, 0.74, 0.76]), null, ups);

      // raised road: stone walls down to the ground, or the side of the bridge
      if (high) {
        const e0 = side * (a.edge + 0.18), e1 = side * (b.edge + 0.18), foot = (h) => (bridge ? h - 1.1 : -0.12);
        const top0 = at(i, e0, 0), top1 = at(j, e1, 0);
        m.quad([drop(i, e0, foot(a.y)), drop(j, e1, foot(b.y)), top1, top0], bridge ? mat(LAYER.stone, [0.92, 0.9, 0.88]) : stone,
          [[i * step / 6, (a.y - foot(a.y)) / 6], [j * step / 6, (b.y - foot(b.y)) / 6], [j * step / 6, 0], [i * step / 6, 0]], [outward, outward, outward, outward]);
      }
    });
    if (bridge) m.quad([at(i, -a.edge, -1.1), at(i, a.edge, -1.1), at(j, b.edge, -1.1), at(j, -b.edge, -1.1)], mat(LAYER.stone, [0.6, 0.58, 0.56]), [[0, i / 2], [2, i / 2], [2, j / 2], [0, j / 2]]);
    // the two walls that hold the bridge up
    if (bridge !== (b.over < 19.5)) {
      const k = j, s = S[index(j)], n = bridge ? [-a.tx, 0, -a.tz] : [a.tx, 0, a.tz];
      m.quad([drop(k, -s.edge, -0.12), drop(k, s.edge, -0.12), at(k, s.edge), at(k, -s.edge)], stone, [[0, 1.2], [2.8, 1.2], [2.8, 0], [0, 0]], [n, n, n, n]);
    }
  }

  // start: painted line, gantry, grandstand
  const L = sample(START), put = (d, y, along) => [L.x - L.tz * d + L.tx * along, y, L.z + L.tx * d + L.tz * along];
  m.quad([put(HALF - 0.6, 0.02, -1), put(-HALF + 0.6, 0.02, -1), put(-HALF + 0.6, 0.02, 1), put(HALF - 0.6, 0.02, 1)], mat(LAYER.check), [[1.6, 0], [0, 0], [0, 0.25], [1.6, 0.25]], ups);
  const beam = (d0, d1, y0, y1, a0, a1, mt, uv) => {
    const c = [[d0, y0], [d1, y0], [d1, y1], [d0, y1]], f = c.map((q) => put(q[0], q[1], a0)), k = c.map((q) => put(q[0], q[1], a1));
    m.quad([f[1], f[0], f[3], f[2]], mt, uv); m.quad(k, mt, uv);
    m.quad([f[3], k[3], k[2], f[2]], mt, uv); m.quad([f[0], f[1], k[1], k[0]], mt, uv);
    m.quad([f[0], k[0], k[3], f[3]], mt, uv); m.quad([k[1], f[1], f[2], k[2]], mt, uv);
  };
  const dark = { rgb: rgb('#1a1b20') };
  beam(-10.2, -9.8, 0, 7.4, -0.2, 0.2, dark); beam(9.8, 10.2, 0, 7.4, -0.2, 0.2, dark);
  beam(-10.2, 10.2, 5.7, 7.4, -0.3, 0.3, mat(LAYER.check), [[5, 0.375], [0, 0.375], [0, 0], [5, 0]]);

  // grandstand on the left of the straight, six rows deep
  for (let r = 0; r < 6; r++) {
    const d = -17.5 - r * 1.3, y = 1.3 + r * 0.95, Q = (a, h, dd) => put(dd, h, a);
    for (let a = -30; a < 30; a += 10) {
      m.quad([Q(a, y, d), Q(a + 10, y, d), Q(a + 10, y + 1.35, d), Q(a, y + 1.35, d)], mat(LAYER.crowd), [[0, 0.25 + (r % 4) / 4], [3, 0.25 + (r % 4) / 4], [3, (r % 4) / 4], [0, (r % 4) / 4]]);
      m.quad([Q(a, y, d), Q(a + 10, y, d), Q(a + 10, y, d + 1.3), Q(a, y, d + 1.3)], { rgb: [0.45, 0.46, 0.5] }, null, ups);
    }
  }
  m.quad([put(-16.2, 0, -30), put(-16.2, 0, 30), put(-16.2, 1.3, 30), put(-16.2, 1.3, -30)], boards, [[0, 0.996], [6, 0.996], [6, 0.754], [0, 0.754]]);
  beam(-26.2, -25.6, 0, 9.6, -30, 30, dark);
  const lid = [put(-14.6, 9.0, -31), put(-14.6, 9.0, 31), put(-26.4, 9.9, 31), put(-26.4, 9.9, -31)];
  m.quad(lid, { rgb: rgb('#ff4b1f') }, null, ups); m.quad(lid.map((p) => [p[0], p[1] - 0.12, p[2]]), { rgb: [0.5, 0.5, 0.52] }, null, ups.map(() => [0, -1, 0]));
  [-29, -10, 10, 29].forEach((a) => beam(-15.2, -14.9, 0, 9, a - 0.15, a + 0.15, dark));
  return m.data();
}
