// The numbers in the lesson answers (server_code/Lessons.py) against the Lab's own code, and the first entry of the weekly
// challenge for every dataset. python tools/testing/codegen/lessons.py writes the files and runs this.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ROOT = path.resolve(__dirname, '..', '..', '..'), dir = process.argv[2];
const ctx = { console, UI: { esc: String, ICONS: {}, icon: () => '' }, setInterval, clearInterval, setTimeout, navigator: {}, document: {}, performance, TextDecoder, TextEncoder, Blob, Uint8Array, Float64Array, Int32Array };
ctx.window = ctx; vm.createContext(ctx);
for (const f of ['ri-engine.js', 'ri-xray.js', 'ri-judge.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'theme', 'assets', f), 'utf8'), ctx);
const RI = ctx.RI, W = { acc: 0.5, interp: 0.25, speed: 0.25 }, near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, a + ' is not about ' + b);
async function open(key, target) {
  const b = new Blob([fs.readFileSync(path.join(dir, key + '.csv'))]); b.name = key + '.csv';
  const p = await RI.xray.read(b), s = RI.xray.spec(p, W);
  s.columns.forEach(c => { if (c.name === target) c.role = 'target'; else if (c.role === 'target') c.role = 'feature'; }); s.task = 'binary';
  const y = p.sample.map(r => r[p.head.indexOf(target)]);
  return { p, s, yes: y.filter(v => v === 'yes').length };
}
const of = (r, who) => r.rows.find(x => x.who === who);
(async () => {
  let o = await open('parcels', 'damaged'), r = await RI.race(o.p, o.s);
  assert.equal(o.p.rows, 900); assert.equal(o.yes, 107); near(of(r, 'Straight lines').mean, 0.97, 0.006); near(of(r, 'One column').mean, 0.96, 0.006); near(of(r, 'Small trees').mean, 0.95, 0.006);
  assert.equal(RI.xray.leaks(o.p, o.s)[0].col, 'claim_number');
  o.s.columns.forEach(c => { if (c.name === 'claim_number') c.role = 'ignore'; }); r = await RI.race(o.p, o.s); near(of(r, 'Straight lines').mean, 0.81, 0.006); assert.equal(r.gain.who, 'Straight lines');
  o = await open('bikes', 'returned_late'); assert.equal(o.p.rows, 600); assert.equal(o.yes, 160);
  for (const [fp, fn, lazy, best, who] of [[1, 1, 26.7, 19.8, 'Straight lines'], [1, 4, 73.3, 47.5, 'Small trees'], [1, 10, 73.3, 65, 'Small trees'], [4, 1, 26.7, 25.7, 'Small trees']]) { o.s.judge = { fp, fn }; r = await RI.race(o.p, o.s); near(r.rows[0].mean, lazy, 0.06); near(of(r, who).mean, best, 0.06); assert.equal(r.gain.who, who); }
  near(r.gain.mean, 0.04, 0.005); near(r.gain.low, -0.09, 0.006); near(r.gain.top, 0.13, 0.006);
  o = await open('orchard', 'frost_damage'); assert.equal(o.p.rows, 160); assert.equal(o.yes, 33); r = await RI.race(o.p, o.s);
  near(of(r, 'One column').mean, 0.85, 0.006); near(of(r, 'Straight lines').mean, 0.90, 0.006); near(of(r, 'Small trees').mean, 0.85, 0.006); near(of(r, 'Straight lines').sd, 0.04, 0.005);
  const z = RI.sizeUp(o.s, o.p, 'logreg'); assert.deepEqual([...z.need], [60, 300]); assert.equal(z.level, 'short'); assert.equal(RI.explainPick(o.s, 'logreg', o.p).verdict, 'fine'); assert.equal(RI.explainPick(o.s, 'mlp', o.p).verdict, 'poor');
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')), out = {};
  for (const m of meta) out[m.key] = JSON.parse(await RI.quickGuess(fs.readFileSync(path.join(dir, 'w_' + m.key + '.csv'), 'utf8'), fs.readFileSync(path.join(dir, 'n_' + m.key + '.csv'), 'utf8'), JSON.stringify(m)));
  fs.writeFileSync(path.join(dir, 'guesses.json'), JSON.stringify(out));
})().catch(e => { console.error(e); process.exit(1); });
