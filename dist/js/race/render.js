/* Draws a race with WebGL2, two ways.
   'first': 1993. A few hundred pixels across, 64px textures, light that falls
            off in steps, and cars and trees that are flat pictures: each is
            photographed from 16 sides at load, and the nearest side is shown.
   'third': the real models, sun shadows and reflections, behind the car. */
import { FLOATS, HUBS, TREES, buildCar, buildWheel, buildTree, buildForest, buildWorld, rgb } from './models.js';
import { SKIES, drawSky, drawTextures } from './textures.js';


const SIDES = 16, SHOT = 96, SPAN = 5.2, TREE_SPAN = 9;

/* --- matrices, column by column --------------------------------------------- */
function mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
function perspective(fy, aspect, near, far, shift) {
  const f = 1 / Math.tan(fy / 2);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, shift || 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
}
function ortho(w, h, near, far) {
  return new Float32Array([1 / w, 0, 0, 0, 0, 1 / h, 0, 0, 0, 0, -2 / (far - near), 0, 0, 0, -(far + near) / (far - near), 1]);
}
function norm(a) { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function look(eye, at, up) {
  const z = norm([eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]]), x = norm(cross(up || [0, 1, 0], z)), y = cross(z, x);
  const d = (v) => -(v[0] * eye[0] + v[1] * eye[1] + v[2] * eye[2]);
  return { m: new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, d(x), d(y), d(z), 1]), x, y, z };
}
/* yaw, then pitch (nose up), then roll */
function pose(x, y, z, yaw, pitch, roll) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  const Y = [cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, x, y, z, 1], P = [1, 0, 0, 0, 0, cp, -sp, 0, 0, sp, cp, 0, 0, 0, 0, 1], R = [cr, sr, 0, 0, -sr, cr, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  return mul(mul(Y, P), R);
}

