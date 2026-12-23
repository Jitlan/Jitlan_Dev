/* The race itself: no drawing and no DOM in here, so it can be run headless. */
import { track, sample, place, project, clamp, lerp, wrapAngle, HALF, START } from './track.js';

export const LAPS = 3;
export const MPH = 2.23694;
const TOP = 66;                               // m/s, about 148 mph
const GEARS = [0, 20, 32, 44, 56, 70];        // m/s at the red line in each gear

/* A sensible speed for every sample: as fast as the bend allows, braking in time. */
const limits = (function () {
  const v = track.S.map((s) => Math.min(TOP, Math.sqrt(19 / Math.max(Math.abs(s.k), 1e-4))));
  for (let pass = 0; pass < 2; pass++) for (let i = track.count - 1; i >= 0; i--) {
    const next = v[(i + 1) % track.count];
    v[i] = Math.min(v[i], Math.sqrt(next * next + 2 * 13 * track.step));
  }
  return v;
})();
function limit(s) { return limits[(Math.round(s / track.step) % track.count + track.count) % track.count]; }
/* The inside of the coming bend, as an offset from the centre line. */
function apex(s) { return clamp((sample(s + 12).k + sample(s + 30).k) * 0.5 * 420, -4.4, 4.4); }

function car(paint, slot) {
  const s = START - 9 - slot * 8.5, d = slot % 2 ? 3 : -3, p = place(s, d);
  return {
    paint, s, d, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: Math.atan(p.slope), roll: 0,
    v: 0, side: 0, steer: 0, spin: 0, gear: 1, revs: 1, lap: 0, done: 0, brake: false,
  };
}

export function createRace(playerPaint, paints) {
  const others = paints.filter((p) => p !== playerPaint);
  const rivals = others.map((p, i) => Object.assign(car(p, i), { pace: 0.95 - i * 0.022, lane: 0, seed: i * 2.4 }));
  const player = Object.assign(car(playerPaint, others.length), { player: true, hit: 0, grass: false, slide: 0, wrong: 0 });
  return {
    player, rivals, cars: [player].concat(rivals),
    clock: -4, time: 0, lapStart: 0, laps: [], state: 'grid', place: others.length + 1, auto: false, events: [],
  };
}

function gearbox(c, dt) {
  const v = Math.abs(c.v);
  if (c.gear < 5 && v > GEARS[c.gear] * 0.96) c.gear++;
  else if (c.gear > 1 && v < GEARS[c.gear - 1] * 0.8) c.gear--;
  const want = clamp(8.4 * v / GEARS[c.gear], 1, 9);
  c.revs = lerp(c.revs, want, 1 - Math.exp(-dt * 12));
}

function crash(race, force) {
  const p = race.player;
  if (p.hit < 0.1) race.events.push('hit');            // one thump, not a drum roll
  p.hit = Math.max(p.hit, clamp(force, 0.25, 1));
}

/* What a tidy driver would press. Takes over the car after the flag. */
export function autopilot(c) {
  const ahead = 9 + c.v * 0.42, t = place(c.s + ahead, apex(c.s + ahead * 0.6) * 0.75);
  const turn = -wrapAngle(Math.atan2(t.x - c.x, t.z - c.z) - c.yaw);
  const want = limit(c.s + c.v * 0.25) * 0.97;
  return { steer: clamp(turn * 3.2, -1, 1), gas: c.v < want ? 1 : 0, brake: c.v > want + 2.5 ? 1 : 0 };
}

