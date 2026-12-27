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
    // a class with one closed task and three students, an entry in the weekly challenge and a model card
    const k = await UI.api('class_make', 'Statistics 2'), t = await UI.api('class_task_add', k.id, { title: 'Will they come back?', note: 'Pick a model and leave out what does not belong.', source: { kind: 'ours', key: 'gym' }, closes: new Date(Date.now() + 864e5).toISOString() });
    const code = (await UI.api('class_open', k.id)).code, picks = [['logreg', 12], ['lgbm', 9], ['logreg', 15]];
    let seat = null;
    for (const p of picks) {
      const names = (await UI.api('class_look', code)).names; seat = (await UI.api('class_join', code, names[0], '')).seat;
      await UI.api('class_hand_in', seat, t.id, { task: 'binary', model: p[0], metric: '', target: '', ignored: [], gain: p[1] }, 'It is easy to explain.');
    }
    await UI.api('class_task_time', t.id, null);
    UI.store.set('ri-classes', JSON.stringify([seat]));
    const now = await UI.api('challenge_now'), f = await UI.api('challenge_files', 'now'), q = JSON.parse(await RI.quickGuess(f.train, f.new, JSON.stringify(now.data)));
    await UI.api('challenge_enter', now.week, now.names[0], q.values, { what: 'What the next one will be, guessed from what we know before', column: now.columns[1], why: 'It moves the answer more than the rest', left: 'Nothing, every column is known before', own: now.lazy.error / 2, wrong: 'On days that look like no other day' });
    const card = await UI.api('card_save', null, { title: 'Bakery demand by store', purpose: 'Says how much to bake tomorrow in each store.', limits: 'Holidays it has never seen.', model: 'LightGBM', task: 'Forecast', data: '1,840 rows', results: [{ label: 'Typical miss', value: '11.8', note: 'the lazy guess misses by 14.6' }] });
    window.UI_READY = false; location.hash = '#cases';   // leave the notebook, so that it draws again with the listings
    await until(() => window.UI_READY, 'cases');
    window.SEED = { home: '#notebook', listing: '#snippet/' + ids[0], class: '#class/' + k.id, join: '#join/' + code, card: '#card/' + card.token };
    return window.SEED;
  } catch (e) {
    return { error: String(e && e.message || e) };
  }
})();
