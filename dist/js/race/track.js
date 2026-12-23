/* The circuit: an offset figure eight, big lobe and small lobe, with a bridge
   where it crosses itself. Units are metres. Everything downstream (the road
   mesh, the physics, the rivals, the map) reads the samples made here. */

// [x, z], driven in this order. The road passes the origin twice.
const POINTS = [
  [0, 0], [78, 66], [160, 122], [262, 142], [352, 108], [392, 22], [362, -76],
  [276, -122], [180, -110], [88, -74],
  [0, 0], [-76, 62], [-128, 122], [-196, 142], [-256, 104], [-270, 30],
  [-230, -40], [-150, -78], [-72, -58],
];
const STEP = 3;                 // about one sample every 3 m
export const HALF = 7;          // half the width of the asphalt
const SHOULDER = 7;             // grass between asphalt and barrier
const RISE = 7.4;               // bridge deck height
const FLAT = 24, RAMP = 74;     // level stretch either side of the crossing, then the ramps

export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smooth(a, b, v) { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
export function wrapAngle(a) { return a - Math.PI * 2 * Math.round(a / (Math.PI * 2)); }

function spline(p0, p1, p2, p3, t) {   // Catmull-Rom
  return [0, 1].map((k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t
    + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t
    + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t));
}

function build() {
  const n = POINTS.length, fine = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < 60; j++) {
    fine.push(spline(POINTS[(i + n - 1) % n], POINTS[i], POINTS[(i + 1) % n], POINTS[(i + 2) % n], j / 60));
  }
  const at = [0];
  for (let i = 1; i <= fine.length; i++) {
    const a = fine[i - 1], b = fine[i % fine.length];
    at.push(at[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = at[fine.length], count = Math.round(length / STEP), step = length / count;
  const x = [], z = [];
  for (let i = 0, f = 0; i < count; i++) {
    while (at[f + 1] < i * step) f++;
    const t = (i * step - at[f]) / (at[f + 1] - at[f]), a = fine[f], b = fine[(f + 1) % fine.length];
    x.push(lerp(a[0], b[0], t)); z.push(lerp(a[1], b[1], t));
  }
  const S = [], w = (i) => (i % count + count) % count;
  for (let i = 0; i < count; i++) {
    const dx = x[w(i + 1)] - x[w(i - 1)], dz = z[w(i + 1)] - z[w(i - 1)], l = Math.hypot(dx, dz);
    S.push({ x: x[i], z: z[i], tx: dx / l, tz: dz / l, yaw: Math.atan2(dx, dz), y: 0, k: 0, edge: HALF + SHOULDER });
  }
  // curvature, positive to the right
  const raw = S.map((_, i) => -wrapAngle(S[w(i + 2)].yaw - S[w(i - 2)].yaw) / (4 * step));
  S.forEach((s, i) => { let k = 0; for (let j = -4; j <= 4; j++) k += raw[w(i + j)]; s.k = k / 9; });

  // The second pass over the origin takes the bridge.
  let under = 0, over = 0, best = 1e9;
  for (let i = Math.round(count * 0.3); i < count * 0.8; i++) {
    const d = Math.hypot(S[i].x, S[i].z);
    if (d < best) { best = d; over = i; }
  }
  S.forEach((s, i) => {
    let d = Math.abs(i - over); d = Math.min(d, count - d) * step;
    s.over = d;
    s.y = RISE * (1 - smooth(FLAT, FLAT + RAMP, d));
    s.edge = lerp(HALF + SHOULDER, HALF + 1.6, 1 - smooth(FLAT + RAMP * 0.75, FLAT + RAMP * 1.25, d));
    let u = Math.min(i, count - i) * step;
    s.under = u;
    s.edge = Math.min(s.edge, lerp(HALF + 3, HALF + SHOULDER, smooth(26, 60, u)));
  });
  return { S, count, step, length, under, over };
}

export const track = build();
const { S, count, step, length } = track;
export const index = (i) => (i % count + count) % count;

/* The road at distance `s` (any real number; it wraps). */
export function sample(s) {
  const f = s / step, i = Math.floor(f), t = f - i, a = S[index(i)], b = S[index(i + 1)];
  const tx = lerp(a.tx, b.tx, t), tz = lerp(a.tz, b.tz, t), l = Math.hypot(tx, tz);
  return {
    x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), y: lerp(a.y, b.y, t),
    tx: tx / l, tz: tz / l, yaw: Math.atan2(tx, tz),
    k: lerp(a.k, b.k, t), edge: lerp(a.edge, b.edge, t), slope: (b.y - a.y) / step,
  };
}

/* World point at distance `s`, `d` metres right of the centre line. */
export function place(s, d) {
  const p = sample(s);
  return { x: p.x - p.tz * d, z: p.z + p.tx * d, y: p.y, yaw: p.yaw, slope: p.slope };
}

/* Nearest distance to (x, z), searching only near `s`: the other arm of the
   eight can be right underneath. The result carries on past a full lap. */
export function project(x, z, s) {
  const near = Math.round(s / step);
  let best = 1e9, at = near;
  for (let i = near - 14; i <= near + 14; i++) {
    const p = S[index(i)], d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < best) { best = d; at = i; }
  }
  const p = S[index(at)], dx = x - p.x, dz = z - p.z;
  return { s: at * step + dx * p.tx + dz * p.tz, d: -dx * p.tz + dz * p.tx };
}

// The start line, on the straight after the bridge.
export const START = Math.round(length * 0.075 / step) * step;
