// Tests the data X-ray (theme/assets/ri-xray.js) and writes listings with their own data for run.py --own.
//   node tools/testing/codegen/xray.js             the checks only (check.py runs this)
//   node tools/testing/codegen/xray.js <outdir>    also writes folders: the messy example, a semicolon file with decimal
//                                                  commas, and made-up rows (RI.makeRows) for every Lab sample
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ROOT = path.resolve(__dirname, '..', '..', '..');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ctx = { console, UI: { esc, ICONS: {}, icon: () => '' }, setInterval, clearInterval, setTimeout, navigator: {}, document: {}, performance, TextDecoder, TextEncoder, Blob, Uint8Array, Set, Map };
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ['ri-engine.js', 'ri-xray.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'theme', 'assets', f), 'utf8'), ctx, { filename: f });
const RI = ctx.RI, W = { acc: 0.4, interp: 0.3, speed: 0.3 };
const file = (name, body) => { const b = new Blob([body]); b.name = name; return b; };
const out = process.argv[2];
function write(dir, spec, slug, data, fresh) {
  if (!out) return;
  const d = path.join(out, dir), files = RI.generate(spec, slug);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'spec.json'), JSON.stringify(RI.cleanSpec(spec), null, 1));
  fs.writeFileSync(path.join(d, 'model.txt'), slug);
  for (const [k, n] of RI.FILES) fs.writeFileSync(path.join(d, n), files[k]);
  fs.writeFileSync(path.join(d, spec.file), data);
  if (fresh) fs.writeFileSync(path.join(d, 'new.csv'), fresh);
}
const drop = (text, name) => { const l = text.trimEnd().split('\n'), h = l[0].split(','), i = h.indexOf(name); return l.slice(0, 40).map(r => { const c = r.match(/("([^"]|"")*"|[^,]*)(,|$)/g).slice(0, h.length).map(x => x.replace(/,$/, '')); c.splice(i, 1); return c.join(','); }).join('\n') + '\n'; };
(async () => {
  const text = RI.xray.messy();
  const p = await RI.xray.read(file('churn.csv', text));
  const s = RI.xray.spec(p, W), ty = Object.fromEntries(s.columns.map(c => [c.name, c.type + '/' + c.role]));
  assert.equal(p.rows, 769); assert.equal(p.dup, 9);
  assert.equal(ty.churned, 'boolean/target', JSON.stringify(ty)); assert.equal(ty.customer_id, 'id/ignore'); assert.equal(ty.yearly_spend, 'numeric/feature');
  assert.equal(s.task, 'binary'); assert.equal(s.read.money.length, 1);
  const lk = RI.xray.leaks(p, s);
  assert.equal(lk.length, 1, JSON.stringify(lk)); assert.equal(lk[0].col, 'exit_survey'); assert.equal(lk[0].level, 'high');
  const f = RI.xray.findings(p, s), titles = f.map(x => x.title).join(' | ');
  for (const want of [/customer_id repeats/, /tenure_months holds -999/, /9 duplicate rows/, /written like money/]) assert.match(titles, want);
  const rep = RI.xray.report(p, s, { '9 duplicate rows': true });
  for (const want of [/^# Data report: churn\.csv/, /\| exit_survey \| categorical \| driver \| 75%/, /`exit_survey` \(likely\)/, /9 duplicate rows\*\* \(dealt with/, /\| customer_id \| id \| left out/]) assert.match(rep, want);
  assert.ok(!/<b>|<code>|&#39;|undefined|NaN/.test(rep), rep);
  if (out) fs.writeFileSync(path.join(out, 'report.md'), rep);
  s.read.na = ['-999']; s.read.dedupe = true;
  s.columns.forEach(c => { if (c.name === 'exit_survey') c.role = 'ignore'; if (c.name === 'customer_id') { c.role = 'group'; c.type = 'categorical'; } });
  write('messy__logreg', s, 'logreg', text, drop(text, 'churned'));
  write('messy__rf', s, 'rf', text, drop(text, 'churned'));
  // semicolons, decimal commas, day-first dates, a cp1252 character
  let eu = 'Straße;Datum;Fläche;Preis\n'; for (let i = 0; i < 300; i++) eu += `Weg ${i % 7};${String(1 + i % 28).padStart(2, '0')}/0${1 + i % 9}/2024;${(40 + i % 50)},5;${900 + (i % 50) * 11},25\n`;
  const q = await RI.xray.read(file('mieten.csv', Buffer.from(eu, 'latin1'))), e = RI.xray.spec(q, W);
  assert.deepEqual(JSON.parse(JSON.stringify(e.read)), { sep: ';', dec: ',', enc: 'cp1252', dayfirst: true });
  assert.ok(q.columns[2].type === 'numeric' && q.columns[1].type === 'datetime' && q.columns[0].name === 'Straße');
  assert.ok(RI.xray.leaks(q, Object.assign(e, { task: 'regression' })).some(x => x.col === 'Fläche'), 'a copy of y in other units is a leak');
  e.columns.forEach(c => { if (c.name === 'Preis') c.role = 'target'; else if (c.name === 'Datum') c.role = 'time'; else c.role = 'feature'; }); e.task = 'regression';
  if (out) { const d = path.join(out, 'eu__ridge'), g = RI.generate(e, 'ridge'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'spec.json'), JSON.stringify(e)); fs.writeFileSync(path.join(d, 'model.txt'), 'ridge'); for (const [k, n] of RI.FILES) fs.writeFileSync(path.join(d, n), g[k]); fs.writeFileSync(path.join(d, 'mieten.csv'), Buffer.from(eu, 'latin1')); fs.writeFileSync(path.join(d, 'new.csv'), Buffer.from(eu.split('\n').slice(0, 20).join('\n') + '\n', 'latin1')); }
  // quotes, newlines inside quotes, short rows
  const t = await RI.xray.read(file('q.csv', 'a,b\r\n"x, ""y""\nz",1\r\n3\r\n')); assert.equal(t.rows, 2); assert.equal(t.ragged, 1); assert.equal(t.sample[0][0], 'x, "y"\nz');
  // no false alarms on noise: made-up rows never look like a leak
  for (const smp of RI.SAMPLES) {
    const pr = RI.parse(smp.text); pr.columns.forEach(c => smp.tweak && smp.tweak(c));
    const sp = RI.cleanSpec({ columns: pr.columns, task: smp.task, freq: smp.freq, horizon: smp.horizon, rows: 's', weights: W, file: smp.key + '.csv', read: pr.delim === ';' ? { sep: ';' } : null });
    const mk = RI.makeRows(sp), pp = await RI.xray.read(file('x.csv', mk.data));
    assert.equal(pp.rows, mk.rows); assert.equal(pp.columns.length, sp.columns.length);
    assert.equal(RI.xray.leaks(pp, sp).filter(x => x.level === 'high').length, 0, smp.key);
    const slug = { forecast: 'ridge', regression: 'hgb', binary: 'logreg', multiclass: 'rf', anomaly: 'iforest', cluster: 'kmeans' }[smp.task];
    if (!(smp.key === 'latency')) write('made_' + smp.key + '__' + slug, sp, slug, mk.data, mk.fresh);
  }
  // the zip opens (checked by python's zipfile in run.py --own)
  if (out) fs.writeFileSync(path.join(out, 'test.zip'), Buffer.from(await RI.zip([{ name: 'train.py', text: 'print("é")\n' }, { name: 'b/new.csv', text: 'a\n' }]).arrayBuffer()));
  const big = 'id,a,b,y\n' + Array.from({ length: 200000 }, (_, i) => `${i},${i * 7 % 1000},${i % 13},${i % 2}`).join('\n'), t0 = Date.now();
  await RI.xray.read(file('big.csv', big));
  console.log('xray OK (200,000 rows read in ' + (Date.now() - t0) + ' ms)');
})().catch(e => { console.error('xray FAILED', e); process.exit(1); });
