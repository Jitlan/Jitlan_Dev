/* Resume Garage: the data and the rules. No DOM in here.
   state = { profile, summary, skills, roles[], education[], bullets[], versions[] }
   versions[0] is always the generic resume. Every version stores its own picks:
   { roleId: [bulletId, ...] }. A job version's empty title, summary or skills
   falls back to the generic one. */
(function (root) {
  'use strict';

  var count = 0;
  function id() { return Date.now().toString(36) + (count++).toString(36) + Math.random().toString(36).slice(2, 6); }
  function str(v) { return typeof v === 'string' ? v : ''; }
  function list(v) { return Array.isArray(v) ? v.filter(function (x) { return x && typeof x === 'object'; }) : []; }

  function blank() {
    return normalize({ roles: [{ title: '', company: '' }] });
  }

  /* Accepts anything (an old save, an edited backup) and returns a state that is safe to use. */
  function normalize(raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    var p = raw.profile || {}, seen = {};
    function uid(v) {
      var key = typeof v === 'string' && /^[\w-]+$/.test(v) && !seen['$' + v] ? v : id();
      seen['$' + key] = true;
      return key;
    }
    var s = {
      app: 'resume-garage', format: 1,
      profile: { name: str(p.name), title: str(p.title), email: str(p.email), phone: str(p.phone), location: str(p.location), links: str(p.links) },
      summary: str(raw.summary), skills: str(raw.skills)
    };
    s.roles = list(raw.roles).map(function (r) {
      return { id: uid(r.id), title: str(r.title), company: str(r.company), location: str(r.location), dates: str(r.dates) };
    });
    s.education = list(raw.education).map(function (e) {
      return { id: uid(e.id), school: str(e.school), degree: str(e.degree), dates: str(e.dates) };
    });
    var roleOf = {};
    s.bullets = list(raw.bullets).filter(function (b) {
      return str(b.text).trim() && s.roles.some(function (r) { return r.id === b.role; });
    }).map(function (b) {
      var out = { id: uid(b.id), role: b.role, text: str(b.text).trim(), tags: (Array.isArray(b.tags) ? b.tags : []).map(str).filter(Boolean) };
      var star = cleanStar(b.star, out.text);
      if (star) out.star = star;
      roleOf[out.id] = out.role;
      return out;
    });
    s.versions = list(raw.versions).map(function (v) {
      var picks = {};
      s.roles.forEach(function (r) {
        var had = v.picks && Array.isArray(v.picks[r.id]) ? v.picks[r.id] : [];
        picks[r.id] = had.filter(function (b, i) { return roleOf[b] === r.id && had.indexOf(b) === i; });
      });
      return { id: uid(v.id), name: str(v.name), post: str(v.post), title: str(v.title), summary: str(v.summary), skills: str(v.skills), picks: picks };
    });
    if (!s.versions.length) s.versions.push({ id: id(), name: '', post: '', title: '', summary: '', skills: '', picks: {} });
    s.versions[0].name = 'Generic';
    s.roles.forEach(function (r) { if (!s.versions[0].picks[r.id]) s.versions[0].picks[r.id] = []; });
    return s;
  }

  /* --- STAR ratings: the model judges four parts, this turns them into a score out of 10 ---
     On a one-line bullet, what you did and what changed matter most. */
  var PARTS = [['situation', 1], ['task', 1], ['action', 4], ['result', 4]], LEVEL = { missing: 0, hinted: 0.5, clear: 1 };
  function cleanStar(s, text) {
    if (!s || typeof s !== 'object' || !PARTS.every(function (p) { return Object.prototype.hasOwnProperty.call(LEVEL, s[p[0]]); })) return null;
    if (s.of !== undefined && s.of !== text) return null;    // the bullet was edited since
    return { of: text, situation: s.situation, task: s.task, action: s.action, result: s.result, tip: str(s.tip), rewrite: str(s.rewrite) };
  }
  function starScore(bullet) {
    var s = bullet.star;
    if (!s || s.of !== bullet.text) return null;
    return PARTS.reduce(function (sum, p) { return sum + p[1] * LEVEL[s[p[0]]]; }, 0);
  }
  function setStar(bullet, text, rating) {
    if (!bullet || bullet.text !== text) return false;       // deleted or edited while Claude was reading
    var star = cleanStar(rating, text);
    if (star) bullet.star = star;
    return !!star;
  }

  function byId(items, key) { return items.filter(function (x) { return x.id === key; })[0]; }
  function bank(state, roleId) { return state.bullets.filter(function (b) { return b.role === roleId; }); }

  function addVersion(state, name, post) {
    var v = { id: id(), name: name, post: post || '', title: '', summary: '', skills: '', picks: JSON.parse(JSON.stringify(state.versions[0].picks)) };
    state.versions.push(v);
    return v;
  }
  function addRole(state) {
    var r = { id: id(), title: '', company: '', location: '', dates: '' };
    state.roles.unshift(r);
    state.versions.forEach(function (v) { v.picks[r.id] = []; });
    return r;
  }
  function removeRole(state, roleId) {
    state.roles = state.roles.filter(function (r) { return r.id !== roleId; });
    state.bullets = state.bullets.filter(function (b) { return b.role !== roleId; });
    state.versions.forEach(function (v) { delete v.picks[roleId]; });
  }

  /* "Built a thing #react #speed" is stored as text plus two tags. Only tags at the end count. */
  function parseBullet(line) {
    var tags = [], text = line.replace(/^\s*(?:[-*\u2022\u25cf\u25aa\u2013\u2014]\s*)+/, '').trim(), m;
    while ((m = /\s#([a-z][\w.+-]*)$/i.exec(text))) { tags.unshift(m[1]); text = text.slice(0, m.index).trim(); }
    return { text: text, tags: tags };
  }
  function addBullets(state, roleId, block) {
    return block.split(/\r?\n/).map(parseBullet).filter(function (b) { return b.text; }).map(function (b) {
      var out = { id: id(), role: roleId, text: b.text, tags: b.tags };
      state.bullets.push(out);
      return out;
    });
  }
  function removeBullet(state, bulletId) {
    state.bullets = state.bullets.filter(function (b) { return b.id !== bulletId; });
    state.versions.forEach(function (v) {
      Object.keys(v.picks).forEach(function (r) { v.picks[r] = v.picks[r].filter(function (b) { return b !== bulletId; }); });
    });
  }
  function swap(version, roleId, outId, inId) {
    var picks = version.picks[roleId], at = picks.indexOf(outId);
    if (at < 0 || picks.indexOf(inId) >= 0) return false;
    picks[at] = inId;
    return true;
  }
  function move(items, from, by) {
    var to = from + by;
    if (from < 0 || to < 0 || to >= items.length) return false;
    items.splice(to, 0, items.splice(from, 1)[0]);
    return true;
  }

  /* --- matching: compares words, nothing cleverer ------------------------ */
  var STOP = {};
  ('a about above across after all also an and any are as at be been being both build but by can candidate company day do each ' +
   'etc every experience for from full good great have help high how if in including into is it its job join just key know like ' +
   'long looking make manage many may more most must need new no not of on one or other our out over own part people per plus ' +
   'position preferred provide ready required requirement responsibility responsible role skill so some someone strong such ' +
   'support take team than that the their them then there these they this those through time to together two up us use used ' +
   'using very want was way we well were what when where which while who will with within without work working would year you your')
    .split(' ').forEach(function (w) { STOP[stem(w)] = true; });
  function stem(w) {
    if (w.length > 5) w = w.replace(/(?:ing|ed)$/, '');
    if (w.length > 3) w = w.replace(/([^s])s$/, '$1');
    if (w.length > 4) w = w.replace(/e$/, '');
    return w;
  }
  function words(text) {
    var found = {};
    (text.toLowerCase().match(/[a-z0-9][a-z0-9+#.]*/g) || []).forEach(function (w) {
      w = w.replace(/\.+$/, '');
      var s = stem(w);
      if ((w.length > 1 || w === 'c' || w === 'r') && !/^\d+$/.test(w) && !STOP[s] && !found['$' + s]) found['$' + s] = w;
    });
    return found;
  }
  /* { bulletId: { score, words[] } }. A word that few of your bullets use counts for more. */
  function matches(state, post) {
    var wanted = words(post || ''), uses = {}, mine = {}, out = {};
    state.bullets.forEach(function (b) {
      mine[b.id] = words(b.text + ' ' + b.tags.join(' '));
      Object.keys(mine[b.id]).forEach(function (w) { uses[w] = (uses[w] || 0) + 1; });
    });
    state.bullets.forEach(function (b) {
      var hit = Object.keys(mine[b.id]).filter(function (w) { return wanted[w]; });
      out[b.id] = {
        score: hit.reduce(function (sum, w) { return sum + 1 + Math.log(state.bullets.length / uses[w]); }, 0),
        words: hit.map(function (w) { return mine[b.id][w]; })
      };
    });
    return out;
  }
  /* Same number of bullets per role as now, best matches first. Roles with no match are left alone. */
  function pickBest(state, version) {
    var m = matches(state, version.post), changed = 0;
    state.roles.forEach(function (r) {
      var now = version.picks[r.id], all = bank(state, r.id);
      if (!all.some(function (b) { return m[b.id].score > 0; })) return;
      var size = now.length || Math.min(3, all.length);
      function place(b) { var i = now.indexOf(b.id); return i < 0 ? 999 : i; }
      var next = all.map(function (b, i) { return { b: b, i: i }; }).sort(function (x, y) {
        return m[y.b.id].score - m[x.b.id].score || place(x.b) - place(y.b) || x.i - y.i;
      }).slice(0, size).map(function (x) { return x.b.id; });
      changed += next.filter(function (b) { return now.indexOf(b) < 0; }).length;
      version.picks[r.id] = next;
    });
    return changed;
  }

  /* --- what goes on the page --------------------------------------------- */
  function resolve(state, version) {
    var g = state.versions[0], p = state.profile;
    return {
      name: p.name, title: version.title || p.title,
      contact: [p.location, p.phone, p.email].concat(p.links.split(/[\n,]/)).map(function (x) { return x.trim(); }).filter(Boolean),
      summary: version.summary || state.summary,
      skills: (version.skills || state.skills).split('\n').map(function (x) { return x.trim(); }).filter(Boolean),
      roles: state.roles.map(function (r) {
        return {
          id: r.id, title: r.title, company: r.company, location: r.location, dates: r.dates,
          bullets: version.picks[r.id].map(function (b) {
            return { id: b, text: byId(state.bullets, b).text, swapped: version !== g && g.picks[r.id].indexOf(b) < 0 };
          })
        };
      }),
      education: state.education
    };
  }
  function toText(doc) {
    function join(parts, by) { return parts.filter(Boolean).join(by); }
    var out = [join([doc.name, doc.title, doc.contact.join(' | ')], '\n')];
    if (doc.summary) out.push('SUMMARY\n' + doc.summary);
    var roles = doc.roles.filter(function (r) { return r.title || r.company || r.bullets.length; }).map(function (r) {
      return join([join([r.title, r.company, r.location], ', '), r.dates].concat(r.bullets.map(function (b) { return '- ' + b.text; })), '\n');
    });
    if (roles.length) out.push('EXPERIENCE\n' + roles.join('\n\n'));
    if (doc.skills.length) out.push('SKILLS\n' + doc.skills.join('\n'));
    var ed = doc.education.map(function (e) { return join([e.degree, e.school, e.dates], ', '); }).filter(Boolean);
    if (ed.length) out.push('EDUCATION\n' + ed.join('\n'));
    return out.join('\n\n') + '\n';
  }

  /* An invented person, for trying the app out. */
  function sample() {
    var s = normalize({
      profile: { name: 'Robin Sample', title: 'Software Engineer', email: 'robin@example.com', phone: '555-0100', location: 'Springfield', links: 'example.com/robin' },
      summary: 'Software engineer with a soft spot for slow pages, unclear tickets and other things that can be fixed.',
      skills: 'Languages: TypeScript, Java, SQL\nFrameworks: React, Spring Boot\nTools: Docker, Playwright, GitHub Actions',
      roles: [
        { id: 'parts', title: 'Software Engineer', company: 'Lugnut Parts Co.', location: 'Springfield', dates: '2022 to now' },
        { id: 'tow', title: 'Junior Developer', company: 'Towaway Software', location: 'Shelbyville', dates: '2019 to 2022' }
      ],
      education: [{ school: 'Springfield State', degree: 'B.S. Computer Science', dates: '2019' }]
    });
    addBullets(s, 'parts', [
      'Rebuilt the parts search in React, cutting the average search from 6 seconds to under 1 #frontend',
      'Moved nightly inventory jobs to Spring Boot services that recover on their own after a failure #backend',
      'Set up GitHub Actions so every pull request is built, tested and deployed to a preview #devops',
      'Wrote the accessibility checklist for the design system and fixed 40 components against it #frontend',
      'Coached three new developers through their first quarter with weekly pairing #mentoring',
      'Replaced a shared spreadsheet with a PostgreSQL reporting API used by finance every morning #backend',
      'Added Playwright tests for checkout, catching four release-blocking bugs in the first month #testing'
    ].join('\n'));
    addBullets(s, 'tow', [
      'Built the driver dispatch screen in TypeScript with live updates for 200 trucks #frontend',
      'Cut the Docker image from 1.9 GB to 240 MB, so deploys finish before the coffee does #devops',
      'Tuned slow SQL queries behind the invoice page, from 12 seconds to 400 milliseconds #backend',
      'Ran the weekly support rotation and wrote the runbook the team still uses #support'
    ].join('\n'));
    s.versions[0].picks.parts = bank(s, 'parts').slice(0, 3).map(function (b) { return b.id; });
    s.versions[0].picks.tow = bank(s, 'tow').slice(1, 3).map(function (b) { return b.id; });
    return s;
  }

  root.Garage = {
    blank: blank, sample: sample, normalize: normalize, byId: byId, bank: bank, addVersion: addVersion, addRole: addRole, removeRole: removeRole,
    parseBullet: parseBullet, addBullets: addBullets, removeBullet: removeBullet, swap: swap, move: move, matches: matches, pickBest: pickBest,
    resolve: resolve, toText: toText, id: id, starScore: starScore, setStar: setStar
  };
})(this);
