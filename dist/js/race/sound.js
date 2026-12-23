/* A flat six, tyre squeal and a starter's beep, out of a few oscillators.
   Silent until asked for. */
export function createSound() {
  let ctx = null, on = false, master, low, high, body, squeal, wind;
  function build() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    ctx = new Ctx();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    body = ctx.createBiquadFilter(); body.type = 'lowpass'; body.Q.value = 2;
    const level = ctx.createGain(); level.gain.value = 0.16; body.connect(level).connect(master);
    [low, high] = ['sawtooth', 'square'].map((type, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; g.gain.value = i ? 0.35 : 0.8; o.connect(g).connect(body); o.start();
      return o;
    });
    const hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    [squeal, wind] = [[1500, 9], [420, 0.6]].map((f) => {
      const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = hiss; s.loop = true; b.type = 'bandpass'; b.frequency.value = f[0]; b.Q.value = f[1]; g.gain.value = 0;
      s.connect(b).connect(g).connect(master); s.start();
      return g;
    });
    return true;
  }
  function beep(freq, length) {
    if (!on) return;
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.type = 'square'; o.frequency.value = freq; g.gain.setValueAtTime(0.09, t); g.gain.exponentialRampToValueAtTime(0.001, t + length);
    o.connect(g).connect(master); o.start(t); o.stop(t + length);
  }
  return {
    get on() { return on; },
    toggle(want) {
      if (want && !ctx && !build()) return;
      on = want;
      if (!ctx) return;
      if (on) ctx.resume();
      master.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.05);
    },
    quiet(yes) { if (ctx && on) master.gain.setTargetAtTime(yes ? 0 : 0.8, ctx.currentTime, 0.05); },
    update(p, gas) {
      if (!on) return;
      const t = ctx.currentTime, f = p.revs * 1000 / 60 * 3 / 2;
      low.frequency.setTargetAtTime(f, t, 0.03); high.frequency.setTargetAtTime(f * 1.503, t, 0.03);
      body.frequency.setTargetAtTime(260 + p.revs * (gas ? 260 : 110), t, 0.05);
      squeal.gain.setTargetAtTime(p.grass ? 0 : Math.min(0.35, Math.max(0, p.slide - 2.6) * 0.09), t, 0.05);
      wind.gain.setTargetAtTime(p.v / 66 * 0.12 + (p.grass && p.v > 2 ? 0.3 : 0), t, 0.1);
    },
    play(name) {
      if (name === 'beep') beep(440, 0.25);
      if (name === 'go' || name === 'finish') beep(880, 0.6);
      if (name === 'lap') { beep(660, 0.12); setTimeout(() => beep(880, 0.2), 130); }
      if (name === 'hit') beep(70, 0.18);
    },
    close() { if (ctx) ctx.close(); ctx = null; on = false; },
  };
}
