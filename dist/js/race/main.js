/* The race behind the rev counter. Loaded the first time someone asks for it;
   open() puts it up as a full-screen dialog, and closing it frees everything. */
import { createRace, step, recover, LAPS } from './sim.js';
import { createRenderer } from './render.js';
import { rgb } from './models.js';
import { createCockpit, createBoard, clockText, BAR } from './hud.js';
import { createSound } from './sound.js';
import { clamp, lerp, wrapAngle } from './track.js';

const PAINTS = ['signal', 'rubystone', 'riviera', 'speed', 'mint'];
const NTH = ['', '1st', '2nd', '3rd', '4th', '5th'];
const TICK = 1 / 120;
const KEYS = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', Space: 'brake',
};

function recall(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
function store(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* private mode */ } }

const MARKUP = `
  <canvas class="race__view" tabindex="-1" aria-label="The race"></canvas>
  <div class="race__board" aria-hidden="true">
    <dl class="race__facts">
      <div><dt>Place</dt><dd data-hud="place"></dd></div>
      <div><dt>Lap</dt><dd data-hud="lap"></dd></div>
      <div><dt>Time</dt><dd data-hud="time"></dd></div>
    </dl>
    <div class="race__map" data-hud="map"></div>
    <div class="race__dial" data-hud="dial"></div>
  </div>
  <p class="race__message" role="status"></p>
  <div class="race__tools">
    <button type="button" data-do="view" aria-label="Switch view"></button>
    <button type="button" data-do="sound" aria-pressed="false">Sound off</button>
    <button type="button" data-do="pause">Pause</button>
    <button type="button" data-do="close">Exit</button>
  </div>
  <div class="race__panel">
    <h2 class="race__title"></h2>
    <p class="race__text"></p>
    <div class="race__choices">
      <button type="button" data-view="first"><b>First person</b><span>Pixels, like it\u2019s 1993</span></button>
      <button type="button" data-view="third"><b>Third person</b><span>Full 3D, behind the car</span></button>
    </div>
    <button type="button" class="race__resume" data-do="pause">Resume</button>
    <p class="race__help race__help--keys"><kbd>\u2190</kbd> <kbd>\u2192</kbd> steer <kbd>\u2191</kbd> gas <kbd>\u2193</kbd> brake <kbd>C</kbd> view <kbd>R</kbd> back on the road <kbd>Esc</kbd> exit</p>
    <p class="race__help race__help--touch">Steer with your left thumb, gas and brake with your right.</p>
  </div>
  <div class="race__pads">
    <button type="button" data-pad="left" aria-label="Steer left"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 3 6 12l10 9z"/></svg></button>
    <button type="button" data-pad="right" aria-label="Steer right"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 3 10 9-10 9z"/></svg></button>
    <button type="button" data-pad="brake">Brake</button>
    <button type="button" data-pad="gas">Gas</button>
  </div>`;

let game = null;
export function current() { return game; }