/* --- shaders ------------------------------------------------------------------ */
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray; precision highp sampler2DShadow;
`;
const LIGHT = `
uniform vec3 uEye, uFog, uHeadPos, uHeadDir; uniform float uThick, uDoom, uNight;
float headlight(vec3 p) {
  vec3 d = p - uHeadPos; float l = length(d), c = dot(d / l, uHeadDir);
  return uNight * smoothstep(0.80, 0.985, c) * 2.6 / (1.0 + l * l * 0.0011) * smoothstep(1.0, 4.0, l);
}
vec3 fade(vec3 c, float dist) {
  if (uDoom > 0.5) return c * max(0.16, floor((1.18 - dist * 0.0058) * 16.0) / 16.0);
  return mix(uFog, c, exp(-dist * uThick));
}`;
const SCENE_VS = HEAD + `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec2 aUv; layout(location=3) in float aLayer;
layout(location=4) in vec3 aCol; layout(location=5) in float aFinish; layout(location=6) in float aPaint;
uniform mat4 uVP, uModel, uSunVP; uniform vec3 uPaint;
out vec3 vPos, vNor, vCol; out vec2 vUv; out vec4 vSun; flat out float vLayer, vFinish;
void main() {
  vec4 p = uModel * vec4(aPos, 1.0);
  vPos = p.xyz; vNor = mat3(uModel) * aNor; vUv = aUv; vLayer = aLayer; vFinish = aFinish;
  vCol = mix(aCol, aCol * uPaint, aPaint);
  vSun = uSunVP * p;
  gl_Position = uVP * p;
}`;
const SCENE_FS = HEAD + LIGHT + `
in vec3 vPos, vNor, vCol; in vec2 vUv; in vec4 vSun; flat in float vLayer, vFinish;
uniform sampler2DArray uTex; uniform sampler2DShadow uShadow; uniform sampler2D uSky;
uniform vec3 uSun, uSunCol, uUp, uDown; uniform float uBrake, uTexel;
out vec4 color;
vec3 sky(vec3 d) { return texture(uSky, vec2(atan(d.x, d.z) / 6.2831853, 1.0 - clamp(d.y * 1.25 + 0.05, 0.02, 0.98))).rgb; }
void main() {
  vec3 base = vCol * texture(uTex, vec3(vUv, vLayer)).rgb;
  vec3 n = normalize(vNor), toEye = uEye - vPos; float dist = length(toEye); vec3 v = toEye / dist;
  float glow = max(-vFinish, 0.0) * (vCol.g < 0.2 ? 1.0 + uBrake : 1.0);
  if (uDoom > 0.5) {      // walls that face one way are darker than walls that face the other
    float side = 0.72 + 0.28 * abs(n.y) + 0.14 * abs(n.x);
    color = vec4(fade(base * max(side, glow), glow > 0.0 ? 0.0 : dist), 1.0);
    return;
  }
  base *= base;
  vec3 s = vSun.xyz * 0.5 + 0.5; float lit = 0.0;
  if (all(greaterThan(s, vec3(0.0))) && all(lessThan(s, vec3(1.0)))) {
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) lit += texture(uShadow, vec3(s.xy + vec2(i, j) * uTexel, s.z - 0.0012));
    lit /= 9.0;
  } else lit = 1.0;
  float sun = max(dot(n, uSun), 0.0) * lit;
  vec3 c = base * (mix(uDown, uUp, n.y * 0.5 + 0.5) + uSunCol * sun + vec3(1.0, 0.93, 0.76) * headlight(vPos) * (0.35 + 0.65 * max(dot(n, v), 0.0)));
  if (vFinish > 0.0) {
    vec3 r = reflect(-v, n); float fres = 0.06 + 0.94 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
    vec3 room = r.y > -0.05 ? sky(r) : uDown * 0.6;
    c += room * room * fres * vFinish * 1.1 + uSunCol * lit * pow(max(dot(r, uSun), 0.0), 140.0) * vFinish * 0.6;
  }
  c += base * glow * 1.6;
  vec3 f = uFog * uFog;
  color = vec4(sqrt(mix(f, c, exp(-dist * uThick))), 1.0);
}`;
const SHADOW_FS = HEAD + 'void main() {}';
const SKY_VS = HEAD + `
uniform mat4 uUnproject; out vec3 vDir; out vec2 vAt;
void main() { vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); vAt = p * 0.5 + 0.5; vDir = (uUnproject * vec4(p, 0.0, 1.0)).xyz; gl_Position = vec4(p, 1.0, 1.0); }`;
const SKY_FS = HEAD + `
in vec3 vDir; in vec2 vAt; uniform sampler2D uSky; uniform vec3 uFog; uniform float uDoom; out vec4 color;
void main() {
  vec3 d = normalize(vDir);
  float u = atan(d.x, d.z) / 6.2831853;
  color = vec4(texture(uSky, vec2(uDoom > 0.5 ? u * 2.0 : u, 1.0 - clamp(d.y * 1.25 + (uDoom > 0.5 ? 0.03 : 0.012), 0.005, 0.995))).rgb, 1.0);
  if (uDoom < 0.5) color.rgb = mix(color.rgb, uFog, smoothstep(0.06, -0.01, d.y) * 0.75);
}`;
const SPRITE_VS = HEAD + `
layout(location=0) in vec3 aAt; layout(location=1) in vec4 aShape; layout(location=2) in float aLayer;
uniform mat4 uVP; uniform vec3 uRight; out vec2 vUv; out vec3 vPos; flat out float vLayer;
void main() {      // aShape: corner x, corner y, width, height
  vPos = aAt + uRight * (aShape.x - 0.5) * aShape.z + vec3(0, aShape.y * aShape.w, 0);
  vUv = aShape.xy; vLayer = aLayer; gl_Position = uVP * vec4(vPos, 1.0);
}`;
const SPRITE_FS = HEAD + LIGHT + `
in vec2 vUv; in vec3 vPos; flat in float vLayer; uniform sampler2DArray uShots; out vec4 color;
void main() { vec4 t = texture(uShots, vec3(vUv, vLayer)); if (t.a < 0.5) discard; color = vec4(fade(t.rgb, distance(uEye, vPos)), 1.0); }`;
const BLOB_FS = HEAD + `
in vec2 vUv; in vec3 vPos; flat in float vLayer; uniform float uDark; out vec4 color;
void main() { vec2 p = vUv * 2.0 - 1.0; float r = pow(abs(p.x), 3.0) + pow(abs(p.y), 3.0); if (r > 1.0) discard; color = vec4(0, 0, 0, uDark * (1.0 - smoothstep(0.35, 1.0, r))); }`;
const BLOB_VS = HEAD + `
uniform mat4 uVP, uModel; out vec2 vUv; out vec3 vPos; flat out float vLayer;
void main() { vUv = vec2(gl_VertexID == 1 || gl_VertexID >= 3 && gl_VertexID < 5 ? 1.0 : 0.0, gl_VertexID == 2 || gl_VertexID > 3 ? 1.0 : 0.0);
  if (gl_VertexID == 3) vUv = vec2(1, 0); if (gl_VertexID == 4) vUv = vec2(1, 1); if (gl_VertexID == 5) vUv = vec2(0, 1);
  vLayer = 0.0; vec4 p = uModel * vec4((vUv.x - 0.5) * 2.5, 0.03, (vUv.y - 0.5) * 5.1, 1.0); vPos = p.xyz; gl_Position = uVP * p; }`;
// Lays the cockpit over the view, then squeezes the lot into a small palette.
const PIXEL_FS = HEAD + `
in vec2 vAt; in vec3 vDir; uniform sampler2D uView, uCockpit; uniform vec2 uSize; uniform float uHurt; out vec4 color;
void main() {
  vec4 top = texture(uCockpit, vec2(vAt.x, 1.0 - vAt.y));
  vec3 c = top.a > 0.5 ? top.rgb / top.a : texture(uView, vAt).rgb;
  c = mix(c, vec3(0.75, 0.05, 0.02), top.a > 0.5 ? 0.0 : uHurt * 0.45);
  ivec2 p = ivec2(vAt * uSize) & 3;
  int b = (p.x ^ p.y) & 1, d = ((p.x ^ p.y) >> 1) & 1;
  float dither = float(b * 8 + (p.y & 1) * 4 + d * 2 + ((p.y >> 1) & 1)) / 16.0 - 0.47;
  color = vec4(floor(clamp(c, 0.0, 1.0) * 23.0 + 0.5 + dither * 0.7) / 23.0, 1.0);
}`;

export function createRenderer(canvas, small) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;

  function program(vs, fs) {
    const p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach((s) => {
      const o = gl.createShader(s[0]);
      gl.shaderSource(o, s[1]); gl.compileShader(o);
      if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(o));
      gl.attachShader(p, o);
    });
    gl.linkProgram(p);
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = [gl.getUniformLocation(p, a.name), a.type]; }
    return { p, u };
  }
  function use(prog, values) {
    gl.useProgram(prog.p);
    set(prog, values);
  }
  function set(prog, values) {
    Object.keys(values).forEach((k) => {
      const u = prog.u[k], v = values[k];
      if (!u) return;
      if (u[1] === gl.FLOAT_MAT4) gl.uniformMatrix4fv(u[0], false, v);
      else if (u[1] === gl.FLOAT_VEC3) gl.uniform3fv(u[0], v);
      else if (u[1] === gl.FLOAT_VEC2) gl.uniform2fv(u[0], v);
      else if (u[1] === gl.FLOAT) gl.uniform1f(u[0], v);
      else gl.uniform1i(u[0], v);
    });
  }
  const P = {
    scene: program(SCENE_VS, SCENE_FS), shadow: program(SCENE_VS, SHADOW_FS), sky: program(SKY_VS, SKY_FS),
    sprite: program(SPRITE_VS, SPRITE_FS), blob: program(BLOB_VS, BLOB_FS), pixel: program(SKY_VS, PIXEL_FS),
  };

  function mesh(data) {
    const a = gl.createVertexArray(), b = gl.createBuffer();
    gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    let at = 0;
    [3, 3, 2, 1, 3, 1, 1].forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, FLOATS * 4, at * 4); at += n; });
    return { a, n: data.length / FLOATS };
  }
  const M = { world: mesh(buildWorld()), forest: mesh(buildForest()), car: mesh(buildCar()), wheel: mesh(buildWheel()), trees: [0, 1, 2].map((k) => mesh(buildTree(k))) };
  const nothing = gl.createVertexArray();

  function textureArray(size) {
    const t = gl.createTexture(), layers = drawTextures(size), crisp = size < 256;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(size) + 1, gl.RGBA8, size, size, layers.length);
    layers.forEach((c, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, c));
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, crisp ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, crisp ? gl.NEAREST_MIPMAP_NEAREST : gl.LINEAR_MIPMAP_LINEAR);
    const ani = !crisp && gl.getExtension('EXT_texture_filter_anisotropic');
    if (ani) gl.texParameterf(gl.TEXTURE_2D_ARRAY, ani.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return t;
  }
  function picture(source, filter, wrap) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    flat(filter, wrap);
    return t;
  }
  function flat(filter, wrap) {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap || gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  const T = { fine: textureArray(256), chunky: textureArray(64), skies: {
    day: picture(drawSky('day', 2048, 512), gl.LINEAR, gl.REPEAT), dusk: picture(drawSky('dusk', 2048, 512), gl.LINEAR, gl.REPEAT), doom: picture(drawSky('doom', 512, 160), gl.NEAREST, gl.REPEAT) } };

  // sun shadows
  const depth = small ? 1024 : 2048, shadow = { t: gl.createTexture(), f: gl.createFramebuffer() };
  gl.bindTexture(gl.TEXTURE_2D, shadow.t);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, depth, depth);
  flat(gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.f);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadow.t, 0);
  gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);

  function bind(unit, target, t) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, t); }
  function draw(m) { gl.bindVertexArray(m.a); gl.drawArrays(gl.TRIANGLES, 0, m.n); }
  const STILL = pose(0, 0, 0, 0, 0, 0);
  function drawCar(prog, body, c, wheels) {
    set(prog, { uModel: body, uPaint: c.paint, uBrake: c.brake ? 3 : 0 });
    draw(M.car);
    if (!wheels) return;
    HUBS.forEach((h, i) => { set(prog, { uModel: mul(body, pose(h[0], h[1], h[2], i < 2 ? -c.steer * 0.42 : 0, -c.spin, 0)) }); draw(M.wheel); });
  }

  /* Photograph the cars and trees for the first-person view. */
  let shots = null, shotKey = '';
  function photograph(cars) {
    const key = cars.map((c) => c.paint.join()).join('|');
    if (key === shotKey) return;
    shotKey = key;
    if (shots) gl.deleteTexture(shots);
    shots = gl.createTexture();
    const f = gl.createFramebuffer(), d = gl.createRenderbuffer(), layers = cars.length * SIDES + 3;
    bind(4, gl.TEXTURE_2D_ARRAY, shots);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, SHOT, SHOT, layers);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, SHOT, SHOT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    gl.viewport(0, 0, SHOT, SHOT); gl.enable(gl.DEPTH_TEST);
    bind(0, gl.TEXTURE_2D_ARRAY, T.fine); bind(1, gl.TEXTURE_2D, shadow.t); bind(2, gl.TEXTURE_2D, T.skies.day);
    const studio = (turn, span, layer) => {
      const e = [Math.sin(turn) * 30, span / 2 + 3.4, Math.cos(turn) * 30], cam = look(e, [0, span / 2, 0]);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, shots, 0, layer);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      use(P.scene, { uVP: mul(ortho(span / 2, span / 2, 1, 80), cam.m), uModel: STILL, uSunVP: new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9, 9, 9, 1]), uPaint: [1, 1, 1], uEye: e,
        uTex: 0, uShadow: 1, uSky: 2, uDoom: 0, uNight: 0, uThick: 0, uFog: [0, 0, 0], uSun: norm([Math.sin(turn + 0.7), 1.1, Math.cos(turn + 0.7)]), uSunCol: [1.0, 0.94, 0.85], uUp: [0.5, 0.5, 0.55], uDown: [0.24, 0.2, 0.2], uTexel: 0, uHeadDir: [0, 0, 1], uHeadPos: [0, 0, 0], uBrake: 0 });
    };
    cars.forEach((c, n) => { for (let i = 0; i < SIDES; i++) { studio(i / SIDES * Math.PI * 2, SPAN, n * SIDES + i); drawCar(P.scene, STILL, { paint: c.paint, steer: 0, spin: 0 }, true); } });
    M.trees.forEach((t, i) => { studio(0.4, TREE_SPAN, cars.length * SIDES + i); draw(t); });
    gl.deleteFramebuffer(f); gl.deleteRenderbuffer(d);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  const spriteArray = gl.createVertexArray(), spriteBuffer = gl.createBuffer();
  gl.bindVertexArray(spriteArray); gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuffer);
  [[0, 3, 0], [1, 4, 12], [2, 1, 28]].forEach((a) => { gl.enableVertexAttribArray(a[0]); gl.vertexAttribPointer(a[0], a[1], gl.FLOAT, false, 32, a[2]); });
  function sprites(cam, cars) {
    const v = [], add = (x, y, z, w, layer) => [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]].forEach((c) => v.push(x, y, z, c[0], c[1], w, w, layer));
    TREES.forEach((t) => add(t.x, -0.1, t.z, TREE_SPAN * t.size, cars.length * SIDES + t.kind));
    cars.forEach((c, n) => {
      if (c.hidden) return;
      const turn = Math.atan2(cam.eye[0] - c.x, cam.eye[2] - c.z) - c.yaw;
      add(c.x, c.y, c.z, SPAN, n * SIDES + ((Math.round(turn / (Math.PI * 2) * SIDES) % SIDES) + SIDES) % SIDES);
    });
    gl.bindVertexArray(spriteArray); gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, v.length / 8);
  }

  // the little picture behind the big pixels
  const low = { f: gl.createFramebuffer(), t: gl.createTexture(), d: gl.createRenderbuffer(), w: 0, h: 0, cockpit: null };
  function sizeLow(w, h) {
    if (low.w === w && low.h === h) return;
    low.w = w; low.h = h;
    bind(5, gl.TEXTURE_2D, low.t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); flat(gl.NEAREST);
    gl.bindRenderbuffer(gl.RENDERBUFFER, low.d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, low.f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, low.t, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, low.d);
  }

  /* scene: { eye, at, fov, roll, cars, player, pixel, dusk, cockpit, bar, hurt } */
  function render(scene) {
    const def = SKIES[scene.pixel ? 'doom' : scene.dusk ? 'dusk' : 'day'], skyTex = T.skies[scene.pixel ? 'doom' : scene.dusk ? 'dusk' : 'day'];
    const cars = scene.cars, me = scene.player, sun = norm(def.sun);
    let w = canvas.width, h = canvas.height, foot = 0;
    if (scene.pixel) { photograph(cars); w = scene.cockpit.width; h = scene.cockpit.height; foot = scene.bar; sizeLow(w, h); }
    const viewH = h - foot, aspect = w / viewH;
    // keep a sensible width of view on tall screens
    const fy = Math.max(scene.fov, 2 * Math.atan(Math.tan(0.46) / aspect));
    const cam = look(scene.eye, scene.at, [Math.sin(scene.roll || 0) * Math.cos(me.yaw), 1, -Math.sin(scene.roll || 0) * Math.sin(me.yaw)]);
    cam.eye = scene.eye;
    const f = 1 / Math.tan(fy / 2), shift = scene.pixel ? -0.24 : 0, vp = mul(perspective(fy, aspect, 0.25, 2400, shift), cam.m);
    const fwd = [Math.sin(me.yaw) * Math.cos(me.pitch), Math.sin(me.pitch) - 0.045, Math.cos(me.yaw) * Math.cos(me.pitch)];
    const bodies = cars.map((c) => pose(c.x, c.y, c.z, c.yaw, c.pitch, c.roll));
    let sunVP = STILL;
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);

    if (!scene.pixel) {
      const R = 78, grid = R * 2 / depth, c = [me.x + fwd[0] * 40, me.y, me.z + fwd[2] * 40], L = look([sun[0] * 200, sun[1] * 200, sun[2] * 200], [0, 0, 0]);
      const px = Math.round((L.x[0] * c[0] + L.x[1] * c[1] + L.x[2] * c[2]) / grid) * grid, py = Math.round((L.y[0] * c[0] + L.y[1] * c[1] + L.y[2] * c[2]) / grid) * grid;
      const pz = L.z[0] * c[0] + L.z[1] * c[1] + L.z[2] * c[2], view = L.m.slice();
      view[12] = -px; view[13] = -py; view[14] = -pz;
      sunVP = mul(ortho(R, R, -220, 220), view);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.f); gl.viewport(0, 0, depth, depth); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
      use(P.shadow, { uVP: sunVP, uModel: STILL });
      draw(M.world); draw(M.forest);
      cars.forEach((o, i) => { if (Math.hypot(o.x - c[0], o.z - c[2]) < 100) drawCar(P.shadow, bodies[i], o, true); });
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.pixel ? low.f : null);
    gl.viewport(0, foot, w, viewH);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const shared = { uEye: scene.eye, uFog: rgb(def.fog), uThick: def.thick, uDoom: scene.pixel ? 1 : 0, uNight: def.night,
      uHeadPos: [me.x + fwd[0] * 1.9, me.y + 0.7, me.z + fwd[2] * 1.9], uHeadDir: norm(fwd) };

    // sky: turn each screen corner back into a direction
    const ax = aspect / f, ay = 1 / f, un = new Float32Array(16);
    for (let i = 0; i < 3; i++) { un[i] = cam.x[i] * ax; un[4 + i] = cam.y[i] * ay; un[12 + i] = -cam.z[i] + cam.y[i] * shift * ay; }
    bind(2, gl.TEXTURE_2D, skyTex);
    gl.disable(gl.DEPTH_TEST);
    use(P.sky, Object.assign({ uUnproject: un, uSky: 2 }, shared));
    gl.bindVertexArray(nothing); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);

    bind(0, gl.TEXTURE_2D_ARRAY, scene.pixel ? T.chunky : T.fine); bind(1, gl.TEXTURE_2D, shadow.t);
    use(P.scene, Object.assign({ uVP: vp, uModel: STILL, uSunVP: sunVP, uPaint: [1, 1, 1], uTex: 0, uShadow: 1, uSky: 2, uSun: sun, uSunCol: def.light,
      uUp: def.up, uDown: def.down, uTexel: 1 / depth, uBrake: 0 }, shared));
    draw(M.world);
    if (!scene.pixel) {
      draw(M.forest);
      cars.forEach((c, i) => { if (!c.hidden) drawCar(P.scene, bodies[i], c, Math.hypot(c.x - scene.eye[0], c.z - scene.eye[2]) < 160); });
    }

    // a soft dark patch under each car
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.bindVertexArray(nothing);
    use(P.blob, { uVP: vp, uDark: scene.pixel ? 0.6 : 0.55 });
    cars.forEach((c, i) => { if (!c.hidden) { set(P.blob, { uModel: bodies[i] }); gl.drawArrays(gl.TRIANGLES, 0, 6); } });
    gl.depthMask(true); gl.disable(gl.BLEND);

    if (!scene.pixel) return;
    bind(4, gl.TEXTURE_2D_ARRAY, shots);
    use(P.sprite, Object.assign({ uVP: vp, uRight: norm([cam.x[0], 0, cam.x[2]]), uShots: 4 }, shared));
    sprites(cam, cars);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.DEPTH_TEST);
    if (!low.cockpit) low.cockpit = gl.createTexture();
    bind(3, gl.TEXTURE_2D, low.cockpit);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scene.cockpit);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    flat(gl.NEAREST);
    bind(5, gl.TEXTURE_2D, low.t);
    use(P.pixel, { uView: 5, uCockpit: 3, uSize: [w, h], uHurt: scene.hurt || 0, uUnproject: STILL });
    gl.bindVertexArray(nothing); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  return { render, lost: () => gl.isContextLost(), free() { const e = gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); } };
}