function drivePlayer(race, input, dt) {
  const c = race.player;
  const on = race.state !== 'grid', gas = on ? input.gas : 0, brake = on ? input.brake : 1;
  c.steer += clamp(input.steer - c.steer, -dt * (input.steer ? 4.2 : 6.5), dt * (input.steer ? 4.2 : 6.5));
  c.brake = brake > 0 && on;

  // along the car
  const top = c.grass ? 21 : TOP, r = c.v / top;
  if (gas) c.v += (r < 1 ? 13.5 * (1 - r * r * 0.86) * (1 - r * 0.14) : 0) * gas * dt;
  if (brake && c.v > 0.4) c.v -= Math.min(c.v, 25 * brake * dt);
  else if (brake && on && !gas) c.v = Math.max(c.v - 7 * dt, -7);      // reverse, slowly
  if (!gas && !brake) c.v -= Math.sign(c.v) * Math.min(Math.abs(c.v), 3.2 * dt);
  if (r > 1) c.v -= 16 * dt;                                             // grass drags it down
  c.v -= sample(c.s).slope * Math.cos(wrapAngle(sample(c.s).yaw - c.yaw)) * 9.8 * dt;

  // the turn: full lock when slow, limited by grip when fast; braking tucks the nose in
  const v = Math.abs(c.v), grip = (c.grass ? 11 : 23) * (c.brake ? 1.08 : 1);
  const rate = Math.min(v / 6.5, v > 1 ? grip / v : 9) * Math.sign(c.v || 1);
  const turned = -c.steer * rate * dt;
  c.yaw += turned;
  c.side = (c.side + turned * c.v) * Math.exp(-dt * (c.grass ? 3.2 : c.brake ? 4.6 : 7.5));
  c.slide = Math.abs(c.side);
  c.v -= c.slide * 0.22 * dt;

  // side > 0 slides to the car's right, away from a left turn
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
  c.x += (fx * c.v - fz * c.side) * dt;
  c.z += (fz * c.v + fx * c.side) * dt;

  let p = project(c.x, c.z, c.s);
  const here = sample(p.s), wall = here.edge - 1.05;
  if (Math.abs(p.d) > wall) {
    const sgn = Math.sign(p.d), rel = wrapAngle(here.yaw - c.yaw);
    const into = sgn * (Math.sin(rel) * c.v + Math.cos(rel) * c.side);
    p.d = sgn * wall;
    const at = place(p.s, p.d);
    c.x = at.x; c.z = at.z;
    if (into > 0) {
      c.v *= 1 - clamp(into * 0.028, 0.004, 0.55);
      c.side *= -0.25;
      c.yaw += rel * clamp(into * 0.05, 0.03, 0.4) * (Math.cos(rel) > 0 ? 1 : 0);
      if (into > 2.5) crash(race, into / 14);
    }
  }
  c.s = p.s; c.d = p.d;
  c.grass = Math.abs(c.d) > HALF + 0.6;
  c.hit = Math.max(0, c.hit - dt * 1.7);
  const facing = Math.cos(wrapAngle(here.yaw - c.yaw));
  c.wrong = facing < -0.3 && c.v > 3 ? c.wrong + dt : 0;
  const q = sample(c.s);
  c.y = q.y;
  c.pitch = Math.atan(q.slope) * facing;
  c.roll = lerp(c.roll, c.steer * clamp(v / 40, 0, 1) * 0.045, 1 - Math.exp(-dt * 8));
}

function driveRival(race, c, dt) {
  const gap = c.s - race.player.s;
  let pace = c.pace - clamp(gap / 260, -0.05, 0.085);      // nobody gets lonely
  if (c.done) pace *= 0.8;
  let want = race.state === 'grid' ? 0 : limit(c.s + c.v * 0.2) * pace, line = apex(c.s + 10) * 0.8 + Math.sin(c.s / 90 + c.seed) * 1.3;

  // don't drive through whoever is in front: move over, and lift if there's no room
  race.cars.forEach((o) => {
    if (o === c) return;
    const ds = o.s - c.s;
    if (ds <= 0 || ds > 24 || Math.abs(o.d - c.d) > 2.6) return;
    line = o.d + (o.d > 0 ? -3.1 : 3.1);
    if (ds < 9 && c.v > o.v) want = Math.min(want, o.v);
  });
  c.v += clamp(want - c.v, -22 * dt, (12.5 * (1 - (c.v / TOP) ** 2 * 0.8)) * dt);
  c.lane = lerp(c.lane, clamp(line, -5.3, 5.3), 1 - Math.exp(-dt * 1.5));
  const started = clamp(race.clock / 2.5, 0, 1), was = c.d;
  c.d += (c.lane - c.d) * started * (1 - Math.exp(-dt * 2.2));
  const k = sample(c.s).k;
  c.s += c.v * dt / (1 - clamp(c.d * k, -0.3, 0.3));
  const p = place(c.s, c.d);
  c.x = p.x; c.y = p.y; c.z = p.z;
  const drift = c.v > 1 ? clamp((c.d - was) / dt / c.v, -0.2, 0.2) : 0;
  c.yaw = p.yaw - drift;
  c.steer = clamp(k * 40, -1, 1);
  c.brake = want < c.v - 1;
  c.pitch = Math.atan(p.slope);
  c.roll = clamp(k * c.v * c.v / 23, -1, 1) * 0.04;
}

