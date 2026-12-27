/* ri-xray.js: the data X-ray. Reads a CSV file inside the browser (nothing is uploaded, nothing is stored) and measures it.
     RI.xray.read(file, onProgress) -> Promise(profile): separator, encoding, decimal commas, one entry per column (type,
        blanks, distinct values, range, a small histogram), duplicate rows, and a sample of up to 6,000 rows kept in memory
     RI.xray.spec(profile, weights) -> a data description for the Lab (types, roles, frequency, row bucket, how to read it)
     RI.xray.signals(profile, spec) -> {column: {score 0..1, text}}: how well that ONE column predicts y on rows it hasn't seen
     RI.xray.report(profile, spec, aside) -> a Markdown page (names, counts, findings; no rows)
     RI.xray.leaks(profile, spec)   -> extra lines for the Leak check, found from the values (same shape as RI.leaks)
     RI.xray.findings(profile, spec)-> [{level, title, text, fix, col}]: duplicates, blanks, odd marks, repeats, gaps, balance
     RI.xray.messy()                -> a made-up churn file with five planted problems (the "try a messy one" button)
     RI.makeRows(spec)              -> {data, fresh}: made-up rows matching any description, so the code can run today
     RI.zip([{name, text}])         -> a Blob (.zip, stored) */
(function () {
  var MAX_BYTES = 300 * 1024 * 1024, SAMPLE = 6000, CHUNK = 2 * 1024 * 1024;
  var PANDAS_NA = {}; ['', '#N/A', '#N/A N/A', '#NA', '-NaN', '-nan', '<NA>', 'N/A', 'NA', 'NULL', 'NaN', 'None', 'n/a', 'nan', 'null'].forEach(function (x) { PANDAS_NA[x] = 1; });
  var ODD_NA = /^(\?+|-+|\.+|missing|unknown|unk|none|n\.a\.?|na\.?|not available|#value!|#div\/0!|#ref!|tbd)$/i;
  var NUM = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i, COMMA = /^[-+]?(\d{1,3}(\.\d{3})+|\d+),\d+$/;
  var MONEY = /^[-+]?\s*[$€£¥]?\s*[-+]?\d{1,3}([, ]\d{3})*(\.\d+)?\s*([$€£¥%]|eur|usd|cad|gbp)?$|^[-+]?\s*[$€£¥]?\s*\d+(\.\d+)?\s*([$€£¥%]|eur|usd|cad|gbp)?$/i;
  var ISO = /^\d{4}-\d{1,2}(-\d{1,2})?([ T]\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[-+]\d{2}:?\d{2})?)?$/, DMY = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})( \d{1,2}:\d{2}(:\d{2})?)?$/;
  var BOOL = /^(true|false|yes|no|y|n|t|f|0|1|0\.0|1\.0)$/i, TRUE = /^(true|yes|y|t|1|1\.0)$/i;
  var esc = function (s) { return UI.esc(s); }, code = function (s) { return '<code>' + esc(s) + '</code>'; };
  var fmt = function (n) { return Number(n).toLocaleString('en-US'); };
  var pct = function (x) { return x > 0 && x < 0.001 ? '<0.1%' : (x * 100).toFixed(x < 0.1 ? 1 : 0) + '%'; };
  function plural(n, one, many) { return fmt(n) + ' ' + (n === 1 ? one : many || one + 's'); }
  function rng(seed) { return function () { seed = (seed + 0x6D2B79F5) | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hash(a) {
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < a.length; i++) { for (var j = 0, s = a[i]; j < s.length; j++) { var c = s.charCodeAt(j); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } h1 = Math.imul(h1 ^ 31, 2654435761); h2 = Math.imul(h2 ^ 37, 1597334677); }
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
  }

  /* ---------------------------------------------------------------- reading */
  function pickDelimiter(text) {
    var line = '', q = false;
    for (var i = 0; i < text.length; i++) { var ch = text[i]; if (ch === '"') q = !q; if ((ch === '\n' || ch === '\r') && !q) break; line += ch; }
    var best = ',', n = 0;
    ['\t', ',', ';', '|'].forEach(function (d) { var k = 0, inq = false; for (var j = 0; j < line.length; j++) { if (line[j] === '"') inq = !inq; else if (line[j] === d && !inq) k++; } if (k > n) { n = k; best = d; } });
    return best;
  }
  /* A streaming CSV reader: feed(text) calls row(cells) for every complete line (quoted commas and newlines are kept). */
  function reader(d, row) {
    var cur = '', cells = [], q = false, wasQ = false, any = false;
    function endCell() { cells.push(cur); cur = ''; }
    function endRow() { endCell(); if (cells.length > 1 || cells[0].trim()) row(cells); cells = []; any = false; }
    return {
      feed: function (t) {
        for (var i = 0; i < t.length; i++) {
          var ch = t[i];
          if (wasQ) { wasQ = false; if (ch === '"') { cur += '"'; continue; } q = false; }
          if (q) { if (ch === '"') wasQ = true; else cur += ch; continue; }
          if (ch === '"' && !cur.trim()) { q = true; cur = ''; any = true; continue; }
          if (ch === d) { endCell(); any = true; continue; }
          if (ch === '\n') { endRow(); continue; }
          if (ch === '\r') continue;
          cur += ch; any = true;
        }
      },
      end: function () { if (any || cur) endRow(); }
    };
  }
  function sniffEncoding(bytes) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le';
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return 'utf-16be';
    return 'utf-8';
  }
  function read(file, progress) {
    if (!file) return Promise.reject(new Error('No file.'));
    if (/\.(xlsx?|xlsm|ods|numbers|parquet|zip|gz|pdf)$/i.test(file.name || '')) return Promise.reject(new Error('That is not a text table. In your spreadsheet choose "Save as" or "Download" and pick CSV, then drop that file here.'));
    if (!file.size) return Promise.reject(new Error('That file is empty.'));
    return pass(file, null, progress).catch(function (e) { if (e && e.retry) return pass(file, 'windows-1252', progress); throw e; });
  }
  function pass(file, forced, progress) {
    var t0 = performance.now(), size = Math.min(file.size, MAX_BYTES), at = 0, dec = null, enc = forced, rd = null, head = null, delim = ',';
    var n = 0, ragged = 0, dup = 0, seen = new Set(), cols = [], sample = [], rand = rng(11), cap = 50000, preview = [];
    function row(cells) {
      if (!head) {
        var used = {};
        head = cells.map(function (h, i) { var b = h.replace(/^\ufeff/, '').trim().slice(0, 120) || 'column_' + (i + 1), k = b, j = 2; while (used[k]) k = b + '_' + (j++); used[k] = 1; return k; });
        if (head.length > 400) throw new Error('That file has ' + fmt(head.length) + ' columns. The Lab reads up to 400: keep the ones you would predict from.');
        cap = Math.max(2000, Math.min(50000, Math.floor(2e6 / head.length)));
        cols = head.map(function (name) { return { name: name, blank: 0, num: 0, comma: 0, money: 0, iso: 0, dmy: 0, dBig: 0, mBig: 0, bool: 0, odd: {}, distinct: new Map(), many: false, len: 0, wordy: 0, min: Infinity, max: -Infinity, lastInt: null, steps: 0 }; });
        return;
      }
      n++;
      if (cells.length !== head.length) { ragged++; while (cells.length < head.length) cells.push(''); }
      for (var i = 0; i < head.length; i++) {
        var c = cols[i], v = cells[i].trim();
        cells[i] = v.length > 200 ? v.slice(0, 200) : v;
        if (PANDAS_NA[v]) { c.blank++; continue; }
        if (NUM.test(v)) { c.num++; var x = +v; if (x < c.min) c.min = x; if (x > c.max) c.max = x; if (c.lastInt !== null && x === c.lastInt + 1) c.steps++; c.lastInt = x; }
        else if (COMMA.test(v)) { c.comma++; if (MONEY.test(v)) c.money++; }
        else if (MONEY.test(v)) c.money++;
        else if (ODD_NA.test(v)) c.odd[v] = (c.odd[v] || 0) + 1;
        if (ISO.test(v)) c.iso++;
        else { var m = DMY.exec(v); if (m) { c.dmy++; if (+m[1] > 12) c.dBig++; if (+m[2] > 12) c.mBig++; } }
        if (BOOL.test(v)) c.bool++;
        c.len += v.length;
        if (v.length > 12 && v.split(/\s+/).length > 4) c.wordy++;
        var k = c.distinct.get(v);
        if (k !== undefined) c.distinct.set(v, k + 1);
        else if (c.distinct.size < cap) c.distinct.set(cells[i], 1);
        else c.many = true;
      }
      if (seen.size < 2e6) { var h = hash(cells); if (seen.has(h)) dup++; else seen.add(h); }
      if (preview.length < 3) preview.push(cells.slice(0, head.length));
      if (sample.length < SAMPLE) sample.push([n, cells]);
      else { var r = Math.floor(rand() * n); if (r < SAMPLE) sample[r] = [n, cells]; }
    }
    function step() {
      return file.slice(at, Math.min(at + CHUNK, size)).arrayBuffer().then(function (buf) {
        var bytes = new Uint8Array(buf);
        if (!dec) {
          enc = enc || sniffEncoding(bytes);
          for (var z = 0, zeros = 0; z < Math.min(bytes.length, 2000); z++) if (!bytes[z]) zeros++;
          if (zeros > 4 && enc === 'utf-8') throw new Error('That does not look like a text file. Save your table as CSV first.');
          dec = new TextDecoder(enc, { fatal: enc === 'utf-8' });
        }
        var last = at + CHUNK >= size, text;
        try { text = dec.decode(bytes, { stream: !last || size < file.size }); } catch (e) { throw { retry: true }; }
        if (!rd) { text = text.replace(/^\ufeff/, ''); delim = pickDelimiter(text); rd = reader(delim, row); }
        rd.feed(text);
        at += CHUNK;
        if (progress) progress(Math.min(1, at / size));
        if (at < size) return new Promise(function (ok) { setTimeout(ok, 0); }).then(step);
        if (size === file.size) rd.end();
      });
    }
    return step().then(function () {
      if (!head) throw new Error('No header row was found in that file.');
      if (!n) throw new Error('Only a header row was found. Paste it in the box instead, or drop a file with rows.');
      sample.sort(function (a, b) { return a[0] - b[0]; });
      var p = { name: file.name || 'data.csv', size: file.size, cut: size < file.size, ms: performance.now() - t0, rows: n, delim: delim, enc: enc, dup: dup, ragged: ragged,
        head: head, sample: sample.map(function (r) { return r[1]; }), preview: preview, columns: [], id: Math.random() };
      p.read = {};
      if (delim !== ',') p.read.sep = delim;
      if (enc === 'windows-1252') p.read.enc = 'cp1252'; else if (/^utf-16/.test(enc)) p.read.enc = 'utf-16';
      p.columns = cols.map(function (c, i) { return finish(c, i, p); });
      return p;
    });
  }
  function finish(c, i, p) {
    var full = p.rows - c.blank, odd = 0, k;
    for (k in c.odd) odd += c.odd[k];
    var o = { i: i, name: c.name, blank: c.blank, distinct: c.distinct.size, many: c.many, type: 'categorical', full: full, notes: [] };
    var share = function (x) { return full ? x / full : 0; };
    var decimalComma = c.comma && p.delim !== ',' && share(c.num + c.comma + odd) > 0.95, uniq = !c.many && c.distinct.size === full && full > 1;
    if (!full) o.type = 'categorical';
    else if (c.distinct.size <= 2 && c.bool === full && (c.distinct.size === 2 || c.num < full)) o.type = 'boolean';
    else if (share(c.iso + c.dmy + odd) > 0.95 && c.iso + c.dmy > 0) {
      o.type = 'datetime';
      if (c.dBig && !c.mBig) p.read.dayfirst = true;
      if (c.dBig && c.mBig) o.notes.push('mixed-dates'); else if (c.dmy && !c.dBig && !c.mBig) o.notes.push('unclear-dates');
    } else if (decimalComma) { o.type = 'numeric'; p.read.dec = ','; }
    else if (share(c.num + c.money + odd) > 0.95 && c.num + c.money > 0) { o.type = 'numeric'; if (c.money) { (p.read.money = p.read.money || []).push(c.name); o.money = c.money; } }
    else if (share(c.num) > 0.8) { o.type = 'numeric'; o.bad = full - c.num - odd; }
    else if (c.len / full > 28 || c.wordy / full > 0.3) o.type = 'text';
    // a column of unique codes or a running row number is an id, not a feature
    var idName = /(^|_|\s)(id|uuid|guid|key|sku|ean|isbn|index|no|nr)$|^id([_\s]|$)|^index$|[a-z]Id$|ID$/.test(c.name) || /(^|_)(id|uuid|guid|index)($|_)/i.test(c.name);
    if (uniq && full > 20 && (o.type === 'categorical' || (o.type === 'numeric' && c.steps > full * 0.98))) o.type = 'id';
    else if (idName && o.type !== 'datetime' && o.type !== 'boolean') o.type = 'id';
    if (odd && (o.type === 'numeric' || o.type === 'datetime')) {
      o.odd = odd; o.oddMarks = Object.keys(c.odd).slice(0, 4); o.blank += odd;
      p.read.na = (p.read.na || []).concat(o.oddMarks.filter(function (m) { return (p.read.na || []).indexOf(m) < 0; })).slice(0, 8);
    }
    if (o.type === 'numeric') {
      o.min = c.min; o.max = c.max;
      [-999, -9999, -99, 9999, 99999].forEach(function (s) {
        var hit = c.distinct.get(String(s)) || c.distinct.get(s + '.0') || 0;
        if (hit >= 3 && hit / full < 0.5 && (s === c.min || s === c.max) && !o.sentinel) o.sentinel = { value: String(s), n: hit };
      });
    }
    if (full) { var top = [], most = 0; c.distinct.forEach(function (n, v) { if (n > most) most = n; }); o.most = most; if (o.type === 'categorical' || o.type === 'boolean') { c.distinct.forEach(function (n, v) { top.push([v, n]); }); top.sort(function (a, b) { return b[1] - a[1]; }); o.top = top.slice(0, 6); } }
    if (o.type === 'datetime') o.times = c.distinct;
    o.constant = full > 0 && !c.many && c.distinct.size === 1;
    return o;
  }

  /* ---------------------------------------------------------------- values as numbers */
  function toNumber(v, read, money) {
    if (read.dec) v = v.replace(/\./g, '').replace(',', '.');
    if (money) v = v.replace(/[^0-9.eE+-]/g, '');
    return NUM.test(v) ? +v : NaN;
  }
  function when(v, dayfirst) {
    var m = DMY.exec(v);
    if (m) { var y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return Date.UTC(y, (dayfirst ? +m[2] : +m[1]) - 1, dayfirst ? +m[1] : +m[2]); }
    m = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(v);
    return m ? Date.UTC(+m[1], +m[2] - 1, +(m[3] || 1), +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)) : NaN;
  }
  function values(p, name, type) {
    var i = p.head.indexOf(name), money = (p.read.money || []).indexOf(name) >= 0, na = {};
    if (i < 0) return null;
    (p.read.na || []).forEach(function (x) { na[x] = 1; });
    return p.sample.map(function (r) {
      var v = r[i];
      if (PANDAS_NA[v] || na[v]) return null;
      if (type === 'numeric') { var x = toNumber(v, p.read, money); return isNaN(x) ? null : x; }
      if (type === 'datetime') { var t = when(v, p.read.dayfirst); return isNaN(t) ? null : t; }
      if (type === 'boolean') return TRUE.test(v) ? 1 : 0;
      return v;
    });
  }

  /* ---------------------------------------------------------------- one column against y
     The column is cut into bins (quantiles, or its categories; blank is a bin of its own). The bins learn y on half of the
     sampled rows and are scored on the other half, both ways round. Classes: AUC (two) or balanced accuracy (more),
     rescaled so 0 = guessing and 1 = perfect. Numbers: R^2 (the better of the bins and a straight line), floored at 0. */
  function binsOf(v, type, train, max) {
    var out = new Array(v.length), i;
    if (type === 'numeric' || type === 'datetime' || type === 'boolean') {
      var s = train.map(function (r) { return v[r]; }).filter(function (x) { return x !== null; }).sort(function (a, b) { return a - b; }), cuts = [];
      for (i = 1; i < max; i++) { var q = s[Math.floor(i * s.length / max)]; if (q !== undefined && q !== cuts[cuts.length - 1] && q !== s[0]) cuts.push(q); }
      for (i = 0; i < v.length; i++) {
        if (v[i] === null) { out[i] = 'NA'; continue; }
        var lo = 0, hi = cuts.length; while (lo < hi) { var mid = (lo + hi) >> 1; if (cuts[mid] <= v[i]) lo = mid + 1; else hi = mid; }
        out[i] = lo;
      }
    } else for (i = 0; i < v.length; i++) out[i] = v[i] === null ? 'NA' : 'v:' + v[i];
    return out;
  }
  function auc(score, y) {
    var ix = score.map(function (_, i) { return i; }).sort(function (a, b) { return score[a] - score[b]; }), pos = 0, sum = 0, i = 0, n = ix.length;
    while (i < n) { var j = i; while (j < n && score[ix[j]] === score[ix[i]]) j++; var rank = (i + j + 1) / 2; for (var k = i; k < j; k++) if (y[ix[k]]) { sum += rank; pos++; } i = j; }
    var neg = n - pos;
    return pos && neg ? (sum - pos * (pos + 1) / 2) / (pos * neg) : 0.5;
  }
  function oneColumn(v, type, y, mode, classes) {
    var ok = []; for (var i = 0; i < y.length; i++) if (y[i] !== null) ok.push(i);
    var halves = [ok.filter(function (r, k) { return k % 2 === 0; }), ok.filter(function (r, k) { return k % 2 === 1; })], got = [];
    [0, 1].forEach(function (f) {
      var tr = halves[f], te = halves[1 - f], b = binsOf(v, type, tr, mode === 'number' ? 40 : 16), stat = {}, all = 0, m = tr.length;
      if (mode === 'number') {
        tr.forEach(function (r) { var s = stat[b[r]] = stat[b[r]] || [0, 0]; s[0] += y[r]; s[1]++; all += y[r]; });
        all /= m;
        var ss = 0, se = 0, mean = 0, line = null;
        te.forEach(function (r) { mean += y[r]; }); mean /= te.length;
        te.forEach(function (r) { var s = stat[b[r]], f1 = s ? (s[0] + all) / (s[1] + 1) : all; ss += Math.pow(y[r] - mean, 2); se += Math.pow(y[r] - f1, 2); });
        var best = 1 - se / (ss || 1);
        if (type === 'numeric') {  // a straight line catches copies and unit changes that bins blur
          var sx = 0, sy = 0, sxx = 0, sxy = 0, k = 0;
          tr.forEach(function (r) { if (v[r] === null) return; k++; sx += v[r]; sy += y[r]; });
          sx /= k || 1; sy /= k || 1;
          tr.forEach(function (r) { if (v[r] === null) return; sxx += (v[r] - sx) * (v[r] - sx); sxy += (v[r] - sx) * (y[r] - sy); });
          if (sxx > 0) { var g = sxy / sxx; se = 0; te.forEach(function (r) { se += Math.pow(y[r] - (v[r] === null ? all : sy + g * (v[r] - sx)), 2); }); line = 1 - se / (ss || 1); }
        }
        got.push(Math.max(0, best, line === null ? 0 : line));
        return;
      }
      var K = classes.length, base = new Array(K).fill(0);
      tr.forEach(function (r) { var s = stat[b[r]] = stat[b[r]] || new Array(K + 1).fill(0); s[y[r]]++; s[K]++; base[y[r]]++; });
      if (K === 2) {
        var sc = te.map(function (r) { var s = stat[b[r]]; return ((s ? s[1] : 0) + 2 * base[1] / m) / ((s ? s[2] : 0) + 2); });
        got.push(Math.max(0, 2 * auc(sc, te.map(function (r) { return y[r] === 1; })) - 1));
      } else {
        var hit = new Array(K).fill(0), num = new Array(K).fill(0);
        te.forEach(function (r) { var s = stat[b[r]], bi = 0, bv = -1; for (var c = 0; c < K; c++) { var w = (s ? s[c] : 0) / (base[c] || 1); if (w > bv) { bv = w; bi = c; } } num[y[r]]++; if (bi === y[r]) hit[y[r]]++; });
        var ba = 0, kk = 0; for (var c2 = 0; c2 < K; c2++) if (num[c2]) { ba += hit[c2] / num[c2]; kk++; }
        got.push(Math.max(0, (ba / kk - 1 / kk) / (1 - 1 / kk)));
      }
    });
    return (got[0] + got[1]) / 2;
  }
  function targetOf(p, spec) {
    var t = spec.columns.filter(function (c) { return c.role === 'target'; })[0];
    if (!t || spec.task === 'cluster') return null;
    if (t.type === 'numeric' && spec.task !== 'binary' && spec.task !== 'multiclass') { var yn = values(p, t.name, 'numeric'); return yn && { name: t.name, y: yn, mode: 'number', classes: [] }; }
    var raw = values(p, t.name, 'categorical'); if (!raw) return null;
    var count = {}; raw.forEach(function (v) { if (v !== null) count[v] = (count[v] || 0) + 1; });
    var classes = Object.keys(count).sort(); if (classes.length < 2 || classes.length > 30) return null;
    if (classes.length === 2 && TRUE.test(classes[0]) && !TRUE.test(classes[1])) classes.reverse();
    var at = {}; classes.forEach(function (c, i) { at[c] = i; });
    return { name: t.name, y: raw.map(function (v) { return v === null ? null : at[v]; }), mode: 'class', classes: classes, count: count };
  }
  function signals(p, spec) {
    var key = spec.task + '|' + JSON.stringify(p.read) + '|' + spec.columns.map(function (c) { return c.name + c.type + (c.role === 'target' ? 'y' : ''); }).join();
    if (p.memo && p.memo.key === key) return p.memo.out;
    var out = {}, t = targetOf(p, spec), usable = t ? t.y.filter(function (v) { return v !== null; }).length : 0;
    var rare = t && t.mode === 'class' ? Math.min.apply(null, t.classes.map(function (c) { return t.count[c]; })) : 99;
    if (t && usable >= 60 && rare >= 8) spec.columns.forEach(function (c) {
      if (c.role === 'target' || c.type === 'text') return;
      var type = c.type === 'id' ? 'categorical' : c.type, v = values(p, c.name, type);
      if (!v) return;
      var s = oneColumn(v, type, t.y, t.mode, t.classes), blankish = v.filter(function (x) { return x === null; }).length;
      var o = { score: s, mode: t.mode, classes: t.classes.length };
      o.text = t.mode === 'number' ? 'R² ' + s.toFixed(2) + ' alone' : t.classes.length === 2 ? 'AUC ' + (0.5 + s / 2).toFixed(2) + ' alone' : pct(s) + ' of the way to perfect alone';
      if (blankish > 4 && blankish < v.length - 4) o.blankScore = oneColumn(v.map(function (x) { return x === null ? 0 : 1; }), 'boolean', t.y, t.mode, t.classes);
      out[c.name] = o;
    });
    p.memo = { key: key, out: out };
    return out;
  }
  function leaks(p, spec) {
    if (spec.task === 'anomaly' || spec.task === 'cluster') return [];
    var sg = signals(p, spec), t = targetOf(p, spec), out = [];
    spec.columns.forEach(function (c) {
      var s = sg[c.name];
      if (!s || c.role !== 'feature' || (spec.task === 'forecast' && !c.known)) return;
      var fix = spec.task === 'forecast' ? 'unknown' : 'ignore', fixes = spec.task === 'forecast' ? ['unknown', 'ignore'] : ['ignore'];
      if (s.blankScore >= 0.8) out.push({ col: c.name, level: 'high', kind: 'value', fix: fix, fixes: fixes, ok: 'It\'s known before',
        why: 'Measured in your rows: whether this column is <b>blank or filled</b> already separates ' + code(t.name) + ' (' + (s.mode === 'number' ? 'R² ' + s.blankScore.toFixed(2) : s.classes === 2 ? 'AUC ' + (0.5 + s.blankScore / 2).toFixed(2) : pct(s.blankScore) + ' of the way to perfect') + '). It looks filled in after the outcome.' });
      else if (s.score >= 0.95) out.push({ col: c.name, level: 'high', kind: 'value', fix: fix, fixes: fixes, ok: 'It\'s known before',
        why: 'Measured in your rows: this one column predicts ' + code(t.name) + ' almost perfectly on rows it had not seen (' + s.text + '). Real drivers are rarely that good. Is it a copy, or written down afterwards?' });
      else if (s.score >= 0.8) out.push({ col: c.name, level: 'check', kind: 'value', fix: fix, fixes: fixes, ok: 'It\'s known before',
        why: 'Measured in your rows: a very strong column (' + s.text + '). Make sure you have its value at the moment you predict.' });
    });
    return out;
  }

  /* ---------------------------------------------------------------- a description for the Lab */
  function guessFreq(col, p) {
    if (!col || !col.times || col.times.size < 4) return null;
    var t = []; col.times.forEach(function (_, v) { var x = when(v, p.read.dayfirst); if (!isNaN(x)) t.push(x); });
    t.sort(function (a, b) { return a - b; });
    var gaps = []; for (var i = 1; i < t.length; i++) if (t[i] > t[i - 1]) gaps.push(t[i] - t[i - 1]);
    gaps.sort(function (a, b) { return a - b; });
    var g = gaps[gaps.length >> 1] / 3600000, f = g <= 0 ? null : g <= 3 ? 'H' : g <= 60 ? 'D' : g <= 24 * 12 ? 'W' : g <= 24 * 45 ? 'M' : g <= 24 * 120 ? 'Q' : 'Y';
    var step = { H: 1, D: 24, W: 168 }[f], want = step ? Math.round((t[t.length - 1] - t[0]) / 3600000 / step) + 1 : 0;
    return { freq: f, seen: gaps.length + 1, want: want, from: t[0], to: t[t.length - 1] };
  }
  function bucket(n) { return n < 1000 ? 'xs' : n < 10000 ? 's' : n < 100000 ? 'm' : n < 1000000 ? 'l' : 'xl'; }
  function toSpec(p, weights) {
    var cols = p.columns.map(function (c) { return { name: c.name, type: c.type, role: 'feature', key: false, known: false }; });
    RI.guessRoles(cols);
    p.columns.forEach(function (c, i) {
      if (c.constant || !c.full) cols[i].role = 'ignore';
      if (cols[i].role === 'time' && c.blank > p.rows * 0.1) cols[i].role = 'feature';  // an event date, not the rows' clock
    });
    var task = RI.inferTask(cols), t = cols.filter(function (c) { return c.role === 'target'; })[0];
    // dates that repeat for no reason of time (a sign-up date) don't make a forecast: that needs most dates to be one step apart
    var time = cols.filter(function (c) { return c.role === 'time'; })[0], f = time ? guessFreq(p.columns[p.head.indexOf(time.name)], p) : null;
    if (task === 'forecast' && cols.some(function (c) { return c.type === 'id' && c.role === 'ignore'; }) && p.columns.some(function (c) { return c.type === 'id' && c.distinct > p.rows * 0.5; })) task = 'regression';
    if (t) { var tc = p.columns[p.head.indexOf(t.name)]; if (task === 'multiclass' && tc.distinct === 2) { t.type = 'boolean'; task = 'binary'; } }
    var horizon = { H: 24, D: 14, W: 8, M: 6, Q: 4, Y: 2 };
    return RI.cleanSpec({ columns: cols, task: task, freq: f && f.freq || 'D', horizon: horizon[f && f.freq || 'D'], rows: bucket(p.rows), weights: weights,
      intervals: false, missing: p.columns.some(function (c) { return c.blank > 0; }), tune: false, file: p.name, read: p.read });
  }

  /* ---------------------------------------------------------------- what to look at */
  function findings(p, spec) {
    var out = [], roles = {}, d = RI.derive(spec), sup = ['regression', 'binary', 'multiclass'].indexOf(spec.task) >= 0;
    spec.columns.forEach(function (c) { roles[c.name] = c; });
    var add = function (level, title, text, fix, col) { out.push({ level: level, title: title, text: text, fix: fix || null, col: col || null }); };
    p.columns.forEach(function (c) {
      var r = roles[c.name]; if (!r || r.role === 'ignore') {
        if (r && c.constant) add('info', c.name + ' never changes', 'Every filled row holds the same value, so it was set to ignore.', null, c.name);
        if (!(r && c.type === 'id')) return;
      }
      if (c.type === 'id' && sup && !d.groups.length && !d.time && c.full - c.distinct > c.full * 0.1 && c.distinct > 10 && !c.many)
        add('bad', c.name + ' repeats', plural(c.distinct, 'different value') + ' in ' + plural(c.full, 'row') + ', up to ' + fmt(c.most) + ' rows each. A random split puts the same one in training and in testing, and the score looks better than it is.', 'group', c.name);
      if (r.role === 'ignore') return;
      if (r.role === 'target' && c.blank) add('warn', plural(c.blank, 'row') + ' without a ' + c.name, 'The code leaves them out: there is nothing to learn from a row without an answer.');
      else if (c.blank / p.rows > 0.5) add('warn', c.name + ' is mostly blank', pct(c.blank / p.rows) + ' of the rows have no value. Ask why: a blank often means something, and the model can use that.', 'ignore', c.name);
      if (c.sentinel && (p.read.na || []).indexOf(c.sentinel.value) < 0) add('bad', c.name + ' holds ' + c.sentinel.value, fmt(c.sentinel.n) + ' times. That is usually a code for "missing", but a model reads it as a real number.', 'na:' + c.sentinel.value, c.name);
      if (c.odd) add('info', c.name + ' uses ' + c.oddMarks.map(function (m) { return '"' + m + '"'; }).join(', '), 'for ' + plural(c.odd, 'blank') + '. The code reads ' + (c.oddMarks.length > 1 ? 'those marks' : 'that mark') + ' as missing.');
      if (c.bad > 0) add('warn', c.name + ' mixes numbers and words', plural(c.bad, 'value') + ' that ' + (c.bad === 1 ? 'is not a number' : 'are not numbers') + ' will count as missing.', null, c.name);
      if (c.money) add('info', c.name + ' is written like money', 'Signs and thousands separators are removed when the file is loaded.');
      if (c.notes.indexOf('mixed-dates') >= 0) add('bad', c.name + ' mixes day/month and month/day', 'Some dates start with the day, others with the month. Write them all as 2026-03-01 before you train.', null, c.name);
      if (c.notes.indexOf('unclear-dates') >= 0) add('warn', c.name + ' could be read two ways', '03/04 may be 3 April or 4 March. The code reads the month first.', 'dayfirst', c.name);
      if (r.role === 'feature' && r.type === 'categorical' && c.distinct > 50 && c.distinct > c.full * 0.4) add('warn', c.name + ' is almost different in every row', plural(c.distinct, 'value') + ' in ' + plural(c.full, 'row') + ': a model memorises it instead of learning from it.', 'ignore', c.name);
    });
    if (p.dup) add('warn', plural(p.dup, 'duplicate row'), 'Exact copies can sit in training and in testing at the same time. Unless they are real repeats, drop them first.', 'dedupe');
    if (p.ragged) add('warn', plural(p.ragged, 'row') + ' of the wrong length', 'More or fewer cells than the header. Often a separator inside a text that has no quotes.');
    var t = targetOf(p, spec);
    if (t && t.mode === 'class') {
      var low = t.classes.reduce(function (a, b) { return t.count[a] <= t.count[b] ? a : b; }), tot = t.y.filter(function (v) { return v !== null; }).length, sh = t.count[low] / tot;
      if (sh < 0.1) add('warn', 'Only ' + pct(sh) + ' of the rows are "' + low + '"', 'Always guessing the other answer is already ' + pct(1 - sh) + ' accurate. Judge the model by PR AUC, not by accuracy.', 'link:atlas/metric/prauc');
    }
    if (p.rows < 200 && sup) add('warn', 'Only ' + plural(p.rows, 'row'), 'A fifth of that is a small test, so the score will jump around. Prefer k-fold and a simple model.', 'link:atlas/validation/kfold');
    if (spec.task === 'forecast' && d.time) {
      var tc = p.columns[p.head.indexOf(d.time)], g = guessFreq(tc, p);
      if (g && g.want > g.seen * 1.02) add('warn', plural(g.want - g.seen, 'missing period'), 'Between the first and the last ' + d.time + ' some ' + RI.FREQ[g.freq].unit + ' have no row. Lags count rows, so a gap shifts them.');
      if (tc && !d.groups.length && tc.full > tc.distinct * 1.2 && !tc.many) add('bad', 'Several rows per ' + d.time, 'About ' + (tc.full / tc.distinct).toFixed(1) + ' rows share each one. Which column says which series a row belongs to? Mark it g below.');
    }
    var o = { bad: 0, warn: 1, info: 2 };
    return out.sort(function (a, b) { return o[a.level] - o[b.level]; });
  }
  /* A tiny histogram (24 numbers 0..1) for a column of the sample. */
  function spark(p, name, type) {
    var c = p.columns[p.head.indexOf(name)];
    if (!c || !c.full) return [];
    if (c.top && (type === 'categorical' || type === 'boolean')) { var m0 = c.top[0][1]; return c.top.map(function (t) { return t[1] / m0; }); }
    if (type !== 'numeric' && type !== 'datetime') return [];
    var v = values(p, name, type).filter(function (x) { return x !== null; }).sort(function (a, b) { return a - b; });
    if (v.length < 5) return [];
    var lo = v[Math.floor(v.length * 0.01)], hi = v[Math.floor(v.length * 0.99)], h = new Array(16).fill(0);
    if (hi <= lo) return [];
    v.forEach(function (x) { h[Math.max(0, Math.min(15, Math.floor((x - lo) / (hi - lo) * 16)))]++; });
    var m = Math.max.apply(null, h);
    return h.map(function (x) { return x / m; });
  }

  /* ---------------------------------------------------------------- made-up data */
  function cell(v, sep) { v = v === null || v === undefined ? '' : String(v); return v.indexOf(sep) >= 0 || /["\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function table(head, rows, sep) { return [head].concat(rows).map(function (r) { return r.map(function (v) { return cell(v, sep); }).join(sep); }).join('\n') + '\n'; }
  function gauss(r) { return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.2831853 * r()); }
  function iso(ms, hours) { var s = new Date(ms).toISOString(); return hours ? s.slice(0, 16).replace('T', ' ') : s.slice(0, 10); }
  function messy() {
    var r = rng(2026), rows = [], plans = ['basic', 'pro', 'team'], regions = ['EU', 'US', 'APAC', 'EU', 'US', ''], why = ['price', 'missing feature', 'moved on', 'support'];
    for (var i = 0; i < 760; i++) {
      var cust = 'C-' + (1000 + Math.floor(r() * 420)), plan = plans[Math.floor(r() * 3)], tick = Math.max(0, Math.round(1.6 + 1.7 * gauss(r))), ten = Math.max(1, Math.round(18 + 11 * gauss(r)));
      var spend = { basic: 9, pro: 49, team: 129 }[plan] * (0.9 + r() * 0.5), risk = 1 / (1 + Math.exp(2.1 - 0.75 * tick + 0.05 * ten - (plan === 'basic' ? 0.7 : 0))), out = r() < risk;
      rows.push([cust, plan, '$' + (spend * 12).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), tick, r() < 0.05 ? -999 : ten, regions[Math.floor(r() * 6)], out ? why[Math.floor(r() * 4)] : '', out ? 'yes' : 'no']);
    }
    for (var k = 0; k < 9; k++) rows.push(rows[k * 31].slice());
    return table(['customer_id', 'plan', 'yearly_spend', 'support_tickets_90d', 'tenure_months', 'region', 'exit_survey', 'churned'], rows, ',');
  }
  RI.makeRows = function (spec) {
    spec = RI.cleanSpec(spec);
    var d = RI.derive(spec), r = rng(7), rd = spec.read || {}, sep = rd.sep === 'ws' ? ' ' : rd.sep || ',', day = 86400000, rows = [], fc = spec.task === 'forecast' || (spec.task === 'anomaly' && d.time && d.targetType === 'numeric');
    var words = 'bright quiet renovated view garden river modern old spacious cosy central new'.split(' '), letters = ['A', 'B', 'C', 'D'];
    var date = function (ms, h) { var s = iso(ms, h); return rd.dayfirst ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) + s.slice(10) : s; };
    var numb = function (x) { var s = String(x); return rd.dec ? s.replace('.', ',') : s; };
    function one(i, t, series) {
      var push = 0, o = {};
      spec.columns.forEach(function (c, j) {
        var z = gauss(r), w = [1, 0.7, 0.5, 0.35, 0.25][j % 5] * (c.key ? 1.6 : 1) * (j % 3 === 2 ? -1 : 1);
        if (c.role === 'time') { o[c.name] = t; return; }
        if (c.role === 'group') { o[c.name] = series === null ? c.name.slice(0, 3).toUpperCase() + (10 + Math.floor(r() * 60)) : c.name.slice(0, 3).toUpperCase() + (series + 1); return; }
        if (c.role === 'target') return;
        if (c.type === 'numeric') { o[c.name] = numb((50 + 15 * z).toFixed(1)); if (c.role === 'feature') push += w * z; }
        else if (c.type === 'boolean') { var b = r() < 0.4; o[c.name] = b ? 'true' : 'false'; if (c.role === 'feature') push += b ? w : 0; }
        else if (c.type === 'categorical') { var k = Math.floor(r() * 4); o[c.name] = c.name.replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ')[0] + ' ' + letters[k]; if (c.role === 'feature') push += w * (k - 1.5) * 0.5; }
        else if (c.type === 'datetime') o[c.name] = date(Date.UTC(2021, 0, 1) + Math.floor(r() * 1400) * day);
        else if (c.type === 'text') o[c.name] = [0, 0, 0, 0, 0, 0].map(function () { return words[Math.floor(r() * words.length)]; }).join(' ');
        else o[c.name] = 'R-' + (10000 + i);
      });
      o._push = push;
      return o;
    }
    var line = function (o, skip) { return spec.columns.filter(function (c) { return !skip || c.role !== 'target'; }).map(function (c) { return o[c.name]; }); };
    var headAll = spec.columns.map(function (c) { return c.name; }), headNew = spec.columns.filter(function (c) { return c.role !== 'target'; }).map(function (c) { return c.name; }), fresh = [];
    if (fc) {
      var f = RI.FREQ[spec.freq], n = { H: 24 * 40, D: 420, W: 170, M: 96, Q: 48, Y: 40 }[spec.freq], S = d.groups.length ? 3 : 1;
      n = Math.max(n, spec.horizon * 5);
      for (var s = 0; s < S; s++) for (var i = 0; i < n; i++) {
        var t0 = Date.UTC(2020, 0, 1), t = spec.freq === 'H' ? t0 + i * 3600000 : spec.freq === 'D' ? t0 + i * day : spec.freq === 'W' ? t0 + i * 7 * day : Date.UTC(spec.freq === 'Y' ? 1980 + i : 2015, spec.freq === 'M' ? i : spec.freq === 'Q' ? i * 3 : 0, 1);
        var o = one(i, date(t, spec.freq === 'H'), S > 1 ? s : null);
        if (S === 1) d.groups.forEach(function (g) { o[g] = 'S1'; });
        o[d.target] = numb(Math.max(0, 120 + 30 * s + 0.05 * i + 18 * Math.sin(6.2831853 * i / Math.max(2, f.season)) + 7 * o._push + 5 * gauss(r) + (spec.task === 'anomaly' && r() < 0.01 ? 90 : 0)).toFixed(1));
        rows.push(line(o));
      }
      return { data: table(headAll, rows, sep), fresh: '', rows: rows.length };
    }
    var all = [];
    for (var q = 0; q < 840; q++) all.push(one(q, date(Date.UTC(2023, 0, 1) + q * day), null));
    var cut = all.map(function (x) { return x._push + 0.6 * gauss(r); }), srt = cut.slice().sort(function (a, b) { return a - b; });
    all.forEach(function (x, k) {
      if (!d.target) return;
      x[d.target] = spec.task === 'binary' || d.targetType === 'boolean' ? (spec.task === 'anomaly' ? (r() < 0.03 ? 'true' : 'false') : cut[k] > srt[560] ? 'yes' : 'no')
        : spec.task === 'multiclass' ? (cut[k] < srt[280] ? 'low' : cut[k] < srt[560] ? 'mid' : 'high') : numb((100 + 20 * cut[k]).toFixed(1));
    });
    all.forEach(function (x, k) { if (k < 800) rows.push(line(x)); else fresh.push(line(x, true)); });
    return { data: table(headAll, rows, sep), fresh: table(headNew, fresh, sep), rows: 800 };
  };

  /* ---------------------------------------------------------------- a small .zip (stored, no compression) */
  var CRC = null;
  function crc(b) { if (!CRC) { CRC = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } } var x = -1; for (var i = 0; i < b.length; i++) x = CRC[(x ^ b[i]) & 255] ^ (x >>> 8); return (x ^ -1) >>> 0; }
  RI.zip = function (files) {
    var parts = [], dir = [], at = 0, enc = new TextEncoder(), now = new Date();
    var dt = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), dd = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    function put(a) { var b = new Uint8Array(a.reduce(function (s, x) { return s + x[1]; }, 0)), v = new DataView(b.buffer), o = 0; a.forEach(function (x) { if (x[1] === 2) v.setUint16(o, x[0], true); else v.setUint32(o, x[0], true); o += x[1]; }); return b; }
    files.forEach(function (f) {
      var name = enc.encode(f.name), body = enc.encode(f.text), c = crc(body);
      var local = put([[0x04034b50, 4], [20, 2], [0x0800, 2], [0, 2], [dt, 2], [dd, 2], [c, 4], [body.length, 4], [body.length, 4], [name.length, 2], [0, 2]]);
      parts.push(local, name, body);
      dir.push(put([[0x02014b50, 4], [20, 2], [20, 2], [0x0800, 2], [0, 2], [dt, 2], [dd, 2], [c, 4], [body.length, 4], [body.length, 4], [name.length, 2], [0, 2], [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]]), name);
      at += local.length + name.length + body.length;
    });
    var len = dir.reduce(function (s, x) { return s + x.length; }, 0);
    return new Blob(parts.concat(dir, [put([[0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [len, 4], [at, 4], [0, 2]])]), { type: 'application/zip' });
  };
  RI.saveBlob = function (name, blob) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  };

  /* The X-ray as a Markdown page to hand to someone: column names, counts and findings, never the rows. */
  function report(p, spec, aside) {
    var sg = signals(p, spec), t = targetOf(p, spec), role = {}, names = { target: 'target', time: 'time', group: 'group', ignore: 'left out', feature: 'driver' };
    spec.columns.forEach(function (c) { role[c.name] = c; });
    function cell(v) { return String(v).replace(/\|/g, '\\|').replace(/\s+/g, ' '); }
    function plain(h) { return h.replace(/<code>(.*?)<\/code>/g, '`$1`').replace(/<b>(.*?)<\/b>/g, '**$1**').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'); }
    var out = ['# Data report: ' + p.name, '', fmt(p.rows) + ' rows, ' + p.columns.length + ' columns.' + (t ? ' Target: `' + t.name + '`.' : '') + ' Read by RoboIntern inside the browser; the rows were not sent anywhere and are not in this report.' + (p.cut ? ' Only the first 300 MB were read.' : ''), '',
      '## Columns', '', '| Column | Type | Role | Blank | Different values | Alone against the target |', '|---|---|---|---|---|---|'];
    p.columns.forEach(function (c) {
      var r = role[c.name], s = r && r.role === 'feature' && sg[c.name];
      out.push('| ' + [cell(c.name), r ? r.type : c.type, r ? names[r.role] : 'removed', c.blank ? pct(c.blank / p.rows) : '', c.many ? 'very many' : fmt(c.distinct), s ? s.text.replace(/ alone$/, '') : ''].join(' | ') + ' |');
    });
    out.push('', '"Alone against the target" is measured on rows that were held back. AUC 0.50 and R² 0 mean no better than guessing. Near-perfect means: check that the column is known before the outcome.', '');
    var lk = leaks(p, spec), f = findings(p, spec), done = aside || {};
    out.push('## Possible leaks', ''); lk.forEach(function (x) { out.push('- `' + x.col + '` (' + (x.level === 'high' ? 'likely' : 'check') + '): ' + plain(x.why)); }); if (!lk.length) out.push('None measured in the values among the columns in use.');
    out.push('', '## Findings in the file', ''); f.forEach(function (x) { out.push('- **' + x.title + '**' + (done[x.title] ? ' (dealt with or set aside)' : '') + ': ' + x.text); }); if (!f.length) out.push('Nothing odd.');
    return out.join('\n') + '\n';
  }

  RI.xray = { report: report, read: read, spec: toSpec, signals: signals, leaks: leaks, findings: findings, spark: spark, messy: messy, freq: guessFreq, current: null, fmt: fmt, pct: pct,
    _: { values: values, targetOf: targetOf, auc: auc, rng: rng, table: table } };  // for ri-judge.js
})();
