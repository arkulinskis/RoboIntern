# RoboIntern

A field guide to machine-learning models for predicting from historical data, with the Python included. You describe
your data the way it already exists, as a list of columns: paste a header row, mark the target, the time column, series
ids and your key drivers. RoboIntern ranks the models that fit with a visible scoring formula, explains the maths of each,
and writes `train.py`, `predict.py` and `requirements.txt` that you run on your own machine. Nothing runs on the site: it's a
lookup dictionary with a code writer. Built on [Anvil](https://anvil.works).

- **App repo:** github.com/arkulinskis/RoboIntern (branch `master`). Anvil pulls `master`.
- **Live:** https://robointern.com

## What it does

**For everyone (no account needed):**
- **The Lab** (`#lab`): paste a header row or a few rows (CSV, TSV, semicolons, a spreadsheet copy). Types and roles are
  guessed (date → time *t*, sales → target *y*, ids ignored, `store_id` → series *g* when forecasting). Each column gets
  a role (x feature, y target, t time, g series, ∅ ignore), a type, a ★ "key driver" highlight and, when forecasting, a
  "known ahead" tick. Task (forecast / regression / binary / multiclass / **anomaly detection** / **clustering**), frequency
  and horizon, data size, intervals, missing values, **cross-validated tuning** (adds an Optuna search to the code), and a
  draggable **priority simplex** (accuracy / interpretability / speed). The dataset is shown in set
  notation. **§4 Ranking**: every applicable model scored with S(m) = 20·wᵀ(p, q, r) + Σδ, with the adjustments listed.
  **§5 Code**: train.py / predict.py / requirements.txt, highlighted, copy and download, or all three as one **Jupyter
  notebook (.ipynb)**. Nine sample datasets. The draft is kept in the browser.
  **Leak check** (under §2, `RI.leaks`): columns that share the target's stem or sound recorded after the outcome
  (`churn_reason`), entity ids with several rows per customer/patient/machine left out of the split, dates with a
  random split, known-ahead ticks on actual values; each line has one-click fixes (Ignore it, Make it g, Make it t,
  Untick known-ahead) or a dismiss (kept in the browser). Outside forecasting a **g** column keeps each group's rows
  on one side of the holdout and the CV folds. "Ran it?" under §5 opens Read my results.
- **The Atlas** (`#atlas`): 43 models in 11 families, with Figure 1 (the model plane: interpretability × accuracy), and
  for each model its definition, objective (KaTeX), intuition, when to use it, assumptions, complexity, hyperparameters,
  strengths and weaknesses, profile, related models and a live example listing. Plus 18 feature-development recipes,
  9 validation schemes (with fold diagrams, including cross-validated tuning), 17 metrics, a sortable comparison table, and search.
- **The Casebook** (`#cases`): 105 business situations in 10 industries (manufacturing, energy & utilities, retail,
  transport & logistics, healthcare, banking, insurance, telecom, agriculture & food, travel & hospitality). Figure 2
  crosses the industries with the 11 shapes every case reduces to (demand & stock, load & flow, event risk, propensity,
  quality & yield, value & cost, time & duration, triage, outliers & fraud, metric watch, segmentation); click a cell,
  an industry or a shape, or search ("safety stock", "weather"). Each case page: the question, the dataset in set
  notation, §1 the history columns teams already have, §2 **signals beyond history** (e.g. the signed-contract
  pipeline for safety stock, weather forecasts for electricity use) with where to get them and why they help, tick
  them on or off, §3 the models best first with the reason for each, §4 the decision rule (with its formula),
  a caution, §5 feature recipes, validation and metrics (Atlas links), §6 the live code for the picked model with the
  ticked signals, and **Open in the Lab**. It says when the picked model can't read a signal (ETS, STL, seasonal
  naïve). "Same shape, other industries" links show the same maths in other columns. "Outside this book" lists what
  isn't prediction from a table (vision, language, optimisation, RL, causal questions). Atlas model pages list the
  cases that use them (`#cases/model/<slug>`).