function touch(race) {
  const p = race.player;
  race.rivals.forEach((o) => {
    const ds = p.s - o.s, dd = p.d - o.d;
    if (Math.abs(ds) > 4.3 || Math.abs(dd) > 1.85) return;
    if (Math.abs(dd) > 1.1 && Math.abs(ds) < 3.8) {        // door to door
      const push = (1.85 - Math.abs(dd)) * (Math.sign(dd) || 1);
      const a = place(p.s, p.d + push * 0.6);
      p.x = a.x; p.z = a.z; p.d += push * 0.6;
      o.d = clamp(o.d - push * 0.4, -6, 6);
    } else {                                                 // nose to tail
      const front = ds > 0 ? p : o, back = ds > 0 ? o : p, push = 4.3 - Math.abs(ds);
      const closing = back.v - front.v;
      if (closing > 0) {
        front.v += closing * 0.6; back.v -= closing * 0.7;
        if (closing > 3) crash(race, closing / 18);
      }
      o.s -= Math.sign(ds || 1) * push * 0.5;
      const a = place(p.s + Math.sign(ds || 1) * push * 0.5, p.d);
      p.x = a.x; p.z = a.z; p.s += Math.sign(ds || 1) * push * 0.5;
    }
  });
}

/* Put the player back in the middle of the road, pointing the right way. */
export function recover(race) {
  const c = race.player, p = place(c.s, 0);
  Object.assign(c, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, d: 0, v: 0, side: 0, steer: 0, wrong: 0 });
}

export function progress(c) { return c.s - START; }

export function step(race, input, dt) {
  const before = race.clock;
  race.clock += dt;
  if (race.state === 'grid') {
    for (let n = -3; n < 0; n++) if (before < n && race.clock >= n) race.events.push('beep');
    if (race.clock >= 0) { race.state = 'racing'; race.clock = 0; race.events.push('go'); }
  }
  if (race.state === 'racing') race.time += dt;
  drivePlayer(race, race.auto || race.state === 'finished' ? autopilot(race.player) : input, dt);
  race.rivals.forEach((c) => driveRival(race, c, dt));
  touch(race);

  race.cars.forEach((c) => {
    c.spin += c.v / 0.33 * dt;
    gearbox(c, dt);
    const lap = Math.floor(progress(c) / track.length) + 1;
    if (lap <= c.lap) return;
    c.lap = lap;
    if (lap > LAPS && !c.done) c.done = race.time;
    if (c !== race.player || lap === 1) return;
    race.laps.push(race.time - race.lapStart);
    race.lapStart = race.time;
    race.events.push(c.done ? 'finish' : 'lap');
    if (c.done) race.state = 'finished';
  });
  if (race.state !== 'finished' || !race.result) {
    const p = race.player;
    race.place = 1 + race.rivals.filter((o) => (o.done && (!p.done || o.done < p.done)) || (!o.done && !p.done && o.s > p.s)).length;
    if (race.state === 'finished') race.result = race.place;
  }
}
