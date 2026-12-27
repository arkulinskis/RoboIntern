/* ri-screens.js: the three big interactive screens, moved unchanged from the JavaScript pages (web/pages/lab, atlas,
   cases): UI.page(name, opts, mount) registers them; Components/Screen mounts one inside a Forms page.
   Their dialogs and confirmations go through RI.host (Python, client_code/ri.py). */
/* ---- lab */
(function () {
  var esc = UI.esc;
  var DEFAULT_W = { acc: 0.5, interp: 0.25, speed: 0.25 };

  function blankState() { return { text: '', spec: null, pick: null, file: 'train', showAll: false, dataset: null, leakOk: {}, xray: null, dq: {} }; }
  var LEAK_FIX = { ignore: 'Ignore it', group: 'Make it g', time: 'Make it t', unknown: 'Untick known-ahead' };
  function sub(n) { return '<sub>' + n + '</sub>'; }

  /* Merge a fresh parse with what the person already set for columns of the same name. */
  function mergeColumns(fresh, old) {
    var prev = {};
    (old || []).forEach(function (c) { prev[c.name] = c; });
    var hadTarget = (old || []).some(function (c) { return c.role === 'target' && fresh.some(function (f) { return f.name === c.name; }); });
    var hadTime = (old || []).some(function (c) { return c.role === 'time' && fresh.some(function (f) { return f.name === c.name; }); });
    return fresh.map(function (c) {
      var p = prev[c.name];
      if (!p) {
        if (hadTarget && c.role === 'target') c.role = 'feature';
        if (hadTime && c.role === 'time') c.role = 'feature';
        return c;
      }
      return { name: c.name, type: p.type, role: p.role, key: p.key, known: p.known, missing: c.missing };
    });
  }

  function simplexSvg(w) {
    var A = [120, 22], I = [20, 196], S = [220, 196];
    var tot = (w.acc + w.interp + w.speed) || 1;
    var P = [(w.acc * A[0] + w.interp * I[0] + w.speed * S[0]) / tot, (w.acc * A[1] + w.interp * I[1] + w.speed * S[1]) / tot];
    var grid = '';
    for (var k = 1; k < 4; k++) {
      var t = k / 4, lerp = function (p, q, u) { return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u]; };
      [[A, I, S], [I, S, A], [S, A, I]].forEach(function (v) {
        var p1 = lerp(v[0], v[1], t), p2 = lerp(v[0], v[2], t);
        grid += '<line class="gl" x1="' + p1[0] + '" y1="' + p1[1] + '" x2="' + p2[0] + '" y2="' + p2[1] + '"/>';
      });
    }
    return '<svg viewBox="0 0 240 222" role="img" aria-label="Priorities: accuracy ' + Math.round(w.acc * 100) + '%, interpretability ' + Math.round(w.interp * 100) + '%, speed ' + Math.round(w.speed * 100) + '%. The buttons below change it too." data-simplex>' +
      '<polygon class="tri" points="' + [A, I, S].map(function (p) { return p.join(','); }).join(' ') + '"/>' + grid +
      '<text class="lbl" x="120" y="13" text-anchor="middle">accuracy</text>' +
      '<text class="lbl" x="6" y="215">interpretability</text><text class="lbl" x="234" y="215" text-anchor="end">speed</text>' +
      '<circle class="pt" cx="' + P[0].toFixed(1) + '" cy="' + P[1].toFixed(1) + '" r="7"/></svg>';
  }
  function weightsFromPoint(svg, ev) {
    var r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) * 240 / r.width, y = (ev.clientY - r.top) * 222 / r.height;
    var A = [120, 22], I = [20, 196], S = [220, 196];
    var det = (I[1] - S[1]) * (A[0] - S[0]) + (S[0] - I[0]) * (A[1] - S[1]);
    var a = ((I[1] - S[1]) * (x - S[0]) + (S[0] - I[0]) * (y - S[1])) / det;
    var i = ((S[1] - A[1]) * (x - S[0]) + (A[0] - S[0]) * (y - S[1])) / det;
    var s = 1 - a - i;
    a = Math.max(0, a); i = Math.max(0, i); s = Math.max(0, s);
    var t = a + i + s || 1;
    var r2 = function (v) { return Math.round(v / t * 100) / 100; };
    return { acc: r2(a), interp: r2(i), speed: r2(s) };
  }

  UI.page('lab', { title: 'The Lab', nav: 'Lab', icon: 'flask', order: 10 }, function (view, ctx) {
    var st = UI.store.get('lab', null) || blankState();
    var load = UI.store.get('lab-load', null), pickReq = UI.store.get('lab-pick', null);
    if (load && load.spec) {
      var sp = RI.cleanSpec(load.spec);
      st = blankState();
      st.spec = sp; st.pick = load.model || null;
      st.text = load.text || sp.columns.map(function (c) { return /[,"]/.test(c.name) ? '"' + c.name.replace(/"/g, '""') + '"' : c.name; }).join(',');
      UI.store.set('lab-load', null);
    }
    if (pickReq) { st.pick = pickReq; UI.store.set('lab-pick', null); }
    var parsed = { delim: ',', rows: 0 }, recs = [], files = null, datasets = null;
    var timer = null, mach = null, looking = '', pack = { key: '', data: null, files: null, file: 'guard.py', busy: false }, seen6 = false;
    /* The X-rayed file lives in memory only (RI.xray.current): it survives a page change, never a reload, never a save. */
    function xr() { var x = RI.xray.current; return x && st.xray === x.id ? x : null; }

    function save() { UI.store.set('lab', st); }
    function spec() { return st.spec; }

    function reparse() {
      var p = RI.parse(st.text);
      parsed = p;
      if (!p.columns.length) { st.spec = null; return; }
      var old = st.spec;
      var cols = mergeColumns(p.columns, old && old.columns);
      var roleName = function (list, role) { return ((list || []).filter(function (c) { return c.role === role; })[0] || {}).name; };
      var same = old && old.columns && old.columns.length && roleName(old.columns, 'target') === roleName(cols, 'target') && roleName(old.columns, 'time') === roleName(cols, 'time');
      var task = same ? old.task : RI.inferTask(cols);
      st.spec = RI.cleanSpec({ columns: cols, task: task, freq: old ? old.freq : 'D', horizon: old ? old.horizon : 14, rows: old ? old.rows : 'm',
        weights: old ? old.weights : DEFAULT_W, intervals: old ? old.intervals : false, missing: old ? old.missing || cols.some(function (c) { return c.missing; }) : cols.some(function (c) { return c.missing; }),
        judge: old ? old.judge : null, fair: old ? old.fair : null,
        file: old ? old.file : 'data.csv', read: p.delim === ';' || p.delim === '|' ? { sep: p.delim } : null });
      st.spec.columns.forEach(function (c, i) { c.missing = cols[i].missing; });
    }

    /* ---------------------------------------------------------------- drawing */
    view.innerHTML = '<div class="ui-wrap"><header class="lb-head">' +
      '<h1>The Lab: describe your data. <em>Get the model, and the code.</em></h1>' +
      '<p class="muted">Drop a CSV or paste its header row. Mark what to predict and which drivers matter. The ranking and the Python update as you go. ' +
      'Your data never leaves this browser.</p></header>' +
      '<div data-task-bar></div><section class="lb-sec lb-first" data-s1></section>' +
      '<section class="lb-machine" aria-label="Your columns on their way through the model"><div class="lb-stage" data-stage></div><div class="lb-journey" data-journey aria-live="polite"></div></section>' +
      '<div class="lb-grid"><div class="lb-mainc">' +
        '<section class="lb-sec" data-s2></section><section class="lb-sec lb-task" data-s3></section>' +
        '<section class="lb-sec lb-judge" data-judge id="cost"></section><section class="lb-sec lb-size" data-size id="enough"></section></div>' +
        '<aside class="lb-side"><section class="lb-sec" data-s4></section></aside></div>' +
      '<section class="lb-sec" data-s5></section><section class="lb-sec lb-pack" data-s6 id="pack"></section></div>';
    var S1 = view.querySelector('[data-s1]'), S2 = view.querySelector('[data-s2]'), S3 = view.querySelector('[data-s3]'), S4 = view.querySelector('[data-s4]'), S5 = view.querySelector('[data-s5]'), S6 = view.querySelector('[data-s6]'), STAGE = view.querySelector('[data-stage]'), JOURNEY = view.querySelector('[data-journey]'), JUDGE = view.querySelector('[data-judge]'), SIZE = view.querySelector('[data-size]'), BAR = view.querySelector('[data-task-bar]');
    var race = { key: '', data: null, busy: false }, gone = false;

    function drawS1() {
      S1.innerHTML = '<div class="lb-in"><div><h2><span class="ri-sec">§1</span>Your data</h2>' +
        '<div class="lb-drop" data-drop><input type="file" id="lb-file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values" data-file-pick class="lb-file"><label for="lb-file" class="ui-btn primary">' + UI.icon('image') + '<span>Choose a CSV</span></label>' +
        '<p><b>or drop it here.</b> It is read inside this browser: types, blanks, duplicates and columns that give the answer away. Nothing is uploaded.</p></div>' +
        '<label class="lb-or" for="lb-paste">Or paste the header row (a few sample rows sharpen the guesses)</label>' +
        '<textarea class="lb-paste" id="lb-paste" data-paste spellcheck="false" autocomplete="off" placeholder="date,store_id,promo,temp_c,sales\n2025-03-01,S01,true,11.5,188">' + esc(st.text) + '</textarea>' +
        '<div class="lb-samples"><span>Or try one:</span><button type="button" class="lb-chip lb-messy" data-messy>' + UI.icon('search') + 'a messy file with five problems</button>' + RI.SAMPLES.map(function (s) { return '<button type="button" class="lb-chip" data-sample="' + s.key + '">' + esc(s.name) + '</button>'; }).join('') +
        '<a class="lb-chip lb-cases" href="#cases">' + UI.icon('cases') + RI.CASES.length + ' cases</a>' +
        (ctx.me ? '<span class="lb-saved" data-saved-box></span>' : '') + '</div></div>' +
        '<div class="lb-xray" data-xray></div></div>' +
        '<div class="lb-info" data-info></div><div class="lb-notation ri-tex" data-notation hidden></div>';
      drawInfo(); drawXray();
      if (ctx.me) drawSaved();
    }
    /* What the X-ray saw (right of the drop zone). Without a file: what it would look for. */
    function drawXray(progress) {
      var box = S1.querySelector('[data-xray]'), x = xr(), sp = spec();
      if (!box) return;
      if (progress !== undefined) { box.innerHTML = '<h3>Reading your file</h3><progress max="1" value="' + progress + '" aria-label="Reading the file"></progress><p class="muted">Inside this browser. Nothing is sent.</p>'; return; }
      if (!x || !sp) {
        box.innerHTML = '<h3>The data X-ray looks for</h3><ul class="lb-look"><li><b>Leaks, measured.</b> Each column is tested alone against your target. One that predicts it almost perfectly was probably written down afterwards.</li>' +
          '<li><b>The same customer twice.</b> Rows that belong together must not sit in training and in testing.</li><li><b>Marks that are not numbers.</b> A -999, a "?", a "$1,200", a decimal comma: the code it writes reads them correctly.</li><li><b>Gaps, copies and rare answers</b> that make a score look better than it is.</li></ul>';
        return;
      }
      var dq = st.dq || {}, all = RI.xray.findings(x, sp), list = all.filter(function (f) { return !dq[f.title]; });
      box.innerHTML = '<div class="lb-xhead"><h3>' + esc(x.name) + '</h3><span class="lb-xacts"><button type="button" class="ui-btn sm" data-xreport>' + UI.icon('download') + '<span>Report</span></button><button type="button" class="ui-btn sm ghost" data-xclose>Remove</button></span></div>' +
        '<p class="lb-xfacts">' + RI.xray.fmt(x.rows) + ' rows, ' + x.columns.length + ' columns, read in ' + (x.ms < 950 ? Math.max(1, Math.round(x.ms)) + ' ms' : (x.ms / 1000).toFixed(1) + ' s') + (x.cut ? ' (the first 300 MB)' : '') + '</p>' +
        (list.length ? '<ul class="lb-find">' + list.map(function (f, i) {
          var fix = f.fix || '', btn = fix === 'group' ? ['Keep its rows together (g)', 'group'] : fix === 'ignore' ? ['Ignore it', 'ignore'] : fix === 'dayfirst' ? ['Read the day first', fix] : fix === 'dedupe' ? ['Drop the copies in the code', fix] : fix.indexOf('na:') === 0 ? ['Read it as missing', fix] : null;
          return '<li class="is-' + f.level + '"><b>' + esc(f.title) + '</b><span>' + esc(f.text) + '</span><span class="lb-fixes">' + (btn ? '<button type="button" class="ui-btn sm" data-dq="' + esc(btn[1]) + '" data-dq-col="' + esc(f.col || '') + '">' + btn[0] + '</button>' : '') +
            (fix.indexOf('link:') === 0 ? '<a href="#' + fix.slice(5) + '">Read why</a>' : '') + '<button type="button" class="lb-ok" data-dq-ok="' + esc(f.title) + '">Fine as it is</button></span></li>';
        }).join('') + '</ul>' : '<p class="lb-clean">' + UI.icon('check') + 'Nothing odd in the file itself.</p>') +
        (all.length > list.length ? '<button type="button" class="lb-leak-undo" data-dq-reset>' + (all.length - list.length) + ' set aside, show again</button>' : '') +
        '<p class="small muted">Leaks found in the values are listed in the Leak check under §2.</p>';
    }
    function openFile(file, preset) {   // preset: {target, time, group, task} of a class or challenge dataset
      if (!file) return;
      drawXray(0);
      RI.xray.read(file, function (p) { var b = S1.querySelector('[data-xray] progress'); if (b) b.value = p; }).then(function (p) {
        RI.xray.current = p;
        var keep = spec() ? spec().weights : DEFAULT_W;
        st = blankState(); st.xray = p.id; st.spec = RI.xray.spec(p, keep);
        st.text = p.head.map(function (h) { return /[",;\t|]/.test(h) ? '"' + h.replace(/"/g, '""') + '"' : h; }).join(',');  // the header only: values are never kept
        st.spec.columns.forEach(function (c, i) { c.missing = p.columns[i].blank > 0; });
        if (preset) { st.spec.columns.forEach(function (c) { var is = c.name === preset.target ? 'target' : c.name === preset.time ? 'time' : c.name === preset.group ? 'group' : c.role === 'target' ? 'feature' : ''; if (is) c.role = is; if (is === 'group' && c.type === 'id') c.type = 'categorical'; }); if (preset.task) st.spec.task = preset.task; if (preset.freq) st.spec.freq = preset.freq; if (preset.horizon) st.spec.horizon = preset.horizon; }
        parsed = { delim: p.delim, rows: 0 }; looking = ''; drawAll();
        var h = S1.querySelector('.lb-xhead h3'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
        if (innerWidth < 900) S1.querySelector('[data-xray]').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      }).catch(function (e) { drawXray(); if (!e || !e.message) throw e; UI.toast(e.message, 'error'); });
    }
    function dqFix(fix, col) {
      var sp = spec(), x = xr(); if (!sp || !x) return;
      if (fix === 'group' || fix === 'ignore') { leakFix(col, fix); return; }
      sp.read = sp.read || {};
      if (fix === 'dayfirst') sp.read.dayfirst = x.read.dayfirst = true;
      if (fix === 'dayfirst') x.columns.forEach(function (c) { c.notes = c.notes.filter(function (n) { return n !== 'unclear-dates'; }); });
      if (fix === 'dedupe') { sp.read.dedupe = true; st.dq = st.dq || {}; RI.xray.findings(x, sp).forEach(function (f) { if (f.fix === 'dedupe') st.dq[f.title] = true; }); }
      if (fix.indexOf('na:') === 0) { [sp.read, x.read].forEach(function (r) { r.na = (r.na || []).filter(function (v) { return v !== fix.slice(3); }).concat([fix.slice(3)]); }); sp.missing = true; }
      refresh([1, 2, 3]);
      UI.toast(fix === 'dedupe' ? 'train.py now drops exact copies' : fix === 'dayfirst' ? 'Dates are read day first now' : fix.slice(3) + ' now counts as missing', 'ok');
    }

    /* ---------------------------------------------------------------- the machine (3D) and the words next to it */
    function drawMachine() {
      var sp = spec(), ok = sp && files, use = ok ? sp : RI.exampleSpec(), slug = ok ? st.pick : 'lgbm', f = ok ? files : RI.generate(use, 'lgbm'), state = RI.machineState(use, slug, f, ok ? xr() : null);
      if (!mach) mach = RI.machine(STAGE, state, { onPick: function (n) { looking = n; drawJourney(); } }); else mach.update(state);
      drawJourney.with = [use, slug, f, ok];
      if (!use.columns.some(function (c) { return c.name === looking; })) looking = '';
      mach.select(looking); drawJourney();
    }
    function drawJourney() {
      var w = drawJourney.with, j = looking && RI.journey(w[0], w[1], w[2], looking, w[3] ? xr() : null), m = RI.MODEL[w[1]];
      JOURNEY.innerHTML = (w[3] ? '' : '<p class="lb-example">An example with made-up columns. Yours appear here as soon as you add them.</p>') +
        (j ? '<h3><code>' + esc(j.title) + '</code></h3>' + j.steps.map(function (x) { return '<p>' + x + '</p>'; }).join('') + '<button type="button" class="lb-ok" data-journey-back>Back to the model</button>'
          : '<h3>' + esc(m.name) + '</h3><p>' + RI.mtext(m.summary) + '</p><p class="muted">Tap a column to follow it through the code: how it is filled in, scaled or split up before the model sees it. The answers go round the back and are only compared with the predictions.</p>');
    }

    function drawInfo() {
      var info = S1.querySelector('[data-info]'), sp = spec();
      if (!sp) { info.innerHTML = '<span>No columns yet.</span>'; S1.querySelector('[data-notation]').hidden = true; return; }
      info.innerHTML = '<span>' + UI.icon('check') + sp.columns.length + ' columns</span><span>delimiter: ' + esc(parsed.delim === '\t' ? 'tab' : parsed.delim) + '</span>' +
        '<span>' + (parsed.rows ? parsed.rows + ' sample row' + (parsed.rows === 1 ? '' : 's') : xr() ? 'types read from the file' : 'header only: types guessed from names') + '</span>' +
        '<label class="lb-known" style="visibility:visible">file <input type="text" data-file-name value="' + esc(sp.file) + '" style="min-height:28px;padding:2px 6px;width:150px;font:inherit"></label>' +
        (ctx.me ? '<button type="button" class="ui-btn sm ghost" data-save-ds>' + UI.icon('save') + 'Save description</button>' : '');
      var n = S1.querySelector('[data-notation]');
      n.hidden = false; n.innerHTML = RI.tex(RI.notation(sp), true);
    }
    function drawSaved() {
      var box = S1.querySelector('[data-saved-box]');
      if (!box) return;
      if (datasets === null) { box.innerHTML = ''; return; }
      box.innerHTML = datasets.length ? '<select data-load-ds aria-label="Open a saved data description"><option value="">Open saved…</option>' +
        datasets.map(function (d) { return '<option value="' + esc(d.id) + '"' + (st.dataset === d.id ? ' selected' : '') + '>' + esc(d.name) + '</option>'; }).join('') + '</select>' : '';
    }

    function drawS2() {
      var sp = spec();
      if (!sp) { S2.innerHTML = '<h2><span class="ri-sec">§2</span>Columns &amp; roles</h2><p class="lb-lead">Paste something in §1, or pick a sample, and your columns appear here.</p>'; return; }
      var fc = sp.task === 'forecast', xi = 0, x = xr(), sig = x ? RI.xray.signals(x, sp) : {};
      S2.innerHTML = '<h2><span class="ri-sec">§2</span>Columns &amp; roles</h2><p class="lb-lead">Set each column\'s role and type. Star ★ the drivers you believe matter most: the code builds extra features around them.' +
        (fc ? ' Tick <b>known ahead</b> for drivers you will know for the forecast period (promos, prices, holidays, weather forecasts).' : '') +
        (sp.task === 'anomaly' ? ' No target needed. A true/false <b>y</b> (known anomalies) is only used to measure the detector; a numeric <b>y</b> with a time column <b>t</b> is a metric to watch over time.' : '') +
        (sp.task === 'cluster' ? ' No target needed: the features <b>x</b> form the groups. A <b>y</b>, if you keep one, is only described per cluster.' : '') +
        (sp.task === 'regression' || sp.task === 'binary' || sp.task === 'multiclass' ? ' Several rows per customer, patient or machine? Mark that id <b>g</b>: each group\'s rows stay together on one side of the split.' : '') + '</p>' +
        '<div class="lb-legend">' + RI.ROLES.map(function (r) { return '<span><span class="ri-role ' + r[0] + '">' + r[1] + '</span>' + r[2] + '</span>'; }).join('') + '<span>★ key driver</span></div>' +
        '<div class="lb-cols">' + sp.columns.map(function (c, i) {
          var idx = c.role === 'target' ? 'y' : c.role === 'time' ? 't' : c.role === 'group' ? 'g' : c.role === 'ignore' ? '∅' : 'x' + sub(++xi);
          var numish = c.type === 'numeric' || c.type === 'boolean', xf = factsOf(c, x, sig);
          return '<div class="lb-col is-' + c.role + (c.key ? ' key' : '') + '" data-i="' + i + '"><span class="lb-idx">' + idx + '</span>' +
            '<span class="lb-name"><span>' + esc(c.name) + '</span>' + (c.missing && !xf ? '<span class="lb-miss" title="Blanks in the sample rows">NA</span>' : '') + (xf || '') + '</span>' +
            '<select data-type aria-label="Type of ' + esc(c.name) + '">' + Object.keys(RI.TYPES).map(function (t) { return '<option value="' + t + '"' + (c.type === t ? ' selected' : '') + '>' + RI.TYPE_SYM[t] + ' ' + t + '</option>'; }).join('') + '</select>' +
            '<div class="lb-roles" role="group" aria-label="Role of ' + esc(c.name) + '">' + RI.ROLES.map(function (r) {
              return '<button type="button" data-role="' + r[0] + '" class="' + (c.role === r[0] ? 'on' : '') + '" title="' + r[2] + '" aria-pressed="' + (c.role === r[0]) + '">' + r[1] + '</button>';
            }).join('') + '</div>' +
            '<button type="button" class="lb-star' + (c.key ? ' on' : '') + '" data-key title="Key driver" aria-pressed="' + c.key + '">★</button>' +
            '<label class="lb-known' + (fc && c.role === 'feature' && numish ? '' : ' off') + '"><input type="checkbox" data-known' + (c.known ? ' checked' : '') + '> known ahead</label></div>';
        }).join('') + '</div><div class="lb-problem" data-problem></div><div class="lb-leaks" data-leaks></div>';
      drawProblem();
    }
    /* The measured line under a column's name: blanks, distinct values, its shape, how well it does alone. */
    function factsOf(c, x, sig) {
      var p = x && x.columns[x.head.indexOf(c.name)];
      if (!p) return '';
      var bars = RI.xray.spark(x, c.name, c.type), s = sig[c.name], out = [];
      if (p.blank) out.push(RI.xray.pct(p.blank / x.rows) + ' blank');
      out.push(p.many ? 'very many values' : RI.xray.fmt(p.distinct) + (p.distinct === 1 ? ' value' : ' values'));
      if (s && c.role === 'feature') out.push('<span class="lb-sig" title="How well this one column predicts the target on rows it has not seen">' + esc(s.text) + '</span>');
      return '<span class="lb-facts">' + (bars.length ? '<svg viewBox="0 0 ' + bars.length * 4 + ' 14" width="' + bars.length * 4 + '" height="14" aria-hidden="true">' + bars.map(function (h, i) { var v = Math.max(1, h * 13); return '<rect x="' + i * 4 + '" y="' + (14 - v).toFixed(1) + '" width="3" height="' + v.toFixed(1) + '"/>'; }).join('') + '</svg>' : '') + out.join(' · ') + '</span>';
    }
    function drawProblem() {
      var box = S2.querySelector('[data-problem]');
      if (!box) return;
      var p = spec() && RI.problem(spec());
      box.innerHTML = p ? '<div class="ui-error">' + esc(p) + '</div>' : '';
      drawLeaks();
    }
    /* The leak check (RI.leaks): suspect columns with one-click fixes, dismissals kept in st.leakOk (this browser only). */
    function drawLeaks() {
      var box = S2.querySelector('[data-leaks]'), sp = spec();
      if (!box) return;
      if (!sp || RI.problem(sp) || sp.task === 'anomaly' || sp.task === 'cluster') { box.innerHTML = ''; return; }
      var ok = st.leakOk || {}, hidden = 0;
      var x = xr(), measured = x ? RI.xray.leaks(x, sp) : [], taken = {};
      measured.forEach(function (f) { taken[f.col] = 1; });
      var list = measured.concat(RI.leaks(sp).filter(function (f) { return !(f.col && taken[f.col]); })).filter(function (f) {
        if (f.col && ok[f.col + ':' + f.kind]) { hidden++; return false; }
        return true;
      });
      var sus = list.filter(function (f) { return f.level !== 'info'; }), notes = list.filter(function (f) { return f.level === 'info'; });
      var high = sus.some(function (f) { return f.level === 'high'; }), n = sp.columns.length;
      box.innerHTML = '<div class="ri-thm lb-leak' + (high ? ' red' : sus.length ? '' : ' green') + '" tabindex="-1" data-leak-box>' +
        '<div class="lb-leak-head"><b>Leak check.</b> <span>' + (sus.length
          ? (sus.length === 1 ? 'One column to look at' : sus.length + ' columns to look at') + ' among ' + n + '.'
          : (x ? 'No leak found, by name or in the values, among ' : 'No leak suspects among ') + n + ' columns · scaling and encoding are fitted on training rows only.') + '</span></div>' +
        (sus.length ? '<ul class="lb-leak-list">' + sus.map(function (f) {
          var key = f.col + ':' + f.kind;
          return '<li class="lb-leak-row lv-' + f.level + '"><div class="lb-leak-top"><span class="lb-leak-lv">' + (f.level === 'high' ? 'likely leak' : 'check') + '</span>' +
            '<code>' + esc(f.col) + '</code></div><p>' + f.why + '</p><div class="lb-leak-acts">' +
            f.fixes.map(function (x, i) {
              return '<button type="button" class="ui-btn sm' + (i === 0 ? '' : ' ghost') + '" data-leak-fix="' + x + '" data-leak-col="' + esc(f.col) + '">' + LEAK_FIX[x] + '</button>';
            }).join('') +
            '<button type="button" class="ui-btn sm ghost" data-leak-ok="' + esc(key) + '">' + esc(f.ok) + '</button></div></li>';
        }).join('') + '</ul>' : '') +
        (notes.length ? '<ul class="lb-leak-notes">' + notes.map(function (f) { return '<li>' + f.why + '</li>'; }).join('') + '</ul>' : '') +
        '<div class="lb-leak-foot">' + (sus.length ? '<span>Scaling and encoding are always fitted on training rows only.</span>' : '') +
        (hidden ? '<button type="button" class="lb-leak-undo" data-leak-reset>' + hidden + ' dismissed · show again</button>' : '') +
        '<a href="#leakhunt">Practise: today\'s Leak Hunt →</a></div></div>';
    }
    function leakFix(name, fix) {
      var sp = spec(), c = sp && sp.columns.filter(function (x) { return x.name === name; })[0];
      if (!c) return;
      if (fix === 'ignore') { c.role = 'ignore'; c.key = false; }
      else if (fix === 'group') { c.role = 'group'; c.key = false; if (c.type === 'id') c.type = 'categorical'; }
      else if (fix === 'time') { sp.columns.forEach(function (o) { if (o !== c && o.role === 'time') o.role = 'feature'; }); c.role = 'time'; c.key = false; }
      else if (fix === 'unknown') c.known = false;
      refresh([1, 2, 3]);
      UI.toast({ ignore: name + ' is ignored now: the model never sees it', group: name + ' is g now: its rows stay together',
        time: name + ' is t now: the newest rows become the test set', unknown: name + ' is past-only now: it enters as a lag' }[fix], 'ok');
      var b = view.querySelector('[data-leak-box]');
      if (b) b.focus({ preventScroll: true });
    }

    function drawS3() {
      var sp = spec();
      if (!sp) { S3.innerHTML = '<h2><span class="ri-sec">§3</span>The task</h2><p class="lb-lead">Forecast, regression, classification, anomalies or clusters: guessed once there are columns.</p>'; return; }
      var f = RI.FREQ[sp.freq], w = sp.weights, d = RI.derive(sp), unsup = sp.task === 'anomaly' || sp.task === 'cluster';
      S3.innerHTML = '<h2><span class="ri-sec">§3</span>The task</h2><p class="lb-lead">Guessed from your target and time column. Change anything.</p>' +
        '<div class="ui-seg" role="group" aria-label="Task">' + Object.keys(RI.TASKS).map(function (t) { return '<button type="button" data-task="' + t + '" class="' + (sp.task === t ? 'on' : '') + '">' + RI.TASKS[t] + '</button>'; }).join('') + '</div>' +
        (sp.task === 'forecast' || (sp.task === 'anomaly' && d.time) ? '<div class="lb-fc"><label>Frequency<select data-freq>' + Object.keys(RI.FREQ).map(function (k) { return '<option value="' + k + '"' + (sp.freq === k ? ' selected' : '') + '>' + RI.FREQ[k].name + '</option>'; }).join('') + '</select></label>' +
          (sp.task === 'forecast' ? '<label>Horizon h<input type="number" min="1" max="1000" value="' + sp.horizon + '" data-horizon style="width:96px"></label><span class="muted small" style="padding-bottom:9px">' + esc(f.unit) + ' ahead · season m = ' + f.season + '</span>'
            : '<span class="muted small" style="padding-bottom:9px">season m = ' + f.season + ' (for the over-time detector)</span>') + '</div>' : '') +
        '<div class="lb-row3"><div><span class="lb-field-label">How many rows?</span><div class="ui-seg" role="group" aria-label="Rows">' + RI.ROW_ORDER.map(function (r) {
          return '<button type="button" data-rows="' + r + '" class="' + (sp.rows === r ? 'on' : '') + '" title="' + esc(RI.ROWS[r]) + '">' + esc(RI.ROWS[r].replace(' rows', '')) + '</button>'; }).join('') + '</div>' +
          '<div class="ui-stack" style="margin-top:16px">' + (unsup ? '' : '<label class="ui-check"><input type="checkbox" data-intervals' + (sp.intervals ? ' checked' : '') + '><span>I need prediction intervals (uncertainty)</span></label>') +
          '<label class="ui-check"><input type="checkbox" data-missing' + (sp.missing ? ' checked' : '') + '><span>My data has missing values</span></label>' +
          '<label class="ui-check"><input type="checkbox" data-tune' + (sp.tune ? ' checked' : '') + '><span>Cross-validated tuning <span class="muted">(adds an Optuna search to the code)</span></span></label></div></div>' +
          '<div class="lb-simplex"><span class="lb-field-label">Priorities <span class="muted" style="font-weight:400">(drag the point)</span></span>' + simplexSvg(w) +
          '<div class="w" data-w>' + RI.tex('\\mathbf w = (' + w.acc.toFixed(2) + ',\\ ' + w.interp.toFixed(2) + ',\\ ' + w.speed.toFixed(2) + ')', false) + '</div><div class="lb-lean" role="group" aria-label="Lean towards"><button type="button" class="lb-chip" data-lean="acc">Accuracy</button><button type="button" class="lb-chip" data-lean="interp">Clarity</button><button type="button" class="lb-chip" data-lean="speed">Speed</button></div></div></div>';
    }

    function drawS4() {
      var sp = spec(), prob = sp && RI.problem(sp);
      if (!sp || prob) {
        S4.innerHTML = '<h2><span class="ri-sec">§4</span>Ranking</h2><p class="lb-lead">' + (sp ? esc(prob) : 'Models appear here, ranked for your data.') + '</p>';
        return;
      }
      var list = st.showAll ? recs : recs.slice(0, 7);
      S4.innerHTML = '<h2><span class="ri-sec">§4</span>Ranking</h2>' +
        '<details class="lb-more-of"><summary>How the score is made</summary><div class="lb-formula ri-tex">' + RI.tex('S(m) = 20\\,\\mathbf w^{\\top}\\!(p_m, q_m, r_m) + \\textstyle\\sum_k \\delta_k(m)', false) + '</div>' +
        '<p class="muted small" style="margin-top:-6px">p = accuracy potential, q = interpretability, r = speed (each 1 to 5), plus the adjustments δ for your data.</p></details>' +
        raceHtml() + '<h3 class="lb-ranks-h">Models that fit</h3>' +
        '<div class="lb-ranks">' + list.map(function (r, i) {
          var on = r.model.slug === st.pick;
          return '<button type="button" class="lb-rank' + (on ? ' on' : '') + '" data-pick="' + r.model.slug + '" aria-pressed="' + on + '"><span class="lb-rk">' + (recs.indexOf(r) + 1) + '</span>' +
            '<span><b>' + esc(r.model.name) + '</b><br><span class="fam">' + esc(RI.FAMILIES[r.model.family].name) + '</span></span><span class="lb-score">' + r.score.toFixed(1) + '</span>' +
            '<span class="lb-bar"><i style="width:' + r.score.toFixed(1) + '%"></i></span>' +
            (r.badges.length ? '<span class="lb-badges">' + r.badges.map(function (b) { return '<span class="ui-badge ' + b[1] + '">' + esc(b[0]) + '</span>'; }).join('') + '</span>' : '') +
            (on ? '<span class="lb-why">' + r.adj.map(function (a) {
              var cls = a.v > 0.01 ? 'pos' : a.v < -0.01 ? 'neg' : 'zero';
              return '<div><span class="v ' + cls + '">' + (Math.abs(a.v) < 0.01 ? '·' : (a.v > 0 ? '+' : '−') + Math.abs(a.v)) + '</span><span>' + esc(a.text) + '</span></div>';
            }).join('') + '<span class="parts">base ' + r.base.toFixed(1) + ' = ' + r.parts.acc.toFixed(1) + ' + ' + r.parts.interp.toFixed(1) + ' + ' + r.parts.speed.toFixed(1) + '</span></span>' : '') + '</button>';
        }).join('') + '</div>' +
        (recs.length > 7 ? '<button type="button" class="ui-btn sm ghost lb-more" data-show-all>' + (st.showAll ? 'Show the top 7' : 'Show all ' + recs.length + ' models') + '</button>' : '');
    }

    function drawS5() {
      var sp = spec(), prob = sp && RI.problem(sp);
      if (!sp || prob || !files) {
        S5.innerHTML = '<h2><span class="ri-sec">§5</span>The code</h2><div class="lb-empty-code">' + UI.icon('code') + '<p style="margin:8px 0 0">' +
          (sp && prob ? esc(prob) : 'Your train.py, predict.py and requirements.txt will be written here.') + '</p></div>';
        return;
      }
      var m = RI.MODEL[st.pick], d = RI.derive(sp);
      var what = sp.task === 'cluster' ? 'segments' : sp.task === 'anomaly' && !d.target ? 'unusual rows' : '<code>' + esc(d.target) + '</code>';
      var tuneNote = sp.tune && !RI.tunable(sp, m) ? '<p class="small muted" style="margin:-4px 0 10px">' + (m.tmpl === 'fm' ? esc(m.short) + ' is zero-shot: there is nothing to tune.' : sp.task === 'anomaly' && m.tmpl === 'anom' ? 'Tuning needs a true/false column of known anomalies as y to score against.' : esc(m.short) + ' fits its own parameters, so the listing has no search.') + '</p>' : '';
      S5.innerHTML = '<div class="lb-code-head"><div><span class="ri-sec">§5</span><span class="ri-listing-no">Listing</span><h2>' + esc(m.name) + ' for ' + what + '</h2></div>' +
        '<div class="ui-row"><a class="ui-btn sm" href="#atlas/model/' + m.slug + '" data-go="atlas/model/' + m.slug + '">' + UI.icon('book') + '<span>About ' + esc(m.short) + '</span></a>' +
        '<button type="button" class="ui-btn sm primary" data-save-snippet>' + UI.icon('save') + '<span>Save to notebook</span></button></div></div>' +
        tuneNote + pickHtml() + RI.codeBlock(files, st.file) +
        '<div class="lb-take"><div><h3>Run it now</h3><p>All files in one download. No data at hand, or not allowed to share it? Take made-up rows that match your columns and try the code today.</p></div>' +
        '<div class="ui-row"><button type="button" class="ui-btn primary" data-zip>' + UI.icon('download') + '<span>Download the code (.zip)</span></button><button type="button" class="ui-btn" data-zip="data">' + UI.icon('database') + '<span>Code and made-up data</span></button><button type="button" class="ui-btn" data-ipynb>' + UI.icon('notebook') + '<span>Jupyter notebook</span></button></div></div>' +
        '<details class="lb-more-of"><summary>Open the notebook in Google Colab</summary><ol><li>Download the Jupyter notebook above.</li><li>Go to <a href="https://colab.research.google.com" target="_blank" rel="noopener">colab.research.google.com</a>, choose Upload, and pick the file.</li><li>Run the cells from the top. The third one asks for your data file.</li></ol><p class="muted">We upload nothing. In Colab your file goes to a computer at Google, so keep data you may not share on your own machine: the same notebook runs in Jupyter or VS Code.</p></details>' +
        '<p class="lb-run">$ pip install -r requirements.txt &nbsp;&amp;&amp;&nbsp; python train.py &nbsp;&amp;&amp;&nbsp; python predict.py' + (sp.task === 'forecast' || m.tmpl === 'anomts' ? '' : ' new.csv') + '</p>' +
        '<p class="lb-results"><a href="#results" data-results>Ran it? Paste what train.py printed <span aria-hidden="true">→</span></a> <span class="muted">An honest verdict on your score, read in this browser.</span></p>' +
        '<p class="lb-results"><button type="button" class="lb-ok" data-card>Make a one-page model card</button> <span class="muted">What it does, how good it is and where it fails, for someone who doesn\'t code.</span></p>';
    }

    /* What does a wrong answer cost? (RI.judgeOf / RI.judgeText) and errors by group (spec.fair). The answers go into train.py. */
    function drawJudge() {
      var sp = spec(), prob = sp && RI.problem(sp), jt = sp && !prob && RI.judgeText(sp, xr());
      JUDGE.hidden = !jt; if (!jt) { JUDGE.innerHTML = ''; return; }
      var j = sp.judge || {}, a = RI.answers(sp, xr()), num = function (k, v, label) { return '<label><span>' + label + '</span><input type="number" min="0.01" max="1000000" step="any" inputmode="decimal" data-cost="' + k + '" value="' + (v || '') + '" placeholder="0"></label>'; };
      var opt = function (v, text) { return '<button type="button" data-judge-is="' + v + '" class="' + ((j.miss || j.count || (sp.task === 'multiclass' ? 'classes' : 'even')) === v ? 'on' : '') + '">' + text + '</button>'; }, ask;
      if (sp.task === 'binary') ask = '<div class="lb-costs">' + num('fp', j.fp, 'The model says <b>' + esc(a[1]) + '</b>, and it was <b>' + esc(a[0]) + '</b>') + num('fn', j.fn, 'The model says <b>' + esc(a[0]) + '</b>, and it was <b>' + esc(a[1]) + '</b>') + '</div>' +
        '<p class="small muted">Dollars, minutes, or just 1 and 5: only the ratio counts.' + (sp.judge ? ' <button type="button" class="lb-ok" data-judge-is="none">Forget the costs</button>' : '') + '</p>';
      else if (sp.task === 'multiclass') ask = '<div class="ui-seg" role="group" aria-label="What counts">' + opt('classes', 'Every class counts the same') + opt('rows', 'Every row counts the same') + '</div>';
      else ask = '<div class="ui-seg" role="group" aria-label="Which miss hurts">' + opt('even', 'Every unit costs the same') + opt('big', 'Big misses hurt most') + opt('under', 'Too low is worse') + opt('over', 'Too high is worse') + '</div>' +
        (j.miss === 'under' || j.miss === 'over' ? '<label class="lb-times">Being too ' + (j.miss === 'under' ? 'low' : 'high') + ' costs<input type="number" min="1.1" max="1000" step="any" inputmode="decimal" data-times value="' + j.times + '">times as much as being too ' + (j.miss === 'under' ? 'high' : 'low') + '</label>' : '');
      var m = RI.MODEL[st.pick], tab = m && (m.tmpl === 'tab' || (sp.task === 'forecast' && m.tmpl !== 'torch' && m.tmpl !== 'fm'));
      JUDGE.innerHTML = '<h2>What does a wrong answer cost?</h2><p class="lb-lead">The best metric follows from it, and so does the point where the model should say yes.</p>' + ask +
        '<div class="lb-verdict" aria-live="polite"><p><b>Judge it by ' + esc(jt.metric) + '.</b> ' + esc(jt.why) + '</p>' + (jt.rule ? '<p>' + esc(jt.rule) + '</p>' : '') +
        '<p class="small"><a href="#atlas/metric/' + jt.slug + '">' + (jt.metric.indexOf('Cost') === 0 ? 'More about scores for rare answers' : 'More about this score') + '</a>' + (tab ? ' <span class="muted">Already in train.py below.</span>' : ' <span class="muted">This listing compares with the lazy guess only; pick a tabular model to have it use your costs.</span>') + '</p></div>' + fairHtml(sp);
    }
    function fairHtml(sp) {
      if (!RI.fairable(sp)) return '';
      var cols = sp.columns.filter(function (c) { return c.role !== 'target' && c.type !== 'text' && c.type !== 'datetime' && c.type !== 'id'; }), on = (sp.fair || []).filter(function (n) { return cols.some(function (c) { return c.name === n; }); });
      if (!cols.length) return '';
      var x = xr(), rows = '';
      if (on.length && x) rows = on.map(function (n) {
        var v = RI.xray._.values(x, n, 'categorical'), col = x.columns[x.head.indexOf(n)], k = {}, tot = 0; if (!v) return '';
        if (col && col.type === 'numeric' && col.distinct > 12) return '<p class="small"><code>' + esc(n) + '</code> is a number with many values: the code makes four equal bands of it.</p>';
        v.forEach(function (y) { if (y !== null) { k[y] = (k[y] || 0) + 1; tot++; } });
        return '<p class="small"><code>' + esc(n) + '</code> in the test rows: ' + Object.keys(k).sort(function (a, b) { return k[b] - k[a]; }).slice(0, 8).map(function (g) { var t = Math.round(k[g] / tot * x.rows * 0.2); return esc(g) + ' <b' + (t < 30 ? ' class="lb-few"' : '') + '>' + (t < 30 ? 'about ' + t + ', too few to say' : 'about ' + RI.xray.fmt(t)) + '</b>'; }).join(' · ') + '</p>';
      }).join('');
      return '<div class="lb-fair"><h3>Does it work equally well for everyone?</h3><p>Pick up to three columns that name a group: region, age band, sex, shop. They can be columns the model never sees. train.py then prints the errors for each group, how sure that number is, and which groups are too small to judge.</p>' +
        '<div class="lb-samples" role="group" aria-label="Columns to compare">' + cols.slice(0, 40).map(function (c) { var y = on.indexOf(c.name) >= 0; return '<button type="button" class="lb-chip' + (y ? ' on' : '') + '" data-fair="' + esc(c.name) + '" aria-pressed="' + y + '"' + (!y && on.length >= 3 ? ' disabled' : '') + '>' + esc(c.name) + '</button>'; }).join('') + '</div>' + rows +
        (on.length ? '<p class="small muted">A gap can come from the data, from fewer examples of a group, or from a real difference between groups. The code shows it and never says "fair": that is a decision for people. The names of these columns are kept only if you save the listing; what is in them stays on your computer.</p>' : '') + '</div>';
    }

    /* Is the data enough for this question? (RI.sizeUp) */
    function drawSize() {
      var sp = spec(), z = sp && RI.sizeUp(sp, xr(), st.pick); SIZE.hidden = !z; if (!z) { SIZE.innerHTML = ''; return; }
      var bar = '';
      if (z.have && z.need) { var top = Math.max(z.have, z.need[1]) * 1.15, w = function (v) { return Math.max(0.5, Math.min(100, 100 * Math.log(1 + v) / Math.log(1 + top))).toFixed(1); }; bar = '<div class="lb-need" role="img" aria-label="You have ' + RI.xray.fmt(z.have) + '. Asked for: ' + RI.xray.fmt(z.need[0]) + ' to ' + RI.xray.fmt(z.need[1]) + '"><i style="left:' + w(z.need[0]) + '%;right:' + (100 - w(z.need[1])).toFixed(1) + '%"></i><b style="left:' + w(z.have) + '%"></b></div><p class="lb-need-key small muted">' + '<span><b></b>yours: ' + RI.xray.fmt(z.have) + '</span><span><i></i>asked for: ' + RI.xray.fmt(z.need[0]) + ' to ' + RI.xray.fmt(z.need[1]) + ' ' + esc(z.unit) + '</span></p>'; }
      SIZE.innerHTML = '<h2>Is it enough data?</h2><div class="lb-verdict is-' + z.level + '"><p><b>' + esc(z.title) + '.</b> ' + esc(z.text) + '</p>' + bar +
        (z.tips && z.tips.length ? '<p>What helps:</p><ul>' + z.tips.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' : '') + '</div>' +
        (!z.rule && !z.source ? '' : '<details class="lb-more-of"><summary>Where the numbers come from</summary>' + (z.rule ? '<p>' + esc(z.rule) + '</p>' : '') + (z.source ? '<p>Source: <a href="' + z.source.url + '" target="_blank" rel="noopener">' + esc(z.source.name) + '</a>.</p>' : '') + '</details>');
    }

    /* The baseline race on the dropped file (RI.race): three small models against the lazy guess, inside the browser. */
    function raceKey() { var x = xr(), sp = spec(); return x && sp ? JSON.stringify([x.id, sp.task, sp.freq, sp.horizon, sp.judge, sp.read, sp.columns.map(function (c) { return [c.name, c.type, c.role, c.known]; })]) : ''; }
    function raceHtml() {
      var sp = spec(); if (!RI.judgeOf(sp)) return '';
      var head = '<div class="lb-race"><h3>The lazy guess first</h3>';
      if (!xr()) return head + '<p class="small muted">Drop your CSV and small models race the lazy guess right here. The code below runs the same race with ' + esc(RI.MODEL[st.pick].short) + '.</p></div>';
      var d = race.key === raceKey() ? race.data : null;
      if (!d) return head + '<p class="small muted">Racing small models on your rows…</p></div>';
      if (!d.rows) return head + '<p class="small muted">' + (d.big ? 'This history is longer than the sample kept in the browser. train.py runs the race on all of it.' : d.failed ? 'The race could not run on these columns here. train.py runs it with the real model.' : 'Too few complete rows for a race here: at least 60 with an answer are needed.') + '</p></div>';
      var u = { auc: 'ROC AUC, higher is better', bal: 'balanced accuracy, higher is better', acc: 'accuracy, higher is better', cost: 'cost per 100 rows, lower is better', mae: 'mean absolute error, lower is better', rmse: 'RMSE, lower is better', pin: 'cost per row, lower is better' }[d.kind], max = Math.max.apply(null, d.rows.map(function (r) { return r.mean; })) || 1;
      var dg = function (v) { return Math.abs(v) >= 1000 ? RI.xray.fmt(Math.round(v)) : Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(3); }, g = d.gain, pc = function (v) { return (v > 0 ? '+' : '') + Math.round(100 * v) + '%'; }, good = g.mean > 0.02 && g.wins === d.folds, best = d.rows.filter(function (r) { return r.who === g.who; })[0];
      var lk = RI.xray.leaks(xr(), sp).filter(function (l) { return l.level === 'high' && l.col && !(st.leakOk || {})[l.col + ':' + l.kind]; })[0];
      return head + '<p class="small muted">' + u + '</p><table class="lb-race-t"><caption class="ui-sr">Baseline race on your rows</caption>' + d.rows.map(function (r) { return '<tr class="' + (r === best && good ? 'is-best' : r === d.rows[0] ? 'is-lazy' : '') + '"><th scope="row">' + esc(r.who) + '<span>' + esc(r.note) + '</span></th><td class="bar"><i style="width:' + (100 * r.mean / max).toFixed(1) + '%"></i></td><td>' + dg(r.mean) + '<span>± ' + dg(r.sd) + '</span></td></tr>'; }).join('') + '</table>' +
        '<p class="small"><b>' + (good ? (lk ? 'Gain ' : 'Real gain ') + pc(g.mean) + '</b> over the lazy guess, ' + pc(g.low) + ' to ' + pc(g.top) + ' across ' + d.folds + ' folds.' + (lk ? ' <b>Don\'t trust it yet:</b> <code>' + esc(lk.col) + '</code> may already know the answer. See the Leak check.' : '') : 'No clear gain.</b> ' + esc(g.who) + ' beat the lazy guess in ' + g.wins + ' of ' + d.folds + ' folds. The columns may not hold the answer.') + ' <span class="muted">Small models on ' + RI.xray.fmt(d.n) + ' of your rows, tested on ' + esc(d.split) + ', in this browser. The code below runs it with the real one.</span></p></div>';
    }
    function runRace() {
      var k = raceKey(), x = xr(), sp = spec(); if (!k || race.key === k || !RI.judgeOf(sp) || RI.problem(sp)) return;
      race = { key: k, data: null };
      setTimeout(function () {
        if (race.key !== k || gone) return;
        RI.race(x, RI.cleanSpec(sp), function () { return race.key !== k || gone; }).then(function (d) { if (race.key !== k || gone) return; race.data = d || { failed: true }; drawS4(); }, function (e) { if (race.key !== k || gone) return; race.data = { failed: true }; drawS4(); console.warn('race', e); });
      }, 350);
    }

    /* About your pick (RI.explainPick): the reasons are in the person's own columns. */
    function pickHtml() {
      var e = RI.explainPick(spec(), st.pick, xr()); if (!e || e.verdict === 'task') return '';
      return '<div class="lb-pick is-' + e.verdict + '"><h3>' + esc(e.title) + '</h3>' + (e.text ? '<p>' + esc(e.text) + '</p>' : '') + (e.points.length ? '<ul>' + e.points.map(function (p) { return '<li>' + p + '</li>'; }).join('') + '</ul>' : '') +
        (e.better ? '<p class="lb-pick-act"><button type="button" class="ui-btn sm" data-pick="' + e.better.slug + '">Try ' + esc(e.better.name) + '</button>' + (e.better.why ? '<span class="muted small">' + esc(e.better.why) + '</span>' : '') + '</p>' : '') +
        (xr() ? '' : '<p class="small muted">Drop your CSV above and this looks at the values too, not only at the column types.</p>') + '</div>';
    }

    /* The Lab opened from a class or the weekly challenge: what this is for, and the way back (RI.labFor, memory only). */
    function drawBar() {
      var f = RI.labFor; if (!f) { BAR.innerHTML = ''; return; }
      BAR.innerHTML = '<div class="lb-for"><p><b>' + esc(f.title) + '</b> <span>' + esc(f.text) + '</span></p><div class="ui-row"><button type="button" class="ui-btn primary sm" data-for-done>' + esc(f.button) + '</button><button type="button" class="ui-btn sm ghost" data-for-close>Just work in the Lab</button></div></div>';
    }
    function forDone() {
      var sp = spec(); if (!sp || RI.problem(sp)) { UI.toast(sp ? RI.problem(sp) : 'Mark what to predict first', 'error'); return; }
      var jt = RI.judgeText(sp, xr()), d = RI.derive(sp), g = race.key === raceKey() && race.data && race.data.rows ? race.data.gain : null;
      RI.labChoice = JSON.stringify({ task: sp.task, model: st.pick, metric: jt ? jt.metric : '', target: d.target || '', ignored: sp.columns.filter(function (c) { return c.role === 'ignore'; }).map(function (c) { return c.name; }), time: d.time || '', group: d.groups[0] || '', gain: g ? Math.round(100 * g.mean) : null });
      window.location.hash = RI.labFor.back;
    }
    function cardDraft() {
      var sp = spec(), x = xr(), d = RI.derive(sp), m = RI.MODEL[st.pick], jt = RI.judgeText(sp, x), z = RI.sizeUp(sp, x, st.pick), rc = race.key === raceKey() && race.data && race.data.rows ? race.data : null;
      RI.cardStart = JSON.stringify({ title: titleNow(), model: m.name, task: RI.TASKS[sp.task], target: d.target || '', metric: jt ? jt.metric : '', cost: jt && sp.judge ? jt.why : '', columns: sp.columns.filter(function (c) { return c.role === 'feature' && c.type !== 'id'; }).map(function (c) { return c.name; }).slice(0, 40), left_out: sp.columns.filter(function (c) { return c.role === 'ignore'; }).map(function (c) { return c.name; }).slice(0, 40), rows: x ? x.rows : null, size: z ? z.title : '', fair: sp.fair || [] });
      window.location.hash = 'card';
    }

    /* §6 the production pack: the server says what it would check for these columns; make_pack writes it. */
    var packTimer = null;
    function packSpec() { var c = Object.assign({}, spec()); delete c.judge; delete c.fair; return c; }  // costs and group columns stay in the browser
    function packKey() { return JSON.stringify([packSpec(), st.pick]); }
    function drawS6() {
      var sp = spec();
      if (!sp || !files) { S6.innerHTML = '<h2><span class="ri-sec">§6</span>The production pack</h2><p class="lb-lead">A model that worked in a notebook meets new categories, missing columns and a changed unit. The pack is written for your columns and catches them.</p>'; return; }
      if (pack.key !== packKey()) pack = { key: packKey(), data: null, files: null, file: 'guard.py', busy: false };
      var d = pack.data;
      S6.innerHTML = '<div class="lb-pack-in"><div><h2><span class="ri-sec">§6</span>The production pack</h2><p class="lb-lead">For the day after train.py works: five more files, written for your columns, that sit next to the code.</p>' +
        '<dl class="lb-files"><dt>guard.py</dt><dd>Learns what normal looks like from the training file, then checks every new file against it.</dd><dt>safe_predict.py</dt><dd>' + (sp.task === 'forecast' ? 'Checks the history, forecasts, and keeps a dated copy of every forecast.' : 'Checks first, predicts second, and writes next to each row what is odd about it.') + '</dd>' +
        '<dt>monitor.py</dt><dd>' + (sp.task === 'forecast' ? 'Compares old forecasts with what really happened, next to the naive forecast.' : 'Shows which columns drifted since training, without false alarms on small files.') + '</dd><dt>self_test.py</dt><dd>Breaks a good file on purpose to prove that the guard works.</dd><dt>RUNBOOK.md</dt><dd>What to run when, how to schedule it, when to train again.</dd></dl></div>' +
        '<div class="lb-checks"><h3>For your file it would check</h3>' + (d ? '<ul>' + d.checks.map(function (c) { return '<li>' + esc(c).replace(/`([^`]+)`/g, '<code>$1</code>') + '</li>'; }).join('') + '</ul>' : pack.error ? '<p class="muted">' + esc(pack.error) + '</p>' : '<p class="muted">Looking at your columns…</p>') +
        '<div class="ui-row"><button type="button" class="ui-btn primary" data-pack' + (pack.busy ? ' disabled' : '') + '>' + UI.icon('download') + '<span>' + (pack.busy ? 'Writing it…' : 'Get my pack (.zip)') + '</span></button></div>' +
        '<p class="small muted">' + (d && d.gate && !d.unlocked ? 'Part of lifetime access. The Lab, the code and everything you learn from stay free.' : 'Plain Python with pandas, nothing to subscribe to. It runs on your machine.') + '</p></div></div>' +
        (pack.files ? '<div class="ri-code lb-pack-code"><div class="ri-code-bar">' + Object.keys(pack.files).map(function (n) { return '<button type="button" class="ri-file' + (n === pack.file ? ' on' : '') + '" aria-pressed="' + (n === pack.file) + '" data-pack-file="' + esc(n) + '">' + esc(n) + '</button>'; }).join('') + '<span class="ui-spacer"></span><button type="button" class="ui-btn sm ghost" data-pack-copy>' + UI.icon('copy') + '<span>Copy</span></button></div><pre tabindex="0" aria-label="' + esc(pack.file) + '">' +
          (/\.py$/.test(pack.file) ? RI.highlight(pack.files[pack.file]) : esc(pack.files[pack.file]).split('\n').map(function (l) { return '<span class="l">' + (l || ' ') + '</span>'; }).join('')) + '</pre></div>' : '');
      if (!d && !pack.error && seen6) askPack();
    }
    function askPack() {
      clearTimeout(packTimer);
      packTimer = setTimeout(function () {
        var k = packKey();
        if (!spec() || !files || (pack.key === k && pack.data)) return;
        UI.apiQuiet('pack_preview', packSpec(), st.pick).then(function (r) { if (packKey() !== k) return; pack.data = r; drawS6(); }, function (e) { if (packKey() !== k) return; pack.error = e.message || 'That could not be checked right now.'; drawS6(); });
      }, 500);
    }
    function titleNow() { var m = RI.MODEL[st.pick], d = RI.derive(spec()); return m.name + (d.target ? ' for ' + d.target : ''); }
    function slugOf(t) { return t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'robointern'; }
    function codeFiles() { return RI.FILES.map(function (f) { return { name: f[1], text: files[f[0]] || '' }; }); }
    function getZip(withData) {
      var list = codeFiles(), sp = spec();
      if (withData) { var mk = RI.makeRows(sp); list.push({ name: sp.file, text: mk.data }); if (mk.fresh) list.push({ name: 'new.csv', text: mk.fresh }); list.push({ name: 'READ ME FIRST.txt', text: sp.file + (mk.fresh ? ' and new.csv hold' : ' holds') + ' MADE-UP rows, so you can see the code run. Any pattern in them is invented.\nReplace ' + (mk.fresh ? 'them' : 'it') + ' with your own file before you believe a score.\n\npip install -r requirements.txt\npython train.py\npython predict.py' + (mk.fresh ? ' new.csv' : '') + '\n' }); }
      if (xr() && !withData) list.push({ name: 'DATA_REPORT.md', text: RI.xray.report(xr(), sp, st.dq) });
      RI.saveBlob(slugOf(titleNow()) + (withData ? '-with-made-up-data' : '') + '.zip', RI.zip(list));
      UI.toast(withData ? 'Downloaded: unzip it and run train.py' : 'Downloaded. Put it next to ' + sp.file, 'ok');
    }
    function getPack() {
      if (!ctx.me) return needAccount('the production pack');
      if (pack.files) return savePack();
      pack.busy = true; drawS6();
      var k = packKey();
      Promise.resolve(RI.host.make_pack(JSON.stringify(packSpec()), st.pick, titleNow())).then(function (text) {
        pack.busy = false;
        if (packKey() !== k) return;
        if (text) { pack.files = JSON.parse(text); savePack(); }
        drawS6();
      }, function (e) { pack.busy = false; drawS6(); throw e; });
    }
    function savePack() {
      RI.saveBlob(slugOf(titleNow()) + '-production-pack.zip', RI.zip(codeFiles().concat(Object.keys(pack.files).map(function (n) { return { name: n, text: pack.files[n] }; }))));
      UI.toast('Downloaded: your code and the pack. RUNBOOK.md says where to start', 'ok');
    }

    function compute() {
      var sp = spec();
      recs = sp && !RI.problem(sp) ? RI.recommend(sp) : [];
      if (recs.length && !recs.some(function (r) { return r.model.slug === st.pick; })) st.pick = recs[0].model.slug;
      files = recs.length ? RI.generate(sp, st.pick) : null;
    }
    function refresh(parts, keepJudge) {
      compute(); save();
      if (parts.indexOf(1) >= 0) drawInfo();
      if (xr() || S1.querySelector('.lb-xhead')) drawXray();
      if (parts.indexOf(2) >= 0) drawS2(); else drawProblem();
      if (parts.indexOf(3) >= 0) drawS3();
      runRace(); if (!keepJudge) drawJudge(); drawSize(); drawS4(); drawS5(); drawS6(); drawMachine();
    }
    function drawAll() { compute(); save(); drawBar(); drawS1(); drawS2(); drawS3(); runRace(); drawJudge(); drawSize(); drawS4(); drawS5(); drawS6(); drawMachine(); }

    /* ---------------------------------------------------------------- events */
    function colOf(el) { var r = el.closest('[data-i]'); return r ? spec().columns[+r.getAttribute('data-i')] : null; }
    view.addEventListener('input', function (e) {
      if (e.target.matches('[data-paste]')) {
        st.text = e.target.value; st.dataset = null; st.xray = null;
        clearTimeout(timer);
        timer = setTimeout(function () { reparse(); refresh([1, 2, 3]); }, 220);
      } else if (e.target.matches('[data-horizon]')) {
        var v = parseInt(e.target.value, 10);
        if (v >= 1 && v <= 1000) { spec().horizon = v; refresh([]); }
      } else if (e.target.matches('[data-file-name]')) {
        spec().file = (e.target.value || 'data.csv').trim().slice(0, 120) || 'data.csv'; refresh([]);
      } else if (e.target.matches('[data-cost], [data-times]')) {
        clearTimeout(timer); timer = setTimeout(costTyped, 450);
      }
    });
    function costTyped() {   // both costs filled in: they count; the fields themselves are not redrawn under the cursor
      var sp = spec(), g = function (k) { var i = JUDGE.querySelector('[data-cost="' + k + '"]'); return i ? parseFloat(i.value) : NaN; }, t = JUDGE.querySelector('[data-times]'), v;
      if (t) { v = parseFloat(t.value); if (!(v > 1)) return; sp.judge = { miss: sp.judge.miss, times: Math.min(v, 1000) }; }
      else { if (!(g('fp') > 0 && g('fn') > 0)) return; sp.judge = { fp: g('fp'), fn: g('fn') }; }
      sp.judge = RI.cleanSpec(sp).judge;
      var at = document.activeElement, sel = at && (at.getAttribute('data-cost') ? '[data-cost="' + at.getAttribute('data-cost') + '"]' : at.hasAttribute('data-times') ? '[data-times]' : ''), box = JUDGE.contains(at) ? sel : '';
      refresh([]); if (box) { var n = JUDGE.querySelector(box); if (n) n.focus({ preventScroll: true }); }
    }
    view.addEventListener('change', function (e) {
      var sp = spec(), c;
      if (e.target.matches('[data-file-pick]')) { openFile(e.target.files[0]); e.target.value = ''; return; }
      if (e.target.matches('[data-type]') && (c = colOf(e.target))) {
        c.type = e.target.value;
        if (c.role === 'target') sp.task = RI.inferTask(sp.columns);
        refresh([2, 3]);
      } else if (e.target.matches('[data-known]') && (c = colOf(e.target))) { c.known = e.target.checked; refresh([]); }
      else if (e.target.matches('[data-freq]')) { sp.freq = e.target.value; refresh([3]); }
      else if (e.target.matches('[data-intervals]')) { sp.intervals = e.target.checked; refresh([]); }
      else if (e.target.matches('[data-missing]')) { sp.missing = e.target.checked; refresh([]); }
      else if (e.target.matches('[data-tune]')) { sp.tune = e.target.checked; refresh([]); }
      else if (e.target.matches('[data-load-ds]') && e.target.value) {
        var ds = datasets.filter(function (d) { return d.id === e.target.value; })[0];
        if (ds) {
          st.spec = RI.cleanSpec(ds.spec); st.dataset = ds.id; st.xray = null;
          st.text = ds.spec.columns.map(function (x) { return x.name; }).join(',');
          parsed = { delim: ',', rows: 0 };
          drawAll(); UI.toast('Opened “' + ds.name + '”', 'ok');
        }
      }
    });
    view.addEventListener('click', function (e) {
      var t;
      if ((t = e.target.closest('[data-sample]'))) {
        var s = RI.SAMPLES.filter(function (x) { return x.key === t.getAttribute('data-sample'); })[0];
        st = blankState(); st.text = s.text; reparse();
        var sp = spec();
        sp.columns.forEach(function (c) { if (s.tweak) s.tweak(c); });
        sp.task = s.task; sp.freq = s.freq || 'D'; sp.horizon = s.horizon || 14; sp.rows = s.rows || 'm'; sp.intervals = !!s.intervals; sp.tune = false;
        sp.file = s.key + '.csv';
        drawAll(); return;
      }
      if (e.target.closest('[data-messy]')) { var mb = new Blob([RI.xray.messy()], { type: 'text/csv' }); mb.name = 'customers-example.csv'; openFile(mb); return; }
      if (e.target.closest('[data-xreport]')) { RI.saveBlob(slugOf(xr().name.replace(/\.\w+$/, '')) + '-data-report.md', new Blob([RI.xray.report(xr(), spec(), st.dq)], { type: 'text/markdown' })); UI.toast('Report saved: names, counts and findings, no rows', 'ok'); return; }
      if (e.target.closest('[data-xclose]')) { RI.xray.current = null; st.xray = null; drawAll(); return; }
      if ((t = e.target.closest('[data-dq]'))) { dqFix(t.getAttribute('data-dq'), t.getAttribute('data-dq-col')); return; }
      if ((t = e.target.closest('[data-dq-ok]'))) { st.dq = st.dq || {}; st.dq[t.getAttribute('data-dq-ok')] = true; save(); drawXray(); return; }
      if (e.target.closest('[data-dq-reset]')) { st.dq = {}; save(); drawXray(); return; }
      if (e.target.closest('[data-journey-back]')) { looking = ''; mach.select(''); drawJourney(); return; }
      if ((t = e.target.closest('[data-zip]'))) { getZip(t.getAttribute('data-zip') === 'data'); return; }
      if (e.target.closest('[data-pack]')) { getPack(); return; }
      if ((t = e.target.closest('[data-pack-file]'))) { pack.file = t.getAttribute('data-pack-file'); drawS6(); return; }
      if (e.target.closest('[data-pack-copy]')) { RI.copy(pack.files[pack.file]); return; }
      var c;
      if ((t = e.target.closest('[data-role]')) && (c = colOf(t))) {
        var role = t.getAttribute('data-role'), sp2 = spec();
        if (role === 'target' || role === 'time') sp2.columns.forEach(function (o) { if (o !== c && o.role === role) o.role = 'feature'; });
        c.role = role;
        if (role === 'target' || role === 'time') sp2.task = RI.inferTask(sp2.columns);
        if (role === 'group' && c.type === 'id') c.type = 'categorical';
        refresh([1, 2, 3]); return;
      }
      if ((t = e.target.closest('[data-key]')) && (c = colOf(t))) { c.key = !c.key; refresh([2]); return; }
      if ((t = e.target.closest('[data-task]'))) { spec().task = t.getAttribute('data-task'); refresh([1, 2, 3]); return; }
      if ((t = e.target.closest('[data-rows]'))) { spec().rows = t.getAttribute('data-rows'); refresh([3]); return; }
      if ((t = e.target.closest('[data-pick]'))) { st.pick = t.getAttribute('data-pick'); refresh([]); if (innerWidth < 1080) S5.scrollIntoView({ behavior: 'smooth' }); return; }
      if ((t = e.target.closest('[data-judge-is]'))) {
        var is = t.getAttribute('data-judge-is'), sj = spec(); sj.judge = is === 'none' ? null : is === 'rows' || is === 'classes' ? { count: is } : is === 'under' || is === 'over' ? { miss: is, times: (sj.judge && sj.judge.times) || 3 } : { miss: is };
        refresh([]); var bj = JUDGE.querySelector('[data-judge-is="' + is + '"]') || JUDGE.querySelector('[data-cost]'); if (bj) bj.focus({ preventScroll: true }); return;
      }
      if ((t = e.target.closest('[data-fair]'))) { var fn = t.getAttribute('data-fair'), sf = spec(), had = (sf.fair || []).indexOf(fn) >= 0; sf.fair = had ? sf.fair.filter(function (n) { return n !== fn; }) : (sf.fair || []).concat([fn]).slice(0, 3); refresh([]); JUDGE.querySelectorAll('[data-fair]').forEach(function (b) { if (b.getAttribute('data-fair') === fn) b.focus({ preventScroll: true }); }); return; }
      if (e.target.closest('[data-card]')) { cardDraft(); return; }
      if (e.target.closest('[data-for-done]')) { forDone(); return; }
      if (e.target.closest('[data-for-close]')) { RI.labFor = null; drawBar(); return; }
      if (e.target.closest('[data-show-all]')) { st.showAll = !st.showAll; drawS4(); save(); return; }
      if (e.target.closest('[data-save-snippet]')) { saveSnippet(); return; }
      if (e.target.closest('[data-save-ds]')) { saveDataset(); return; }
      if ((t = e.target.closest('[data-leak-fix]'))) { leakFix(t.getAttribute('data-leak-col'), t.getAttribute('data-leak-fix')); return; }
      if ((t = e.target.closest('[data-leak-ok]'))) {
        st.leakOk = st.leakOk || {}; st.leakOk[t.getAttribute('data-leak-ok')] = true; save(); drawLeaks(); drawS4();
        var lb = view.querySelector('[data-leak-box]'); if (lb) lb.focus({ preventScroll: true });
        return;
      }
      if (e.target.closest('[data-leak-reset]')) { st.leakOk = {}; save(); drawLeaks(); drawS4(); return; }
      if (e.target.closest('[data-results]')) {  // the link itself opens #results; this hands it the listing's context
        var rm = RI.MODEL[st.pick], rd = RI.derive(spec());
        UI.store.set('results-ctx', { task: spec().task, model: st.pick, target: rd.target || '', snippet_id: null,
          title: (rm ? rm.name : st.pick) + (rd.target ? ' for ' + rd.target : ''), can_edit: false });
      }
    });
    RI.wireCode(view, function () { return files || {}; }, function (k) { st.file = k; save(); drawS5(); }, function () {
      var m = RI.MODEL[st.pick], d = RI.derive(spec());
      return { title: m.name + (d.target ? ' for ' + d.target : ''), model: st.pick, spec: spec() };
    });

    // the priority simplex: click or drag
    var dragging = false;
    function setW(ev) {
      var svg = view.querySelector('[data-simplex]');
      if (!svg) return;
      spec().weights = ev.weights || weightsFromPoint(svg, ev);
      var w = spec().weights;
      svg.outerHTML = simplexSvg(w);
      view.querySelector('[data-w]').innerHTML = RI.tex('\\mathbf w = (' + w.acc.toFixed(2) + ',\\ ' + w.interp.toFixed(2) + ',\\ ' + w.speed.toFixed(2) + ')', false);
      compute(); save(); drawSize(); drawS4(); drawS5(); drawS6(); drawMachine();
    }
    view.addEventListener('click', function (e) {
      var b = e.target.closest('[data-lean]'); if (!b) return;
      var k = b.getAttribute('data-lean'), v = { acc: 0.2, interp: 0.2, speed: 0.2 }; v[k] = 0.6;
      setW({ weights: v });
    });
    view.addEventListener('pointerdown', function (e) { if (e.target.closest('[data-simplex]')) { dragging = true; setW(e); e.preventDefault(); } });
    var onMove = function (e) { if (dragging) setW(e); };
    var onUp = function () { dragging = false; };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    // dropping a file anywhere on the Lab works; without this the browser would open the file instead
    ['dragover', 'dragleave', 'drop'].forEach(function (n) {
      view.addEventListener(n, function (e) {
        if (!e.dataTransfer || Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') < 0) return;
        e.preventDefault(); view.classList.toggle('lb-over', n === 'dragover');
        if (n === 'drop') openFile(e.dataTransfer.files[0]);
      });
    });
    var io6 = new IntersectionObserver(function (es) { if (es[es.length - 1].isIntersecting) { seen6 = true; if (!pack.data && !pack.error && files) askPack(); } }, { rootMargin: '300px' });
    io6.observe(S6);

    /* ---------------------------------------------------------------- saving */
    function needAccount(what) {
      save();
      UI.confirm({ title: what === 'the production pack' ? 'Get the production pack' : 'Save ' + what + ' to your notebook', text: what === 'the production pack' ? 'The pack is written for your account. Your Lab draft stays right here while you sign up.' : 'A free account keeps your listings and data descriptions. Your Lab draft stays right here while you sign up.', ok: 'Create an account' })
        .then(function (yes) { if (yes) { UI.after = '#lab'; UI.go('auth', 'signup'); } });
    }
    /* The two save dialogs are Python Forms now (client_code/Dialogs/SaveListing, SaveDataset, through RI.host). */
    function saveSnippet() {
      if (!ctx.me) return needAccount('this listing');
      var m = RI.MODEL[st.pick], d = RI.derive(spec());
      RI.host.save_listing(JSON.stringify({ title: m.name + ' · ' + (d.target || RI.TASK_SHORT[spec().task].toLowerCase()), model: st.pick, spec: spec(), files: files }));
    }
    function saveDataset() {
      var cur = datasets && st.dataset ? datasets.filter(function (d) { return d.id === st.dataset; })[0] : null;
      Promise.resolve(RI.host.save_dataset(JSON.stringify({ spec: spec(), current: cur ? { id: cur.id, name: cur.name } : null,
        name: cur ? cur.name : (RI.derive(spec()).target || 'My') + ' data' }))).then(function (id) {
        if (id) { st.dataset = id; save(); loadDatasets(); }
      });
    }
    function loadDatasets() {
      return UI.apiQuiet('list_datasets').then(function (r) { datasets = r.datasets; drawSaved(); }, function () {});
    }

    if (st.text && !st.spec) reparse();
    else if (st.text) { var pp = RI.parse(st.text); parsed = { delim: pp.delim, rows: pp.rows }; }
    if (RI.labFile) { st = blankState(); RI.xray.current = null; var lf = RI.labFile; RI.labFile = null; drawAll(); openFile(lf.blob, lf.preset); } else drawAll();
    RI.whenTex(function () { drawInfo(); drawS3(); drawS4(); });
    if (ctx.me) loadDatasets();
    return { ready: Promise.resolve(), destroy: function () { gone = true; window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); clearTimeout(timer); clearTimeout(packTimer); io6.disconnect(); if (mach) mach.dispose(); } };
  });
})();
/* ---- atlas */
(function () {
  var esc = UI.esc;
  var TABS = [['', 'Models', 'sigma'], ['features', 'Feature development', 'sliders'], ['validation', 'Validation', 'grid'], ['metrics', 'Metrics', 'target'], ['compare', 'Compare', 'table']];
  var TASK_ABBR = { forecast: 'F', regression: 'R', binary: 'B', multiclass: 'M', anomaly: 'A', cluster: 'C' };

  function famNo(m) {
    var fam = RI.MODELS.filter(function (x) { return x.family === m.family; });
    return RI.FAMILIES[m.family].n + '.' + (fam.indexOf(m) + 1);
  }
  function tasks(m) {
    return '<span class="at-tasks" title="' + m.tasks.map(function (t) { return RI.TASKS[t]; }).join(', ') + '">' + m.tasks.map(function (t) { return '<span>' + TASK_ABBR[t] + '</span>'; }).join('') + '</span>';
  }
  function bars(m) {
    var b = function (label, v) { return '<span>' + label + '</span><i><b style="width:' + (v / 5 * 100) + '%"></b></i>'; };
    return '<span class="ri-bars" aria-label="accuracy ' + m.power + ', interpretability ' + m.interp + ', speed ' + m.speed + ' (of 5)">' + b('p', m.power) + b('q', m.interp) + b('r', m.speed) + '</span>';
  }
  function plane() {
    var W = 660, H = 400, L = 54, R = 20, T = 18, B = 46;
    var x = function (v) { return L + (v - 1) / 4 * (W - L - R); }, y = function (v) { return T + (5 - v) / 4 * (H - T - B); };
    var g = '';
    for (var k = 1; k <= 5; k++) {
      g += '<line class="gl" x1="' + x(k) + '" y1="' + T + '" x2="' + x(k) + '" y2="' + (H - B) + '"/><line class="gl" x1="' + L + '" y1="' + y(k) + '" x2="' + (W - R) + '" y2="' + y(k) + '"/>' +
        '<text class="tk" x="' + x(k) + '" y="' + (H - B + 15) + '" text-anchor="middle">' + k + '</text><text class="tk" x="' + (L - 8) + '" y="' + (y(k) + 3) + '" text-anchor="end">' + k + '</text>';
    }
    // dots first (nudging exact ties apart), then labels placed greedily where they hit no dot and no other label
    var dots = [];
    RI.MODELS.forEach(function (m) {
      var px = x(m.interp), py = y(m.power);
      while (dots.some(function (d) { return Math.abs(d.x - px) < 7 && Math.abs(d.y - py) < 7; })) { px += 8; }
      dots.push({ m: m, x: px, y: py });
    });
    var boxes = dots.map(function (d) { return [d.x - 6, d.y - 6, d.x + 6, d.y + 6]; });
    var hit = function (b) {
      if (b[0] < L + 2 || b[2] > W - 2 || b[1] < 2 || b[3] > H - B - 2) return true;
      return boxes.some(function (o) { return b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]; });
    };
    var OFFS = [[8, 4, 0], [-8, 4, 1], [0, -9, 2], [0, 17, 2], [8, -8, 0], [-8, -8, 1], [8, 15, 0], [-8, 15, 1], [14, -18, 0], [-14, -18, 1], [14, 26, 0], [-14, 26, 1], [24, 4, 0], [-24, 4, 1]];
    var pts = dots.map(function (d) {
      var w = d.m.short.length * 7.4 + 4, pick = null;
      for (var i = 0; i < OFFS.length && !pick; i++) {
        var o = OFFS[i], lx = d.x + o[0], ly = d.y + o[1];
        var x0 = o[2] === 0 ? lx : o[2] === 1 ? lx - w : lx - w / 2, b = [x0, ly - 9, x0 + w, ly + 2];
        if (!hit(b)) pick = { x: lx, y: ly, a: o[2], b: b, far: Math.abs(o[0]) > 10 || Math.abs(o[1]) > 18 };
      }
      if (!pick) pick = { x: d.x + 8, y: d.y + 4, a: 0, b: [d.x + 8, d.y - 5, d.x + 8 + w, d.y + 6] };
      boxes.push(pick.b);
      var anchor = pick.a === 1 ? ' text-anchor="end"' : pick.a === 2 ? ' text-anchor="middle"' : '';
      return '<a href="#atlas/model/' + d.m.slug + '" class="fam-' + d.m.family + '"><title>' + esc(d.m.name) + '</title>' +
        (pick.far ? '<line x1="' + d.x.toFixed(1) + '" y1="' + d.y.toFixed(1) + '" x2="' + ((pick.b[0] + pick.b[2]) / 2).toFixed(1) + '" y2="' + (pick.y - 4).toFixed(1) + '" stroke="currentColor" stroke-width=".5" opacity=".4"/>' : '') +
        '<circle class="at-dot" cx="' + d.x.toFixed(1) + '" cy="' + d.y.toFixed(1) + '" r="5"/>' +
        '<text x="' + pick.x.toFixed(1) + '" y="' + pick.y.toFixed(1) + '"' + anchor + '>' + esc(d.m.short) + '</text></a>';
    }).join('');
    return '<figure class="at-fig"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Scatter plot of every model by interpretability (x) and accuracy potential (y)">' + g +
      '<line class="ax" x1="' + L + '" y1="' + (H - B) + '" x2="' + (W - R) + '" y2="' + (H - B) + '"/><line class="ax" x1="' + L + '" y1="' + T + '" x2="' + L + '" y2="' + (H - B) + '"/>' +
      '<text class="al" x="' + ((L + W - R) / 2) + '" y="' + (H - 8) + '" text-anchor="middle">interpretability q →</text>' +
      '<text class="al" transform="translate(16 ' + ((T + H - B) / 2) + ') rotate(-90)" text-anchor="middle">accuracy potential p →</text>' + pts + '</svg>' +
      '<figcaption><b>Figure 1.</b> The model plane. There is no free lunch: the top-right corner is empty. Click any point.</figcaption>' +
      '<div class="at-key">' + Object.keys(RI.FAMILIES).map(function (f) { return '<span class="fam-' + f + '"><i></i>' + esc(RI.FAMILIES[f].name) + '</span>'; }).join('') + '</div></figure>';
  }
  function match(q, parts) { q = (q || '').toLowerCase().trim(); return !q || parts.join(' ').toLowerCase().indexOf(q) >= 0; }

  function modelsIndex(q) {
    var html = q ? '' : plane();
    Object.keys(RI.FAMILIES).forEach(function (f) {
      var fam = RI.FAMILIES[f], list = RI.MODELS.filter(function (m) { return m.family === f && match(q, [m.name, m.summary, m.lib, m.slug, fam.name, m.tasks.join(' ')]); });
      if (!list.length) return;
      html += '<section class="at-fam fam-' + f + '"><h2><span class="ri-sec">§' + fam.n + '</span>' + esc(fam.name) + '</h2><p>' + esc(fam.blurb) + '</p><div class="at-rows">' +
        list.map(function (m) {
          return '<a class="at-row" href="#atlas/model/' + m.slug + '"><span class="no">' + famNo(m) + '</span><span><b>' + esc(m.name) + '</b>' + tasks(m) + '</span>' +
            '<span class="sum">' + esc(m.summary) + '</span>' + bars(m) + '</a>';
        }).join('') + '</div></section>';
    });
    return html || '<div class="ui-empty">' + UI.icon('search') + '<h3>No model matches “' + esc(q) + '”</h3></div>';
  }
  function cards(list, kind, q, extra) {
    list = list.filter(function (x) { return match(q, [x.name, x.long || '', x.text, (x.tags || []).join(' '), x.kind || '']); });
    if (!list.length) return '<div class="ui-empty">' + UI.icon('search') + '<h3>Nothing matches “' + esc(q) + '”</h3></div>';
    return '<div class="at-grid">' + list.map(function (x) {
      return '<a class="at-card" href="#atlas/' + kind + '/' + x.slug + '"><div class="ri-meta">' + (x.tags || [x.kind]).map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('') + '</div>' +
        '<h3>' + esc(x.long || x.name) + '</h3><div class="ri-tex">' + RI.tex(x.eq, false) + '</div><p>' + esc(x.text) + '</p>' + (extra ? extra(x) : '') + '</a>';
    }).join('') + '</div>';
  }
  function folds(rows) {
    var cw = 40, ch = 18, gap = 6, W = 70 + rows[0].length * cw, H = rows.length * (ch + gap) + 22;
    var cls = { t: 't', v: 'v', '.': 'u', g: 'g' };
    var s = rows.map(function (r, i) {
      return '<text x="0" y="' + (i * (ch + gap) + 13) + '">fold ' + (i + 1) + '</text>' + r.split('').map(function (c, j) {
        return '<rect class="' + cls[c] + '" x="' + (60 + j * cw) + '" y="' + i * (ch + gap) + '" width="' + (cw - 3) + '" height="' + ch + '" rx="1"/>';
      }).join('');
    }).join('');
    return '<div class="at-folds"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Fold diagram">' + s +
      '<text x="60" y="' + (H - 4) + '">time / rows →</text></svg><div class="at-key" style="margin-top:4px">' +
      '<span><i style="--fc:var(--c-brand)"></i>train</span><span><i style="--fc:var(--c-accent)"></i>validate</span><span><i style="--fc:var(--c-warn)"></i>gap</span></div></div>';
  }
  function compare(sortKey, dir) {
    var cols = [['name', 'Model'], ['family', 'Family'], ['tasks', 'Tasks'], ['power', 'p'], ['interp', 'q'], ['speed', 'r'], ['miss', 'NaN'], ['cat', 'Cat'], ['ivals', 'PI'], ['global', 'Many series'], ['minRows', 'Min rows'], ['lib', 'Library']];
    var list = RI.MODELS.slice().sort(function (a, b) {
      var va = a[sortKey], vb = b[sortKey];
      if (sortKey === 'minRows') { va = RI.ROW_ORDER.indexOf(va); vb = RI.ROW_ORDER.indexOf(vb); }
      if (sortKey === 'tasks') { va = a.tasks.length; vb = b.tasks.length; }
      if (sortKey === 'family') { va = RI.FAMILIES[a.family].n; vb = RI.FAMILIES[b.family].n; }
      if (typeof va === 'boolean') { va = +va; vb = +vb; }
      return (va > vb ? 1 : va < vb ? -1 : a.idx - b.idx) * dir;
    });
    var yn = function (v) { return v ? '<span class="yes">✓</span>' : '<span class="no">·</span>'; };
    return '<p class="muted small">p = accuracy potential, q = interpretability, r = speed (1–5, our judgement). NaN = handles missing values, Cat = native categoricals, PI = prediction intervals. Click a header to sort.</p>' +
      '<div class="at-cmp-wrap"><table class="at-cmp"><thead><tr>' + cols.map(function (c) { return '<th data-sort="' + c[0] + '" class="' + (c[0] === sortKey ? 'on' : '') + '">' + c[1] + (c[0] === sortKey ? (dir > 0 ? ' ↑' : ' ↓') : '') + '</th>'; }).join('') + '</tr></thead><tbody>' +
      list.map(function (m) {
        return '<tr><td><a href="#atlas/model/' + m.slug + '">' + esc(m.name) + '</a></td><td>' + esc(RI.FAMILIES[m.family].name) + '</td><td>' + tasks(m) + '</td>' +
          '<td class="c">' + m.power + '</td><td class="c">' + m.interp + '</td><td class="c">' + m.speed + '</td><td class="c">' + yn(m.miss) + '</td><td class="c">' + yn(m.cat) + '</td><td class="c">' + yn(m.ivals) + '</td><td class="c">' + yn(m.global) + '</td>' +
          '<td class="mono small">' + esc(RI.ROWS[m.minRows]) + '</td><td class="mono small">' + esc(m.lib) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  /* example spec per task, for the "example listing" on a model page */
  var EX = {
    forecast: { columns: [{ name: 'date', type: 'datetime', role: 'time' }, { name: 'store', type: 'categorical', role: 'group' }, { name: 'promo', type: 'boolean', role: 'feature', key: true, known: true }, { name: 'sales', type: 'numeric', role: 'target' }], task: 'forecast', freq: 'D', horizon: 14, file: 'sales.csv' },
    regression: { columns: [{ name: 'city', type: 'categorical', role: 'feature', key: true }, { name: 'sqm', type: 'numeric', role: 'feature', key: true }, { name: 'rooms', type: 'numeric', role: 'feature' }, { name: 'price', type: 'numeric', role: 'target' }], task: 'regression', file: 'homes.csv' },
    binary: { columns: [{ name: 'plan', type: 'categorical', role: 'feature' }, { name: 'tickets', type: 'numeric', role: 'feature', key: true }, { name: 'spend', type: 'numeric', role: 'feature' }, { name: 'churned', type: 'boolean', role: 'target' }], task: 'binary', file: 'customers.csv' },
    multiclass: { columns: [{ name: 'alcohol', type: 'numeric', role: 'feature', key: true }, { name: 'acidity', type: 'numeric', role: 'feature' }, { name: 'band', type: 'categorical', role: 'target' }], task: 'multiclass', file: 'wine.csv' },
    anomaly: { columns: [{ name: 'amount', type: 'numeric', role: 'feature', key: true }, { name: 'merchant', type: 'categorical', role: 'feature' }, { name: 'km_from_home', type: 'numeric', role: 'feature' }, { name: 'is_fraud', type: 'boolean', role: 'target' }], task: 'anomaly', file: 'transactions.csv' },
    anomalyTs: { columns: [{ name: 'timestamp', type: 'datetime', role: 'time' }, { name: 'latency_ms', type: 'numeric', role: 'target' }], task: 'anomaly', freq: 'H', file: 'latency.csv' },
    cluster: { columns: [{ name: 'age', type: 'numeric', role: 'feature' }, { name: 'income', type: 'numeric', role: 'feature', key: true }, { name: 'visits', type: 'numeric', role: 'feature' }, { name: 'channel', type: 'categorical', role: 'feature' }], task: 'cluster', file: 'customers.csv' }
  };

  function modelPage(m) {
    var fam = RI.FAMILIES[m.family], i = m.idx, prev = RI.MODELS[i - 1], next = RI.MODELS[i + 1];
    var cap = function (ok, text) { return '<span class="' + (ok ? 'y' : 'n') + '">' + UI.icon(ok ? 'check' : 'x') + esc(text) + '</span>'; };
    return '<div class="ui-wrap"><div class="at-crumbs"><a href="#atlas">Atlas</a> › <a href="#atlas">§' + fam.n + ' ' + esc(fam.name) + '</a></div>' +
      '<div class="at-entry"><article><span class="ri-listing-no">Model ' + famNo(m) + '</span><h1>' + esc(m.name) + '</h1>' +
      '<div class="ui-row" style="margin-bottom:14px">' + m.tasks.map(function (t) { return '<span class="ui-badge brand">' + esc(RI.TASKS[t]) + '</span>'; }).join('') + '<span class="ui-badge">' + esc(m.lib) + '</span></div>' +
      '<p class="at-lead">' + esc(m.summary) + '</p>' +
      '<div class="ri-thm"><b>Definition ' + famNo(m) + '</b> <i class="nm">(' + esc(m.name) + ')</i><div class="ri-tex">' + RI.tex(m.eq, true) + '</div>' + (m.eqNote ? '<p class="small muted">' + RI.mtext(m.eqNote) + '</p>' : '') + '</div>' +
      (m.obj ? '<div class="ri-thm"><b>Objective.</b><div class="ri-tex">' + RI.tex(m.obj, true) + '</div></div>' : '') +
      '<div class="ri-thm green"><b>Intuition.</b> ' + RI.mtext(m.intuition) + '</div>' +
      '<div class="ri-thm red"><b>When to reach for it.</b> ' + RI.mtext(m.use) + '</div>' +
      '<div class="at-two"><div><h2>Assumptions</h2><ul class="at-list">' + m.assumptions.map(function (a) { return '<li>' + RI.mtext(a) + '</li>'; }).join('') + '</ul></div>' +
      '<div><h2>Complexity</h2><div class="at-cx"><div>train: ' + RI.tex(m.complexity[0]) + '</div><div>predict: ' + RI.tex(m.complexity[1]) + '</div></div></div></div>' +
      '<h2>Hyperparameters</h2><table class="at-params"><thead><tr><th>parameter</th><th>typical range</th><th>effect</th></tr></thead><tbody>' +
      m.params.map(function (p) { return '<tr><td>' + esc(p[0]) + '</td><td>' + esc(p[1]) + '</td><td>' + esc(p[2]) + '</td></tr>'; }).join('') + '</tbody></table>' +
      '<div class="at-two"><div><h2>Strengths</h2><ul class="at-list at-pc">' + m.pros.map(function (a) { return '<li>' + RI.mtext(a) + '</li>'; }).join('') + '</ul></div>' +
      '<div><h2>Weaknesses</h2><ul class="at-list at-cc">' + m.cons.map(function (a) { return '<li>' + RI.mtext(a) + '</li>'; }).join('') + '</ul></div></div>' +
      '<details class="at-example" data-example><summary>' + UI.icon('code') + ' Example listing: ' + esc(m.name) + ' on a small ' + esc(RI.TASKS[m.tasks[0]].toLowerCase()) + ' problem</summary><div data-ex-body></div></details>' +
      '<div class="at-nav">' + (prev ? '<a class="ui-btn ghost" href="#atlas/model/' + prev.slug + '">' + UI.icon('back') + esc(prev.name) + '</a>' : '<span></span>') +
      (next ? '<a class="ui-btn ghost" href="#atlas/model/' + next.slug + '">' + esc(next.name) + UI.icon('arrow') + '</a>' : '') + '</div></article>' +
      '<aside class="at-side"><div class="ui-card"><h4>Profile</h4>' + bars(m) + '<div class="at-caps" style="margin-top:12px">' +
      cap(m.miss, 'Missing values') + cap(m.cat, 'Native categoricals') + cap(m.ivals, 'Prediction intervals') + cap(m.global, 'One model, many series') + cap(!m.scale, 'No scaling needed') + '</div>' +
      '<p class="small muted" style="margin:10px 0 0">Data: ' + ({ xs: 'works from a few hundred rows', s: 'wants 1k+ rows', m: 'wants 10k+ rows', l: 'wants 100k+ rows' }[m.minRows] || '') +
        (m.maxRows !== 'xl' ? '; slow beyond ' + { s: '10k', m: '100k', l: '1M' }[m.maxRows] + ' rows' : '') + '.</p></div>' +
      '<button class="ui-btn primary block" data-use="' + m.slug + '">' + UI.icon('flask') + 'Use it in the Lab</button>' +
      casebook(m) +
      (m.related.length ? '<div class="ui-card"><h4>Related</h4><div class="ui-stack" style="font-size:.95rem">' + m.related.map(function (s) { var r = RI.MODEL[s]; return r ? '<div><a href="#atlas/model/' + s + '">' + esc(r.name) + '</a></div>' : ''; }).join('') + '</div></div>' : '') +
      '</aside></div></div>';
  }
  /* The Casebook situations that list this model (best-placed first) */
  function casebook(m) {
    var hits = RI.casesFor ? RI.casesFor(m.slug) : [];
    if (!hits.length) return '';
    return '<div class="ui-card at-cases"><h4>In the Casebook</h4><div class="ui-stack" style="font-size:.92rem">' + hits.slice(0, 6).map(function (h) {
      return '<a href="#cases/' + h.c.ind + '/' + h.c.id + '"><span class="no">' + h.c.no + '</span>' + esc(h.c.name) + (h.rank === 0 ? ' <span class="top" title="First choice in this case">1st</span>' : '') + '</a>';
    }).join('') + '</div>' + '<a class="small" href="#cases/model/' + m.slug + '">' + (hits.length > 6 ? 'All ' + hits.length + ' cases' : 'Show them in the Casebook') + ' ' + UI.icon('arrow') + '</a></div>';
  }
  function simplePage(kind, x, list) {
    var i = list.indexOf(x), prev = list[i - 1], next = list[i + 1];
    var chapter = { feature: ['features', 'Feature development'], validation: ['validation', 'Validation'], metric: ['metrics', 'Metrics'] }[kind];
    return '<div class="ui-wrap ui-narrow"><div class="at-crumbs"><a href="#atlas">Atlas</a> › <a href="#atlas/' + chapter[0] + '">' + chapter[1] + '</a></div>' +
      '<div class="ri-meta" style="margin-bottom:6px">' + (x.tags || [x.kind]).map(function (t) { return '<span>' + esc(t) + '</span>'; }).join('') + '</div>' +
      '<h1>' + esc(x.long || x.name) + '</h1>' +
      '<div class="ri-thm"><b>' + (kind === 'metric' ? 'Definition.' : kind === 'validation' ? 'Scheme.' : 'Formula.') + '</b><div class="ri-tex">' + RI.tex(x.eq, true) + '</div></div>' +
      '<p class="at-lead">' + RI.mtext(x.text) + '</p>' +
      (x.folds ? folds(x.folds) : '') +
      (x.warn ? '<div class="ri-thm red" style="margin-top:18px"><b>Caution.</b> ' + RI.mtext(x.warn) + '</div>' : '') +
      (x.code ? '<h2 style="font-size:1.15rem;margin-top:22px">In Python</h2><div class="ri-code"><pre>' + RI.highlight(x.code) + '</pre></div>' : '') +
      '<div class="at-nav">' + (prev ? '<a class="ui-btn ghost" href="#atlas/' + kind + '/' + prev.slug + '">' + UI.icon('back') + esc(prev.long || prev.name) + '</a>' : '<span></span>') +
      (next ? '<a class="ui-btn ghost" href="#atlas/' + kind + '/' + next.slug + '">' + esc(next.long || next.name) + UI.icon('arrow') + '</a>' : '') + '</div></div>';
  }

  UI.page('atlas', { title: 'The Atlas', nav: 'Atlas', icon: 'book', order: 20 }, function (view, ctx) {
    var a = ctx.args, sortKey = 'family', dir = 1, q = '';
    function entry() {
      var kind = a[0], slug = a[1], x;
      if (kind === 'model' && (x = RI.MODEL[slug])) { document.title = x.name + ' · Atlas · RoboIntern'; return modelPage(x); }
      var lists = { feature: RI.FEATURES, validation: RI.VALIDATION, metric: RI.METRICS }[kind];
      if (lists && (x = lists.filter(function (y) { return y.slug === slug; })[0])) { document.title = (x.long || x.name) + ' · Atlas · RoboIntern'; return simplePage(kind, x, lists); }
      return null;
    }
    function draw() {
      var html = a.length === 2 ? entry() : null;
      if (html) { view.innerHTML = html; return; }
      var tab = TABS.some(function (t) { return t[0] === a[0]; }) ? a[0] : '';
      var counts = { '': RI.MODELS.length, features: RI.FEATURES.length, validation: RI.VALIDATION.length, metrics: RI.METRICS.length, compare: '' };
      view.innerHTML = '<div class="ui-wrap"><div class="at-head"><div><h1>The Atlas: every strategy, with the maths</h1>' +
        '<p class="muted">' + RI.MODELS.length + ' models, ' + RI.FEATURES.length + ' feature recipes, ' + RI.VALIDATION.length + ' validation schemes and ' + RI.METRICS.length + ' metrics for predicting from historical data.</p></div>' +
        (tab !== 'compare' ? '<input type="search" class="at-search" data-q placeholder="search the atlas…" value="' + esc(q) + '" aria-label="Search the atlas">' : '') + '</div>' +
        '<nav class="ui-tabs">' + TABS.map(function (t) { return '<a href="#atlas' + (t[0] ? '/' + t[0] : '') + '" class="' + (t[0] === tab ? 'on' : '') + '">' + UI.icon(t[2]) + t[1] + (counts[t[0]] ? ' <span class="count">' + counts[t[0]] + '</span>' : '') + '</a>'; }).join('') + '</nav>' +
        '<div data-body></div></div>';
      body(tab);
    }
    function body(tab) {
      var b = view.querySelector('[data-body]');
      if (tab === '') b.innerHTML = modelsIndex(q);
      else if (tab === 'features') b.innerHTML = cards(RI.FEATURES, 'feature', q);
      else if (tab === 'validation') b.innerHTML = cards(RI.VALIDATION, 'validation', q);
      else if (tab === 'metrics') b.innerHTML = cards(RI.METRICS, 'metric', q);
      else b.innerHTML = compare(sortKey, dir);
    }
    view.addEventListener('input', function (e) {
      if (e.target.matches('[data-q]')) { q = e.target.value; body(TABS.some(function (t) { return t[0] === a[0]; }) ? a[0] : ''); }
    });
    view.addEventListener('click', function (e) {
      var s = e.target.closest('[data-sort]');
      if (s) { var k = s.getAttribute('data-sort'); dir = k === sortKey ? -dir : (['power', 'interp', 'speed', 'miss', 'cat', 'ivals', 'global'].indexOf(k) >= 0 ? -1 : 1); sortKey = k; body('compare'); return; }
      var u = e.target.closest('[data-use]');
      if (u) { UI.store.set('lab-pick', u.getAttribute('data-use')); UI.go('lab'); UI.toast('Picked ' + RI.MODEL[u.getAttribute('data-use')].name + ' in the Lab'); }
    });
    view.addEventListener('toggle', function (e) {
      var d = e.target;
      if (!d.matches || !d.matches('[data-example]') || !d.open) return;
      var box = d.querySelector('[data-ex-body]');
      if (box.innerHTML) return;
      var m = RI.MODEL[a[1]], ex = EX[m.tmpl === 'anomts' ? 'anomalyTs' : m.tasks[0]], files = RI.generate(ex, m.slug), cur = 'train';
      var paint = function () { box.innerHTML = '<p class="small muted">Columns: ' + ex.columns.map(function (c) { return '<code>' + esc(c.name) + '</code>'; }).join(' ') + '. Open the Lab to write one for your own data.</p>' + RI.codeBlock(files, cur); };
      paint();
      RI.wireCode(box, function () { return files; }, function (k) { cur = k; paint(); }, function () { return { title: m.name + ' example', model: m.slug, spec: ex }; });
    }, true);
    draw();
    RI.whenTex(draw);
  });
})();
/* ---- cases */
(function () {
  var esc = UI.esc;

  function caseUrl(c) { return '#cases/' + c.ind + '/' + c.id; }
  function shortModels(c) { return c.models.map(function (m) { return '<span title="' + esc(RI.MODEL[m[0]].name) + '">' + esc(RI.MODEL[m[0]].short) + '</span>'; }).join(''); }
  function match(c, q) {
    q = (q || '').toLowerCase().trim();
    if (!q) return true;
    var hay = [c.no, c.name, c.q, RI.INDUSTRY[c.ind].name, RI.SHAPES[c.shape].name, c.act]
      .concat(c.sig.map(function (s) { return s[1] + ' ' + s[2] + ' ' + s[0]; }))
      .concat(c.models.map(function (m) { return RI.MODEL[m[0]].name; })).join(' ').toLowerCase();
    return q.split(/\s+/).every(function (w) { return hay.indexOf(w) >= 0; });
  }

  /* ---------------------------------------------------------------- Figure 2: industries x shapes */
  function matrix(f) {
    var max = 1, count = {};
    RI.CASES.forEach(function (c) { var k = c.ind + ':' + c.shape; count[k] = (count[k] || 0) + 1; if (count[k] > max) max = count[k]; });
    var head = '<tr><th></th>' + RI.SHAPE_ORDER.map(function (s) {
      return '<th scope="col"><button type="button" data-shape="' + s + '" class="' + (f.shape === s && !f.ind ? 'on' : '') + '" title="' + esc(RI.SHAPES[s].blurb) + '">' + esc(RI.SHAPES[s].name) + '</button></th>';
    }).join('') + '<th class="tot" scope="col">n</th></tr>';
    var body = RI.INDUSTRIES.map(function (ind) {
      var n = 0;
      var cells = RI.SHAPE_ORDER.map(function (s) {
        var k = count[ind.key + ':' + s] || 0; n += k;
        if (!k) return '<td><span class="z">·</span></td>';
        var on = f.ind === ind.key && f.shape === s;
        return '<td><button type="button" data-cell="' + ind.key + ':' + s + '" class="' + (on ? 'on' : '') + '" style="--a:' + Math.round(10 + 34 * k / max) + '%" ' +
          'aria-label="' + esc(ind.name + ', ' + RI.SHAPES[s].name + ': ' + k) + '">' + k + '</button></td>';
      }).join('');
      return '<tr><th scope="row"><button type="button" data-ind="' + ind.key + '" class="' + (f.ind === ind.key && !f.shape ? 'on' : '') + '">' + UI.icon(ind.icon) + esc(ind.name) + '</button></th>' + cells + '<td class="tot">' + n + '</td></tr>';
    }).join('');
    return '<figure class="cs-fig"><div class="cs-mx-wrap"><table class="cs-mx"><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>' +
      '<figcaption><b>Figure 2.</b> ' + RI.CASES.length + ' situations in ' + RI.INDUSTRIES.length + ' industries, and only ' + RI.SHAPE_ORDER.length +
      ' shapes of prediction. Every industry reuses the same columns: the list is long, but it is finite. Click a number, an industry or a shape.</figcaption></figure>';
  }

  function list(f) {
    var cases = RI.CASES.filter(function (c) {
      return (!f.ind || c.ind === f.ind) && (!f.shape || c.shape === f.shape) && match(c, f.q) &&
        (!f.model || c.models.some(function (m) { return m[0] === f.model; }));
    });
    if (f.model) {  // best-placed first
      var rank = function (c) { for (var i = 0; i < c.models.length; i++) if (c.models[i][0] === f.model) return i; return 9; };
      cases.sort(function (a, b) { return rank(a) - rank(b) || a.idx - b.idx; });
    }
    if (!cases.length) return '<div class="ui-empty">' + UI.icon('search') + '<h3>No case matches' + (f.q ? ' “' + esc(f.q) + '”' : '') + '</h3><p class="muted">Try fewer words, or <button type="button" class="ui-btn sm ghost" data-clear>clear the filters</button></p></div>';
    var row = function (c) {
      return '<a class="cs-row" href="' + caseUrl(c) + '"><span class="no">' + c.no + '</span><span><b>' + esc(c.name) + '</b><span class="cs-tag">' + esc(RI.SHAPES[c.shape].name) + '</span></span>' +
        '<span class="q">' + esc(c.q) + '</span><span class="cs-mods">' + shortModels(c) + '</span></a>';
    };
    if (f.model) return '<div class="cs-rows">' + cases.map(row).join('') + '</div>';
    return RI.INDUSTRIES.map(function (ind) {
      var mine = cases.filter(function (c) { return c.ind === ind.key; });
      if (!mine.length) return '';
      return '<section class="cs-ind"><h2>' + UI.icon(ind.icon) + '<span class="ri-sec">§' + ind.letter + '</span>' + esc(ind.name) + '</h2><p>' + esc(ind.blurb) + '</p>' +
        '<div class="cs-rows">' + mine.map(row).join('') + '</div></section>';
    }).join('');
  }

  function limits() {
    return '<section class="cs-limits"><div class="ri-thm red"><b>Outside this book.</b> Five kinds of work look like "machine learning" but aren\'t prediction from a table. They often use these predictions, or feed them a column.' +
      '<ul>' + RI.CASE_LIMITS.map(function (l) { return '<li><b>' + esc(l[0]) + '.</b> ' + esc(l[1]) + '</li>'; }).join('') + '</ul></div></section>';
  }

  /* ---------------------------------------------------------------- one case */
  var TYPE_WORD = { numeric: 'number', categorical: 'category', datetime: 'date', boolean: 'true / false', text: 'text', id: 'id' };
  var ROLE_GLYPH = { feature: 'x', target: 'y', time: 't', group: 'g', ignore: '∅' };
  function colRows(c, cols) {
    return '<table class="cs-cols"><tbody>' + cols.map(function (s) {
      var x = RI.caseColumn(s), notes = [];
      if (x.key) notes.push('<span class="k">★ key driver</span>');
      if (x.known && c.task === 'forecast') notes.push('<span class="kn">known ahead</span>');
      if (x.role === 'target') notes.push('<span class="small muted">' + (c.task === 'anomaly' ? 'the label, only to measure' : 'what you predict') + '</span>');
      if (x.role === 'ignore') notes.push('<span class="small muted">row id, not a feature</span>');
      return '<tr><td><span class="ri-role ' + x.role + '">' + ROLE_GLYPH[x.role] + '</span></td><td class="nm">' + esc(x.name) + '</td><td class="ty">' + TYPE_WORD[x.type] + '</td><td>' + notes.join(' ') + '</td></tr>';
    }).join('') + '</tbody></table>';
  }

  function casePage(c, view) {
    var ind = RI.INDUSTRY[c.ind], shape = RI.SHAPES[c.shape], off = {}, pick = c.models[0][0], cur = 'train', files = null;
    var i = c.idx, prev = RI.CASES[i - 1], next = RI.CASES[i + 1];
    var same = RI.CASES.filter(function (x) { return x.shape === c.shape && x.ind !== c.ind; }).slice(0, 7);
    function spec() { return RI.caseSpec(c, off); }
    function gen() { files = RI.generate(spec(), pick, c.name); return files; }
    function used(s) { return files && files.train.indexOf('"' + s[0].split('|')[0] + '"') >= 0; }
    function sigsHtml() {
      if (!c.sig.length) return '';
      var m = RI.MODEL[pick];
      return c.sig.map(function (s, k) {
        var x = RI.caseColumn(s[0]), on = !off[k];
        var tag = c.task === 'forecast' ? (x.known ? 'known ahead' : 'past only: lagged by the horizon') : TYPE_WORD[x.type];
        return '<label class="cs-sig' + (on ? '' : ' off') + '"><input type="checkbox" data-sig="' + k + '"' + (on ? ' checked' : '') + ' aria-label="Use ' + esc(s[1]) + '">' +
          '<div class="cs-sig-body"><b>' + esc(s[1]) + '</b><span class="src">' + esc(s[2]) + '</span><p>' + esc(s[3]) + '</p>' +
          '<div class="meta"><code>' + esc(x.name) + '</code><span>' + esc(tag) + '</span>' + (x.key ? '<span>★ key driver</span>' : '') +
          (on && !used(s) ? '<span class="ign">' + esc(m.short) + ' can\'t use it: pick a model that reads drivers</span>' : '') + '</div></div></label>';
      }).join('');
    }
    function modelsHtml() {
      return c.models.map(function (mm, r) {
        var m = RI.MODEL[mm[0]];
        return '<div role="button" tabindex="0" class="cs-model' + (mm[0] === pick ? ' on' : '') + '" data-pick="' + m.slug + '" aria-pressed="' + (mm[0] === pick) + '"><span class="rk">' + (r + 1) + '</span>' +
          '<span><b>' + esc(m.name) + '</b><span class="fam">' + esc(RI.FAMILIES[m.family].name) + '</span></span>' +
          '<a href="#atlas/model/' + m.slug + '" data-atlas>Atlas ' + UI.icon('arrow') + '</a><span class="why">' + esc(mm[1]) + '</span></div>';
      }).join('');
    }
    function glanceHtml() {
      var on = c.sig.filter(function (s, k) { return !off[k]; }).length, sp = spec();
      var f = RI.FREQ[sp.freq];
      return '<dl class="cs-glance"><dt>shape</dt><dd><a href="#cases/shape/' + c.shape + '">' + esc(shape.name) + '</a></dd><dt>task</dt><dd>' + esc(RI.TASKS[c.task]) + '</dd>' +
        (c.task === 'forecast' ? '<dt>step</dt><dd>' + esc(f.name) + '</dd><dt>horizon</dt><dd>' + sp.horizon + ' ' + esc(f.unit) + '</dd>' : '') +
        '<dt>data</dt><dd>' + esc(RI.ROWS[c.rows]) + '</dd><dt>columns</dt><dd>' + sp.columns.length + ' (' + on + ' of ' + c.sig.length + ' signals)</dd>' +
        '<dt>model</dt><dd>' + esc(RI.MODEL[pick].name) + '</dd></dl>';
    }
    function codeHtml() {
      return RI.codeBlock(files, cur);
    }
    function refresh() {
      gen();
      view.querySelector('[data-sigs]').innerHTML = sigsHtml();
      view.querySelector('[data-models]').innerHTML = modelsHtml();
      view.querySelector('[data-glance]').innerHTML = glanceHtml();
      view.querySelector('[data-codebox]').innerHTML = codeHtml();
      view.querySelector('[data-code-title]').textContent = RI.MODEL[pick].name;
    }
    function draw() {
      gen();
      var sp = spec();
      view.innerHTML = '<div class="ui-wrap"><div class="cs-crumbs"><a href="#cases">Casebook</a> › <a href="#cases/' + c.ind + '">§' + ind.letter + ' ' + esc(ind.name) + '</a></div>' +
        '<div class="cs-entry"><article><span class="ri-listing-no">Case ' + c.no + ' · ' + esc(shape.name) + '</span><h1>' + esc(c.name) + '</h1>' +
        '<div class="ui-row"><span class="ui-badge brand">' + esc(RI.TASKS[c.task]) + '</span><span class="ui-badge">' + UI.icon(ind.icon) + esc(ind.name) + '</span></div>' +
        '<p class="cs-lead">' + esc(c.q) + '</p>' +
        '<div class="ri-thm"><b>Setting.</b> <i class="nm">(' + esc(shape.blurb) + ')</i><div class="ri-tex">' + RI.tex(RI.notation(sp), true) + '</div></div>' +
        '<h2><span class="ri-sec">§1</span>The history you already have</h2><p class="cs-sub">Columns most teams can export today. Their names are suggestions: paste your own header in the Lab.</p>' + colRows(c, c.cols) +
        '<h2><span class="ri-sec">§2</span>Beyond history: signals that sharpen it</h2><p class="cs-sub">History says what happened. These say what is coming, or why. Untick the ones you can\'t get yet; the code in §6 follows.</p>' +
        '<div class="cs-sigs" data-sigs>' + sigsHtml() + '</div>' +
        '<h2><span class="ri-sec">§3</span>The models, best first</h2><p class="cs-sub">Pick one to write its code. The Lab ranks all of them with a visible formula.</p><div class="cs-models" data-models>' + modelsHtml() + '</div>' +
        '<h2><span class="ri-sec">§4</span>From prediction to decision</h2>' +
        '<div class="ri-thm green"><b>Decision rule.</b> ' + RI.mtext(c.act) + (c.tex ? '<div class="ri-tex">' + RI.tex(c.tex, true) + '</div>' : '') + '</div>' +
        (c.watch ? '<div class="ri-thm red"><b>Caution.</b> ' + RI.mtext(c.watch) + '</div>' : '') +
        '<h2><span class="ri-sec">§5</span>Build it and check it</h2><div class="cs-checks">' +
        '<div class="ui-card"><h4>Features</h4><div class="cs-links">' + c.feats.map(function (s) { var x = RI.FEATURES.filter(function (y) { return y.slug === s; })[0]; return '<a href="#atlas/feature/' + s + '">' + esc(x.name) + '</a>'; }).join('') + '</div></div>' +
        '<div class="ui-card"><h4>Validation</h4><div class="cs-links">' + (c.val ? '<a href="#atlas/validation/' + c.val + '">' + esc(RI.VALIDATION.filter(function (y) { return y.slug === c.val; })[0].name) + '</a>' : '<span class="small muted">No target to validate against: check the groups are stable across seeds and samples.</span>') + '</div></div>' +
        '<div class="ui-card"><h4>Metrics</h4><div class="cs-links">' + c.metrics.map(function (s) { var x = RI.METRICS.filter(function (y) { return y.slug === s; })[0]; return '<a href="#atlas/metric/' + s + '">' + esc(x.name) + '</a>'; }).join('') + '</div></div></div>' +
        '<div class="cs-codehead"><h2><span class="ri-sec">§6</span>The code: <span data-code-title>' + esc(RI.MODEL[pick].name) + '</span></h2>' +
        '<button type="button" class="ui-btn sm" data-lab>' + UI.icon('flask') + 'Open in the Lab</button></div>' +
        '<p class="cs-sub small muted">train.py, predict.py and requirements.txt for this case\'s columns. Rename the columns to yours, or open it in the Lab and paste your header.</p>' +
        '<div data-codebox>' + codeHtml() + '</div>' +
        '<div class="cs-nav">' + (prev ? '<a class="ui-btn ghost" href="' + caseUrl(prev) + '">' + UI.icon('back') + prev.no + ' ' + esc(prev.name) + '</a>' : '<span></span>') +
        (next ? '<a class="ui-btn ghost" href="' + caseUrl(next) + '">' + next.no + ' ' + esc(next.name) + UI.icon('arrow') + '</a>' : '') + '</div></article>' +
        '<aside class="cs-side"><div class="ui-card"><h4>At a glance</h4><div data-glance>' + glanceHtml() + '</div></div>' +
        '<button type="button" class="ui-btn primary block" data-lab>' + UI.icon('flask') + 'Open in the Lab</button>' +
        (same.length ? '<div class="ui-card cs-same"><h4>Same shape, other industries</h4>' + same.map(function (x) { return '<a href="' + caseUrl(x) + '"><span class="no">' + x.no + '</span>' + esc(x.name) + '</a>'; }).join('') +
          '<p class="small muted" style="margin:8px 0 0">Same maths, different columns.</p></div>' : '') +
        '</aside></div></div>';
    }
    view.addEventListener('keydown', function (e) {
      var p = e.target.closest && e.target.closest('[data-pick]');
      if (p && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pick = p.getAttribute('data-pick'); refresh(); view.querySelector('[data-pick="' + pick + '"]').focus(); }
    });
    view.addEventListener('change', function (e) {
      var s = e.target.closest('[data-sig]');
      if (!s) return;
      var k = +s.getAttribute('data-sig');
      if (s.checked) delete off[k]; else off[k] = true;
      refresh();
    });
    view.addEventListener('click', function (e) {
      if (e.target.closest('[data-atlas]')) return;  // the link inside a model row
      var p = e.target.closest('[data-pick]');
      if (p) { pick = p.getAttribute('data-pick'); refresh(); return; }
      if (e.target.closest('[data-lab]')) {
        UI.store.set('lab-load', { spec: spec(), model: pick });
        UI.go('lab');
        UI.toast('Case ' + c.no + ' is in the Lab: paste your own header to swap the columns');
      }
    });
    RI.wireCode(view, function () { return files; }, function (k) { cur = k; view.querySelector('[data-codebox]').innerHTML = codeHtml(); },
      function () { return { title: c.name + ' (' + RI.MODEL[pick].name + ')', model: pick, spec: spec(), notes: c.q }; });
    draw();
    RI.whenTex(function () { var y = window.scrollY; draw(); window.scrollTo(0, y); });
  }

  UI.page('cases', { title: 'The Casebook', nav: 'Cases', icon: 'cases', order: 15 }, function (view, ctx) {
    var a = ctx.args;
    if (a.length === 2 && RI.INDUSTRY[a[0]] && RI.CASE[a[1]] && RI.CASE[a[1]].ind === a[0]) {
      var c = RI.CASE[a[1]];
      document.title = c.name + ' · Casebook · RoboIntern';
      casePage(c, view);
      return;
    }
    var f = { ind: RI.INDUSTRY[a[0]] ? a[0] : null, shape: a[0] === 'shape' && RI.SHAPES[a[1]] ? a[1] : null, model: a[0] === 'model' && RI.MODEL[a[1]] ? a[1] : null, q: '' };
    function filterLine() {
      var bits = [];
      if (f.ind) bits.push(esc(RI.INDUSTRY[f.ind].name));
      if (f.shape) bits.push(esc(RI.SHAPES[f.shape].name));
      if (f.model) bits.push('cases that use ' + esc(RI.MODEL[f.model].name));
      if (!bits.length) return '';
      return '<div class="cs-filter">Showing <b>' + bits.join(' × ') + '</b>' + (f.shape && !f.ind ? '<span>: ' + esc(RI.SHAPES[f.shape].blurb) + '</span>' : '') +
        '<button type="button" class="ui-btn sm ghost" data-clear>' + UI.icon('x') + 'Show all</button>' +
        (f.model ? '<a class="ui-btn sm ghost" href="#atlas/model/' + f.model + '">' + UI.icon('book') + 'The model in the Atlas</a>' : '') + '</div>';
    }
    function chips() {
      return '<div class="cs-chips"><button type="button" class="cs-chip' + (!f.ind && !f.shape && !f.model ? ' on' : '') + '" data-clear>All <span class="n">' + RI.CASES.length + '</span></button>' +
        RI.INDUSTRIES.map(function (ind) {
          var n = RI.CASES.filter(function (c) { return c.ind === ind.key; }).length;
          return '<button type="button" class="cs-chip' + (f.ind === ind.key ? ' on' : '') + '" data-ind="' + ind.key + '">' + UI.icon(ind.icon) + esc(ind.name) + ' <span class="n">' + n + '</span></button>';
        }).join('') + '</div>';
    }
    function draw() {
      view.innerHTML = '<div class="ui-wrap"><div class="cs-head"><div><h1>The Casebook: every situation, linked to its model</h1>' +
        '<p class="muted">' + RI.CASES.length + ' business situations from ' + RI.INDUSTRIES.length + ' industries. Each one names the data you already have, the signals that would sharpen it, ' +
        'the models that fit, how the prediction becomes a decision, and the Python.</p></div>' +
        '<input type="search" class="cs-search" data-q placeholder="safety stock, weather, churn…" value="' + esc(f.q) + '" aria-label="Search the casebook"></div>' +
        '<div data-top>' + top() + '</div><div data-list>' + list(f) + '</div>' + (f.model ? '' : limits()) + '</div>';
    }
    function top() { return (f.model ? '' : matrix(f) + chips()) + filterLine(); }
    function redraw(scroll) {
      view.querySelector('[data-top]').innerHTML = top();
      view.querySelector('[data-list]').innerHTML = list(f);
      if (scroll) { var el = view.querySelector('[data-list]'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
    }
    view.addEventListener('input', function (e) { if (e.target.matches('[data-q]')) { f.q = e.target.value; view.querySelector('[data-list]').innerHTML = list(f); } });
    view.addEventListener('click', function (e) {
      var t;
      if ((t = e.target.closest('[data-cell]'))) { var p = t.getAttribute('data-cell').split(':'); f.ind = p[0]; f.shape = p[1]; f.model = null; redraw(true); return; }
      if ((t = e.target.closest('[data-ind]'))) { f.ind = f.ind === t.getAttribute('data-ind') && !f.shape ? null : t.getAttribute('data-ind'); f.shape = null; f.model = null; redraw(false); return; }
      if ((t = e.target.closest('[data-shape]'))) { f.shape = f.shape === t.getAttribute('data-shape') && !f.ind ? null : t.getAttribute('data-shape'); f.ind = null; f.model = null; redraw(false); return; }
      if (e.target.closest('[data-clear]')) {
        var hadModel = !!f.model;
        f.ind = f.shape = f.model = null; f.q = '';
        var s = view.querySelector('[data-q]'); if (s) s.value = '';
        if (hadModel) { draw(); return; }
        redraw(false);
      }
    });
    draw();
  });
})();