export function open() {
  if (game) return;
  const root = document.documentElement, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const box = document.createElement('dialog');
  box.className = 'race';
  box.setAttribute('aria-label', 'Racing game');
  box.innerHTML = MARKUP;
  document.body.appendChild(box);
  const $ = (sel) => box.querySelector(sel);
  const canvas = $('.race__view'), message = $('.race__message');
  const css = getComputedStyle(root), hex = (name) => css.getPropertyValue('--' + name).trim();
  const mine = root.getAttribute('data-paint') || 'signal', dusk = root.getAttribute('data-theme') === 'dark';

  box.showModal();
  root.classList.add('is-racing');
  game = { box, race: null, view: recall('race-view') === 'first' ? 'first' : 'third', state: 'menu' };

  const held = new Set(), sound = createSound();
  let renderer = null, cockpit, board, frame = 0, last = 0, spare = 0, says = '', saysUntil = 0, panelAt = 0;
  const sizes = new ResizeObserver(fit);           // turning the phone, or the thumb buttons arriving
  let scale = 1, pace = 0, frames = 0, before = 0, cam = null, turnAt = 0;

  function free() {
    cancelAnimationFrame(frame);
    sound.close();
    if (renderer) renderer.free();
    sizes.disconnect();
    document.removeEventListener('visibilitychange', hide);
    window.removeEventListener('blur', letGo);
    root.classList.remove('is-racing');
    box.remove();
    game = null;
  }
  box.addEventListener('close', free);

  try { renderer = createRenderer(canvas, Math.min(screen.width, screen.height) < 600); } catch (e) { console.error(e); }

  function setState(state) { game.state = state; box.dataset.state = state; }
  function setView(view) {
    game.view = view;
    box.dataset.view = view;
    store('race-view', view);
    const b = $('[data-do="view"]');
    b.textContent = view === 'first' ? '1st person' : '3rd person';
    b.setAttribute('aria-label', 'View: ' + (view === 'first' ? 'first' : 'third') + ' person. Press to switch.');
    cam = null;
    fit();                                           // the two views use different resolutions
  }
  function panel(title, text) { $('.race__title').textContent = title; $('.race__text').textContent = text; }

  function grid() {
    const race = createRace(mine, PAINTS);
    race.cars.forEach((c) => { c.hex = hex(c.paint); c.paint = rgb(c.hex); });
    race.hex = race.player.hex;
    game.race = race;
    board.reset(race);
    spare = 0; cam = null; says = ''; panelAt = 0;
  }
  function start(view) {
    if (game.state === 'finished') grid();
    setView(view);
    setState('racing');
    message.textContent = '';
    canvas.focus();
  }
  function pause() {
    if (game.state === 'racing' && !(game.race.state === 'finished')) {
      setState('paused'); panel('Paused', ''); sound.quiet(true); held.clear(); $('.race__resume').focus();
    } else if (game.state === 'paused') { setState('racing'); sound.quiet(false); canvas.focus(); }
  }
  function hide() { if (document.hidden) { if (game.state === 'racing') pause(); held.clear(); } }
  function letGo() { held.clear(); }

  function say(text, seconds, now) { says = text; saysUntil = now + seconds * 1000; message.textContent = text; }

  function results() {
    const r = game.race, best = Math.min(...r.laps), was = Number(recall('race-best')) || Infinity, record = best < was;
    if (record) store('race-best', best.toFixed(3));
    setState('finished');
    panel(NTH[r.result] + ' of ' + r.cars.length, LAPS + ' laps in ' + clockText(r.player.done) + '. Best lap ' + clockText(best)
      + (record ? (was < Infinity ? ', a new record on this device.' : '.') : '. Your record is ' + clockText(was) + '.') + ' Go again?');
    message.textContent = '';
    $('[data-view="' + game.view + '"]').focus();
  }

  /* --- input --- */
  box.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = KEYS[e.code];
    if (game.state === 'racing' && k) { held.add(k); e.preventDefault(); return; }
    if (e.repeat || game.state === 'menu') return;
    if (e.code === 'KeyC') setView(game.view === 'first' ? 'third' : 'first');
    if (e.code === 'KeyM') toggleSound();
    if (e.code === 'KeyP') pause();
    if (e.code === 'KeyR' && game.state === 'racing') recover(game.race);
  });
  box.addEventListener('keyup', (e) => { if (KEYS[e.code]) { held.delete(KEYS[e.code]); if (game.state === 'racing') e.preventDefault(); } });
  function toggleSound() {
    sound.toggle(!sound.on);
    const b = $('[data-do="sound"]');
    b.textContent = sound.on ? 'Sound on' : 'Sound off';
    b.setAttribute('aria-pressed', String(sound.on));
  }
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.view) start(b.dataset.view);
    const act = b.dataset.do;
    if (act === 'close') box.close();
    if (act === 'pause') pause();
    if (act === 'sound') toggleSound();
    if (act === 'view') setView(game.view === 'first' ? 'third' : 'first');
    if (game && game.state === 'racing' && (act === 'view' || act === 'sound')) canvas.focus();
  });
  box.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') box.classList.add('has-touch'); }, true);
  if (matchMedia('(pointer: coarse)').matches) box.classList.add('has-touch');
  box.querySelectorAll('[data-pad]').forEach((b) => {
    const name = b.dataset.pad, off = () => { held.delete(name); b.classList.remove('is-down'); };
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); held.add(name); b.classList.add('is-down'); });
    ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture'].forEach((t) => b.addEventListener(t, off));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  });
  sizes.observe(canvas);
  window.addEventListener('blur', letGo);
  document.addEventListener('visibilitychange', hide);
  canvas.addEventListener('webglcontextlost', () => { if (game && box.open) box.close(); });

  /* --- picture --- */
  let pix = { w: 320, h: 200 };
  function fit() {
    if (!renderer) return;
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (!w || !h) return;
    const k = game.view === 'first' ? dpr : dpr * scale;
    const cw = Math.round(w * k), ch = Math.round(h * k);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    const fat = Math.min(w, h) / 200;
    pix = { w: Math.round(w / fat), h: Math.round(h / fat) };
  }

  function camera(dt, now) {
    const p = game.race.player, fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), jolt = calm ? 0 : p.hit * Math.sin(now / 17) * 0.12;
    if (game.state === 'menu' || (game.state === 'finished' && game.view === 'third')) {      // a slow walk round the car
      turnAt += calm ? 0 : dt * 0.22;
      const a = p.yaw + 0.7 + turnAt, portrait = canvas.clientHeight > canvas.clientWidth;
      const far = portrait ? 6.4 : 8.4;      // aim low: the panel covers the bottom half
      return { eye: [p.x + Math.sin(a) * far, p.y + 1.7, p.z + Math.cos(a) * far], at: [p.x, p.y - (portrait ? 0.5 : 1.1), p.z], fov: 0.75, roll: 0 };
    }
    if (game.view === 'first') {
      const up = p.y + 1.16 + jolt, s = Math.sin(p.pitch), look = p.yaw - p.steer * 0.05, eye = [p.x + fx * 0.3, up, p.z + fz * 0.3];
      return { eye, at: [eye[0] + Math.sin(look) * 10, up + s * 10 - 0.35, eye[2] + Math.cos(look) * 10], fov: 0.98, roll: calm ? 0 : p.steer * p.v / 66 * 0.03 };
    }
    if (!cam) cam = { yaw: p.yaw, back: 6.2, y: p.y };
    const drift = Math.atan2(p.side, Math.max(p.v, 8));       // look where it's going, not where it points
    cam.yaw += wrapAngle(p.yaw - drift * 0.6 - cam.yaw) * (1 - Math.exp(-dt * 6.5));
    cam.back = lerp(cam.back, 5.7 + p.v / 66 * 1.5, 1 - Math.exp(-dt * 3));
    cam.y = lerp(cam.y, p.y, 1 - Math.exp(-dt * 9));
    const sx = Math.sin(cam.yaw), sz = Math.cos(cam.yaw), tilt = Math.sin(p.pitch);
    return { eye: [p.x - sx * cam.back, cam.y + 2.25 - tilt * 3 + jolt, p.z - sz * cam.back], at: [p.x + sx * 5, p.y + 0.95 + tilt * 4, p.z + sz * 5], fov: 0.9 + (calm ? 0 : p.v / 66 * 0.16), roll: 0 };
  }

  function tick(now) {
    frame = requestAnimationFrame(tick);
    const real = (now - (last || now)) / 1000, dt = Math.min(real, 0.1), race = game.race;
    last = now;
    if (game.state === 'racing' || game.state === 'finished') {
      const input = { steer: (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0), gas: held.has('gas') ? 1 : 0, brake: held.has('brake') ? 1 : 0 };
      for (spare += dt; spare >= TICK; spare -= TICK) step(race, input, TICK);
      race.events.splice(0).forEach((e) => {
        sound.play(e);
        if (e === 'beep') say(String(Math.ceil(-race.clock)), 0.9, now);
        if (e === 'go') say('Go!', 1, now);
        if (e === 'lap') say(race.player.lap === LAPS ? 'Last lap' : 'Lap ' + race.player.lap, 1.8, now);
        if (e === 'finish') { say('Finish!', 2.4, now); panelAt = now + 2600; }
      });
      if (race.player.wrong > 0.8) say('Wrong way', 0.4, now);
      if (panelAt && now > panelAt) { panelAt = 0; results(); }
      sound.update(race.player, input.gas);
    }
    if (says && now > saysUntil) { says = ''; message.textContent = ''; }

    // the picture gets coarser before it gets jerky
    if (game.view === 'third' && game.state === 'racing' && frames >= 0) {
      pace += real;
      if (++frames === 40) {
        pace /= 40;
        // if that didn't help, the screen itself is slow (a battery saver, say): put it back, and leave it
        if (before && pace > before * 0.9) { scale = Math.min(1, scale / 0.8); frames = -1; fit(); }
        else if (pace > 0.024 && scale > 0.45) { before = pace; scale *= 0.8; frames = 0; fit(); }
        else { before = 0; frames = 0; }
        pace = 0;
      }
    }
    const pixel = game.view === 'first' && game.state !== 'menu', c = camera(dt, now);
    race.player.hidden = pixel;
    const scene = Object.assign(c, { cars: race.cars, player: race.player, pixel, dusk });
    if (pixel) Object.assign(scene, { cockpit: cockpit.draw(race, pix.w, pix.h, now, says, calm), bar: BAR, hurt: calm ? 0 : clamp(race.player.hit, 0, 1) });
    else board.update(race);
    renderer.render(scene);
  }

  setState('menu');
  if (!renderer) {
    setState('broken');
    panel('No race today', 'This needs WebGL 2, which this browser doesn\u2019t have or has turned off.');
    return;
  }
  cockpit = createCockpit();
  board = createBoard(box);
  grid();
  setView(game.view);
  panel('Figure eight', LAPS + ' laps, five cars, one bridge. You start last.');
  $('[data-view="' + game.view + '"]').focus();
  frame = requestAnimationFrame(tick);
}
