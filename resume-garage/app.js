/* Resume Garage: the screen. The rules live in core.js. */
(function () {
  'use strict';

  var G = window.Garage, KEY = 'resume-garage';
  var state = null, current = null, tab = 'bullets', query = '', editing = null, past = [], order = 'match', rating = false;
  var $ = function (s) { return document.querySelector(s); };

  /* --- small helpers ------------------------------------------------------ */
  // h('button', { onclick: f, 'aria-label': 'x' }, 'text', child, ...) : text is never parsed as HTML
  function h(tag, attrs) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
      else if (v === true) n.setAttribute(k, '');
      else if (v !== false && v != null) n.setAttribute(k, v);
    });
    [].slice.call(arguments, 2).forEach(function add(c) {
      if (Array.isArray(c)) c.forEach(add);
      else if (c || c === 0) n.append(c);
    });
    return n;
  }
  function version() { return G.byId(state.versions, current) || state.versions[0]; }
  function isGeneric() { return version() === state.versions[0]; }
  function plural(n, one) { return n + ' ' + one + (n === 1 ? '' : 's'); }

  var toastTimer;
  function toast(text, action) {
    clearTimeout(toastTimer);
    $('.toast').replaceChildren(h('span', null, text), action ? h('button', { type: 'button', onclick: undo }, 'Undo') : '');
    $('.toast').classList.add('is-up');
    toastTimer = setTimeout(function () { $('.toast').classList.remove('is-up'); }, action ? 8000 : 4000);
  }

  /* --- saving and undo ---------------------------------------------------- */
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { toast('This browser could not save your changes. Use "Save backup" before you close the page.'); }
  }
  function load() {
    var raw = null;
    try {
      raw = localStorage.getItem(KEY);
      if (raw) state = G.normalize(JSON.parse(raw));
    } catch (e) {
      try { if (raw) localStorage.setItem(KEY + '-unreadable', raw); } catch (e2) { /* nothing more to try */ }
    }
    if (state) current = state.versions[0].id;
  }
  function remember(snapshot) { past.push(snapshot); if (past.length > 60) past.shift(); }
  function change(fn) {
    var before = JSON.stringify(state), result = fn();
    if (JSON.stringify(state) !== before) { remember(before); save(); }
    render();
    return result;
  }
  function undo() {
    if (!past.length) return;
    state = JSON.parse(past.pop());
    if (state && !G.byId(state.versions, current)) current = state.versions[0].id;
    $('.toast').classList.remove('is-up');
    if (state) save(); else try { localStorage.removeItem(KEY); } catch (e) { /* not saved anyway */ }
    render();
  }

  /* A labelled input tied to obj[key]. The page updates as you type; undo steps back a whole edit. */
  function field(label, obj, key, opts) {
    opts = opts || {};
    var before;
    var input = h(opts.rows ? 'textarea' : 'input', {
      rows: opts.rows, type: opts.rows ? null : opts.type || 'text', placeholder: opts.placeholder, 'data-k': (obj.id || 'me') + key,
      onfocus: function () { before = JSON.stringify(state); },
      oninput: function () {
        obj[key] = input.value;
        save(); renderPaper();
        if (opts.oninput) opts.oninput();
      },
      onchange: function () {
        if (before && before !== JSON.stringify(state)) { remember(before); before = JSON.stringify(state); $('[data-do="undo"]').disabled = false; }   // redrawing the tabs here would swallow a click on one
      }
    });
    input.value = obj[key];
    return h('label', { 'class': 'field' + (opts.wide ? ' field--wide' : '') }, h('span', null, label), input, opts.hint && h('small', null, opts.hint));
  }

  /* --- top bar and versions ----------------------------------------------- */
  function renderTop() {
    $('[data-do="undo"]').disabled = !past.length;
    ['copy', 'backup', 'print'].forEach(function (d) { $('[data-do="' + d + '"]').disabled = !state; });
    $('.versions').replaceChildren.apply($('.versions'), !state ? [] : state.versions.map(function (v) {
      return h('button', {
        type: 'button', 'data-k': 'v' + v.id, 'aria-pressed': String(v === version()),
        onclick: function () { current = v.id; if (isGeneric() && tab === 'job') tab = 'bullets'; editing = null; render(); }
      }, v.name || 'Untitled job');
    }).concat(h('button', { type: 'button', 'class': 'versions__new', 'data-k': 'new', onclick: newJob }, '+ New job version')));
  }
  function newJob() {
    change(function () { current = G.addVersion(state, '').id; tab = 'job'; });
    show('edit');
    var name = $('[data-k="' + current + 'name"]');
    name.focus();
  }

  /* --- left side ---------------------------------------------------------- */
  function renderBench() {
    var bench = $('.bench');
    if (!state) return bench.replaceChildren(welcome());
    var tabs = [['bullets', 'Bullets'], ['details', 'My details']];
    if (!isGeneric()) tabs.push(['job', 'This job']);
    bench.replaceChildren(
      h('div', { 'class': 'tabs', role: 'group', 'aria-label': 'What to edit' }, tabs.map(function (t) {
        return h('button', { type: 'button', 'data-k': 'tab' + t[0], 'aria-pressed': String(tab === t[0]), onclick: function () { tab = t[0]; render(); } }, t[1]);
      })),
      tab === 'details' ? details() : tab === 'job' ? job() : bullets()
    );
  }
  function welcome() {
    function start(make) { return function () { change(function () { state = make(); current = state.versions[0].id; tab = make === G.blank ? 'details' : 'bullets'; }); }; }
    return h('div', { 'class': 'welcome' },
      h('h2', null, 'One generic resume. A pile of spare bullets.'),
      h('p', null, 'Store every bullet point you have ever written. Keep a generic resume, then make a copy for each job and swap in the bullets that suit it.'),
      h('div', { 'class': 'row' },
        h('button', { type: 'button', 'class': 'is-main', onclick: start(G.blank) }, 'Start my resume'),
        h('button', { type: 'button', onclick: start(G.sample) }, 'Try it with an example')),
      h('p', { 'class': 'quiet' }, 'Everything is saved in this browser. Nothing leaves your computer unless you ask Claude to rate your bullets.'));
  }

  function chips(words) {
    return words.length ? h('p', { 'class': 'chips' }, h('span', { 'class': 'sr' }, 'Matches the job post: '), words.map(function (w) { return h('span', null, w); })) : null;
  }
  function bullets() {
    var v = version(), found = G.matches(state, v.post);
    var search = h('input', { type: 'search', placeholder: 'Search bullets and tags', 'aria-label': 'Search bullets and tags', 'data-k': 'search', oninput: function () { query = search.value; fill(); } });
    search.value = query;
    var out = h('div');
    function fill() {
      var q = query.trim().toLowerCase().replace(/^#/, '');
      out.replaceChildren.apply(out, state.roles.map(function (r) { return roleBank(r, v, found, q); }));
      if (!state.roles.length) out.append(h('p', { 'class': 'quiet' }, 'Add a job under "My details" first. Bullets belong to a job.'));
    }
    fill();
    var sort = h('select', { 'data-k': 'order', onchange: function () { order = sort.value; fill(); } },
      h('option', { value: 'match' }, v.post.trim() ? 'Closest to the job post' : 'Order added'),
      h('option', { value: 'star' }, 'Best STAR score'),
      h('option', { value: 'fix' }, 'Needs the most work'));
    sort.value = order;
    return h('div', null, search, starBar(), h('label', { 'class': 'sort' }, 'Sort by ', sort), out);
  }
  function roleBank(r, v, found, q) {
    var all = G.bank(state, r.id), picks = v.picks[r.id];
    var shown = all.filter(function (b) { return !q || (b.text + ' ' + b.tags.join(' ')).toLowerCase().indexOf(q) >= 0; });
    function rank(b) {      // highest first; unrated bullets go last when sorting by rating
      var s = G.starScore(b);
      return order === 'match' ? found[b.id].score : s === null ? -99 : order === 'star' ? s : -s;
    }
    shown = shown.map(function (b, i) { return [b, i]; }).sort(function (x, y) { return rank(y[0]) - rank(x[0]) || x[1] - y[1]; }).map(function (x) { return x[0]; });
    var box = h('textarea', { rows: 2, 'data-k': 'add' + r.id, 'aria-label': 'New bullets for ' + (r.title || r.company || 'this job'), placeholder: 'Add bullets, one per line. End with #tags if you like.' });
    return h('section', { 'class': 'bank' },
      h('h2', null, [r.title, r.company].filter(Boolean).join(', ') || 'Untitled role'),
      h('p', { 'class': 'quiet' }, picks.length + ' of ' + plural(all.length, 'bullet') + ' on this resume'),
      h('form', {
        'class': 'bank__add', onsubmit: function (e) {
          e.preventDefault();
          var text = box.value;
          if (!text.trim()) return box.focus();
          box.value = '';
          var added = change(function () { return G.addBullets(state, r.id, text); });
          toast('Added ' + plural(added.length, 'bullet') + ' to the bank.', true);
        }
      }, box, h('button', { type: 'submit' }, 'Add')),
      h('ul', null, shown.map(function (b) { return bankItem(b, r, picks, found[b.id].words); })),
      q && !shown.length && h('p', { 'class': 'quiet' }, 'Nothing here matches your search.'));
  }
  function bankItem(b, r, picks, matched) {
    var on = picks.indexOf(b.id) >= 0;
    if (editing === b.id) {
      var box = h('textarea', { rows: 3, 'data-k': 'edit' + b.id, 'aria-label': 'Edit bullet' });
      box.value = b.text + b.tags.map(function (t) { return ' #' + t; }).join('');
      var done = function (e) {
        e.preventDefault();
        var next = G.parseBullet(box.value.replace(/\s*\n\s*/g, ' '));
        if (!next.text) return box.focus();
        editing = null;
        change(function () { b.text = next.text; b.tags = next.tags; });
        if (/\[[^\]]+\]/.test(next.text)) toast('Saved, but there is still a blank in [brackets] to fill in.');
      };
      return h('li', { 'class': 'is-editing' }, h('form', { onsubmit: done }, box, h('div', { 'class': 'row' },
        h('button', { type: 'submit', 'class': 'is-main' }, 'Save'),
        h('button', { type: 'button', onclick: function () { editing = null; render(); } }, 'Cancel'))));
    }
    return h('li', { 'class': on ? 'is-on' : '' },
      h('label', null,
        h('input', {
          type: 'checkbox', checked: on, 'data-k': 'pick' + b.id, onchange: function () {
            change(function () {
              if (on) picks.splice(picks.indexOf(b.id), 1); else picks.push(b.id);
            });
          }
        }),
        h('span', null, b.text)),
      chips(matched),
      starCard(b),
      h('div', { 'class': 'bank__tools' },
        b.tags.map(function (t) { return h('button', { type: 'button', 'class': 'tag', onclick: function () { query = '#' + t; render(); } }, '#' + t); }),
        h('button', { type: 'button', 'class': 'link', 'aria-label': 'Edit: ' + b.text, onclick: function () { edit(b); } }, 'Edit'),
        h('button', { type: 'button', 'class': 'link', 'aria-label': 'Delete: ' + b.text, onclick: function () { change(function () { G.removeBullet(state, b.id); }); toast('Bullet deleted from every version.', true); } }, 'Delete')));
  }

  function edit(b, text) {
    editing = b.id;
    render();
    var box = $('[data-k="edit' + b.id + '"]');
    if (text) box.value = text + b.tags.map(function (t) { return ' #' + t; }).join('');
    box.focus();
    var blank = /\[[^\]]+\]/.exec(box.value);     // land on the first thing to fill in
    if (blank) box.setSelectionRange(blank.index, blank.index + blank[0].length);
  }

  /* --- STAR ratings, from Claude by way of star-server.js ------------------- */
  var BATCH = 25;
  function unrated() { return state.bullets.filter(function (b) { return G.starScore(b) === null && b.text.length <= 1000; }); }
  function starBar() {
    var n = unrated().length;
    if (location.protocol === 'file:') return h('p', { 'class': 'starbar quiet' }, 'To rate bullets with Claude, run "npm start" and open localhost:8081/resume-garage/. The README has the steps.');
    if (!state.bullets.length) return null;
    return h('div', { 'class': 'starbar' },
      h('button', { type: 'button', 'class': 'is-main', 'data-k': 'rate', disabled: rating || !n, onclick: rateAll },
        rating ? 'Claude is reading\u2026' : n ? 'Rate ' + plural(n, 'bullet') + ' with STAR' : 'Every bullet is rated'),
      n > 0 && h('p', { 'class': 'quiet' }, 'Sends the bullets and job titles to Claude. Your name, contact details and employers are left out, unless a bullet mentions them.'));
  }
  function rateAll() {
    var todo = unrated().map(function (b) { return { id: b.id, text: b.text, role: G.byId(state.roles, b.role).title.slice(0, 200) }; });
    var done = 0, failed = '';
    rating = true;
    render();
    function next() {
      var batch = todo.splice(0, BATCH);
      if (!batch.length) return;
      return fetch('api/star', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bullets: batch.map(function (b) { return { role: b.role, text: b.text }; }) })
      }).then(function (r) {
        return r.json().catch(function () { throw new Error('The local server gave an answer this page cannot read. Restart it with "npm start".'); }).then(function (body) {
          if (!r.ok) throw new Error(body.error || 'Rating failed.');
          change(function () {
            batch.forEach(function (b, i) { if (G.setStar(G.byId(state.bullets, b.id), b.text, body.ratings[i])) done++; });
          });
          return next();
        });
      }, function () { throw new Error('The local server is not running. Start it with "npm start".'); });
    }
    next().catch(function (e) { failed = e.message; }).then(function () {
      rating = false;
      render();
      toast(failed ? (done ? 'Rated ' + plural(done, 'bullet') + ', then stopped. ' : '') + failed : 'Rated ' + plural(done, 'bullet') + '.');
    });
  }
  function starBadge(b) {
    var score = G.starScore(b);
    if (score === null) return null;
    return h('p', { 'class': 'star' },
      h('strong', null, score + '/10'),
      ['situation', 'task', 'action', 'result'].map(function (p) {
        return h('span', { 'class': 'star__part is-' + b.star[p], title: p[0].toUpperCase() + p.slice(1) + ': ' + b.star[p] }, h('span', { 'aria-hidden': 'true' }, p[0].toUpperCase()), h('span', { 'class': 'sr' }, p + ' ' + b.star[p] + ', '));
      }));
  }
  function starCard(b) {
    if (G.starScore(b) === null) return null;
    return h('div', { 'class': 'starcard' }, starBadge(b), h('p', null, b.star.tip),
      b.star.rewrite && h('details', null, h('summary', null, 'See a rewrite'), h('p', null, b.star.rewrite),
        h('button', { type: 'button', 'aria-label': 'Edit this rewrite of: ' + b.text, onclick: function () { edit(b, b.star.rewrite); } }, 'Edit and use it')));
  }

  function details() {
    var p = state.profile;
    function group(items, title, fields, remove, name) {
      return items.map(function (it, i) {
        return h('fieldset', null, h('legend', null, title(it)), h('div', { 'class': 'grid' }, fields(it)),
          h('div', { 'class': 'row' },
            h('button', { type: 'button', 'class': 'link', 'data-k': 'up' + it.id, disabled: i === 0, onclick: function () { change(function () { G.move(items, i, -1); }); } }, 'Move up'),
            h('button', { type: 'button', 'class': 'link', 'data-k': 'down' + it.id, disabled: i === items.length - 1, onclick: function () { change(function () { G.move(items, i, 1); }); } }, 'Move down'),
            h('button', { type: 'button', 'class': 'link', onclick: function () { change(function () { remove(it); }); toast(name + ' removed.', true); } }, 'Remove')));
      });
    }
    return h('div', { 'class': 'details' },
      h('p', { 'class': 'quiet' }, 'These appear on every version.'),
      h('div', { 'class': 'grid' },
        field('Name', p, 'name'), field('Job title', p, 'title'), field('Email', p, 'email', { type: 'email' }), field('Phone', p, 'phone', { type: 'tel' }),
        field('Location', p, 'location'), field('Links', p, 'links', { hint: 'Separate with commas' }),
        field('Summary', state, 'summary', { rows: 3, wide: true }),
        field('Skills', state, 'skills', { rows: 3, wide: true, hint: 'One group per line, for example "Languages: TypeScript, SQL"' })),
      h('div', { 'class': 'head' }, h('h2', null, 'Jobs'), h('button', { type: 'button', onclick: function () { var r = change(function () { return G.addRole(state); }); $('[data-k="' + r.id + 'title"]').focus(); } }, 'Add a job')),
      group(state.roles, function (r) { return r.company || r.title || 'New job'; }, function (r) {
        return [field('Job title', r, 'title'), field('Company', r, 'company'), field('Dates', r, 'dates', { placeholder: '2022 to now' }), field('Location', r, 'location')];
      }, function (r) { G.removeRole(state, r.id); }, 'Job and its bullets'),
      h('div', { 'class': 'head' }, h('h2', null, 'Education'), h('button', { type: 'button', onclick: function () { var e = { id: G.id(), school: '', degree: '', dates: '' }; change(function () { state.education.push(e); }); $('[data-k="' + e.id + 'school"]').focus(); } }, 'Add a school')),
      group(state.education, function (e) { return e.school || 'New school'; }, function (e) {
        return [field('School', e, 'school'), field('Degree', e, 'degree'), field('Dates', e, 'dates')];
      }, function (e) { state.education = state.education.filter(function (x) { return x !== e; }); }, 'School'));
  }

  function job() {
    var v = version();
    var pick = h('button', {
      type: 'button', 'class': 'is-main', disabled: !v.post.trim(), onclick: function () {
        var n = change(function () { return G.pickBest(state, v); });
        toast(n ? 'Swapped in ' + plural(n, 'bullet') + '.' : 'Your bullets already match this post as well as they can.', !!n);
      }
    }, 'Pick the best matches');
    return h('div', { 'class': 'details' },
      h('div', { 'class': 'grid' },
        field('Name this version', v, 'name', { wide: true, placeholder: 'Company, role', oninput: renderTop }),
        field('Job post', v, 'post', { rows: 9, wide: true, placeholder: 'Paste the job post here', oninput: function () { pick.disabled = !v.post.trim(); } })),
      h('div', { 'class': 'row' }, pick),
      h('p', { 'class': 'quiet' }, 'This compares words, so it is a head start and not a verdict. Read the result before you send it.'),
      h('h2', null, 'Just for this job'),
      h('p', { 'class': 'quiet' }, 'Leave these empty to use the generic ones.'),
      h('div', { 'class': 'grid' },
        field('Job title', v, 'title', { wide: true, placeholder: state.profile.title }),
        field('Summary', v, 'summary', { rows: 3, wide: true, placeholder: state.summary }),
        field('Skills', v, 'skills', { rows: 3, wide: true, placeholder: state.skills })),
      h('div', { 'class': 'row' },
        h('button', { type: 'button', onclick: function () { change(function () { v.picks = JSON.parse(JSON.stringify(state.versions[0].picks)); }); toast('Bullets are back to the generic ones.', true); } }, 'Reset to generic bullets'),
        h('button', { type: 'button', onclick: function () { change(function () { state.versions = state.versions.filter(function (x) { return x !== v; }); current = state.versions[0].id; tab = 'bullets'; }); toast('Version deleted.', true); } }, 'Delete this version')));
  }

  /* --- the page ----------------------------------------------------------- */
  var SWAP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h14m-4-4 4 4-4 4M20 16H6m4 4-4-4 4-4" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>';
  function renderPaper(flash) {
    var paper = $('.paper');
    if (!state) { $('.board__status').textContent = ''; paper.replaceChildren(h('div', { 'class': 'paper__ghost', 'aria-hidden': 'true' }, [70, 40, 0, 100, 92, 97, 60, 0, 100, 95, 88, 0, 97, 90, 50].map(function (w) { return h('i', { style: 'width:' + w + '%' }); }))); return fit(); }
    var doc = G.resolve(state, version());
    var roles = doc.roles.filter(function (r) { return r.title || r.company || r.bullets.length; });
    var ed = doc.education.filter(function (e) { return e.school || e.degree; });
    function part(title, body) { return h('section', null, h('h2', null, title), body); }
    paper.replaceChildren.apply(paper, [
      h('header', null, h('h1', null, doc.name || 'Your name'), doc.title && h('p', { 'class': 'paper__title' }, doc.title), doc.contact.length > 0 && h('p', null, doc.contact.join('  |  '))),
      doc.summary && part('Summary', h('p', null, doc.summary)),
      roles.length && part('Experience', roles.map(function (r) {
        return h('div', { 'class': 'job' },
          h('h3', null, h('span', null, [r.title, r.company].filter(Boolean).join(', ')), h('span', null, r.dates)),
          r.location && h('p', { 'class': 'job__place' }, r.location),
          h('ul', null, r.bullets.map(function (b) {
            var button = h('button', { type: 'button', 'data-k': 'swap' + b.id, 'aria-label': 'Swap: ' + b.text, title: 'Swap this bullet', onclick: function (e) { e.stopPropagation(); openSwap(r.id, b.id); } });
            button.innerHTML = SWAP;
            return h('li', { 'class': (b.swapped ? 'is-swapped' : '') + (flash === b.id ? ' is-fresh' : ''), onclick: function () { if (!String(getSelection())) openSwap(r.id, b.id); } }, b.text, button);
          })));
      })),
      doc.skills.length && part('Skills', doc.skills.map(function (s) {
        var at = s.indexOf(':');
        return at > 0 ? h('p', null, h('strong', null, s.slice(0, at + 1)), s.slice(at + 1)) : h('p', null, s);
      })),
      ed.length && part('Education', ed.map(function (e) {
        return h('div', { 'class': 'job' }, h('h3', null, h('span', null, [e.degree, e.school].filter(Boolean).join(', ')), h('span', null, e.dates)));
      }))
    ].filter(Boolean));
    fit();
  }
  // Letter paper is 816 x 1056 CSS pixels with 0.6 inch margins.
  var INNER = 1056 - 2 * 57.6;
  function fit() {
    var paper = $('.paper');
    paper.style.zoom = 1;
    var last = paper.lastElementChild;
    var used = last ? last.getBoundingClientRect().bottom - paper.getBoundingClientRect().top - 57.6 : 0;
    var room = $('.board__hang').clientWidth;
    if (room) paper.style.zoom = Math.min(1, room / 816);
    if (!state || !room) return;
    var pages = Math.max(1, Math.ceil((used - 1) / INNER));
    var swapped = paper.querySelectorAll('.is-swapped').length;
    $('.board__status').textContent = (pages === 1 ? 'Fits on one page' : 'Runs to about ' + pages + ' pages') +
      (isGeneric() ? '' : swapped ? '. ' + plural(swapped, 'bullet') + ' swapped in for this job' : '. Same bullets as generic so far') + '.';
    paper.classList.toggle('is-long', pages > 1);
  }

  /* --- swapping ----------------------------------------------------------- */
  function openSwap(roleId, bulletId) {
    var v = version(), picks = v.picks[roleId], found = G.matches(state, v.post), dialog = $('.swapper');
    var spare = G.bank(state, roleId).filter(function (b) { return picks.indexOf(b.id) < 0; })
      .sort(function (a, b) { return found[b.id].score - found[a.id].score || G.starScore(b) - G.starScore(a); });   // then the better written one
    function finish(fn, fresh) {
      dialog.close();
      change(fn);
      renderPaper(fresh);
      var back = $('[data-k="swap' + (fresh || bulletId) + '"]');
      if (back) back.focus({ preventScroll: true });
    }
    function put(b) { finish(function () { G.swap(v, roleId, bulletId, b.id); }, b.id); }
    var at = picks.indexOf(bulletId);
    var box = h('textarea', { rows: 2, 'aria-label': 'Write a new bullet', placeholder: 'Or write a new one' });
    dialog.replaceChildren(
      h('div', { 'class': 'head' }, h('h2', { id: 'swap-title' }, 'Swap this bullet'), h('button', { type: 'button', onclick: function () { dialog.close(); } }, 'Close')),
      h('p', { 'class': 'swapper__now' }, G.byId(state.bullets, bulletId).text),
      h('div', { 'class': 'row' },
        h('button', { type: 'button', disabled: at === 0, onclick: function () { finish(function () { G.move(picks, at, -1); }, bulletId); } }, 'Move up'),
        h('button', { type: 'button', disabled: at === picks.length - 1, onclick: function () { finish(function () { G.move(picks, at, 1); }, bulletId); } }, 'Move down'),
        h('button', { type: 'button', onclick: function () { finish(function () { picks.splice(at, 1); }); toast('Taken off this version. It is still in the bank.', true); } }, 'Take off')),
      spare.length ? h('ul', null, spare.map(function (b) {
        return h('li', null, h('button', { type: 'button', 'class': 'swapper__pick', onclick: function () { put(b); } }, b.text, chips(found[b.id].words), starBadge(b)));
      })) : h('p', { 'class': 'quiet' }, 'Every bullet you have for this job is already on the page.'),
      h('form', {
        'class': 'bank__add', onsubmit: function (e) {
          e.preventDefault();
          if (!G.parseBullet(box.value).text) return box.focus();
          var made;
          dialog.close();
          change(function () { made = G.addBullets(state, roleId, box.value.replace(/\s*\n\s*/g, ' '))[0]; G.swap(v, roleId, bulletId, made.id); });
          renderPaper(made.id);
        }
      }, box, h('button', { type: 'submit' }, 'Swap in')));
    dialog.showModal();
  }
  $('.swapper').addEventListener('click', function (e) { if (e.target === this) this.close(); });

  /* --- buttons in the top bar --------------------------------------------- */
  function download(name, text, type) {
    var a = h('a', { href: URL.createObjectURL(new Blob([text], { type: type })), download: name });
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  var actions = {
    undo: undo,
    print: function () {
      var title = document.title;
      document.title = [state.profile.name || 'Resume', isGeneric() ? '' : version().name].filter(Boolean).join(' - ');   // the PDF's file name
      window.print();
      document.title = title;
    },
    copy: function () {
      var text = G.toText(G.resolve(state, version()));
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { toast('Copied as plain text.'); }, function () {
        download('resume.txt', text, 'text/plain');
        toast('This browser blocked copying, so it was saved as a text file.');
      });
    },
    backup: function () { download('resume-garage-backup.json', JSON.stringify(state, null, 2), 'application/json'); toast('Backup saved to your downloads.'); },
    restore: function () { $('#file').click(); }
  };
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-do]');
    if (b) actions[b.dataset.do]();
  });
  $('#file').addEventListener('change', function () {
    var input = this, file = input.files[0];
    if (!file) return;
    file.text().then(function (text) {
      var raw = JSON.parse(text);
      if (!raw || raw.app !== 'resume-garage') throw new Error('not a backup');
      change(function () { state = G.normalize(raw); current = state.versions[0].id; tab = 'bullets'; });
      toast('Backup opened.', true);
    }).catch(function () { toast('That file is not a Resume Garage backup. Nothing was changed.'); }).then(function () { input.value = ''; });
  });
  document.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName) && !$('.swapper').open) { e.preventDefault(); undo(); }
  });

  function show(what) {
    document.body.dataset.show = what;
    document.querySelectorAll('.flip button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.show === what)); });
    fit();
  }
  document.querySelectorAll('.flip button').forEach(function (b) { b.addEventListener('click', function () { show(b.dataset.show); window.scrollTo(0, 0); }); });

  function render() {
    var old = document.activeElement, active = old && old.dataset.k, drafts = [];
    // a rating can arrive while you type, so half-written bullets are carried across
    document.querySelectorAll('.bench textarea[data-k^="add"], .bench textarea[data-k^="edit"]').forEach(function (t) { drafts.push([t.dataset.k, t.value]); });
    var caret = old && old.tagName === 'TEXTAREA' ? [old.selectionStart, old.selectionEnd] : null;
    renderTop(); renderBench(); renderPaper();
    drafts.forEach(function (d) { var t = $('[data-k="' + d[0] + '"]'); if (t) t.value = d[1]; });
    var again = active && document.querySelector('[data-k="' + active + '"]');
    if (!again) return;
    again.focus({ preventScroll: true });
    if (caret) again.setSelectionRange(caret[0], caret[1]);
  }
  window.addEventListener('resize', fit);
  // another tab saved: take its copy, so two tabs never overwrite each other
  window.addEventListener('storage', function (e) {
    if (e.key !== KEY || !e.newValue) return;
    state = G.normalize(JSON.parse(e.newValue));
    past = [];
    if (!G.byId(state.versions, current)) current = state.versions[0].id;
    render();
  });

  load();
  render();
})();
