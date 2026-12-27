/* ri-judge.js: is the data enough, is the pick right, what does a model really add? Plain rules and small measurements on
   the X-rayed file (RI.xray), all inside the browser: nothing here calls the server and there is no AI in it.
     RI.sizeUp(spec, profile?, slug?)   -> {level: short|thin|ok|ask, title, text, need, tips, source}: too little data for the question?
     RI.explainPick(spec, slug, profile?) -> {verdict: top|fine|okay|poor|task, title, text, points: [html], better, when}
     RI.judgeText(spec, profile?)       -> {metric, slug, why, rule}: from what a wrong answer costs to the metric and cut-off
     RI.race(profile, spec)             -> Promise({rows: [{who, note, mean, sd}], gain, metric, folds, n}): the lazy guess against small models
     RI.mini.fit(kind, table, spec)     -> {predict(table)}: the small models themselves (weekly challenge)
     RI.cardDraft / RI.cardHtml         -> the one-page model card (client_code/Pages/Card) */
(function () {
  var RI = window.RI, X = RI.xray, esc = function (s) { return UI.esc(s); }, code = function (s) { return '<code>' + esc(s) + '</code>'; };
  var fmt = function (n) { return Number(n).toLocaleString('en-US'); };
  var pc = function (x) { return Math.round(100 * x) + '%'; };
  var list = function (a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; };
  var FLEX = ['tree', 'rf', 'extra', 'hgb', 'xgb', 'lgbm', 'qgbm', 'catboost', 'mlp', 'svm', 'knn', 'gp'];
  var sup = function (spec) { return ['regression', 'binary', 'multiclass'].indexOf(spec.task) >= 0; };
  function colOf(p, name) { return p && p.columns[p.head.indexOf(name)]; }

  /* ------------------------------------------------------------------ too little data
     For yes/no and classes: rows of the RARER answer per number the model has to learn (events per variable).
     Under 10: the old minimum. 20 to 50: where a logistic regression became stable in van der Ploeg et al. 2014; forests,
     neural nets and support vector machines were still unstable at 200. For numbers there is no such study we lean on: we use the same
     counts on rows and say so. Forecasts: more points than numbers to learn (Hyndman and Kostenko 2007), so whole seasons. */
  var SRC = {
    epv: { name: 'van der Ploeg, Austin and Steyerberg, 2014: "Modern modelling techniques are data hungry"', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4289553' },
    fc: { name: 'Hyndman and Kostenko, 2007: "Minimum sample size requirements for seasonal forecasting models"', url: 'https://ideas.repec.org/a/for/ijafaa/y2007i6p12-15.html' }
  };
  function numbersToLearn(spec, p) {
    var n = 0, guess = false;
    spec.columns.forEach(function (c) {
      if (c.role === 'time' && sup(spec)) { n += 4; return; }
      if (c.role !== 'feature' || c.type === 'id') return;
      if (c.type === 'categorical') { var x = colOf(p, c.name); if (!x) guess = true; n += x ? Math.min(Math.max(x.distinct - 1, 1), 60) : 3; }
      else if (c.type === 'datetime') n += 4; else if (c.type === 'text') n += 20; else n += 1;
    });
    return { n: Math.max(n, 1), guess: guess };
  }
  RI.sizeUp = function (spec, p, slug) {
    if (!spec || RI.problem(spec)) return null;
    var B = { xs: [0, 1000], s: [1000, 10000], m: [10000, 100000], l: [100000, 1e6], xl: [1e6, Infinity] }[spec.rows], rows = p ? [p.rows, p.rows] : B, d = RI.derive(spec), tips = [];
    if (spec.task === 'forecast') {
      var f = RI.FREQ[spec.freq], m = f.season, series = 1, tc = colOf(p, d.time), pts = null;
      if (p && tc && !tc.many) pts = tc.distinct;
      if (!p) d.groups.length && (series = null);
      var low = Math.max(m + 5, 2 * m) + spec.horizon, high = Math.max(5 * m, 30) + spec.horizon, unit = f.unit;
      if (pts === null) return { level: 'ask', title: 'A forecast needs whole seasons', text: 'For ' + spec.horizon + ' ' + unit + ' ahead you want ' + fmt(low) + ' to ' + fmt(high) + ' ' + unit + ' of history in each series: at least two full seasons to see what repeats, plus the stretch that is held back for the test.', need: [low, high], unit: unit, source: SRC.fc, rule: 'There is no simple minimum: noisy series need more. More points than numbers to learn is the bare floor.' };
      var lv = pts < low ? 'short' : pts < high ? 'thin' : 'ok';
      return { level: lv, have: pts, need: [low, high], unit: unit, source: SRC.fc, title: lv === 'short' ? 'Too little history for this forecast' : lv === 'thin' ? 'Enough to try, not enough to be sure' : 'Enough history',
        text: 'Your file covers ' + fmt(pts) + ' different ' + unit + '. For ' + spec.horizon + ' ' + unit + ' ahead you want about ' + fmt(low) + ' to ' + fmt(high) + ': two full seasons at the very least, plus the stretch that is held back for the test.' + (lv === 'short' ? ' With less, the model has never seen a season come back, so nobody can say whether it learned one.' : ''),
        tips: lv === 'ok' ? [] : ['Ask for a shorter horizon', 'Use coarser steps, for example weeks instead of days', 'Take the seasonal naive model: it has nothing to learn'], rule: 'There is no simple minimum: noisy series need more. More points than numbers to learn is the bare floor.' };
    }
    if (spec.task === 'cluster' || spec.task === 'anomaly') {
      d.nFeat = d.nFeat || 1; var w = spec.task === 'cluster' ? 'groups' : 'what is normal', lo2 = Math.max(100, 10 * d.nFeat), hi2 = Math.max(500, 50 * d.nFeat);
      var l2 = rows[1] < lo2 ? 'short' : rows[0] < hi2 ? (p ? 'thin' : 'ask') : 'ok';
      return { level: l2, have: p && p.rows, need: [lo2, hi2], unit: 'rows', title: l2 === 'short' ? 'Too few rows to see ' + w : l2 === 'ok' ? 'Enough rows' : 'Few rows to see ' + w, text: 'With ' + d.nFeat + ' column' + (d.nFeat === 1 ? '' : 's') + ', about ' + fmt(lo2) + ' to ' + fmt(hi2) + ' rows give ' + w + ' a chance to show.' + (p ? ' You have ' + fmt(p.rows) + '.' : ''),
        tips: l2 === 'ok' ? [] : ['Run it twice on two random halves: if the answer changes, there were too few rows'], source: null, rule: 'Nobody has a proven number here. This is our own habit: 10 to 50 rows per column.' };
    }
    var k = numbersToLearn(spec, p), clf = spec.task !== 'regression', flex = FLEX.indexOf(slug) >= 0, low1 = 10 * k.n, high1 = (flex ? 200 : 50) * k.n, have = null, share = null, rare = '', t = p && X._.targetOf(p, spec), what = 'rows', gcount = null;
    if (d.groups.length && p) { var gc = colOf(p, d.groups[0]); if (gc && !gc.many && gc.distinct < p.rows * 0.7) gcount = gc.distinct; }
    if (p && clf && t && t.mode === 'class') {
      var tot = t.classes.reduce(function (a, c) { return a + t.count[c]; }, 0);
      rare = t.classes.reduce(function (a, b) { return t.count[a] <= t.count[b] ? a : b; }); share = t.count[rare] / tot; have = Math.round(share * p.rows); what = 'rows with the rarer answer';
    } else if (p) have = p.rows;
    if (gcount && have > gcount) { have = clf && share ? Math.round(gcount * share) : gcount; what = (clf ? 'different ' : '') + d.groups[0] + ' values' + (clf ? ' with the rarer answer' : ''); }
    var each = clf ? 'rows of the rarer answer' : 'rows', forWhom = flex ? RI.MODEL[slug].short + ' and other flexible models' : 'a simple model';
    var rule = (clf ? 'Counted: rows of the rarer answer for every number the model has to learn. 10 is the old minimum. In a simulation study on medical data, logistic regression became steady between 20 and 50; forests, networks and support vector machines still moved at 200.' : 'Counted: rows for every number the model has to learn. The study we lean on looked at yes/no questions; for numbers we use the same counts, as a careful habit.') + ' It is a range, not a law: a strong pattern needs less, a noisy one more.';
    var base = 'Your ' + d.nFeat + ' column' + (d.nFeat === 1 ? '' : 's') + ' make about ' + fmt(k.n) + ' numbers to learn' + (k.guess ? ' (assuming four values per category)' : '') + '. For ' + forWhom + ' that asks for ' + fmt(low1) + ' to ' + fmt(high1) + ' ' + each + '.';
    var total = clf && share ? [Math.ceil(low1 / share), Math.ceil(high1 / share)] : null;
    if (have === null) {
      var cap = clf ? rows[1] / 2 : rows[1], floor = clf ? rows[0] / 2 : rows[0], lv0 = cap < low1 ? 'short' : floor >= high1 ? 'ok' : 'ask';
      return { level: lv0, need: [low1, high1], unit: each, source: SRC.epv, rule: rule, title: lv0 === 'short' ? 'Too few rows for this question' : lv0 === 'ok' ? 'Enough rows' : 'Count your rows first', text: base + (lv0 === 'ask' ? ' You said ' + plain(RI.ROWS[spec.rows]).replace(' rows', '') + ' rows: check on which side you are.' : lv0 === 'short' ? ' You said ' + plain(RI.ROWS[spec.rows]) + '.' : ''), tips: lv0 === 'ok' ? [] : trim() };
    }
    var level = have < low1 ? 'short' : have < high1 ? 'thin' : 'ok', nt = Math.round(p.rows * 0.2), moe = 196 * Math.sqrt(0.25 / Math.max(nt, 1));
    function trim() {
      var keep = Math.max(1, Math.min(5, Math.floor((have || low1 / 2) / 10))), a = d.nFeat > keep ? [keep === 1 ? 'Keep only the column you trust most' : 'Keep the ' + keep + ' columns you trust most and ignore the rest'] : [];
      if (flex) a.push('Pick a simpler model: ' + (clf ? 'logistic regression' : 'ridge regression') + ' has less to learn');
      if (spec.task === 'multiclass') a.push('Merge the rare classes, or ask a yes/no question');
      return a;
    }
    return { level: level, have: have, need: [low1, high1], unit: each, total: total, source: SRC.epv, rule: rule,
      title: level === 'short' ? 'This data can\'t support the question yet' : level === 'thin' ? 'Enough to try, not enough to be sure' : 'Enough rows for this question',
      text: 'You have ' + fmt(have) + ' ' + what + (rare && !gcount ? ' ("' + rare + '")' : '') + '. ' + base + (total && level !== 'ok' ? ' With your mix of answers that is about ' + fmt(total[0]) + ' to ' + fmt(total[1]) + ' rows in all.' : '') +
        (level !== 'ok' && clf ? ' The test would rest on ' + fmt(nt) + ' rows, so an accuracy could be off by about ' + Math.max(1, Math.round(moe)) + ' points either way.' : ''),
      tips: level === 'ok' ? [] : trim() };
  };

  /* ------------------------------------------------------------------ measured facts about the columns */
  function corr(a, b) {
    var n = 0, sa = 0, sb = 0, i; for (i = 0; i < a.length; i++) if (a[i] !== null && b[i] !== null) { n++; sa += a[i]; sb += b[i]; }
    if (n < 30) return 0;
    sa /= n; sb /= n; var ab = 0, aa = 0, bb = 0;
    for (i = 0; i < a.length; i++) if (a[i] !== null && b[i] !== null) { var x = a[i] - sa, y = b[i] - sb; ab += x * y; aa += x * x; bb += y * y; }
    return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
  }
  function facts(p, spec) {
    var t = p && X._.targetOf(p, spec); if (!t) return null;
    var y = t.y, num = t.mode === 'number' || t.classes.length === 2, out = { bends: [], pairs: [], weak: [], sig: X.signals(p, spec), t: t }, feats = spec.columns.filter(function (c) { return c.role === 'feature' && c.type !== 'id' && c.type !== 'text'; });
    var nums = feats.filter(function (c) { return c.type === 'numeric'; }).slice(0, 40).map(function (c) { return { name: c.name, v: X._.values(p, c.name, 'numeric') }; }).filter(function (c) { return c.v; });
    if (num) nums.forEach(function (c) {
      var ok = []; for (var i = 0; i < y.length; i++) if (y[i] !== null && c.v[i] !== null) ok.push(i);
      if (ok.length < 80) return;
      var r = corr(c.v, y), v2 = ok.map(function (i) { return c.v[i]; }).sort(function (a, b) { return a - b; }), cuts = []; for (var q = 1; q < 8; q++) { var z = v2[Math.floor(q * v2.length / 8)]; if (z !== cuts[cuts.length - 1]) cuts.push(z); }
      // the shape: averages in up to 8 slices, learned on half of the rows and scored on the other half, both ways
      var bin = function (x) { var b = 0; while (b < cuts.length && x >= cuts[b]) b++; return b; }, got = 0;
      [0, 1].forEach(function (h) {
        var s = {}, all = 0, m = 0; ok.forEach(function (i, k) { if (k % 2 === h) { var b = bin(c.v[i]); s[b] = s[b] || [0, 0]; s[b][0] += y[i]; s[b][1]++; all += y[i]; m++; } }); all /= m;
        var ss = 0, se = 0, mean = 0, n = 0; ok.forEach(function (i, k) { if (k % 2 !== h) { mean += y[i]; n++; } }); mean /= n;
        ok.forEach(function (i, k) { if (k % 2 === h) return; var b = s[bin(c.v[i])], g = b ? b[0] / b[1] : all; se += (y[i] - g) * (y[i] - g); ss += (y[i] - mean) * (y[i] - mean); }); got += ss ? 1 - se / ss : 0;
      });
      got /= 2;
      if (got > 0.05 && got - r * r > Math.max(0.04, 0.35 * got)) out.bends.push({ name: c.name, line: r * r, shape: got });
    });
    out.bends.sort(function (a, b) { return (b.shape - b.line) - (a.shape - a.line); });
    for (var i = 0; i < nums.length; i++) for (var j = i + 1; j < nums.length; j++) { var r = corr(nums[i].v, nums[j].v); if (Math.abs(r) > 0.6) out.pairs.push({ a: nums[i].name, b: nums[j].name, r: r }); }
    out.pairs.sort(function (a, b) { return Math.abs(b.r) - Math.abs(a.r); });
    feats.forEach(function (c) { var s = out.sig[c.name]; if (s && s.score < 0.02) out.weak.push(c.name); });
    return out;
  }

  /* ------------------------------------------------------------------ explain my pick */
  function strengths(a, b) {   // what model a offers over model b, in words
    var o = []; if (a.interp - b.interp >= 0.8) o.push('easier to explain'); if (a.speed - b.speed >= 0.8) o.push('faster'); if (a.power - b.power >= 0.5) o.push('more accurate when there is plenty of data'); return o;
  }
  var plain = function (t) { return String(t || '').replace(/ [\u2013\u2014] /g, ' to ').replace(/\u2605 ?/g, '').replace(/[.]+$/, ''); };
  RI.explainPick = function (spec, slug, p) {
    var m = RI.MODEL[slug]; if (!m || !spec || RI.problem(spec)) return null;
    var recs = RI.recommend(spec), at = -1; recs.forEach(function (r, i) { if (r.model.slug === slug) at = i; });
    var top = recs[0], d = RI.derive(spec), pts = [], add = function (w, html) { pts.push({ w: w, html: html }); };
    if (at < 0) return { verdict: 'task', title: m.name + ' answers another kind of question', points: ['It is made for ' + m.tasks.map(function (t) { return RI.TASKS[t].toLowerCase(); }).join(', ') + '. Yours is ' + RI.TASKS[spec.task].toLowerCase() + (d.target ? ': ' + code(d.target) + ' is what you predict.' : '.')], better: top && { slug: top.model.slug, name: top.model.name, why: '' }, rank: null, text: 'Easy to mix up: many names sound alike.' };
    var r = recs[at], f = p && sup(spec) ? facts(p, spec) : null, rows = p ? p.rows : null, size = RI.sizeUp(spec, p, slug);
    if (sup(spec)) {
      var linear = m.family === 'linear' || slug === 'bayesridge', many = spec.columns.map(function (c) { var x = colOf(p, c.name); return c.role === 'feature' && c.type === 'categorical' && x && x.distinct > 30 ? { name: c.name, n: x.distinct } : null; }).filter(Boolean);
      if (linear && f && f.bends.length) f.bends.slice(0, 2).forEach(function (b, i) { add(b.shape - b.line > 0.3 ? 4.2 : i ? 2 : 3, code(b.name) + ' bends. A straight line through it explains ' + pc(b.line) + ' of ' + code(d.target) + ', its real shape ' + pc(b.shape) + '. ' + esc(m.short) + ' can only draw the straight line.'); });
      if (linear && many.length) add(2, code(many[0].name) + ' has ' + fmt(many[0].n) + ' different values. ' + esc(m.short) + ' needs a number for each of them' + (rows ? ', from ' + fmt(rows) + ' rows' : '') + '.');
      if (['knn', 'svm', 'gp'].indexOf(slug) >= 0) {
        if (f && f.weak.length && f.weak.length >= d.nFeat / 3) add(3, list(f.weak.slice(0, 4).map(code)) + ' say' + (f.weak.length === 1 ? 's' : '') + ' almost nothing about ' + code(d.target) + ' alone. ' + esc(m.short) + ' compares rows on all columns at once, so ' + (f.weak.length === 1 ? 'it pushes' : 'they push') + ' similar rows apart.');
        if (d.cat.length) add(1, list(d.cat.slice(0, 3).map(code)) + (d.cat.length === 1 ? ' is a word' : ' are words') + ', and between words there is no distance: only the same or different.');
      }
      if (slug === 'gp' && (rows > 2000 || (!p && ['s', 'm', 'l', 'xl'].indexOf(spec.rows) >= 0))) { var n = rows || { s: 5000, m: 50000, l: 5e5, xl: 5e6 }[spec.rows]; add(4, 'It compares every row with every other row. For ' + fmt(n) + ' rows that table alone takes about ' + (n * n * 8 / 1e9 < 1 ? Math.round(n * n * 8 / 1e6) + ' MB' : Math.round(n * n * 8 / 1e9).toLocaleString('en-US') + ' GB') + ' of memory.'); }
      if (slug === 'svm' && (rows > 20000 || (!p && ['m', 'l', 'xl'].indexOf(spec.rows) >= 0))) add(3, 'Its training time grows with the square of the rows or faster. ' + (rows ? 'With ' + fmt(rows) + ' rows' : 'With ' + plain(RI.ROWS[spec.rows])) + ' you would wait a long time.');
      if (slug === 'nb' && f && f.pairs.length) add(3, code(f.pairs[0].a) + ' and ' + code(f.pairs[0].b) + ' move together (correlation ' + f.pairs[0].r.toFixed(2) + '). Naive Bayes treats them as two separate witnesses and counts the same evidence twice.');
      if (['linreg'].indexOf(slug) >= 0 && f && f.pairs.length && Math.abs(f.pairs[0].r) > 0.8) add(2, code(f.pairs[0].a) + ' and ' + code(f.pairs[0].b) + ' move together (correlation ' + f.pairs[0].r.toFixed(2) + '), so plain least squares can\'t decide which one deserves the credit. Ridge shares it out.');
      if (slug === 'glm' && p) { var yc = colOf(p, d.target); if (yc && yc.min < 0) add(4, code(d.target) + ' goes down to ' + yc.min + '. A Poisson model can only predict zero or more.'); }
      if (FLEX.indexOf(slug) >= 0 && size && (size.level === 'short')) add(3, 'There is little to learn from: ' + fmt(size.have || 0) + ' ' + esc(size.unit) + ' where a flexible model wants at least ' + fmt(size.need[0]) + '. It can memorise the rows instead of learning the pattern.');
      if (['rf', 'extra', 'hgb', 'xgb', 'lgbm', 'catboost', 'mlp'].indexOf(slug) >= 0 && f && f.t.mode === 'number' && !f.bends.length && d.num.length > 1) add(1, 'None of your number columns bends much against ' + code(d.target) + ', so a simple line may do as well and is easier to explain.');
      if (slug === 'tree') { var best = f && Object.keys(f.sig).filter(function (c) { return d.num.concat(d.cat, d.bool).indexOf(c) >= 0; }).sort(function (a, b) { return f.sig[b].score - f.sig[a].score; })[0]; add(2, 'One tree makes a few hard cuts' + (best ? ', most of them on ' + code(best) : '') + '. Take away some rows and it can cut elsewhere. A forest averages many such trees and wobbles less.'); }
      if (slug === 'catboost' && spec.task === 'regression' && d.txt.length) add(2, code(d.txt[0]) + ' is left out: this listing doesn\'t read text for a number target.');
    } else if (spec.task === 'forecast') {
      var drivers = d.known.concat(d.past, d.cat), uni = ['naive', 'ets', 'theta', 'prophet', 'arima'].indexOf(slug) >= 0;
      if (uni && slug !== 'prophet' && slug !== 'arima' && drivers.length) add(3, 'It only looks at the past of ' + code(d.target) + '. ' + list(drivers.slice(0, 4).map(code)) + (drivers.length === 1 ? ' is' : ' are') + ' never read' + (d.known.length ? ', although you know ' + code(d.known[0]) + ' in advance' : '') + '.');
      if ((slug === 'prophet' || slug === 'arima') && d.past.length) add(2, list(d.past.slice(0, 3).map(code)) + (d.past.length === 1 ? ' is' : ' are') + ' left out: it can only use drivers you know in advance.');
      if (d.groups.length && !m.global) { var g = colOf(p, d.groups[0]); add(2, 'It learns every ' + code(d.groups[0]) + ' on its own' + (g ? ' (' + fmt(g.distinct) + ' separate models)' : '') + ', so a new or short one can\'t borrow from the others.'); }
      if (m.tmpl === 'torch' && size && (size.level === 'short' || size.level === 'thin')) add(3, 'A network has thousands of numbers to learn, and your history has ' + fmt(size.have) + ' ' + size.unit + '.');
      if (slug === 'arima' && spec.freq === 'H') add(3, 'A season of 24 hours makes it very slow to fit.');
    }
    if (!pts.length) r.adj.filter(function (a) { return a.v <= -2; }).slice(0, 2).forEach(function (a) { add(Math.min(3, -a.v / 5), esc(plain(a.text)) + '.'); });
    pts.sort(function (a, b) { return b.w - a.w; });
    var worst = pts.length ? pts[0].w : 0, gap = top.score - r.score, w = spec.weights, tot = w.acc + w.interp + w.speed || 1;
    var fromCols = pts.length > 0;
    if (at > 0 && gap > 8 && pts.length < 3) {
      var low = [['interp', w.interp, 'clear to explain'], ['acc', w.acc, 'accurate'], ['speed', w.speed, 'fast']].filter(function (k) { return k[1] / tot >= 0.3 && ((k[0] === 'acc' ? m.power : m[k[0]]) <= 2.5); })[0];
      if (low) pts.push({ w: 1, html: 'You asked for a model that is ' + low[2] + ' (' + pc(low[1] / tot) + ' of your priorities), and that is not its strong side.' });
    }
    var verdict = at === 0 ? (worst >= 3 && worst < 4 ? 'okay' : worst >= 4 ? 'poor' : 'top') : (at < 4 || gap <= 8) && worst < 3 ? 'fine' : worst >= 4 || (gap > 16 && worst >= 1.5) ? 'poor' : 'okay';
    var plus = at === 0 ? [] : strengths(m, top.model), minus = at === 0 ? [] : strengths(top.model, m), alt = at === 0 ? (recs[1] || null) : top;
    var betterWhy = alt ? (alt.adj.filter(function (a) { return a.v > 0.5; })[0] || {}).text : ''; betterWhy = plain(betterWhy);
    return { verdict: verdict, rank: at + 1, of: recs.length, gap: gap, points: pts.slice(0, 3).map(function (x) { return x.html; }),
      title: verdict === 'top' ? m.name + ' is the first pick here' : verdict === 'fine' ? m.name + ' is a fine pick too' : verdict === 'okay' ? m.name + (at === 0 ? ' is first on paper, but look at this' : fromCols ? ' can work, with an eye on this' : ' can work, but others suit your wishes better') : m.name + ' will struggle with these columns',
      text: verdict === 'fine' ? (plus.length ? 'It is ' + list(plus) + ' than ' + top.model.name + (minus.length ? ', which is ' + list(minus) : '') + '. That is a fair choice to make.' : minus.length ? 'Close to the first pick. ' + top.model.name + ' is ' + list(minus) + ', if you need that.' : 'It lands ' + (gap < 1 ? 'level with' : 'just behind') + ' ' + top.model.name + '. Either will do.')
        : verdict === 'top' ? '' : verdict === 'okay' ? (fromCols ? 'Nothing wrong with trying it. This is what your columns say:' : 'Nothing in your columns speaks against it.' + (pts.length ? '' : ' It just ranks lower: ' + gap.toFixed(0) + ' points behind ' + top.model.name + '.')) : 'A common choice, and here is why it is hard on this table:',
      better: alt && (verdict === 'okay' || verdict === 'poor') ? { slug: alt.model.slug, name: alt.model.name, why: betterWhy || '' } : null,
      when: verdict === 'poor' || verdict === 'okay' ? (m.pros && m.pros[0]) || '' : '' };
  };

  /* ------------------------------------------------------------------ from the cost of a mistake to the metric */
  RI.answers = function (spec, p) {   // the two answers of a yes/no target, in the order train.py uses (the second one is "positive")
    var t = p && X._.targetOf(p, spec); if (!t || t.mode !== 'class' || t.classes.length !== 2) return ['no', 'yes'];
    return t.classes.slice().sort();
  };
  RI.judgeText = function (spec, p) {
    var j = RI.judgeOf(spec); if (!j) return null;
    var a = RI.answers(spec, p), k = j.kind, cut = k === 'cost' ? j.fp / (j.fp + j.fn) : null, r = function (x) { return x >= 10 ? Math.round(x) : Math.round(x * 10) / 10; }, tab = (RI.MODEL[spec._slug] || {}).tmpl;
    if (k === 'cost') return { metric: 'Cost per 100 rows', slug: 'prauc', cut: cut, why: j.fn === j.fp ? 'Both mistakes cost the same, so every wrong answer counts once and the cut-off sits near one half.' : (j.fn > j.fp ? 'Missing a real "' + a[1] + '" costs ' + r(j.fn / j.fp) + ' times as much as a false alarm' : 'A false alarm costs ' + r(j.fp / j.fn) + ' times as much as missing a real "' + a[1] + '"') + '. Accuracy would count them the same, so it is the wrong score here.',
      rule: 'train.py counts the cost of both mistakes and finds the cut-off with the lowest total. With perfectly calibrated scores that would be ' + (cut * 100 < 1 ? (cut * 100).toFixed(1) : Math.round(cut * 100)) + '%' + (j.fn === j.fp ? '' : ', not 50%') + ': say "' + a[1] + '" once the chance passes it.' };
    if (k === 'auc') return { metric: 'ROC AUC', slug: 'auc', why: 'You haven\'t said what a mistake costs, so the score only asks whether real "' + a[1] + '" rows are ranked above the others. The cut-off stays at the model\'s own.', rule: '' };
    if (k === 'bal') return { metric: 'Balanced accuracy', slug: 'accuracy', why: 'Every class counts the same, however rare it is. A model that only knows the common ones scores badly.', rule: '' };
    if (k === 'acc') return { metric: 'Accuracy', slug: 'accuracy', why: 'Every row counts the same, so the common classes decide the score. Rare ones can be wrong without showing.', rule: '' };
    if (k === 'rmse') return { metric: 'RMSE', slug: 'rmse', why: 'One miss of 10 hurts more than ten misses of 1. RMSE squares every miss, so big ones weigh heavily. The lazy guess to beat is ' + (spec.task === 'forecast' ? 'last season again.' : 'the average.'), rule: '' };
    if (k === 'pin') { var u = j.under > j.over, q = j.under / (j.under + j.over); return { metric: 'Pinball loss (your cost per miss)', slug: 'pinball', quant: q, why: 'Being too ' + (u ? 'low' : 'high') + ' costs ' + r(Math.max(j.under, j.over)) + ' times as much as being too ' + (u ? 'high' : 'low') + ', so the best answer isn\'t the middle one.', rule: 'Aim for the value that is only passed ' + (u ? pc(1 - q) + ' of the time' : 'from below ' + pc(q) + ' of the time') + '. train.py measures how far to move every prediction and predict.py does it.' }; }
    return { metric: 'MAE', slug: 'mae', why: 'Every unit of miss costs the same, whichever side it is on. The lazy guess to beat is ' + (spec.task === 'forecast' ? 'last season again.' : 'the median.'), rule: '' };
  };

  /* ------------------------------------------------------------------ small models that run in the browser
     table = {names: {column: array of values or null}}, spec columns say the type. Encoding is learned on the training rows. */
  function encoder(cols, get, rowsIdx) {
    var parts = [];
    cols.forEach(function (c) {
      var v = get(c.name); if (!v) return;
      if (c.type === 'categorical') {
        var n = {}; rowsIdx.forEach(function (i) { if (v[i] !== null) n[v[i]] = (n[v[i]] || 0) + 1; });
        Object.keys(n).sort(function (a, b) { return n[b] - n[a] || (a < b ? -1 : 1); }).slice(0, 12).forEach(function (k) { if (n[k] >= 3) parts.push(function (g, i) { return g(c.name)[i] === k ? 1 : 0; }); });
        return;
      }
      var s = rowsIdx.map(function (i) { return v[i]; }).filter(function (x) { return x !== null; }).sort(function (a, b) { return a - b; }); if (!s.length) return;
      var med = s[s.length >> 1], num = function (g, i) { var x = g(c.name)[i]; return x === null || x === undefined || isNaN(x) ? med : x; };
      if (c.type === 'datetime') { parts.push(function (g, i) { return num(g, i) / 864e5; }); parts.push(function (g, i) { return Math.sin(2 * Math.PI * new Date(num(g, i)).getUTCMonth() / 12); }); parts.push(function (g, i) { return Math.cos(2 * Math.PI * new Date(num(g, i)).getUTCMonth() / 12); }); }
      else parts.push(num);
      if (s.length < rowsIdx.length * 0.97 && s.length > rowsIdx.length * 0.03) parts.push(function (g, i) { var x = g(c.name)[i]; return x === null ? 1 : 0; });
    });
    parts = parts.slice(0, 80);
    return function (g, idx) { return idx.map(function (i) { return parts.map(function (f) { return f(g, i); }); }); };
  }
  function solve(A, b) {   // symmetric positive definite, Cholesky
    var n = b.length, L = A.map(function (r) { return r.slice(); }), i, j, k, s;
    for (i = 0; i < n; i++) for (j = 0; j <= i; j++) { s = L[i][j]; for (k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-9)) : s / L[j][j]; }
    var y = [], x = new Array(n); for (i = 0; i < n; i++) { s = b[i]; for (k = 0; k < i; k++) s -= L[i][k] * y[k]; y[i] = s / L[i][i]; }
    for (i = n - 1; i >= 0; i--) { s = y[i]; for (k = i + 1; k < n; k++) s -= L[k][i] * x[k]; x[i] = s / L[i][i]; } return x;
  }
  function line(X0, y, logit) {
    var n = X0.length, d = X0[0] ? X0[0].length : 0, mu = [], sd = [], j, i;
    for (j = 0; j < d; j++) { var m = 0, s = 0; for (i = 0; i < n; i++) m += X0[i][j]; m /= n; for (i = 0; i < n; i++) s += (X0[i][j] - m) * (X0[i][j] - m); mu.push(m); sd.push(Math.sqrt(s / n) || 1); }
    var Z = X0.map(function (r) { var z = [1]; for (var j = 0; j < d; j++) z.push((r[j] - mu[j]) / sd[j]); return z; }), w = new Array(d + 1).fill(0);
    function step(weight, target) {
      var A = [], b = new Array(d + 1).fill(0), a, c; for (a = 0; a <= d; a++) A.push(new Array(d + 1).fill(0));
      for (i = 0; i < n; i++) { var z = Z[i], q = weight ? weight[i] : 1; for (a = 0; a <= d; a++) { var za = z[a] * q; b[a] += za * target[i]; for (c = 0; c <= a; c++) A[a][c] += za * z[c]; } }
      for (a = 1; a <= d; a++) A[a][a] += 1; A[0][0] += 1e-6; for (a = 0; a <= d; a++) for (c = 0; c < a; c++) A[c][a] = A[a][c];
      return solve(A, b);
    }
    if (!logit) w = step(null, y); else for (var it = 0; it < 7; it++) { var q = [], t = []; for (i = 0; i < n; i++) { var e = 0; for (j = 0; j <= d; j++) e += w[j] * Z[i][j]; e = Math.max(-12, Math.min(12, e)); var pr = 1 / (1 + Math.exp(-e)), g = Math.max(pr * (1 - pr), 1e-4); q.push(g); t.push(e + (y[i] - pr) / g); } w = step(q, t); }
    return function (X1) { return X1.map(function (r) { var e = w[0]; for (var j = 0; j < d; j++) e += w[j + 1] * Math.max(-8, Math.min(8, (r[j] - mu[j]) / sd[j])); return logit ? 1 / (1 + Math.exp(-e)) : e; }); };
  }
  function boost(X0, y, logit, rounds) {   // small boosted trees: depth 3, 24 slices per column
    var n = X0.length, d = X0[0] ? X0[0].length : 0, lr = 0.1, cuts = [], j, i, base = y.reduce(function (a, b) { return a + b; }, 0) / n;
    if (logit) { base = Math.max(0.001, Math.min(0.999, base)); base = Math.log(base / (1 - base)); }
    for (j = 0; j < d; j++) { var v = X0.map(function (r) { return r[j]; }).sort(function (a, b) { return a - b; }), c = []; for (i = 1; i < 24; i++) { var q = v[Math.floor(i * n / 24)]; if (q !== c[c.length - 1] && q !== v[0]) c.push(q); } cuts.push(c); }
    var B = X0.map(function (r) { return r.map(function (x, j) { var b = 0, c = cuts[j]; while (b < c.length && x >= c[b]) b++; return b; }); }), F = new Array(n).fill(base), trees = [];
    for (var t = 0; t < rounds; t++) {
      var g = y.map(function (yy, i) { return logit ? yy - 1 / (1 + Math.exp(-F[i])) : yy - F[i]; }), h = logit ? F.map(function (f) { var p = 1 / (1 + Math.exp(-f)); return Math.max(p * (1 - p), 1e-3); }) : null;
      var grow = function (idx, depth) {
        var G = 0, H = 0; idx.forEach(function (i) { G += g[i]; H += h ? h[i] : 1; });
        var leaf = { v: lr * G / (H + 1) }; if (!depth || idx.length < 20) return leaf;
        var best = null, sc0 = G * G / (H + 1);
        for (var j = 0; j < d; j++) {
          var K = cuts[j].length + 1; if (K < 2) continue; var sg = new Float64Array(K), sh = new Float64Array(K), sn = new Int32Array(K);
          for (var a = 0; a < idx.length; a++) { var ii = idx[a], b = B[ii][j]; sg[b] += g[ii]; sh[b] += h ? h[ii] : 1; sn[b]++; }
          var gl = 0, hl = 0, nl = 0; for (var k = 0; k < K - 1; k++) { gl += sg[k]; hl += sh[k]; nl += sn[k]; if (nl < 8 || idx.length - nl < 8) continue; var gain = gl * gl / (hl + 1) + (G - gl) * (G - gl) / (H - hl + 1) - sc0; if (!best || gain > best.gain) best = { gain: gain, j: j, k: k }; }
        }
        if (!best || best.gain < 1e-6) return leaf;
        var l = [], r = []; idx.forEach(function (i) { (B[i][best.j] <= best.k ? l : r).push(i); });
        return { j: best.j, cut: cuts[best.j][best.k], l: grow(l, depth - 1), r: grow(r, depth - 1) };
      };
      var all = []; for (i = 0; i < n; i++) all.push(i);
      var tree = grow(all, 3); trees.push(tree); for (i = 0; i < n; i++) F[i] += walk(tree, X0[i]);
    }
    function walk(t, r) { while (t.l) t = r[t.j] < t.cut ? t.l : t.r; return t.v; }
    return function (X1) { return X1.map(function (r) { var f = base; for (var t = 0; t < trees.length; t++) f += walk(trees[t], r); return logit ? 1 / (1 + Math.exp(-f)) : f; }); };
  }
  /* kind 'line' | 'trees'; get(name) -> values; idx = training rows; y numbers (class index for classes); K = classes or 0.
     Returns function (get2, idx2) -> K === 0: numbers · K === 2: chance of class 1 · else the class index */
  function fitMini(kind, cols, get, idx, y, K) {
    var enc = encoder(cols, get, idx), X0 = enc(get, idx), ys = idx.map(function (i) { return y[i]; }), mk = function (t, logit) { return kind === 'line' ? line(X0, t, logit) : boost(X0, t, logit, K > 2 ? 30 : 60); };
    if (!K) { var m0 = mk(ys, false); return function (g, i) { return m0(enc(g, i)); }; }
    if (K === 2) { var m1 = mk(ys, true); return function (g, i) { return m1(enc(g, i)); }; }
    var ms = []; for (var k = 0; k < K; k++) ms.push(mk(ys.map(function (v) { return v === k ? 1 : 0; }), true));
    return function (g, i) { var X1 = enc(g, i), P = ms.map(function (m) { return m(X1); }); return X1.map(function (_, r) { var b = 0; for (var k = 1; k < K; k++) if (P[k][r] > P[b][r]) b = k; return b; }); };
  }
  RI.mini = { fit: fitMini };

  /* ------------------------------------------------------------------ the baseline race, here and now */
  var mean = function (a) { return a.reduce(function (s, x) { return s + x; }, 0) / a.length; }, sdev = function (a) { var m = mean(a); return Math.sqrt(mean(a.map(function (x) { return (x - m) * (x - m); }))); };
  var quant = function (a, q) { a = a.slice().sort(function (x, y) { return x - y; }); if (!a.length) return 0; var i = (a.length - 1) * q, l = Math.floor(i); return a[l] + (a[Math.min(l + 1, a.length - 1)] - a[l]) * (i - l); };
  var later = function () { return new Promise(function (ok) { setTimeout(ok, 0); }); };
  function table(names, rows, high, k, n, extra) {
    var out = names.map(function (w, i) { var v = rows.map(function (r) { return r[i]; }); return { who: w[0], note: w[1], mean: mean(v), sd: sdev(v), per: v }; }), lazy = out[0], best = out.slice(1).reduce(function (a, b) { return (high ? b.mean > a.mean : b.mean < a.mean) ? b : a; });
    var share = best.per.map(function (v, i) { return high ? (v - lazy.per[i]) / Math.max(1 - lazy.per[i], 1e-9) : (lazy.per[i] - v) / Math.max(lazy.per[i], 1e-9); });
    return Object.assign({ rows: out, high: high, kind: k, folds: rows.length, n: n, gain: { who: best.who, mean: mean(share), low: Math.min.apply(null, share), top: Math.max.apply(null, share), wins: share.filter(function (s) { return s > 0; }).length } }, extra || {});
  }
  RI.race = async function (p, spec, stop) {
    stop = stop || function () { return false; };
    var j = RI.judgeOf(spec), d = RI.derive(spec), k = j && j.kind, high = k === 'auc' || k === 'bal' || k === 'acc'; if (!j) return null;
    if (spec.task === 'forecast') return raceFc(p, spec, j, stop);
    var t = X._.targetOf(p, spec); if (!t) return null;
    var clf = t.mode === 'class', K = clf ? t.classes.length : 0; if (clf && spec.task === 'regression') return null;
    var y = t.y, idx = [], cols = spec.columns.filter(function (c) { return (c.role === 'feature' && c.type !== 'id' && c.type !== 'text') || (c.role === 'time'); }), V = {}, get = function (n) { return V[n]; };
    if (K === 2) { var an = RI.answers(spec, p); if (t.classes[0] !== an[0]) y = y.map(function (v) { return v === null ? null : 1 - v; }); }
    cols.forEach(function (c) { V[c.name] = X._.values(p, c.name, c.type); });
    for (var i = 0; i < y.length; i++) if (y[i] !== null) idx.push(i);
    var tm = d.time && V[d.time]; if (tm) idx = idx.filter(function (i) { return tm[i] !== null; }).sort(function (a, b) { return tm[a] - tm[b]; });
    var LIMIT = K > 2 ? 900 : 1500, step = Math.max(1, idx.length / LIMIT); if (step > 1) idx = idx.filter(function (_, a) { return Math.floor(a / step) !== Math.floor((a - 1) / step); });
    if (idx.length < 60 || !cols.length) return { few: idx.length };
    var folds = [], F = 5, gname = d.groups[0], a;
    if (tm) for (a = 1; a <= F; a++) { var s0 = Math.floor(idx.length * a / (F + 1)); folds.push([idx.slice(0, s0), idx.slice(s0, Math.floor(idx.length * (a + 1) / (F + 1)))]); }
    else {
      var key = {}, gv = gname && X._.values(p, gname, 'categorical'), r = X._.rng(5), where = {}, cnt = {};
      idx.map(function (i) { return [r(), i]; }).sort(function (x, z) { return x[0] - z[0]; }).forEach(function (x) { var i = x[1]; if (gv) { var g = gv[i]; if (where[g] === undefined) where[g] = Object.keys(where).length % F; key[i] = where[g]; } else { var c = clf ? y[i] : 0; cnt[c] = (cnt[c] || 0) + 1; key[i] = cnt[c] % F; } });
      for (a = 0; a < F; a++) folds.push([idx.filter(function (i) { return key[i] !== a; }), idx.filter(function (i) { return key[i] === a; })]);
    }
    folds = folds.filter(function (f) { if (f[0].length < 30 || f[1].length < 8) return false; if (!clf) return true; var A = {}, B = {}; f[0].forEach(function (i) { A[y[i]] = 1; }); f[1].forEach(function (i) { B[y[i]] = 1; }); return Object.keys(A).length === K && (K > 2 || Object.keys(B).length === 2); });
    if (folds.length < 2) return { few: idx.length };
    // the best single column on its own, picked inside each fold's training rows
    var sig = X.signals(p, spec), one = cols.filter(function (c) { return c.role === 'feature' && sig[c.name]; }).sort(function (a, b) { return sig[b.name].score - sig[a.name].score; })[0];
    var P = { one: [], line: [], trees: [] }, kinds = one && cols.length > 1 ? ['one', 'line', 'trees'] : ['line', 'trees'];
    for (a = 0; a < folds.length; a++) for (var b = 0; b < kinds.length; b++) { var kd = kinds[b]; P[kd].push(fitMini(kd === 'line' ? 'line' : 'trees', kd === 'one' ? [one] : cols, get, folds[a][0], y, K)(get, folds[a][1])); await later(); if (stop()) return null; }
    var cost = function (truth, flag) { var c = 0; truth.forEach(function (v, i) { if (flag[i] && !v) c += j.fp; if (!flag[i] && v) c += j.fn; }); return 100 * c / truth.length; }, pin = function (truth, g) { return mean(truth.map(function (v, i) { return v > g[i] ? j.under * (v - g[i]) : j.over * (g[i] - v); })); };
    var score = function (truth, g) { if (k === 'auc') return X._.auc(g, truth.map(function (v) { return v === 1; })); if (k === 'mae') return mean(truth.map(function (v, i) { return Math.abs(v - g[i]); })); if (k === 'rmse') return Math.sqrt(mean(truth.map(function (v, i) { return (v - g[i]) * (v - g[i]); }))); if (k === 'acc') return mean(truth.map(function (v, i) { return v === g[i] ? 1 : 0; })); var hit = {}, n = {}; truth.forEach(function (v, i) { n[v] = (n[v] || 0) + 1; if (v === g[i]) hit[v] = (hit[v] || 0) + 1; }); return mean(Object.keys(n).map(function (c) { return (hit[c] || 0) / n[c]; })); };
    var cutFrom = function (tr, pr) { if (!tr.length) return j.fp / (j.fp + j.fn); var best = 1.01, bc = cost(tr, tr.map(function () { return false; })); for (var q = 0; q <= 40; q++) { var c = quant(pr, q / 40), v = cost(tr, pr.map(function (x) { return x >= c; })); if (v < bc) { bc = v; best = c; } } return best; };
    var truthOf = function (f) { return f[1].map(function (i) { return y[i]; }); }, rowsOut = folds.map(function (f, a) {
      var tr = f[0].map(function (i) { return y[i]; }), te = truthOf(f), out = [], common = function () { var n = {}; tr.forEach(function (v) { n[v] = (n[v] || 0) + 1; }); return +Object.keys(n).sort(function (a, b) { return n[b] - n[a]; })[0]; };
      var cst = function (v) { return te.map(function () { return v; }); };
      out.push(k === 'auc' ? 0.5 : k === 'cost' ? Math.min(cost(te, cst(true)), cost(te, cst(false))) : k === 'pin' ? pin(te, cst(quant(tr, j.under / (j.under + j.over)))) : score(te, cst(k === 'mae' ? quant(tr, 0.5) : k === 'rmse' ? mean(tr) : common())));
      kinds.forEach(function (kd) {
        var g = P[kd][a]; if (k !== 'cost' && k !== 'pin') { out.push(score(te, g)); return; }
        var ot = [], op = []; folds.forEach(function (o, b) { if (b === a || (tm && b > a)) return; ot = ot.concat(truthOf(o)); op = op.concat(P[kd][b]); });
        if (k === 'cost') { var c = cutFrom(ot, op); out.push(cost(te, g.map(function (x) { return x >= c; }))); } else { var sh = ot.length ? quant(ot.map(function (v, i) { return v - op[i]; }), j.under / (j.under + j.over)) : 0; out.push(pin(te, g.map(function (x) { return x + sh; }))); }
      });
      return out;
    });
    var lazyNote = { auc: 'the same score for every row', cost: 'the cheaper of always yes and always no', pin: 'always the same number', mae: 'always the median', rmse: 'always the average', bal: 'always the most common class', acc: 'always the most common class' }[k];
    var names = [['Lazy guess', lazyNote]].concat(kinds.map(function (kd) { return kd === 'one' ? ['One column', 'only ' + one.name] : kd === 'line' ? ['Straight lines', clf ? 'logistic regression' : 'ridge regression'] : ['Small trees', 'boosted, 3 cuts deep']; }));
    return table(names, rowsOut, high, k, idx.length, { split: tm ? 'later rows' : gname ? 'new ' + gname + ' values' : 'other rows' });
  };
  async function raceFc(p, spec, j, stop) {
    var d = RI.derive(spec), f = RI.FREQ[spec.freq], h = spec.horizon, m = f.season; if (p.rows > p.sample.length) return { big: true };
    var T = X._.values(p, d.time, 'datetime'), y = X._.values(p, d.target, 'numeric'); if (!T || !y) return null;
    var gs = d.groups.map(function (g) { return X._.values(p, g, 'categorical'); }), S = {}, kn = d.known.map(function (c) { var col = spec.columns.filter(function (x) { return x.name === c; })[0]; return X._.values(p, c, col.type); });
    T.forEach(function (t, i) { if (t === null || y[i] === null) return; var g = gs.map(function (v) { return v[i]; }).join('|'); (S[g] = S[g] || []).push([t, y[i], kn.map(function (v) { return v[i] === null ? 0 : +v[i]; })]); });
    var series = Object.keys(S).slice(0, 12).map(function (g) { return S[g].sort(function (a, b) { return a[0] - b[0]; }); }), L = Math.max(m, h), folds = [];
    var miss = function (t, g) { return j.kind === 'rmse' ? Math.sqrt(mean(t.map(function (v, i) { return (v - g[i]) * (v - g[i]); }))) : mean(t.map(function (v, i) { return j.kind === 'pin' ? (v > g[i] ? j.under * (v - g[i]) : j.over * (g[i] - v)) : Math.abs(v - g[i]); })); };
    var lagS = Math.ceil(h / m) * m;
    for (var k = 4; k >= 1; k--) {
      var acc = [[], [], [], []], Xs = [], ys = [], jobs = [];
      series.forEach(function (s) {
        var n = s.length - (k - 1) * h, a = n - h; if (a < Math.max(2 * m, 12) || a < 2 * L) return;
        var v = s.map(function (r) { return r[1]; }), te = v.slice(a, n), sn = te.map(function (_, i) { return v[a - m + (i % m)] !== undefined ? v[a - m + (i % m)] : v[a - 1]; });
        var avg = te.map(function (_, i) { var z = []; for (var q = 1; q <= 4; q++) { var u = a - q * m + (i % m); if (u >= 0) z.push(v[u]); } return mean(z); });
        acc[0].push(miss(te, sn)); acc[1].push(miss(te, te.map(function () { return v[a - 1]; }))); acc[2].push(miss(te, avg));
        var row = function (i) { var o = v.slice(i - h - Math.min(m, 28) + 1, i - h + 1); return [v[i - h], v[i - lagS], mean(o), i - 2 * lagS >= 0 ? v[i - 2 * lagS] : v[i - lagS]].concat(s[i][2]); };
        for (var i = Math.max(lagS, h + Math.min(m, 28)); i < a; i++) { Xs.push(row(i)); ys.push(v[i]); }
        jobs.push([row, a, n, te]);
      });
      if (!acc[0].length || Xs.length < 20) continue;
      var md = line(Xs.slice(-4000), ys.slice(-4000), false); jobs.forEach(function (jb) { var z = []; for (var i = jb[1]; i < jb[2]; i++) z.push(jb[0](i)); acc[3].push(miss(jb[3], md(z))); });
      folds.push(acc.map(mean)); await later(); if (stop()) return null;
    }
    if (folds.length < 2) return { few: p.rows };
    return table([['Lazy guess', 'last season again'], ['Last value', 'nothing changes'], ['Average season', 'the mean of the last 4'], ['Straight lines', 'on its own past' + (d.known.length ? ' and what you know ahead' : '')]], folds, false, j.kind, p.rows, { split: 'later ' + f.unit, fc: true });
  }

  /* ------------------------------------------------------------------ for the pages (Python calls these; everything crosses as text) */
  /* Open a file in the Lab. o = {name, text, target, task, group, for: {title, text, button, back}}: memory only. */
  RI.openInLab = function (json) {
    var o = JSON.parse(json), b = new Blob([o.text], { type: 'text/csv' }); b.name = o.name;
    RI.labFile = { blob: b, preset: { target: o.target, task: o.task, group: o.group } }; RI.labFor = o.for || null; RI.labChoice = null;
    window.location.hash = 'lab';
  };
  RI.isoIn = function (hours) { return new Date(Date.now() + hours * 36e5).toISOString(); };
  /* <input type="datetime-local"> <-> UTC text, in the reader's own time zone */
  RI.localIn = function (hours) { var d = new Date(Date.now() + hours * 36e5); d.setMinutes(0, 0, 0); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
  RI.isoOf = function (local) { var d = new Date(local); return isNaN(d) ? '' : d.toISOString(); };
  RI.takeChoice = function () { var c = RI.labChoice || ''; RI.labChoice = null; if (c) RI.labFor = null; return c; };
  RI.takeCard = function () { var c = RI.cardStart || ''; RI.cardStart = null; return c; };
  RI.saveText = function (name, text) { RI.saveBlob(name, new Blob([text], { type: 'text/plain;charset=utf-8' })); };
  /* Ask for one file, read it here. Resolves {name, text} as JSON, or '' when nothing was picked. */
  RI.pickFile = function (accept, limit) {
    return new Promise(function (ok) {
      var i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.style.display = 'none'; document.body.appendChild(i);
      i.addEventListener('cancel', function () { i.remove(); ok(''); });
      i.addEventListener('change', function () { var f = i.files[0]; i.remove(); if (!f) return ok(''); if (f.size > limit) return ok(JSON.stringify({ name: f.name, big: true })); f.text().then(function (t) { ok(JSON.stringify({ name: f.name, text: t })); }, function () { ok(''); }); });
      i.click();
    });
  };
  function parsed(text) { var b = new Blob([text], { type: 'text/csv' }); b.name = 'x.csv'; return X.read(b); }
  /* The columns of a CSV with the first rows, for the "is this safe to hand out" step. JSON {columns, rows, head}. */
  RI.peek = function (text) { return parsed(text).then(function (p) { return JSON.stringify({ columns: p.head, rows: p.rows, head: p.sample.slice(0, 3) }); }, function (e) { return JSON.stringify({ error: (e && e.message) || 'That file can\'t be read.' }); }); };
  /* The prediction column of predictions.csv, in file order. JSON {values} or {error}. Only this column leaves the browser. */
  RI.predictionsOf = function (text) {
    return parsed(text).then(function (p) {
      var low = p.head.map(function (h) { return h.toLowerCase(); }), at = low.indexOf('prediction'); if (at < 0) at = low.length === 1 ? 0 : -1;
      if (at < 0) return JSON.stringify({ error: 'This file has no column called prediction. predict.py writes one.' });
      return JSON.stringify({ values: p.sample.map(function (r) { return r[at]; }) });
    }, function (e) { return JSON.stringify({ error: (e && e.message) || 'That file can\'t be read.' }); });
  };
  /* A first entry without Python: the better of the two small models, trained here. meta = {target, task, group, cost}. JSON {values, model, error}. */
  RI.quickGuess = async function (trainText, newText, metaJson) {
    var meta = JSON.parse(metaJson), p = await parsed(trainText), q = await parsed(newText), s = X.spec(p, { acc: 0.5, interp: 0.25, speed: 0.25 });
    s.columns.forEach(function (c) { if (c.name === meta.target) c.role = 'target'; else if (c.name === meta.group) { c.role = 'group'; c.type = 'categorical'; } else if (c.role === 'target' || c.role === 'group') c.role = 'feature'; });
    s.task = meta.task; s.judge = meta.task === 'binary' ? { fp: meta.cost[0], fn: meta.cost[1] } : meta.cost ? { miss: meta.cost[0] > meta.cost[1] ? 'under' : 'over', times: Math.max(meta.cost[0], meta.cost[1]) } : null;
    X.leaks(p, s).forEach(function (l) { if (l.level === 'high') s.columns.forEach(function (c) { if (c.name === l.col) c.role = 'ignore'; }); });
    s = RI.cleanSpec(s); var r = await RI.race(p, s), rows = r.rows.filter(function (x) { return x.who === 'Straight lines' || x.who === 'Small trees'; }), best = rows.sort(function (a, b) { return a.mean - b.mean; })[0], kind = best.who === 'Small trees' ? 'trees' : 'line';
    var cols = s.columns.filter(function (c) { return c.role === 'feature' && c.type !== 'id' && c.type !== 'text'; }), V = {}, W = {}, y = X._.targetOf(p, s).y, idx = [], all = [];
    if (meta.task === 'binary') { var an = RI.answers(s, p), t = X._.targetOf(p, s); if (t.classes[0] !== an[0]) y = y.map(function (v) { return v === null ? null : 1 - v; }); }
    cols.forEach(function (c) { V[c.name] = X._.values(p, c.name, c.type); W[c.name] = X._.values(q, c.name, c.type); });
    y.forEach(function (v, i) { if (v !== null) idx.push(i); }); for (var i = 0; i < q.sample.length; i++) all.push(i);
    var get = function (n) { return V[n]; }, get2 = function (n) { return W[n]; }, K = meta.task === 'binary' ? 2 : 0, j = RI.judgeOf(s), out;
    var g = fitMini(kind, cols, get, idx, y, K)(get2, all);
    if (K) { var cut = j.fp / (j.fp + j.fn); out = g.map(function (v) { return v >= cut ? 'yes' : 'no'; }); }
    else { var a = idx.filter(function (_, n) { return n % 4; }), b = idx.filter(function (_, n) { return n % 4 === 0; }), h = fitMini(kind, cols, get, a, y, 0)(get, b), sh = j.kind === 'pin' ? quant(b.map(function (n, m) { return y[n] - h[m]; }), j.under / (j.under + j.over)) : 0; out = g.map(function (v) { return Math.round((v + sh) * 1000) / 1000; }); }
    return JSON.stringify({ values: out, model: kind === 'trees' ? 'small boosted trees' : K ? 'logistic regression' : 'ridge regression', error: Math.round(best.mean * 100) / 100 });
  };

  /* The one-page model card. d = the fields of server_code/Cards.py; the same page on screen, behind a link and on paper. */
  RI.cardHtml = function (json) {
    var d = JSON.parse(json), H = '', p = function (t) { return esc(t).replace(/\n+/g, '<br>'); }, sec = function (h, body) { if (body) H += '<section><h2>' + h + '</h2>' + body + '</section>'; };
    var facts = [['Model', d.model], ['Question', d.task], ['Predicts', d.target], ['Judged by', d.metric], ['Data', d.data], ['Enough data?', d.size]].filter(function (f) { return f[1]; });
    H += '<header><h1>' + esc(d.title || 'Your model') + '</h1><p class="mc-lead">' + p(d.purpose || 'One sentence about what it is for.') + '</p></header>';
    if (facts.length) H += '<dl class="mc-facts">' + facts.map(function (f) { return '<div><dt>' + f[0] + '</dt><dd>' + esc(f[1]) + '</dd></div>'; }).join('') + '</dl>';
    var lines = function (a) { return a && a.length ? '<table>' + a.map(function (r) { return '<tr><th scope="row">' + esc(r.label) + '</th><td>' + esc(r.value) + '</td><td>' + esc(r.note) + '</td></tr>'; }).join('') + '</table>' : ''; }, chips = function (a) { return a && a.length ? '<p class="mc-cols">' + a.map(code).join(' ') + '</p>' : ''; };
    sec('How good is it?', lines(d.results)); sec('What a mistake costs', d.cost ? '<p>' + p(d.cost) + '</p>' : ''); sec('Errors by group', d.groups && d.groups.length ? lines(d.groups) + '<p class="mc-small">A gap is a question, not a verdict. No gap does not prove that the model is fair.</p>' : '');
    sec('What it looks at', chips(d.columns)); sec('Left out on purpose', chips(d.left_out)); sec('Where it goes wrong', d.limits ? '<p>' + p(d.limits) + '</p>' : ''); sec('Don\'t use it for', d.not_for ? '<p>' + p(d.not_for) + '</p>' : '');
    return H + '<footer>' + [d.by && 'Written by ' + esc(d.by), d.made && esc(d.made), 'Model card made with RoboIntern'].filter(Boolean).join(' · ') + '</footer>';
  };
})();
