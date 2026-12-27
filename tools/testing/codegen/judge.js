// Tests theme/assets/ri-judge.js: the size rule, "about your pick", the metric from a cost, and the race in the browser.
//   node tools/testing/codegen/judge.js         the checks only (check.py runs this)
//   node tools/testing/codegen/judge.js -v      also prints what each sample says
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ROOT = path.resolve(__dirname, '..', '..', '..'), loud = process.argv[2] === '-v';
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ctx = { console, UI: { esc, ICONS: {}, icon: () => '' }, setInterval, clearInterval, setTimeout, navigator: {}, document: {}, performance, TextDecoder, TextEncoder, Blob, Uint8Array, Float64Array, Int32Array, Set, Map, Intl };
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ['ri-engine.js', 'ri-xray.js', 'ri-judge.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'theme', 'assets', f), 'utf8'), ctx, { filename: f });
const RI = ctx.RI, W = { acc: 0.4, interp: 0.3, speed: 0.3 };
const file = (name, body) => { const b = new Blob([body]); b.name = name; return b; };
const say = (...a) => loud && console.log(...a);
const words = r => { const t = JSON.stringify(r); assert.ok(!/undefined|NaN|null values|Infinity|[\u2013\u2014]/.test(t), t); };
(async () => {
  for (const smp of RI.SAMPLES) {
    const pr = RI.parse(smp.text); pr.columns.forEach(c => smp.tweak && smp.tweak(c));
    const spec = RI.cleanSpec({ columns: pr.columns, task: smp.task, freq: smp.freq, horizon: smp.horizon, rows: 's', weights: W, file: smp.key + '.csv' }), p = await RI.xray.read(file('s.csv', RI.makeRows(spec).data));
    say('\n== ' + smp.key + ' ' + spec.task);
    const recs = RI.recommend(spec), size = RI.sizeUp(spec, p, recs[0].model.slug), bare = RI.sizeUp(spec, null, recs[0].model.slug);
    assert.ok(size && bare); words(size); words(bare); say(size.level, '|', size.title, '|', size.text); say('  bare', bare.level, '|', bare.text);
    for (const m of RI.MODELS) { const e = RI.explainPick(spec, m.slug, p), e0 = RI.explainPick(spec, m.slug, null); words(e); words(e0); if (e.verdict !== 'task') say('  ' + m.slug.padEnd(10), String(e.rank).padEnd(3), e.verdict, '|', e.text, '|', e.points.join(' // ').replace(/<.?code>/g, "'"), '|', e.better ? e.better.name + ': ' + e.better.why : ''); }
    const top = RI.explainPick(spec, recs[0].model.slug, p); assert.ok(top.verdict !== 'task');
    const t0 = performance.now(), race = await RI.race(p, spec); if (race) { words(race); say('  race', Math.round(performance.now() - t0) + ' ms', race.rows ? race.rows.map(r => r.who + ' ' + r.mean.toFixed(3)).join(' · ') + ' gain ' + race.gain.mean.toFixed(3) : JSON.stringify(race)); }
    const jt = RI.judgeText(spec, p); if (jt) { words(jt); say('  metric', jt.metric, '|', jt.why); }
  }
  // a bent column, a straight line, and a cost
  const r = RI.xray._.rng(3); let csv = 'x,noise,y\n', c2 = 'x,noise,bad\n';
  for (let i = 0; i < 1200; i++) { const x = r() * 6 - 3, n = r(), y = x * x + r() * 0.8; csv += `${x.toFixed(3)},${n.toFixed(3)},${y.toFixed(3)}\n`; c2 += `${x.toFixed(3)},${n.toFixed(3)},${r() < 1 / (1 + Math.exp(3 - 2 * x)) ? 'yes' : 'no'}\n`; }
  let p = await RI.xray.read(file('bent.csv', csv)), s = RI.xray.spec(p, W);
  s = RI.cleanSpec(Object.assign(s, { task: 'regression', columns: s.columns.map(c => Object.assign(c, { role: c.name === 'y' ? 'target' : 'feature' })) }));
  const bent = RI.explainPick(s, 'linreg', p); say(bent); assert.match(bent.points[0], /<code>x<\/code> bends/);
  let race = await RI.race(p, s); say(race.rows, race.gain); assert.ok(race.rows.find(x => x.who === 'Small trees').mean < race.rows.find(x => x.who === 'Straight lines').mean * 0.5); assert.ok(race.gain.mean > 0.7);
  p = await RI.xray.read(file('c.csv', c2)); s = RI.xray.spec(p, W);
  s = RI.cleanSpec(Object.assign(s, { task: 'binary', judge: { fp: 1, fn: 10 }, columns: s.columns.map(c => Object.assign(c, { role: c.name === 'bad' ? 'target' : 'feature' })) }));
  const j = RI.judgeText(s, p); say(j); assert.match(j.why, /10 times/); assert.ok(Math.abs(j.cut - 1 / 11) < 1e-9);
  race = await RI.race(p, s); say(race.rows, race.gain); assert.equal(race.kind, 'cost'); assert.ok(race.gain.mean > 0.1);
  // too small: 60 rows, 8 rare
  let small = 'a,b,c,ok\n'; for (let i = 0; i < 60; i++) small += `${(r() * 9).toFixed(2)},${(r() * 9).toFixed(2)},${(r() * 9).toFixed(2)},${i % 8 ? 'yes' : 'no'}\n`;
  p = await RI.xray.read(file('s.csv', small)); s = RI.xray.spec(p, W); s = RI.cleanSpec(Object.assign(s, { task: 'binary', columns: s.columns.map(c => Object.assign(c, { role: c.name === 'ok' ? 'target' : 'feature' })) }));
  const z = RI.sizeUp(s, p, 'logreg'); say(z); assert.equal(z.level, 'short'); assert.equal(z.have, 8); assert.deepEqual([...z.need], [30, 150]);
  console.log('ok: size, pick, metric and race');
})().catch(e => { console.error(e); process.exit(1); });
