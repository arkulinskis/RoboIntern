/* For screenshots of member pages: sign up a fresh account and add one item. Resolves to window.SEED.
   Extend it so every member page has something to show (the app's own main objects). */
(async function () {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, what, ms) {
    const end = Date.now() + (ms || 30000);
    while (Date.now() < end) { try { const v = fn(); if (v) return v; } catch (e) {} await sleep(150); }
    throw new Error('timed out waiting for: ' + what);
  }
  const $ = (s) => document.querySelector(s), $$ = (s) => Array.from(document.querySelectorAll(s));
  function type(input, value) {
    input.focus(); input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  try {
    if (location.hash !== '#auth/signup') window.UI_READY = false;
    location.hash = '#auth/signup';
    await until(() => window.UI_READY && $$('.au-card input').length >= 3, 'sign-up');
    const inputs = $$('.au-card input[type=text], .au-card input[type=email], .au-card input[type=password]');
    type(inputs[0], 'Sam Rivera'); type(inputs[1], 'shots' + Date.now() + '@example.com'); type(inputs[2], 'Hb-' + Math.random().toString(36).slice(2) + '-Kq7');
    const tick = $('.au-card input[type=checkbox]'); if (tick && !tick.checked) tick.click();
    $$('.anvil-role-btn-block button').find((b) => /Create account/.test(b.textContent)).click();
    await until(() => !location.hash.startsWith('#auth') && window.UI_READY && UI.me, 'signed in', 60000);
    const S = RI.SAMPLES, ids = [];   // two saved listings and a data description, made by the real engine
    for (const [i, slug, title] of [[0, 'lgbm', 'Bakery demand by store'], [1, 'logreg', 'Who leaves next month']]) {
      const s = S[i], p = RI.parse(s.text);
      p.columns.forEach((c) => { if (s.tweak) s.tweak(c); });
      const spec = RI.cleanSpec({ columns: p.columns, task: s.task, freq: s.freq, horizon: s.horizon, rows: s.rows, weights: { acc: 0.5, interp: 0.25, speed: 0.25 }, file: s.key + '.csv' });
      const r = await UI.api('save_snippet', null, { title: title, model: slug, task: spec.task, spec: spec, files: RI.generate(spec, slug), notes: 'Made by the screenshot seed.', tags: ['demo'], starred: i === 0, is_public: false });
      if (!r || !r.snippet) throw new Error('save_snippet: ' + JSON.stringify(r)); ids.push(r.snippet.id);
      if (!i) await UI.api('save_dataset', null, 'Store sales', spec);
    }
    window.UI_READY = false; location.hash = '#cases';   // leave the notebook, so that it draws again with the listings
    await until(() => window.UI_READY, 'cases');
    window.SEED = { home: '#notebook', listing: '#snippet/' + ids[0] };
    return window.SEED;
  } catch (e) {
    return { error: String(e && e.message || e) };
  }
})();