- **The Commons** (`#commons`): listings members shared. Search, filter by task and model, sort by newest or most cited.
- **Read my results** (`#results`): paste what train.py printed; a rule-based reader (`client_code/readout.py`, in the
  browser, nothing sent) gives a verdict ("Beats predicting the mean by 23%: usable", "Mostly predicts the majority
  class", "Suspiciously good: run the leak check first") and findings with Atlas links. Try an example; members add a
  summary to their own listing's notes.
- **Leak Hunt** (`#leakhunt`, past days at `#leakhunt/<date>`): a daily three-round puzzle from the Casebook: six column
  chips, one planted leak; the reveal explains the leak type with an Atlas link and the case. Score, streak (browser
  only) and a share line. Cards on the landing page and the notebook.
- Landing page, sign-up, feedback form, Privacy & Terms.

**For members:**
- **Notebook** (`#notebook`, the home page): their listings ("Listing n"), search, ★ star, public filter; their saved
  data descriptions (open in the Lab, delete); a "lemma of the day"; quick starts when empty.
- **Listing page** (`#snippet/<id>`): code tabs, .ipynb export, edit the code in place, edit title/notes/tags, share in or remove from
  the Commons, regenerate from the description, open in the Lab, delete. Others can **fork** a public listing (the
  original's citation count goes up).
- Save a listing or a data description from the Lab.

**For admins** (`#admin`; your admin email (App Secret `admin_emails`) becomes an admin on first sign-in):
- **Overview** (people, listings, shared listings, data descriptions), **Feedback inbox**, **Users**.
- **Commons** moderation: unpublish or delete shared listings.
- **Demo data:** 4 fictional people and 12 shared listings (generated live from their descriptions); remove or reload.

## The generated code

Ten templates in `theme/assets/ri-engine.js`, all run end to end on synthetic data (`tools/testing/codegen`):
- **tab**: scikit-learn pipeline (impute, scale or ordinal/one-hot, TF-IDF for text) + any sklearn/XGBoost/LightGBM/
  CatBoost estimator; time-ordered, group-aware (GroupShuffleSplit + GroupKFold / StratifiedGroupKFold when a **g**
  column is marked) or stratified holdout and CV; baselines; permutation importance; split-conformal or native
  intervals; refit on all data; `predict.py new.csv`.
- **tab-forecast**: one global model over all series with lags, rolling windows, calendar parts, known-ahead drivers
  used as-is and past-only drivers lagged by ≥ horizon; recursive forecasting; MASE vs seasonal naïve.
- **stat** (seasonal naïve, SARIMAX, ETS, Theta), **prophet**, **var**: per series, refit at forecast time.
- **torch** (LSTM, GRU, TCN, Transformer, N-BEATS, TFT): windowed direct multi-horizon network that also sees the known
  future. TFT outputs P10/P50/P90 quantiles (pinball loss); the others get conformal intervals.
- **fm** (Chronos-2, TimesFM 2.5): zero-shot foundation models; train.py only scores the holdout.
- **anom** (isolation forest, LOF, one-class SVM, robust covariance): scores every row, flags the top CONTAMINATION share,
  explains the top rows by robust z-scores, measures against a true/false label if there is one.
- **anomts** (STL residuals): per series, value vs. expected with a robust z-score.
- **clus** (k-means, Gaussian mixture, HDBSCAN, Ward): k by silhouette (BIC for the mixture), profiles in your own columns.

**Cross-validated tuning** (spec `tune`): an Optuna search on the training rows only. Tabular: k-fold / stratified /
time-series CV. Global forecasters and classical models: a rolling-origin backtest. Networks: validation loss.
Anomaly detectors: average precision against the label (only when there is one). Clustering: silhouette.
Zero-shot models and the STL detector have nothing to tune and say so.

## Lifetime access ($34)

One $34 payment unlocks the paid extras for good (branch `lifetime-34`, not deployed yet).

- **Free:** Everything stays free: describing your columns, the ranked models and the Python, saved listings, the Commons and forks, the Atlas, the Casebook and Leak Hunt.
- **Paid:** **Saved data descriptions** (the Lab's "Save description"): `server_code/Notebook.py` `save_dataset` refuses without lifetime access; `client_code/ri.py` `save_dataset` shows the offer. Ones already saved can still be opened and deleted.
- **Off until** the App Secret `stripe_secret_key` is set: until then the app looks and behaves exactly as before (no prices, no locks). Setup: `APP_MAKER/money/lifetime/STRIPE_SETUP.md`.
- Buying: Profile -> "Lifetime access ($34)" (shown only once the gate is on). Admin -> Overview -> "Lifetime sales ($34)" lists purchases (capture, cancel, refund, give free).
- Code: `server_code/Lifetime.py`, `client_code/lifetime.py`, `Dialogs/LifetimeOffer`, `Dialogs/LifetimeSales` (shared, from APP_MAKER/template-forms: don't edit here), `server_code/lifetime_config.py` (this app's free and paid lists), tables `lifetime_purchases` + `app_settings`.

## Setting it up in Anvil (once)

1. In the Anvil editor: **Create app → Clone from GitHub**, and paste `https://github.com/arkulinskis/RoboIntern`.
2. **Users** service: email + password and "Continue with Google", sign-up allowed (already set in `anvil.yaml`; check it).
3. Open the app in the editor. If it shows a **Schema Mismatch** alert, choose **"The schema of the source code is correct"** so Anvil creates the tables.
4. **Run** it and sign up with **your admin email** (App Secret `admin_emails`) straight away (that account becomes the admin).
5. **Publish** (Publish → public URL, or your own domain).

<!-- libraries:start -->
## Libraries and outside services

What this project uses besides its own code. Generated by `APP_MAKER/tools/libraries.py`; to change it, edit `APP_MAKER/libraries/catalog.py` and re-run the script.

| Name | How it gets in | Used here for |
|---|---|---|
| [KaTeX](https://katex.org) 0.16.9 | Loaded from a CDN | Turns maths written in LaTeX (like \frac{a}{b}) into nicely typeset formulas. |
| [YouTube embeds](https://developers.google.com/youtube/player_parameters) | Outside web service | Plays a YouTube video inside the page (the privacy-friendlier youtube-nocookie address). |
| [Google Fonts](https://fonts.google.com) | Loaded from a CDN | JetBrains Mono, STIX Two Text, Source Serif 4 |

**Built into the browser:** localStorage, Clipboard, File downloads (Blob).

**Anvil platform:** Anvil, Anvil Data Tables, Anvil Email, Anvil JS bridge (anvil.js), Anvil Secrets, Anvil Users, Anvil Google service, Anvil HTTP, Anvil timezones (anvil.tz).

**Build and test tools (not shipped):** axe-core, Node.js, Headless Chrome (DevTools Protocol), PyYAML.

<!-- libraries:end -->

## Working on it

See `.claude/skills/robointern/SKILL.md`. In short:

```
python -I tools/check.py --ui                    # syntax, server tests, headless UI tests → ALL CHECKS PASSED
python -I tools/preview/devserver.py 8765        # the app on in-memory data: http://localhost:8765/  (?as=ana#notebook, ?as=admin#admin)
node tools/testing/codegen/cases.js OUT all      # every Casebook case × listed model (run.py runs them too)
node tools/testing/codegen/gen.js OUT            # every model × task listing; then run them with a Python that has the ML libraries:
python tools/testing/codegen/run.py OUT
python tools/deploy.py                           # dry run (needs PyYAML, so no -I)
python tools/deploy.py --push "Message"          # deploy: commit + push to GitHub, Anvil pulls it
```

## Project layout

```
theme/assets/ri-engine.js    Atlas + Casebook data, parser, leak check, recommender, code generator, KaTeX helpers (window.RI)
theme/assets/ri-screens.js   the Lab, the Atlas and the Casebook screens (JavaScript, mounted by Components/Screen)
client_code/Pages/           Landing, Auth, Notebook, Commons, Snippet, Results, LeakHunt, Profile, Admin (+ Lab/Atlas/Cases hosts)
client_code/readout.py       Read my results: parse train.py's printout, findings, verdict (pure Python)
client_code/leakhunt.py      Leak Hunt: the planted-leak bank, the daily puzzle, streaks (pure Python)
server_code/                 Specs.py (spec cleaning), Notebook.py, Commons.py, DemoData.py + the template modules
tools/testing/codegen/       gen.js + run.py: generate and execute every listing; cases.js checks every Casebook case
                             (check.py runs it) and writes its listings for run.py
```
