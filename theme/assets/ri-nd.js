/* ri-nd.js: "the machine", RoboIntern's 3D centrepiece (New Dawn, on ND.stage from nd-stage.js), and the words that go with it.
     RI.machineState(spec, slug, files, xray) -> what to draw: one lane per column, the model's family, the output
     RI.journey(spec, slug, files, name, xray) -> {title, steps: [html]}: what happens to ONE column, read from the generated
        train.py itself (its KNOWN / PAST / NUMERIC lists and encoders), so the words can't drift away from the code
     RI.machine(host, state, {onPick(name)}) -> {update(state), select(name), dispose()}
   Scene: each column is a paper tape of its values that runs into the model; ignored columns stop short of it; the target y
   goes round the back and meets the prediction at the end. The model's body follows its family: weights on a beam, trees,
   trees that shrink (boosting), layers, a neighbourhood, a bell curve, trend + season, a stack (foundation).
   Column names are real buttons over the canvas (keyboard + screen reader); a tap on a tape does the same. */
(function () {
  var esc = function (s) { return UI.esc(s); }, code = function (s) { return '<code>' + esc(s) + '</code>'; };

  /* ---------------------------------------------------------------- reading the generated code */
  function listOf(src, name) {
    var m = new RegExp('^' + name + ' = (\\[[\\s\\S]*?\\])', 'm').exec(src || '');
    if (!m) return null;
    try { return JSON.parse(m[1].replace(/,\s*\]$/, ']')); } catch (e) { return null; }
  }
  function used(spec, files) {
    var src = files && files.train || '', out = { src: src };
    ['NUMERIC', 'BOOLEAN', 'CATEGORICAL', 'TEXT', 'DATES', 'KNOWN', 'PAST', 'STATIC', 'GROUPS', 'LAGS'].forEach(function (k) { out[k] = listOf(src, k); });
    return out;
  }
  function isUsed(c, spec, u) {
    var has = function (k) { return (u[k] || []).indexOf(c.name) >= 0; };
    if (c.role === 'ignore' || (c.type === 'id' && c.role === 'feature')) return false;
    if (c.role !== 'feature') return true;
    if (!u.src) return true;
    return ['NUMERIC', 'BOOLEAN', 'CATEGORICAL', 'TEXT', 'DATES', 'KNOWN', 'PAST', 'STATIC'].some(has);
  }
  function sampleOf(xray, name) {
    if (!xray) return null;
    var i = xray.head.indexOf(name), r = xray.preview[0];
    return i >= 0 && r && r[i] !== '' ? r[i] : null;
  }
  RI.machineState = function (spec, slug, files, xray) {
    var m = RI.MODEL[slug] || {}, u = used(spec, files), sig = {};
    if (xray) { try { sig = RI.xray.signals(xray, spec); } catch (e) { sig = {}; } }
    var leak = {};
    RI.leaks(spec).concat(xray ? RI.xray.leaks(xray, spec) : []).forEach(function (l) { if (l.level === 'high' && l.col) leak[l.col] = true; });
    return { family: m.family || 'linear', slug: slug, model: m.name || slug, task: spec.task, target: RI.derive(spec).target,
      cols: spec.columns.map(function (c) {
        return { name: c.name, type: c.type, role: c.role === 'feature' && !isUsed(c, spec, u) ? 'ignore' : c.role, key: c.key && c.role === 'feature', known: c.known, leak: !!leak[c.name],
          signal: sig[c.name] ? sig[c.name].score : null, shape: xray ? RI.xray.spark(xray, c.name, c.type) : [] };
      }) };
  };

  RI.journey = function (spec, slug, files, name, xray) {
    var c = spec.columns.filter(function (x) { return x.name === name; })[0], m = RI.MODEL[slug] || {}, u = used(spec, files), src = u.src, s = [];
    if (!c) return null;
    var has = function (k) { return (u[k] || []).indexOf(name) >= 0; }, ex = sampleOf(xray, name), y = RI.derive(spec).target, fc = spec.task === 'forecast';
    var onehot = src.indexOf('OneHotEncoder(') >= 0, ordinal = src.indexOf('OrdinalEncoder(') >= 0, scaled = src.indexOf('("scale", StandardScaler())') >= 0, raw = src.indexOf('numeric = "passthrough"') >= 0 || slug === 'catboost';
    var first = ex !== null ? ' First row of your file: ' + code(ex) + '.' : '';
    var numeric = function () {
      s.push(raw ? 'Goes in as a number. A blank stays blank: these trees learn which way to send it.' : 'A blank becomes the typical (median) value of the training rows' + (src.indexOf('add_indicator=True') >= 0 ? ', and an extra column remembers that it was blank.' : '.'));
      if (scaled) s.push('Then it is put on a common scale (average 0, spread 1), so a column in euros does not outweigh one in years.');
    };
    if (c.role === 'target') {
      if (spec.task === 'cluster') s.push('Never used to form the groups. It is only described per cluster afterwards.');
      else if (spec.task === 'anomaly') s.push(c.type === 'boolean' ? 'Never shown to the detector. It only measures how many known cases it finds.' : 'This is the metric being watched: ' + esc(m.short || m.name) + ' learns its usual level and flags what does not fit.');
      else if (fc) s.push('What you want to know. Its own past goes in as well' + (u.LAGS ? ': the values ' + u.LAGS.slice(0, 5).join(', ') + ' steps back.' : '.'), 'The last ' + spec.horizon + ' ' + RI.FREQ[spec.freq].unit + ' are held back as the test.');
      else s.push('The answer. The model sees it while training and never while predicting.', 'A fifth of the rows is held back, so the score comes from answers it has not seen.');
    } else if (c.role === 'time') {
      s.push(fc || spec.task === 'anomaly' && src.indexOf('STL(') >= 0 ? 'Puts the rows in order.' : 'Sorts the rows: the newest fifth becomes the test, as it will be after you launch.');
      if (/_month_sin|cal_/.test(src)) s.push('Also becomes calendar parts (month, weekday), so the model can see a season.');
    } else if (c.role === 'group') {
      s.push(fc || src.indexOf('STL(') >= 0 ? 'Says which series a row belongs to, so lags never cross from one series into another.' : 'Keeps all rows of one ' + code(name) + ' on the same side of the test. It is never a feature.');
    } else if (c.role === 'ignore') s.push('Left out: the model never sees it.');
    else if (c.type === 'id') s.push('An id is never a feature: a model would memorise rows with it. Mark it <b>g</b> if it repeats, or ignore it.');
    else if (!isUsed(c, spec, u)) s.push(esc(m.name) + ' cannot read this column, so the code leaves it out. ' + (c.type === 'text' ? 'Text needs one of the table models.' : 'Pick a model that uses drivers if it matters.'));
    else if (fc || has('KNOWN') || has('PAST')) {
      if (has('KNOWN')) s.push('Used with its value on the very day you forecast, because you said it is known ahead. Put the coming values in future.csv.');
      else if (has('PAST')) s.push('You only learn it afterwards, so it goes in ' + (src.indexOf('_lag{HORIZON}') >= 0 ? 'as its value ' + spec.horizon + ' ' + RI.FREQ[spec.freq].unit + ' earlier.' : 'as history: never its future values.'));
      else s.push('Describes the series (a region, a kind of shop) and helps the model share what it learns between them.');
      if (c.key) s.push('★ Its change since the last period goes in as well.');
    } else if (c.type === 'numeric') { numeric(); if (c.key && new RegExp(JSON.stringify(name).slice(0, -1) + '(_x_|_sq)').test(src)) s.push('★ Also multiplied with your other key drivers, so the model sees how they act together.'); }
    else if (c.type === 'boolean') { s.push('Yes and no become 1 and 0.'); if (!raw) numeric(); }
    else if (c.type === 'categorical') s.push(slug === 'catboost' ? 'Goes in as its name. CatBoost turns each value into what usually happened with it, using earlier rows only.'
      : onehot ? 'Every value gets a column of its own holding 0 or 1.' + (src.indexOf('min_frequency=10') >= 0 ? ' Values seen fewer than 10 times share one.' : '') : ordinal ? 'Every value gets a number. One that was never seen in training becomes -1.' : 'Its values are compared as names.');
    else if (c.type === 'text') s.push(slug === 'catboost' ? 'CatBoost splits it into words by itself.' : 'Split into words and word pairs, weighted by how telling they are (TF-IDF)' + (src.indexOf('TruncatedSVD') >= 0 ? ', then squeezed into 32 numbers.' : '.'));
    else if (c.type === 'datetime') s.push('Becomes a year, a weekday and a month on a circle, so December sits next to January.');
    if (first && c.role !== 'ignore') s[0] += first;
    return { title: name, role: c.role, type: c.type, steps: s, target: y };
  };

  /* ---------------------------------------------------------------- the scene */
  var MAX_WIDE = 9, MAX_SMALL = 6;
  /* Which columns get a tape: y last, then the ones that matter most (key, leaks, signal), the rest is counted. */
  function lanesOf(state, max) {
    var y = state.cols.filter(function (c) { return c.role === 'target'; })[0], rest = state.cols.filter(function (c) { return c !== y; });
    if (rest.length > max) {
      var rank = rest.map(function (c, i) { return [(c.role === 'time' || c.role === 'group' ? 4 : 0) + (c.leak ? 5 : 0) + (c.key ? 3 : 0) + (c.signal || 0) * 2 - (c.role === 'ignore' ? 3 : 0) - i * 0.001, c]; }).sort(function (a, b) { return b[0] - a[0]; }).slice(0, max).map(function (r) { return r[1]; });
      rest = rest.filter(function (c) { return rank.indexOf(c) >= 0; });
    }
    return { lanes: rest, y: y, more: state.cols.length - rest.length - (y ? 1 : 0) };
  }
  function rnd(seed) { var s = 0, i; for (i = 0; i < seed.length; i++) s = (s * 31 + seed.charCodeAt(i)) | 0; return function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; }

  function build(ctx, get, onPick, labels) {
    var T = ctx.THREE, scene = ctx.scene, root = new T.Group(), tapes = [], picks = {}, out = null, small = ctx.small, C = {}, picked = '', pulse = [], anchors = [], cam = ctx.camera;
    scene.add(root);
    var key = new T.DirectionalLight(0xffffff, 2.3), rim = new T.DirectionalLight(0xffffff, 0.8), hemi = new T.HemisphereLight(0xffffff, 0x8f8a7a, 1.35);
    key.position.set(-5, 9, 7); rim.position.set(7, 4, -7); scene.add(key, rim, hemi);
    function colours() {
      C = { ink: ctx.color('--c-ink', '#1a1a22'), brand: ctx.color('--c-brand', '#1f3a93'), red: ctx.color('--c-accent', '#b3261e'), good: ctx.color('--c-good', '#2e6b3a'), warn: ctx.color('--c-warn', '#8a5a00'),
        paper: ctx.color('--c-surface', '#fff'), line: ctx.color('--c-line', '#e1dccd'), bg: ctx.color('--c-bg', '#faf8f2'), faint: ctx.color('--c-faint', '#8d8f9f') };
      C.dark = C.bg.r + C.bg.g + C.bg.b < 1; C.gold = new T.Color('#e0a92b'); C.teal = new T.Color(C.dark ? '#5fb7ad' : '#2f8279');
      hemi.intensity = C.dark ? 1.0 : 1.5; key.intensity = C.dark ? 2.0 : 2.3;
      if (C.dark) C.paper.lerp(new T.Color('#ffffff'), 0.10);
    }
    var mat = function (c, o) { return new T.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.62, metalness: 0.04 }, o || {})); };
    /* a box with rounded edges (extruded rounded rectangle with a bevel) */
    function slab(w, h, d, r) {
      r = Math.min(r === undefined ? 0.06 : r, w / 2 - 0.001, h / 2 - 0.001);
      var s = new T.Shape(), x = -w / 2, y = -h / 2, b = Math.min(0.03, d / 4);
      s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
      var g = new T.ExtrudeGeometry(s, { depth: Math.max(0.001, d - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b * 0.8, bevelSegments: 2, curveSegments: 5 });
      g.translate(0, 0, -(d - 2 * b) / 2); return g;
    }
    function shadow(w, d, x, z, a) {
      var c = document.createElement('canvas'); c.width = c.height = 128; var g = c.getContext('2d'), q = g.createRadialGradient(64, 64, 6, 64, 64, 64);
      q.addColorStop(0, 'rgba(10,12,24,' + a + ')'); q.addColorStop(0.55, 'rgba(10,12,24,' + a * 0.45 + ')'); q.addColorStop(1, 'rgba(10,12,24,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128);
      var m = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(x, -0.02, z); return m;
    }
    function rod(a, b, r, m) { var d = new T.Vector3().subVectors(b, a), o = new T.Mesh(new T.CylinderGeometry(r, r, d.length(), 8), m); o.position.copy(a).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); return o; }
    var V = function (x, y, z) { return new T.Vector3(x, y, z); };
    /* many small things in one draw call: items = [[x, y, z, sx, sy, sz, colour]] */
    function many(geo, material, items, parent) {
      var im = new T.InstancedMesh(geo, material, items.length), o = new T.Object3D(); im.frustumCulled = false;
      items.forEach(function (p, i) { o.position.set(p[0], p[1], p[2]); o.scale.set(p[3], p[4], p[5]); o.updateMatrix(); im.setMatrixAt(i, o.matrix); if (p[6]) im.setColorAt(i, p[6]); });
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; parent.add(im); return im;
    }
    var typeColour = function (c) { return c.leak ? C.red : c.role === 'ignore' ? C.faint : c.role === 'time' ? C.brand : c.role === 'group' ? C.teal : c.type === 'numeric' ? C.brand : c.type === 'boolean' ? C.good : c.type === 'text' ? C.faint : c.type === 'datetime' ? C.brand : C.teal; };

    var PITCH = 0.34, X0 = small ? -4.1 : -5.5, IN = -1.65, OUT = 1.75, X1 = small ? 4.3 : 5.3, TAPEW = 0.5, HALF = 2;
    /* One column's tape: a paper strip with its values standing on it. The values move; the paper does not. */
    function tape(c, z, from, to, isY) {
      var g = new T.Group(), dead = c.role === 'ignore', len = to - from, r = rnd(c.name), shape = c.shape && c.shape.length ? c.shape : null;
      var strip = new T.Mesh(slab(len, TAPEW, 0.05, 0.05), mat(dead ? C.paper.clone().lerp(C.bg, 0.5) : C.paper)); strip.rotation.x = -Math.PI / 2; strip.position.set(from + len / 2, 0.03, z); strip.userData.col = c.name; ctx.pickables.push(strip); g.add(strip);
      if (c.key) { var u = new T.Mesh(slab(len, 0.07, 0.03, 0.02), mat(C.gold)); u.rotation.x = -Math.PI / 2; u.position.set(from + len / 2, 0.075, z + TAPEW / 2 - 0.06); g.add(u); }
      var n = Math.max(2, Math.floor((len - 0.1) / PITCH)), items = [], col = typeColour(c), tones = [col, col.clone().lerp(C.paper, 0.35), col.clone().lerp(C.gold, 0.45), col.clone().lerp(C.ink, 0.3)];
      for (var i = 0; i < n; i++) {
        var h = 0.1, w = 0.22, tone = col, v = r(), dd = 0.28;
        if (c.type === 'numeric' || isY && c.type !== 'boolean' && c.type !== 'categorical') { h = 0.08 + 0.4 * (shape ? shape[Math.floor(v * shape.length)] * 0.8 + 0.1 * v : 0.15 + 0.85 * v * (0.6 + 0.4 * Math.sin(i))); w = 0.15; dd = 0.15; }
        else if (c.type === 'boolean') { var on = v < 0.45; tone = on ? col : C.line; h = on ? 0.2 : 0.07; }
        else if (c.type === 'categorical' || c.type === 'id') tone = tones[Math.floor(v * 4)];
        else if (c.type === 'text') { w = 0.12 + 0.15 * v; h = 0.05; }
        else if (c.type === 'datetime') { tone = i % 7 > 4 ? tones[1] : col; w = 0.16; h = 0.12; }
        if (dead) { tone = C.faint; h = Math.min(h, 0.1); }
        items.push([from + 0.2 + i * PITCH, 0.06 + h / 2, z, w, h, dd, tone]);
      }
      var im = many(slab(1, 1, 1, 0.12), mat(0xffffff, { roughness: 0.5 }), items, g);
      root.add(g);
      tapes.push({ im: im, items: items, from: from, to: to, dead: dead, z: z, n: n, speed: dead ? 0 : 0.55, off: r() * PITCH });
      picks[c.name] = strip;
      return g;
    }
    function layoutTape(t, shift) {
      var o = layoutTape.o || (layoutTape.o = new T.Object3D()), span = t.n * PITCH;
      for (var i = 0; i < t.n; i++) {
        var p = t.items[i], x = t.from + 0.12 + ((i * PITCH + shift) % span), edge = Math.min(1, (x - t.from) / 0.35, (t.to - x) / 0.35), k = Math.max(0.001, Math.min(1, edge));
        o.position.set(x, 0.06 + p[4] * k / 2, p[2]); o.scale.set(p[3] * k, p[4] * k, p[5] * k); o.updateMatrix(); t.im.setMatrixAt(i, o.matrix);
      }
      t.im.instanceMatrix.needsUpdate = true;
    }

    /* ---- the model's body: everything sits between IN and OUT on a round-cornered base */
    /* a decision tree lying in the direction of the flow: root on the left and high, answers (leaves) on the right */
    function tree(x, z, len, spread, s, r, balls, links, depth) {
      (function go(px, pz, d, w) {
        var k = d / depth, py = 0.36 + 0.55 * s * k, q = (d === depth ? 0.17 : d ? 0.125 : 0.11) * s;
        balls.push([px, py, pz, q, q, q, d === 0 ? (r() < 0.5 ? C.red : C.good) : C.brand]);
        if (!d) return;
        [-1, 1].forEach(function (k2) { if (d < depth && r() < 0.14) return; var nz = pz + k2 * w, nx = px + len / depth, nd = d - 1; links.push([V(px, py, pz), V(nx, 0.36 + 0.55 * s * nd / depth, nz)]); go(nx, nz, nd, w * 0.5); });
      })(x, z, depth, spread / 4);
    }
    function machine(state, depthZ) {
      var g = new T.Group(), fam = state.family, r = rnd(state.slug), W = Math.min(5.4, Math.max(2.6, depthZ)), base = new T.Mesh(slab(3.05, W, 0.2, 0.18), mat(C.dark ? C.paper : C.ink.clone().lerp(C.brand, 0.35), { roughness: 0.45 }));
      base.rotation.x = -Math.PI / 2; base.position.y = 0.12; g.add(shadow(5, W + 2, 0, 0, C.dark ? 0.6 : 0.3), base);
      var top = new T.Mesh(slab(2.85, W - 0.2, 0.05, 0.14), mat(C.dark ? C.bg.clone().lerp(C.brand, 0.12) : C.paper)); top.rotation.x = -Math.PI / 2; top.position.y = 0.235; g.add(top);
      var ball = new T.SphereGeometry(1, 18, 12), balls = [], links = [], metal = mat(C.faint.clone().lerp(C.ink, 0.25), { metalness: 0.3, roughness: 0.4 }), i, k;
      var spin = null;
      if (fam === 'trees' || fam === 'boosting' || state.slug === 'iforest') {
        if (fam === 'boosting') {  // each tree corrects what is still wrong: smaller and smaller, their answers add up along the gold line
          var at = -1.28; [0.78, 0.62, 0.48, 0.36].forEach(function (len, i) {
            tree(at, 0, len, (W - 0.6) * (1 - i * 0.17), 1 - i * 0.13, r, balls, links, i < 2 ? 3 : 2);
            balls.push([at + len / 2, 0.36, W / 2 - 0.28, 0.13 - i * 0.02, 0.13 - i * 0.02, 0.13 - i * 0.02, C.gold]); if (i) links.push([V(at - 0.12, 0.36, W / 2 - 0.28), V(at + len / 2, 0.36, W / 2 - 0.28)]);
            at += len + 0.1;
          });
        } else if (state.slug === 'tree') tree(-1.2, 0, 2.35, W - 0.5, 1.15, r, balls, links, 4);
        else [-1, 0, 1].forEach(function (q) { tree(-1.15, q * (W - 0.3) / 3, 2.2, (W - 0.3) / 3 - 0.1, 0.92, r, balls, links, 3); });
      } else if (fam === 'neural') {
        var sizes = [4, 6, 6, 3], pts = sizes.map(function (n, L) { var a = []; for (var j = 0; j < n; j++) a.push(V(-1.05 + L * 0.7, 0.42 + (j % 2) * 0.55 + (L === 3 ? 0.2 : 0), (j - (n - 1) / 2) * (W - 0.7) / 6)); return a; });
        pts.forEach(function (a, L) { a.forEach(function (p) { balls.push([p.x, p.y, p.z, 0.13, 0.13, 0.13, L === 3 ? C.red : L ? C.brand : C.teal]); if (pts[L + 1]) pts[L + 1].forEach(function (q) { if (r() < 0.55) links.push([p, q]); }); }); });
      } else if (fam === 'classical' || fam === 'baseline' || state.slug === 'stl') {
        // three ribbons: the trend, the season, what is left (a baseline has only the repeated season)
        var ribbons = fam === 'baseline' ? [[0, 1, C.brand]] : [[-0.32, 0, C.teal], [0, 1, C.brand], [0.32, 2, C.faint]];
        ribbons.forEach(function (q) {
          var P = [], S = 60; for (i = 0; i <= S; i++) { var x = -1.25 + 2.5 * i / S; P.push(V(x, q[1] === 0 ? 0.55 + 0.5 * i / S : q[1] === 1 ? 0.75 + 0.3 * Math.sin(i / S * 6 * Math.PI) : 0.5 + (r() - 0.5) * 0.28, q[0] * W)); }
          g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(P), 90, fam === 'baseline' ? 0.085 : 0.06, 8), mat(q[2])));
          for (i = 0; i <= 6; i++) links.push([P[i * 10].clone().setY(0.26), P[i * 10]]);
        });
      } else if (fam === 'prob') {
        [[-0.3, 0.75, C.teal], [0, 1.25, C.brand], [0.3, 0.6, C.red]].forEach(function (q) {
          var sh = new T.Shape(); sh.moveTo(-1.25, 0); for (i = 0; i <= 48; i++) { var x = -1.25 + 2.5 * i / 48; sh.lineTo(x, 0.04 + q[1] * Math.exp(-Math.pow((x - q[0]) / 0.42, 2) / 2)); } sh.lineTo(1.25, 0);
          var bell = new T.Mesh(new T.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 }), mat(q[2])); bell.position.set(0, 0.26, q[0] * W - 0.05); g.add(bell);
        });
      } else if (fam === 'kernel' || fam === 'anomaly' || fam === 'cluster') {
        var centres = fam === 'cluster' ? [[-0.75, 0.6, C.brand], [0.35, -0.65, C.teal], [0.85, 0.55, C.gold]] : [[-0.1, 0, C.brand]];
        centres.forEach(function (q) { for (i = 0; i < (fam === 'cluster' ? 13 : 30); i++) { var a = r() * 6.283, d = Math.sqrt(r()) * (fam === 'cluster' ? 0.42 : 0.95); balls.push([q[0] + Math.cos(a) * d, 0.4 + r() * 0.5, q[1] * W / 3 + Math.sin(a) * d, 0.085, 0.085, 0.085, fam === 'kernel' && r() < 0.4 ? C.teal : q[2]]); } });
        if (fam !== 'cluster') { spin = new T.Mesh(new T.TorusGeometry(fam === 'kernel' ? 0.55 : 1.05, 0.03, 8, 56), mat(C.red)); spin.rotation.x = Math.PI / 2; spin.position.set(fam === 'kernel' ? 0.15 : -0.1, 0.66, 0); g.add(spin); balls.push(fam === 'kernel' ? [0.15, 0.66, 0, 0.13, 0.13, 0.13, C.red] : [1.22, 1.15, -W * 0.3, 0.13, 0.13, 0.13, C.red]); }
      } else if (fam === 'foundation') {
        var bricks = []; for (k = 0; k < 6; k++) for (i = 0; i < 7; i++) for (var j = 0; j < 4; j++) bricks.push([-1.05 + i * 0.35, 0.36 + k * 0.2, (j - 1.5) * (W - 0.9) / 4, 0.3, 0.15, (W - 0.9) / 4 - 0.08, r() < 0.12 ? C.gold : r() < 0.3 ? C.teal : C.brand]);
        many(slab(1, 1, 1, 0.1), mat(0xffffff), bricks, g);
      } else {
        // linear: one weight per column on a beam; the heavier the weight, the more that column moves the answer
        var n = Math.min(7, Math.max(3, state.cols.filter(function (c) { return c.role === 'feature'; }).length)), sum = V(1.12, 0.8, 0), beam = rod(V(-0.35, 0.95, -W * 0.4), V(-0.35, 0.95, W * 0.4), 0.045, metal); g.add(beam);
        [-1, 1].forEach(function (q) { links.push([V(-0.35, 0.25, q * W * 0.4), V(-0.35, 0.95, q * W * 0.4)]); });
        for (i = 0; i < n; i++) { var zz = (i - (n - 1) / 2) * (W * 0.72) / Math.max(1, n - 1), big = 0.1 + 0.17 * r(); balls.push([-0.35, 0.95, zz, big, big, big, r() < 0.3 ? C.red : C.brand]); links.push([V(-1.3, 0.4, zz), V(-0.35, 0.95, zz)], [V(-0.35, 0.95, zz), sum]); }
        balls.push([sum.x, sum.y, sum.z, 0.24, 0.24, 0.24, C.gold]); links.push([V(1.12, 0.25, 0), sum]);
      }
      if (balls.length) many(ball, mat(0xffffff, { roughness: 0.42 }), balls, g);
      if (links.length) {
        var im = new T.InstancedMesh(new T.CylinderGeometry(0.018, 0.018, 1, 6), metal, links.length), o = new T.Object3D(), up = V(0, 1, 0); im.frustumCulled = false;
        links.forEach(function (l, i) { var d = new T.Vector3().subVectors(l[1], l[0]); o.position.copy(l[0]).addScaledVector(d, 0.5); o.scale.set(1, d.length(), 1); o.quaternion.setFromUnitVectors(up, d.normalize()); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); g.add(im);
      }
      // the mouth and the exit: two low portals, so the tapes visibly go in and come out
      [[-1.5, W - 0.3, C.brand], [1.5, 0.85, C.red]].forEach(function (q) {
        var a = new T.Mesh(slab(0.14, 0.1, q[1], 0.03), mat(q[2], { roughness: 0.4 })); a.position.set(q[0], 0.95, 0);
        g.add(a); [-1, 1].forEach(function (k) { var p = new T.Mesh(slab(0.14, 0.95, 0.1, 0.03), a.material); p.position.set(q[0], 0.48, k * q[1] / 2); g.add(p); });
      });
      g.userData.spin = spin;
      root.add(g); return g;
    }

    var body = null;
    function clear() { while (root.children.length) { var o = root.children[0]; root.remove(o); o.traverse(function (m) { if (m.geometry) m.geometry.dispose(); [].concat(m.material || []).forEach(function (x) { if (x.map) x.map.dispose(); x.dispose(); }); if (m.isInstancedMesh) m.dispose(); }); } tapes = []; picks = {}; anchors = []; ctx.pickables.length = 0; }
    function draw() {
      clear(); colours();
      var state = get(), L = lanesOf(state, small ? MAX_SMALL : MAX_WIDE), n = L.lanes.length, gap = Math.min(0.74, 5.4 / Math.max(n, 1)), depth = Math.max(3, n) * gap, back = -depth / 2 - 0.5;
      HALF = depth / 2;
      TAPEW = Math.min(0.5, gap * 0.78);
      root.add(shadow(13, depth + 3.4, -0.2, 0, C.dark ? 0.45 : 0.13));
      L.lanes.forEach(function (c, i) {
        var z = (i - (n - 1) / 2) * gap, dead = c.role === 'ignore';
        tape(c, z, X0, dead ? X0 + (small ? 1 : 1.7) : IN, false);
        anchors.push({ name: c.name, at: V(X0 - 0.05, 0.1, z), side: 'l' });
      });
      body = machine(state, depth + 0.3); body.position.x = 0.05;
      var yc = L.y || { name: '', type: state.task === 'cluster' ? 'categorical' : 'numeric', role: 'target' };
      out = { name: '_out', type: state.task === 'multiclass' || state.task === 'cluster' ? 'categorical' : state.task === 'binary' ? 'boolean' : 'numeric', role: 'target', shape: yc.shape, leak: true };
      TAPEW = 0.5;
      tape(out, 0, OUT, X1, true); delete picks._out; ctx.pickables.pop();
      if (L.y) { // the known answers go round the back and are compared with the predictions
        tape(Object.assign({}, L.y, { leak: false, type: out.type }), back - 0.35, X0, X1, true);
        anchors.push({ name: L.y.name, at: V(X0 - 0.05, 0.1, back - 0.35), side: 'l' });
        if (state.task !== 'cluster') { var m = mat(C.gold); [[V(X1 - 0.35, 0.12, back + 0.02), V(X1 - 0.35, 0.12, -0.36)]].forEach(function (q) { root.add(rod(q[0], q[1], 0.035, m)); }); var b1 = new T.Mesh(new T.ConeGeometry(0.1, 0.22, 12), m); b1.rotation.x = Math.PI / 2; b1.position.set(X1 - 0.35, 0.12, -0.36); root.add(b1); }
      }
      tapes.forEach(function (t) { layoutTape(t, t.off); });
      mark(); labels(anchors, L.more, state);
      if (frameW) resize(frameW, frameH);
    }
    var ring = null;
    function mark() {
      if (ring) { root.remove(ring); ring.geometry.dispose(); ring.material.dispose(); ring = null; }
      var s = picks[picked]; if (!s) return;
      s.geometry.computeBoundingBox(); var b = s.geometry.boundingBox, w = b.max.x - b.min.x, d = b.max.y - b.min.y;
      ring = new T.Mesh(slab(w + 0.16, d + 0.14, 0.04, 0.08), mat(C.brand, { roughness: 0.5 })); ring.rotation.x = -Math.PI / 2; ring.position.copy(s.position); ring.position.y = 0.0; root.add(ring);
    }
    var frameW = 0, frameH = 0;
    /* Fit the whole line (x from the labels to the end of the output) into any shape of stage. */
    function resize(w, h) {
      frameW = w; frameH = h; var a = w / h, tall = a < 1.15;
      cam.fov = 30; cam.updateProjectionMatrix();
      var el = tall ? 0.95 : 0.72, yaw = tall ? -0.04 : -0.16, tan = Math.tan(cam.fov * Math.PI / 360), cx = tall ? -1.05 : -0.75, half = tall ? 5.45 : 6.7;
      var dist = Math.max(half / (tan * a), ((HALF + 0.95) * Math.sin(el) + 0.55) / tan + HALF * 0.5);
      cam.position.set(cx + Math.sin(yaw) * dist * Math.cos(el), Math.sin(el) * dist, -0.35 + Math.cos(yaw) * dist * Math.cos(el)); cam.lookAt(cx, 0.1, -0.35); cam.updateMatrixWorld();
      place();
    }
    function place() {
      var v = new T.Vector3();
      labels.place(anchors.map(function (a) { v.copy(a.at).project(cam); return [a.name, (v.x + 1) / 2 * frameW, (1 - v.y) / 2 * frameH]; }));
      v.set(0.05, 0, Math.min(HALF + 0.15, 2.7) + 0.35).project(cam); labels.model((v.x + 1) / 2 * frameW, (1 - v.y) / 2 * frameH);
      v.set(small ? 3.3 : 3.7, 0, 0.55).project(cam); labels.out((v.x + 1) / 2 * frameW, (1 - v.y) / 2 * frameH);
    }
    draw();
    var mo = new MutationObserver(function () { draw(); if (api.poke) api.poke(); }); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    var clock = 0, api = {
      frame: function (t, dt) {
        clock += dt;
        tapes.forEach(function (p) { if (p.speed) layoutTape(p, clock * p.speed + p.off); });
        if (body && body.userData.spin) body.userData.spin.scale.setScalar(1 + 0.05 * Math.sin(t * 1.4));
      },
      resize: resize, pick: function (o) { if (o.userData.col) onPick(o.userData.col); }, dispose: function () { mo.disconnect(); },
      redraw: draw, select: function (n) { picked = n; mark(); }
    };
    return api;
  }

  RI.machine = function (host, state, opt) {
    opt = opt || {};
    var inner = null, handle = null, box = document.createElement('div'), list, model, outEl, more, sel = '';
    box.className = 'rm-over'; box.innerHTML = '<div class="rm-labels"></div><span class="rm-model"></span><span class="rm-out"></span><span class="rm-more"></span>';
    list = box.children[0]; model = box.children[1]; outEl = box.children[2]; more = box.children[3]; host.appendChild(box);
    var GLYPH = { target: 'y', time: 't', group: 'g', ignore: '∅', feature: 'x' };
    function labels(anchors, extra, st) {
      list.innerHTML = anchors.map(function (a) {
        var c = st.cols.filter(function (x) { return x.name === a.name; })[0] || {};
        return '<button type="button" class="rm-label is-' + c.role + (c.leak ? ' leak' : '') + (c.name === sel ? ' on' : '') + '" data-rm="' + esc(a.name) + '" aria-pressed="' + (c.name === sel) + '"><i>' + (GLYPH[c.role] || 'x') + '</i><span>' + esc(a.name) + '</span>' + (c.key ? '<b>★</b>' : '') + '</button>';
      }).join('');
      model.textContent = st.model; outEl.textContent = st.task === 'cluster' ? 'cluster' : st.task === 'anomaly' ? 'how unusual' : (st.target || 'y') + ', predicted';
      more.textContent = extra > 0 ? 'and ' + extra + (extra === 1 ? ' more column' : ' more columns') : '';
    }
    labels.place = function (ps) {
      var narrow = host.clientWidth < 600;
      ps.sort(function (a, b) { return a[2] - b[2]; });
      var last = -99, gap = narrow ? 25 : 27;
      ps.forEach(function (p) { var b = list.querySelector('[data-rm="' + CSS.escape(p[0]) + '"]'); if (!b) return; var y = Math.max(p[2], last + gap); last = y; b.style.transform = 'translate(' + Math.max(4, Math.round(narrow ? 6 : p[1] - b.offsetWidth - 4)) + 'px,' + Math.round(y - 13) + 'px)'; });
    };
    labels.model = function (x, y) { model.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px) translate(-50%,0)'; };
    labels.out = function (x, y) { x = Math.min(x, host.clientWidth - outEl.offsetWidth / 2 - 6); outEl.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px) translate(-50%,0)'; };
    function choose(n) { sel = n; Array.prototype.forEach.call(list.children, function (b) { var on = b.getAttribute('data-rm') === n; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); if (inner) { inner.select(n); if (handle) handle.redraw(); } }
    list.addEventListener('click', function (e) { var b = e.target.closest('[data-rm]'); if (b) { choose(b.getAttribute('data-rm')); if (opt.onPick) opt.onPick(sel); } });
    host.classList.add('nd-stage');
    var still = document.createElement('div'); still.className = 'nd-still rm-still'; still.setAttribute('aria-hidden', 'true'); host.insertBefore(still, host.firstChild);
    function drawStill() {   // lanes into the block and one line out; the labels line up beside it by CSS until the scene places them
      var n = Math.min(state.cols.length, 9), h = 300, p = '';
      for (var i = 0; i < n; i++) { var c = state.cols[i], y = h / 2 + (i - (n - 1) / 2) * 30, off = c.role === 'ignore' || c.role === 'target' || (c.role === 'group' && state.task !== 'forecast'); p += '<path class="' + (off ? 'off' : '') + '" d="M190 ' + y + ' C 330 ' + y + ' 380 ' + (off ? y : h / 2) + ' ' + (off ? 430 : 520) + ' ' + (off ? y : h / 2) + '"/>'; }
      still.innerHTML = '<svg viewBox="0 0 1000 ' + h + '" preserveAspectRatio="none">' + p + '<path class="out" d="M600 150 H 820"/></svg><i></i>';
      labels(state.cols.slice(0, n), state.cols.length - n, state);
    }
    drawStill();
    if (window.ND) handle = ND.stage(host, { fov: 30, camera: [0, 8, 14], look: [0, 0, 0], build: function (ctx) {
      inner = build(ctx, function () { return state; }, function (n) { choose(n); if (opt.onPick) opt.onPick(n); }, labels);
      inner.poke = function () { if (handle) handle.redraw(); }; inner.select(sel); return inner; } });
    return { update: function (s) { state = s; if (!inner) drawStill(); if (inner) { inner.redraw(); if (handle) handle.redraw(); } }, select: choose, dispose: function () { if (handle) handle.dispose(); box.remove(); still.remove(); } };
  };

  /* The labelled example on the landing page (and in an empty Lab): made-up shop data, real recommender, real code. */
  RI.exampleSpec = function () {
    return RI.cleanSpec({ task: 'binary', rows: 's', file: 'customers.csv', weights: { acc: 0.6, interp: 0.2, speed: 0.2 }, columns: [
      { name: 'customer_id', type: 'categorical', role: 'group' }, { name: 'plan', type: 'categorical', role: 'feature', key: true }, { name: 'monthly_spend', type: 'numeric', role: 'feature' },
      { name: 'support_tickets', type: 'numeric', role: 'feature', key: true }, { name: 'uses_app', type: 'boolean', role: 'feature' }, { name: 'exit_survey', type: 'categorical', role: 'ignore' }, { name: 'churned', type: 'boolean', role: 'target' }] });
  };

  /* The landing page's machine: the example in host, the words about the picked column in words. Returns {destroy}. */
  RI.exampleMachine = function (host, words) {
    var sp = RI.exampleSpec(), files = RI.generate(sp, 'lgbm'), m;
    function say(n) {
      var j = RI.journey(sp, 'lgbm', files, n, null);
      words.innerHTML = '<h3><code>' + esc(j.title) + '</code></h3>' + j.steps.map(function (x) { return '<p>' + x + '</p>'; }).join('');
    }
    m = RI.machine(host, RI.machineState(sp, 'lgbm', files, null), { onPick: say });
    m.select('support_tickets'); say('support_tickets');
    return { destroy: function () { m.dispose(); } };
  };
})();
