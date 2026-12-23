/* ==========================================================================
   jordanliebling.dev
   ========================================================================== */
(function () {
  'use strict';

  var root = document.documentElement;
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var SVG = 'http://www.w3.org/2000/svg';

  function $(sel, el) { return (el || document).querySelector(sel); }
  function $$(sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); }
  function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function store(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* private mode */ } }
  function el(name, attrs, parent) {
    var n = document.createElementNS(SVG, name);
    Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(n);
    return n;
  }
  function polar(cx, cy, r, deg) {
    var a = deg * Math.PI / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  }

  /* ------------------------------------------------------------------
   * 1. PAINT AND LIGHTS  (first value is applied in <head>, pre-paint)
   * ------------------------------------------------------------------ */
  var paints = $$('.paint');
  function showPaint() {
    var now = root.getAttribute('data-paint') || 'signal';
    paints.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.paint === now)); });
    $('meta[name="theme-color"]').content = getComputedStyle($('.hero')).getPropertyValue('--paint').trim();
  }
  paints.forEach(function (b) {
    b.addEventListener('click', function () {
      root.setAttribute('data-paint', b.dataset.paint);
      store('paint', b.dataset.paint);
      showPaint();
    });
  });

  // On phones the picker folds into one swatch, which peeks at the other paints.
  (function picker() {
    var spec = $('.bar__spec'), button = $('.spec-toggle'), next = 0, onScreen = true;
    function open(on) {
      spec.classList.toggle('is-open', on);
      button.setAttribute('aria-expanded', String(on));
      if (on) button.classList.remove('is-peeking');
    }
    function isOpen() { return spec.classList.contains('is-open'); }
    button.addEventListener('click', function () { open(!isOpen()); });
    document.addEventListener('pointerdown', function (e) { if (isOpen() && !spec.contains(e.target)) open(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !isOpen()) return;
      open(false);
      button.focus();
    });

    // Scrolling back up brings the picker (paints and light/dark) with you.
    var bar = $('.bar'), away = false, lastY = window.scrollY;
    function follow() {
      var y = window.scrollY, box = bar.getBoundingClientRect(), moved = y - lastY;
      if (!away && box.bottom < 0) { away = true; bar.classList.add('is-away'); }
      else if (away && box.top >= 14) {   // back home: same spot, so the swap can't be seen
        away = false;
        bar.classList.remove('is-away');
        spec.classList.remove('is-shown', 'is-moving');
      }
      if (Math.abs(moved) < 6 && y > 0) return;   // ignore jitter
      lastY = y;
      if (!away) return;
      if (moved > 0 && spec.querySelector(':focus-visible')) return;   // don't hide it from a keyboard user
      if (!calm) spec.classList.add('is-moving');
      spec.classList.toggle('is-shown', moved < 0);
      if (moved > 0 && isOpen()) open(false);
    }
    window.addEventListener('scroll', follow, { passive: true });
    follow();

    if (calm) return;
    new IntersectionObserver(function (e) { onScreen = e[0].isIntersecting; }).observe(button);
    setInterval(function () {
      if (!onScreen || isOpen() || document.hidden) return;
      var others = paints.filter(function (p) { return p.getAttribute('aria-pressed') !== 'true'; });
      button.style.setProperty('--peek', 'var(--' + others[next++ % others.length].dataset.paint + ')');
      button.classList.add('is-peeking');
      setTimeout(function () { button.classList.remove('is-peeking'); }, 1000);
    }, 2200);
  })();

  var toggle = $('.theme-toggle');
  function showTheme() { toggle.setAttribute('aria-pressed', String(root.getAttribute('data-theme') === 'dark')); }
  toggle.addEventListener('click', function () {
    var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    store('theme', next);
    showTheme();
  });
  showTheme();

  /* ------------------------------------------------------------------
   * 2. CHECKERED FLAG  full width, `height` px deep, flying from the top edge
   * Even squares on one shared wave; shading follows the folds.
   * ------------------------------------------------------------------ */
  function drawFlag(canvas, height, rows) {
    var w = canvas.clientWidth, h = canvas.clientHeight, c = canvas.getContext('2d');
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = w * dpr; canvas.height = h * dpr;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    var amp = clamp(height * 0.085, 7, 34), wave = clamp(w * 0.5, 300, 760);
    var top = -amp * 2, cell = (height - amp - top) / rows, slice = cell / 8;
    var whites = ['#ffffff', '#e4e4e4', '#c4c4c4'], blacks = ['#000000', '#1c1c1c', '#363636'];

    function phase(x) { return x / wave * Math.PI * 2 + 0.6; }
    function y(row, x) { return top + row * cell + amp * Math.sin(phase(x) + row * 0.16); }
    for (var row = 0; row < rows; row++) for (var i = 0; i * slice < w; i++) {
      var x0 = i * slice, x1 = x0 + slice + 0.7;
      var slope = Math.cos(phase(x0) + row * 0.16);          // which way the cloth faces
      var tone = slope < -0.72 ? 2 : slope < -0.1 ? 1 : 0;
      c.fillStyle = ((Math.floor(i / 8) + row) % 2 ? whites : blacks)[tone];
      c.beginPath();
      c.moveTo(x0, y(row, x0)); c.lineTo(x1, y(row, x1));
      c.lineTo(x1, y(row + 1, x1) + 0.5); c.lineTo(x0, y(row + 1, x0) + 0.5);
      c.fill();
    }
    // hem
    c.beginPath();
    for (var x = 0; x <= w + 8; x += 8) c[x ? 'lineTo' : 'moveTo'](x, y(rows, x));
    c.lineWidth = clamp(cell * 0.09, 4, 8); c.strokeStyle = '#000'; c.stroke();
  }

  /* ------------------------------------------------------------------
   * 3. THE REV COUNTER
   * ------------------------------------------------------------------ */
  var hero = $('.hero'), tach = $('.tach');
  var narrow = window.matchMedia('(max-width: 859px)');
  var A0 = 135, SWEEP = 270;           // dial start angle and sweep, degrees
  var hand;

  (function drawTach() {
    var s = el('svg', { viewBox: '0 0 600 600', 'aria-hidden': 'true' }, tach);
    el('circle', { cx: 300, cy: 300, r: 298, 'class': 'tach__rim' }, s);
    el('circle', { cx: 300, cy: 300, r: 282, fill: '#000' }, s);
    for (var i = 0; i <= 100; i++) {
      var major = i % 10 === 0, half = i % 5 === 0, a = A0 + SWEEP * i / 100;
      var p = polar(300, 300, 272, a), q = polar(300, 300, major ? 232 : half ? 246 : 256, a);
      el('line', { x1: p[0], y1: p[1], x2: q[0], y2: q[1], stroke: i >= 84 ? '#ff4b1f' : '#fff', 'stroke-width': major ? 10 : 4 }, s);
      if (major) {
        var t = polar(300, 300, 192, a);
        el('text', { x: t[0], y: t[1], 'class': 'dial-num', 'font-size': 54 }, s).textContent = i / 10;
      }
    }
    el('text', { x: 300, y: 440, 'class': 'tach__unit' }, s).textContent = '1/min \u00d7 1000';
    hand = el('path', { d: 'M236 291 L300 286 L560 296 L560 304 L300 314 L236 309 Z', fill: '#ff4b1f', 'class': 'tach__needle' }, s);
    el('circle', { cx: 300, cy: 300, r: 46, fill: '#000', stroke: '#fff', 'stroke-width': 7 }, s);
  })();

  function needle(revs) { hand.style.transform = 'rotate(' + (A0 + SWEEP * revs / 10) + 'deg)'; }
  var settle;
  function rev() {
    if (calm) return;
    clearTimeout(settle);
    needle(9.6);
    settle = setTimeout(function () { needle(1); }, 850);
  }
  needle(1);

  // The dial (or the flags, on phones) starts a race. js/race/ loads on demand.
  function race() {
    var ready = import('./race/main.js');
    setTimeout(function () { ready.then(function (r) { r.open(); }); }, calm ? 0 : 450);
  }
  tach.addEventListener('click', function () { rev(); race(); });
  $('.race-flags').addEventListener('click', race);
  setTimeout(rev, 400);                // start-up sweep, once

  function drawHero() {
    var h = hero.getBoundingClientRect(), nameEl = $('.hero__name');
    var room = nameEl.getBoundingClientRect().top - h.top;
    drawFlag($('.flag', hero), room - (narrow.matches ? 6 : clamp(room * 0.1, 12, 44)), !narrow.matches && room < 260 ? 3 : 5);
  }
  function drawTrack() {
    var room = parseFloat(getComputedStyle($('.track')).paddingTop);
    drawFlag($('.track .flag'), room * 0.84, 5);
  }
  // Fires on load too, and again if fonts change the section's height.
  new ResizeObserver(drawHero).observe(hero);
  new ResizeObserver(drawTrack).observe($('.track'));
  if (document.fonts) document.fonts.ready.then(drawHero);
  showPaint();

  /* ------------------------------------------------------------------
   * 4. FIVE GAUGES  one per skill group, one tick per skill
   * ------------------------------------------------------------------ */
  (function gauges() {
    var bar = $('.gauges');
    var groups = $$('.stack__group');
    var sizes = [[17, 1], [20.5, 2], [28, 3], [20.5, 2], [17, 1]];
    bar.setAttribute('role', 'tablist');
    bar.setAttribute('aria-label', 'Skill groups');

    var tabs = groups.map(function (g, i) {
      var items = $$('.stack__item', g);
      var b = document.createElement('button');
      b.className = 'gauge';
      b.type = 'button';
      b.id = 'tab-' + g.id;
      b.style.setProperty('--size', sizes[i][0]);
      b.style.setProperty('--z', sizes[i][1]);
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-controls', g.id);
      g.setAttribute('role', 'tabpanel');
      g.setAttribute('aria-labelledby', b.id);

      var s = el('svg', { viewBox: '0 0 400 400', 'aria-hidden': 'true' }, b);
      el('circle', { cx: 200, cy: 200, r: 195, 'class': 'rim' }, s);
      var angles = items.map(function (_, n) { return A0 + SWEEP * n / (items.length - 1); });
      angles.forEach(function (a) {
        el('rect', { x: 352, y: 194, width: 32, height: 12, 'class': 'tick', transform: 'rotate(' + a + ' 200 200)' }, s);
      });
      var needle = el('path', { d: 'M200 193 L346 197 L346 203 L200 207 Z', 'class': 'needle' }, s);
      el('circle', { cx: 200, cy: 200, r: 34, 'class': 'hub' }, s);
      var label = document.createElement('span');
      label.className = 'gauge__label';
      label.textContent = g.dataset.short;
      b.appendChild(label);
      b.style.setProperty('--n', i);
      bar.appendChild(b);

      function read(n) {
        needle.style.transform = 'rotate(' + angles[n] + 'deg)';
        items.forEach(function (it, m) { it.classList.toggle('is-read', m === n); });
      }
      read(0);
      b.addEventListener('click', function () { stopNudging(true); select(i); });
      b.read = read;
      b.count = items.length;
      return b;
    });

    // Twitch every few seconds while on screen, until a gauge has been picked.
    var nudges = 0, nudging;
    function nudge() {
      bar.classList.remove('is-nudging');
      void bar.offsetWidth;            // restart the animation
      bar.classList.add('is-nudging');
      if (++nudges >= 6) stopNudging();
    }
    function stopNudging(picked) {
      clearInterval(nudging);
      if (picked === true) { watch.disconnect(); bar.classList.remove('is-nudging'); }
    }
    var watch = new IntersectionObserver(function (e) {
      clearInterval(nudging);
      if (!e[0].isIntersecting || calm || nudges >= 6) return;
      nudge();
      nudging = setInterval(nudge, 3500);
    }, { threshold: 0.6 });
    watch.observe(bar);

    // Guided reading: the color steps down the open list, needle in step.
    var current = 0, line = 0, reading, onScreen = false;
    function guide() {
      clearInterval(reading);
      if (calm || !onScreen) return;
      reading = setInterval(function () {
        if (document.hidden) return;
        line = (line + 1) % tabs[current].count;
        tabs[current].read(line);
      }, 1000);
    }
    new IntersectionObserver(function (e) {
      onScreen = e[e.length - 1].isIntersecting;
      guide();
    }).observe($('.stack'));

    function select(i, focus) {
      current = i;
      line = 0;
      tabs[i].read(0);
      guide();
      tabs.forEach(function (t, n) {
        t.setAttribute('aria-selected', String(n === i));
        t.tabIndex = n === i ? 0 : -1;
        groups[n].hidden = n !== i;
      });
      if (focus) tabs[i].focus();
    }
    bar.addEventListener('keydown', function (e) {
      var i = tabs.indexOf(document.activeElement), n = tabs.length;
      var to = { ArrowRight: (i + 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key];
      if (i < 0 || to === undefined) return;
      e.preventDefault();
      stopNudging(true);
      select(to, true);
    });
    select(2);
  })();

  /* ------------------------------------------------------------------
   * 5. TICKER  items live in index.html; a silent copy closes the loop
   * ------------------------------------------------------------------ */
  (function ticker() {
    if (calm) return;                  // stays a plain, sideways-scrollable list
    var track = $('.ticker__track'), pause = $('.ticker__pause');
    var copy = track.cloneNode(true);
    copy.setAttribute('aria-hidden', 'true');
    $$('a', copy).forEach(function (a) { a.tabIndex = -1; });
    track.parentElement.appendChild(copy);
    pause.addEventListener('click', function () {
      pause.textContent = $('.ticker').classList.toggle('is-paused') ? 'Play' : 'Pause';
    });
  })();

  /* ------------------------------------------------------------------
   * 6. AFTER HOURS  the walk is all CSS; stop it when paused or off screen
   * ------------------------------------------------------------------ */
  var night = $('.night'), rest = $('.night__pause');
  rest.addEventListener('click', function () {
    rest.textContent = night.classList.toggle('is-paused') ? 'Play' : 'Pause';
  });
  new IntersectionObserver(function (e) {
    night.classList.toggle('is-away', !e[0].isIntersecting);
  }).observe(night);

  /* ------------------------------------------------------------------
   * 7. DRIVE-BY HEADINGS  a little 911 uncovers each one, once
   * ------------------------------------------------------------------ */
  (function driveby() {
    var cars = [['riviera', '#000'], ['rubystone', '#fff'], ['speed', '#000'], ['mint', '#000'], ['needle', '#000'], ['signal', '#000']];

    function draw911() {
      var s = el('svg', { viewBox: '0 0 224 74', 'class': 'driveby__car', 'aria-hidden': 'true' });
      // classic shape: small ducktail, one long curve off the roof, upright
      // screen, round lamp on a raised front wing
      el('path', { fill: 'currentColor', stroke: '#000', 'stroke-width': 3, 'stroke-linejoin': 'round', d: 'M6 54 Q5 45 13 41 L10 33 L30 33 Q62 11 98 8 Q122 6 135 14 L157 32 Q174 34 186 32 Q207 30 214 44 L219 53 L215 61 L8 61 Z' }, s);
      el('path', { fill: '#000', d: 'M45 32 Q68 17 95 14 L96 32 Z M102 14 Q119 12 129 18 L146 32 L103 32 Z' }, s);
      el('path', { stroke: '#000', 'stroke-width': 2, fill: 'none', d: 'M99 14 L99 55 M147 33 L144 55 M106 39 L114 39' }, s);
      el('path', { fill: '#000', d: 'M72 54 H156 V60 H72 Z M194 53 H219 L216 59 H194 Z M5 52 H34 V58 H7 Z' }, s);
      el('ellipse', { cx: 206, cy: 42, rx: 5.5, ry: 7.5, fill: '#fff', stroke: '#000', 'stroke-width': 2 }, s);
      el('path', { fill: '#ff2438', d: 'M8 43 L19 43 L19 50 L6 50 Z' }, s);
      [50, 178].forEach(function (x) {
        el('circle', { cx: x, cy: 57, r: 16, fill: '#000' }, s);
        el('circle', { cx: x, cy: 57, r: 8, fill: '#fff' }, s);
        el('circle', { cx: x, cy: 57, r: 3, fill: '#000' }, s);
      });
      return s;
    }

    var watch = new IntersectionObserver(function (entries) {
      var order = 0;
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        watch.unobserve(e.target);
        drive(e.target, order++ * 220);
      });
    }, { rootMargin: '0px 0px -4% 0px' });

    function drive(h, delay) {
      var mark = h.firstChild, car = h.lastChild;
      var length = car.getBoundingClientRect().width, width = mark.offsetWidth;
      var exit = window.innerWidth - h.getBoundingClientRect().left + 10;
      var speed = clamp(window.innerWidth * 0.75, 420, 1000) / 1000;      // px per ms
      var total = (exit + length) / speed;
      // The paint starts at the middle of the car, so the two stay in step.
      mark.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }],
        { duration: width / speed, delay: delay + length / 2 / speed, fill: 'backwards' })
        .onfinish = function () { h.classList.add('is-revealed'); };
      mark.style.clipPath = '';
      car.style.visibility = 'visible';
      car.animate([{ transform: 'translateX(' + -length + 'px)' }, { transform: 'translateX(' + exit + 'px)' }],
        { duration: total, delay: delay, fill: 'both' })
        .onfinish = function () { car.remove(); };
    }

    $$('.bio .section-title, .bio__list strong, .stack .section-title, .about .section-title, .role h3').forEach(function (h, i) {
      var mark = document.createElement('span');
      mark.className = 'driveby__mark';
      mark.textContent = h.textContent;
      h.textContent = '';
      h.classList.add('driveby');
      h.style.setProperty('--car', 'var(--' + cars[i % cars.length][0] + ')');
      h.style.setProperty('--on-car', cars[i % cars.length][1]);
      h.appendChild(mark);
      if (calm) { h.classList.add('is-revealed'); return; }
      mark.style.clipPath = 'inset(0 100% 0 0)';
      h.appendChild(draw911());
      watch.observe(h);
    });
  })();

  /* ------------------------------------------------------------------
   * 8. LIGHT BARS  come on when a project scrolls into view
   * ------------------------------------------------------------------ */
  var lights = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      e.target.classList.add('visible');
      lights.unobserve(e.target);
    });
  }, { rootMargin: '0px 0px -25% 0px' });
  $$('.project-card').forEach(function (c) { lights.observe(c); });

  /* ------------------------------------------------------------------
   * 9. ONE DOSE  the grinder works, once per visit; nothing hints at it
   * ------------------------------------------------------------------ */
  $('.grind-hit').addEventListener('click', function () {
    var counter = $('.coffee__counter');
    counter.classList.add('is-grinding');
    setTimeout(function () { counter.classList.replace('is-grinding', 'is-ground'); }, calm ? 0 : 3000);
  }, { once: true });
})();
