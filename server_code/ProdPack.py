"""The production pack: five files that sit next to train.py and predict.py and keep a model honest after launch.

    guard.py         learns a contract from the training file, then checks every new file against it
    safe_predict.py  guard first, predict second; every row gets a plain "guard" note
    monitor.py       has the data drifted? PSI per column, with a noise floor for small files (forecasts: were they right?)
    self_test.py     breaks a good file on purpose and proves that the guard notices
    RUNBOOK.md       what to run when, what the exit codes mean, when to train again

Written on the server from the data description only (column names, types, roles; never values), so the paid check is real:
make_pack needs Lifetime.unlocked. pack_preview tells anyone what their own pack would check. The Python below is what the
buyer runs: standard library + numpy + pandas. tools/testing/codegen/run.py --own --pack runs it on real files.
"""
import json

import anvil.server

from . import common as C
from . import Lifetime
from . import Specs

FEATURE = "Production pack"
SERIES_MODELS = ("stl",)  # listings that refit on whatever history they are given (no row by row predictions)

CONFIG = '''DATA = %(data)s          # the file the model was trained on
READ = %(read)s
DECIMAL_COMMA = %(dec)s
DAY_FIRST = %(dayfirst)s
TASK = %(task)s
TARGET = %(target)s
TIME = %(time)s
GROUPS = %(groups)s
NUMERIC = %(num)s
BOOLEAN = %(bool)s
CATEGORICAL = %(cat)s
TEXT = %(text)s
DATES = %(dates)s
KNOWN = %(known)s  # known ahead: a future.csv has to bring these
'''

GUARD = '''"""Guard: does a new file still look like the data the model learned from?

    python guard.py learn          once after every train.py: reads the training file -> contract.json
    python guard.py check new.csv  checks a file (exit code 0 = fine, 1 = some rows flagged, 2 = do not use it)

contract.json holds summaries (ranges, category names, shares), so keep it as private as the training file.
Written by RoboIntern. Read it, run it, change it: it is yours.
"""
import difflib
import json
import sys
import warnings

import numpy as np
import pandas as pd

@@CONFIG@@
CONTRACT = "contract.json"
WIDEN = 0.25          # a number may lie this far outside the training range (as a share of that range) before it is flagged
MAX_FLAGGED = 0.20    # more flagged rows than this share and the whole file is refused
MAX_CATEGORIES = 500  # above this a new category is normal, so it is not flagged
TRUE_FALSE = {"1", "1.0", "true", "t", "yes", "y", "0", "0.0", "false", "f", "no", "n"}
FORECAST = TASK == "forecast"


def read_table(path):
    """Every cell as text, so that nothing is repaired silently before it has been checked."""
    df = pd.read_csv(path, dtype=str, **READ)
    df.columns = [str(c) for c in df.columns]
    return df


def to_number(s):
    s = s.astype("string").str.strip()
    if DECIMAL_COMMA:
        s = s.str.replace(".", "", regex=False).str.replace(",", ".", regex=False)
    return pd.to_numeric(s.str.replace(r"[$\\u20ac\\u00a3\\u00a5%, ]", "", regex=True), errors="coerce").astype(float)


def to_date(s):
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")  # pandas warns about words among the dates; they are reported here instead
        return pd.to_datetime(s, errors="coerce", dayfirst=DAY_FIRST)


def kind_of(c):
    if c in NUMERIC:
        return "number"
    if c in BOOLEAN:
        return "true/false"
    if c in TEXT:
        return "text"
    if c in DATES or c == TIME:
        return "date"
    return "category"


def columns():
    """The columns the model reads. The target only counts when the past of it is an input (forecasts)."""
    cols = ([TIME] if TIME else []) + (GROUPS if FORECAST else []) + NUMERIC + BOOLEAN + CATEGORICAL + TEXT + DATES
    if FORECAST and TARGET not in cols:
        cols.append(TARGET)
    return list(dict.fromkeys(cols))


def is_number(c):
    return kind_of(c) == "number" or (FORECAST and c == TARGET)


def bins_of(s, info):
    """Which bin of the contract each value falls in (blank is a bin of its own). monitor.py compares these."""
    if info["kind"] == "number":
        x = to_number(s)
        b = pd.Series(np.searchsorted(info["edges"], x.to_numpy(), side="right"), index=s.index).astype(str)
        return b.where(x.notna(), "blank")
    if info["kind"] == "true/false":
        low = s.astype("string").str.strip().str.lower()
        yes = low.isin(["1", "1.0", "true", "t", "yes", "y"])
        return pd.Series(np.where(low.isna(), "blank", np.where(yes, "true", "false")), index=s.index)
    b = s.astype("string").str.strip()
    return b.where(b.isin(list(info["values"])), "other").where(s.notna(), "blank").astype(str)


def learn(path=DATA):
    df = read_table(path)
    gone = [c for c in columns() if c not in df]
    if gone:
        sys.exit(f"{path} has no column {gone}: guard.py was written for another file")
    out = {"file": path, "rows": len(df), "columns": {}}
    for c in columns():
        s, info = df[c], {"kind": "number" if is_number(c) else kind_of(c)}
        info["blank"] = float(s.isna().mean())
        if info["kind"] == "number":
            x = to_number(s).dropna()
            if x.empty:
                sys.exit(f"{c} holds no numbers in {path}")
            q = np.unique(np.quantile(x, np.arange(0.1, 1.0, 0.1)))
            info.update(min=float(x.min()), max=float(x.max()), p01=float(x.quantile(0.01)), p50=float(x.median()),
                        p99=float(x.quantile(0.99)), edges=[float(v) for v in q])
        elif info["kind"] == "date":
            t = to_date(s).dropna()
            if t.empty:
                sys.exit(f"{c} holds no dates in {path}")
            info.update(first=str(t.min()), last=str(t.max()))
        elif info["kind"] == "category":
            v = s.dropna().astype(str).str.strip().value_counts(normalize=True)
            info.update(values={k: float(x) for k, x in v.head(MAX_CATEGORIES).items()}, open=len(v) > MAX_CATEGORIES)
        if info["kind"] in ("number", "true/false", "category"):
            info["shares"] = {k: float(v) for k, v in bins_of(s, info).value_counts(normalize=True).items()}
        out["columns"][c] = info
    with open(CONTRACT, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=1, ensure_ascii=False)
    print(f"Learned {len(out['columns'])} columns from {len(df):,} rows of {path} -> {CONTRACT}")
    return out


def contract():
    try:
        with open(CONTRACT, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        sys.exit(f"{CONTRACT} is missing. Run: python guard.py learn")


def check(df, rules, need=None):
    """-> (stops, notes, flags). stops: reasons not to use the file. notes: worth knowing. flags: one text per row, '' = fine."""
    need = columns() if need is None else need
    stops, notes, why = [], [], [[] for _ in range(len(df))]
    if not len(df):
        return ["the file has no rows"], notes, []

    def flag(mask, column, text):
        rows = np.flatnonzero(np.asarray(mask, dtype=bool))
        for i in rows:
            why[i].append(text(i) if callable(text) else text)
        if len(rows):
            notes.append(f"{column}: {len(rows):,} row(s), for example row {rows[0] + 2} of the file: {why[rows[0]][-1]}")

    for c in need:
        if c not in df:
            near = difflib.get_close_matches(c, [x for x in df.columns if x not in rules["columns"]], 1, 0.6)
            stops.append(f"column {c} is missing" + (f" (is {near[0]!r} the same thing?)" if near else ""))
    extra = [c for c in df.columns if c not in rules["columns"] and c not in GROUPS and c != TARGET]
    if extra:
        notes.append(f"{len(extra)} column(s) the model does not use: {extra[:6]}")
    for c, info in rules["columns"].items():
        if c not in df:
            continue
        s, blank = df[c], df[c].isna()
        if blank.all():
            stops.append(f"column {c} is completely blank")
            continue
        if info["blank"] == 0:
            flag(blank, c, f"{c} is blank, but it never was in training")
        if info["kind"] == "number":
            x = to_number(s)
            flag(x.isna() & ~blank, c, lambda i: f"{c} = {s.iloc[i]!r} is not a number")
            room = WIDEN * (info["max"] - info["min"] or abs(info["max"]) or 1.0)
            lo, hi = info["min"] - room, info["max"] + room
            flag((x < lo) | (x > hi), c, lambda i: f"{c} = {s.iloc[i]} is outside {info['min']:,.6g} to {info['max']:,.6g}")
            if x.notna().sum() >= 20 and not info["p01"] <= x.median() <= info["p99"]:
                stops.append(f"{c} has moved as a whole: typical value {x.median():,.4g}, in training {info['p50']:,.4g}. Did the unit change?")
        elif info["kind"] == "true/false":
            flag(~s.astype("string").str.strip().str.lower().isin(TRUE_FALSE) & ~blank, c, lambda i: f"{c} = {s.iloc[i]!r} is not true or false")
        elif info["kind"] == "date":
            t, a, b = to_date(s), pd.Timestamp(info["first"]), pd.Timestamp(info["last"])
            flag(t.isna() & ~blank, c, lambda i: f"{c} = {s.iloc[i]!r} is not a date")
            room = max(b - a, pd.Timedelta(days=1830))
            t = t.dt.tz_localize(None) if getattr(t.dt, "tz", None) is not None else t
            a, b = a.tz_localize(None), b.tz_localize(None)
            flag((t < a - room) | (t > b + room), c, lambda i: f"{c} = {s.iloc[i]} is years away from the training dates")
        elif info["kind"] == "category" and not info["open"]:
            known = list(info["values"])
            lower = {k.lower(): k for k in known}

            def text(i, c=c, known=known, lower=lower, s=s):
                v = str(s.iloc[i]).strip()
                near = [lower[v.lower()]] if v.lower() in lower else difflib.get_close_matches(v, known, 1, 0.75)
                return f"{c} = {v!r} was never seen in training" + (f" (did you mean {near[0]!r}?)" if near else "")
            flag(~s.astype("string").str.strip().isin(known) & ~blank, c, text)
    flags = ["; ".join(w) for w in why]
    share = np.mean([bool(f) for f in flags])
    if share > MAX_FLAGGED and len(df) >= 10:
        stops.append(f"{share:.0%} of the rows are flagged (the limit is {MAX_FLAGGED:.0%}, see MAX_FLAGGED)")
    same = int(df.duplicated().sum())
    if same:
        notes.append(f"{same:,} duplicate row(s)")
    return stops, notes, flags


def report(path, stops, notes, flags):
    bad = sum(bool(f) for f in flags)
    print(f"{path}: {len(flags):,} rows, {bad:,} flagged")
    for n in notes:
        print("  note  " + n)
    for s in stops:
        print("  STOP  " + s)
    print("  -> " + ("do not use this file" if stops else "usable, look at the flagged rows" if bad else "looks like the training data"))
    return 2 if stops else 1 if bad else 0


if __name__ == "__main__":
    if sys.argv[1:2] == ["learn"]:
        learn(*sys.argv[2:3])
    elif sys.argv[1:2] == ["check"] and len(sys.argv) > 2:
        sys.exit(report(sys.argv[2], *check(read_table(sys.argv[2]), contract())))
    else:
        sys.exit("usage: python guard.py learn   |   python guard.py check new.csv")
'''

SAFE_ROWS = '''"""Safe predictions: the guard first, the model second.

    python safe_predict.py new.csv [predictions.csv]   exit code 0 = done, 1 = done with flagged rows, 2 = refused
    python safe_predict.py new.csv --force             predict even though the guard says stop

predictions.csv is the usual output of predict.py plus one column, guard: "ok", or what is odd about that row.
"""
import sys

import pandas as pd

import guard
import predict


def main(path, out="predictions.csv", force=False):
    raw = guard.read_table(path)
    stops, notes, flags = guard.check(raw, guard.contract())
    code = guard.report(path, stops, notes, flags)
    if stops and (not force or any("is missing" in s for s in stops)):
        print("Refused: nothing was predicted." + ("" if force else " Fix the file, or add --force if you are sure."))
        return 2
    predict.main(path, out)
    result = pd.read_csv(out)
    if len(result) != len(flags):
        sys.exit(f"{out} has {len(result):,} rows but {path} has {len(flags):,}: the guard notes cannot be matched to rows")
    result["guard"] = [f or "ok" for f in flags]
    result.to_csv(out, index=False)
    print(f"Added the guard column to {out}")
    return code


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--force"]
    if not args:
        sys.exit("usage: python safe_predict.py new.csv [predictions.csv] [--force]")
    sys.exit(main(*args[:2], force="--force" in sys.argv))
'''

SAFE_FORECAST = '''"""Safe forecasts: check the history (and future.csv, if you have one), then forecast, then keep a dated copy.

    python safe_predict.py                              history = the training file, brought up to date
    python safe_predict.py history.csv [future.csv]     exit code 0 = done, 1 = done with flagged rows, 2 = refused
    python safe_predict.py history.csv --force          forecast even though the guard says stop

Every forecast is also saved in the folder forecasts/, so monitor.py can check it once the real values are in.
"""
import datetime as dt
import pathlib
import shutil
import sys

import pandas as pd

import guard
import predict


def time_checks(df):
    """Gaps, repeated periods and stale data: a lag model trips over all three without a word."""
    stops, notes = [], []
    t = guard.to_date(df[guard.TIME])
    keys = [df[g].astype(str) for g in guard.GROUPS] or [pd.Series("all", index=df.index)]
    same = int(pd.concat(keys + [t.rename("_t")], axis=1).duplicated().sum())
    if same:
        stops.append(f"{same:,} row(s) repeat a {guard.TIME}" + (" within one series" if guard.GROUPS else ""))
    late = []
    for name, s in t.groupby(keys):
        s = s.dropna().drop_duplicates().sort_values()
        if len(s) < 3:
            notes.append(f"series {name}: only {len(s)} period(s)")
            continue
        step = s.diff().median()
        holes = int((s.diff().iloc[1:] > 1.6 * step).sum())
        if holes:
            notes.append(f"series {name}: {holes} gap(s) in time")
        if t.max() - s.iloc[-1] > 3 * step:
            late.append(str(name))
    if late:
        notes.append(f"{len(late)} series stop earlier than the rest: {late[:5]}")
    return stops, notes


def main(history=guard.DATA, future=None, force=False):
    rules, code = guard.contract(), 0
    for path, need in ((history, None), (future, [guard.TIME] + guard.GROUPS + guard.KNOWN)):
        if path is None:
            continue
        df = guard.read_table(path)
        stops, notes, flags = guard.check(df, rules, need)
        if path == history and guard.TIME in df and len(df):
            more = time_checks(df)
            stops, notes = stops + more[0], notes + more[1]
        code = max(code, guard.report(path, stops, notes, flags))
        if stops and (not force or any("is missing" in s for s in stops)):
            print("Refused: nothing was forecast." + ("" if force else " Fix the file, or add --force if you are sure."))
            return 2
    predict.main(history, future)
    pathlib.Path("forecasts").mkdir(exist_ok=True)
    keep = pathlib.Path("forecasts") / f"forecast_{dt.datetime.now():%Y-%m-%d_%H%M%S}.csv"
    shutil.copy("forecast.csv", keep)
    print(f"Kept a copy: {keep}")
    return min(code, 1)


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--force"]
    sys.exit(main(*args[:2], force="--force" in sys.argv))
'''

SAFE_SERIES = '''"""Safe scoring: the guard first, then the detector.

    python safe_predict.py recent.csv [predictions.csv]   exit code 0 = done, 1 = done with flagged rows, 2 = refused
    python safe_predict.py recent.csv --force             score even though the guard says stop
"""
import sys

import guard
import predict


def main(path, out="predictions.csv", force=False):
    stops, notes, flags = guard.check(guard.read_table(path), guard.contract())
    code = guard.report(path, stops, notes, flags)
    if stops and (not force or any("is missing" in s for s in stops)):
        print("Refused: nothing was scored." + ("" if force else " Fix the file, or add --force if you are sure."))
        return 2
    predict.main(path, out)
    return min(code, 1)


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--force"]
    if not args:
        sys.exit("usage: python safe_predict.py recent.csv [predictions.csv] [--force]")
    sys.exit(main(*args[:2], force="--force" in sys.argv))
'''

MONITOR_ROWS = '''"""Monitor: has the world moved since training?

    python monitor.py new.csv [predictions.csv]    -> a table here, drift_report.html, one line in monitor_log.csv
                                                   exit code 0 = steady, 1 = something drifted (use it in a scheduled job)

PSI (population stability index) compares the shares of each column's bins with training: under 0.1 is steady, over 0.25
is drift. Those limits ignore sample size, so small files ring false alarms. Here a column only counts as drifted when
its PSI is also above what chance alone would give for this many rows (99.9% of the time).
"""
import csv
import datetime as dt
import html
import json
import os
import sys

import numpy as np
import pandas as pd

import guard

WATCH, DRIFT = 0.10, 0.25
FIRST = "first_predictions.json"  # the predictions of the first run: later runs are compared with them


def psi(old, new, n_old, n_new):
    """-> (psi, the psi that chance alone reaches once in 1,000 files). old, new: {bin: share}."""
    bins = sorted(set(old) | set(new))
    a = np.array([old.get(b, 0.0) * n_old + 0.5 for b in bins]) / (n_old + 0.5 * len(bins))
    b = np.array([new.get(b, 0.0) * n_new + 0.5 for b in bins]) / (n_new + 0.5 * len(bins))
    k = max(len(bins) - 1, 1)
    chi2 = k * (1 - 2 / (9 * k) + 3.0902 * np.sqrt(2 / (9 * k))) ** 3  # Wilson-Hilferty, 99.9%
    return float(np.sum((b - a) * np.log(b / a))), float(chi2 * (1 / n_old + 1 / n_new))


def verdict(value, noise):
    if value < WATCH:
        return "steady"
    if value <= noise:
        return "steady (within chance)"
    return "DRIFT" if value >= DRIFT else "watch"


def biggest_move(old, new):
    k = max(set(old) | set(new), key=lambda b: abs(new.get(b, 0) - old.get(b, 0)))
    return k, old.get(k, 0.0), new.get(k, 0.0)


def bin_name(info, b):
    if b in ("blank", "other") or info["kind"] != "number":
        return {"other": "values never seen"}.get(b, b)
    e, i = info["edges"], int(b)
    return f"under {e[0]:,.4g}" if i == 0 else f"{e[-1]:,.4g} and up" if i == len(e) else f"{e[i - 1]:,.4g} to {e[i]:,.4g}"


def check_predictions(path):
    """Compare the predictions with those of the first run (kept in first_predictions.json)."""
    df = pd.read_csv(path)
    col = next((c for c in ("prediction", "anomaly_score", "cluster") if c in df), None)
    if col is None:
        print(f"{path} has no prediction column")
        return None
    s = df[col]
    if not os.path.exists(FIRST):
        numeric = col != "cluster" and pd.api.types.is_numeric_dtype(s) and s.nunique() > 12
        info = {"kind": "number", "edges": [float(v) for v in np.unique(np.quantile(s, np.arange(0.1, 1, 0.1)))]} if numeric \\
            else {"kind": "category", "values": {str(k): 1 for k in s.dropna().unique()}}
        info.update(rows=len(s), shares=guard.bins_of(s.astype(str), info).value_counts(normalize=True).to_dict())
        with open(FIRST, "w", encoding="utf-8") as f:
            json.dump(info, f)
        print(f"Predictions: kept as the reference for the next runs -> {FIRST}")
        return None
    with open(FIRST, encoding="utf-8") as f:
        info = json.load(f)
    new = guard.bins_of(s.astype(str), info).value_counts(normalize=True).to_dict()
    value, noise = psi(info["shares"], new, info["rows"], len(s))
    return ("the predictions", value, noise, verdict(value, noise), info, new)


def main(path, predictions=None):
    rules, df = guard.contract(), guard.read_table(path)
    stops, _, _ = guard.check(df, rules)
    if not len(df) or any("is missing" in s for s in stops):
        sys.exit("The guard refuses this file: python guard.py check " + path)
    rows = []
    for c, info in rules["columns"].items():
        if "shares" not in info:
            continue
        new = guard.bins_of(df[c], info).value_counts(normalize=True).to_dict()
        value, noise = psi(info["shares"], new, rules["rows"], len(df))
        rows.append((c, value, noise, verdict(value, noise), info, new))
    extra = check_predictions(predictions) if predictions else None
    if extra:
        rows.append(extra)
    rows.sort(key=lambda r: -r[1] / max(r[2], WATCH))
    print(f"{path}: {len(df):,} rows against {rules['rows']:,} training rows")
    if rows and np.median([r[2] for r in rows]) > DRIFT:
        print("  note  so few rows can only show very large changes; collect a few hundred before you trust a 'steady'")
    print(f"  {'column':<28} {'PSI':>7} {'chance':>7}  verdict")
    lines = []
    for c, value, noise, says, info, new in rows:
        b, was, now = biggest_move(info["shares"], new)
        move = f"{bin_name(info, b)}: {was:.0%} -> {now:.0%}"
        print(f"  {c:<28} {value:7.3f} {noise:7.3f}  {says}" + ("" if says.startswith("steady") else f"   ({move})"))
        lines.append((c, value, noise, says, move))
    drifted = [x[0] for x in lines if x[3] == "DRIFT"]
    write_html(path, len(df), rules["rows"], lines)
    new_log = not os.path.exists("monitor_log.csv")
    with open("monitor_log.csv", "a", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        if new_log:
            w.writerow(["when", "file", "rows", "drifted", "highest_psi"])
        w.writerow([f"{dt.datetime.now():%Y-%m-%d %H:%M}", path, len(df), " ".join(drifted), f"{max([x[1] for x in lines] or [0]):.3f}"])
    print("\\n" + (f"Drifted: {', '.join(drifted)}. Find out why before you retrain (see RUNBOOK.md)." if drifted else "Nothing has drifted."))
    print("Wrote drift_report.html and one line in monitor_log.csv")
    return 1 if drifted else 0


def write_html(path, n, n_train, lines):
    e, top = html.escape, max([x[1] for x in lines] + [DRIFT]) * 1.05
    colour = lambda says: "#b3261e" if says == "DRIFT" else "#8a5a00" if says == "watch" else "#2e6b3a"
    body = "".join(
        f"<tr><th scope='row'>{e(c)}</th><td><i style='width:{max(value, 0) / top:.1%};background:{colour(says)}'></i></td><td>{value:.3f}</td>"
        f"<td>{noise:.3f}</td><td style='color:{colour(says)}'>{e(says)}</td><td>{e(move)}</td></tr>" for c, value, noise, says, move in lines)
    page = f"""<!doctype html><html lang='en'><meta charset='utf-8'><title>Drift report</title>
<style>body{{font:16px/1.5 Georgia,serif;max-width:900px;margin:40px auto;padding:0 16px;color:#1a1a22;background:#faf8f2}}
table{{border-collapse:collapse;width:100%}}td,th{{padding:7px 10px;border-top:1px solid #e1dccd;text-align:left;font-weight:400}}
td:nth-child(2){{width:28%}}i{{display:block;height:9px;min-width:2px}}</style>
<h1>Drift report</h1><p>{e(path)}, {n:,} rows, against {n_train:,} training rows. {dt.datetime.now():%Y-%m-%d %H:%M}</p>
<table><tr><th>Column</th><th></th><th>PSI</th><th>Chance</th><th>Verdict</th><th>Biggest move</th></tr>{body}</table>
<p>Drift means PSI of {DRIFT} or more, and more than chance alone gives for this many rows.</p></html>"""
    with open("drift_report.html", "w", encoding="utf-8") as f:
        f.write(page)


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit("usage: python monitor.py new.csv [predictions.csv]")
    sys.exit(main(*sys.argv[1:3]))
'''

MONITOR_FORECAST = '''"""Monitor: were the forecasts right?

    python monitor.py [history.csv]    history.csv = the training file, brought up to date with real values
                                       exit code 0 = fine, 1 = the last checked forecast lost to the naive benchmark

safe_predict.py keeps every forecast in forecasts/. Here each one is compared with what really happened, next to the
benchmark "the same as one season earlier". A model that stops beating that benchmark is not worth its upkeep.
"""
import glob
import pathlib
import sys

import numpy as np
import pandas as pd

import guard

SEASON = @@SEASON@@


def main(history=guard.DATA):
    df = guard.read_table(history)
    keys = guard.GROUPS + [guard.TIME]
    df[guard.TIME] = guard.to_date(df[guard.TIME])
    df["actual"] = guard.to_number(df[guard.TARGET])
    for g in guard.GROUPS:
        df[g] = df[g].fillna("NA").astype(str)
    df = df[keys + ["actual"]].dropna().sort_values(keys)
    files = sorted(glob.glob("forecasts/*.csv"))
    if not files:
        sys.exit("No forecasts to check yet: run python safe_predict.py first, and again whenever you forecast.")
    print(f"  {'forecast':<36} {'periods':>7} {'MAE':>11} {'naive':>11}  verdict")
    lost = None
    for f in files:
        fc = pd.read_csv(f)
        fc[guard.TIME] = guard.to_date(fc[guard.TIME]) if fc[guard.TIME].dtype == object and guard.DAY_FIRST and "/" in str(fc[guard.TIME].iloc[0]) else pd.to_datetime(fc[guard.TIME])
        for g in guard.GROUPS:
            fc[g] = fc[g].astype(str)
        got = fc.merge(df, on=keys, how="inner")
        if got.empty:
            print(f"  {pathlib.Path(f).name:<36} {'0':>7} {'':>11} {'':>11}  waiting for real values")
            continue
        start, naive = fc[guard.TIME].min(), []
        past = df[df[guard.TIME] < start]
        for key, part in got.groupby(guard.GROUPS) if guard.GROUPS else [((), got)]:
            p = past
            for g, v in zip(guard.GROUPS, key if isinstance(key, tuple) else (key,)):
                p = p[p[g] == v]
            y = p["actual"].to_numpy()
            if len(y):
                last = y[-SEASON:] if len(y) >= SEASON else y[-1:]
                naive.append(np.abs(part["actual"].to_numpy() - last[np.arange(len(part)) % len(last)]))
        mae = float((got["actual"] - got["forecast"]).abs().mean())
        base = float(np.concatenate(naive).mean()) if naive else np.nan
        lost = bool(mae > base) if np.isfinite(base) else None
        says = "no history to compare with" if lost is None else "LOSES to the naive forecast" if lost else f"{1 - mae / base:.0%} better than naive" if base else "exact"
        print(f"  {pathlib.Path(f).name:<36} {len(got):>7,} {mae:>11,.4g} {base:>11,.4g}  {says}")
    if lost:
        print("\\nThe latest checked forecast lost to repeating the last season. See RUNBOOK.md: when to train again.")
    return 1 if lost else 0


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:2]))
'''

SELF_TEST = '''"""Self-test: breaks a good file on purpose and checks that the guard notices. Run it after every change to guard.py.

    python self_test.py     exit code 0 = every fault was caught
"""
import sys

import guard


def main():
    rules = guard.contract()
    full = guard.read_table(guard.DATA)
    good = full.sample(min(len(full), 200), random_state=1).reset_index(drop=True)
    results = []

    def expect(name, df, caught):
        stops, notes, flags = guard.check(df, rules)
        results.append(bool(caught(stops, flags)))
        print(("  ok    " if results[-1] else "  FAIL  ") + name)

    def broken(column, value, rows=1):
        df = good.copy()
        df.loc[df.index[:rows], column] = value
        return df

    expect("training rows pass", good, lambda s, f: not s and sum(map(bool, f)) == 0)
    cols = guard.columns()
    expect(f"a missing column ({cols[0]}) stops the file", good.drop(columns=[cols[0]]), lambda s, f: any("missing" in x for x in s))
    expect("an empty file stops", good.iloc[:0], lambda s, f: bool(s))
    numbers = [c for c in cols if guard.is_number(c)]
    if numbers:
        c = numbers[0]
        far = rules["columns"][c]["max"] + 10 * (abs(rules["columns"][c]["max"]) + abs(rules["columns"][c]["min"]) + 1)
        far = str(far).replace(".", ",") if guard.DECIMAL_COMMA else str(far)
        expect(f"words in {c} are flagged", broken(c, "about ten"), lambda s, f: bool(f[0]))
        expect(f"a huge {c} is flagged", broken(c, far), lambda s, f: bool(f[0]))
        expect(f"a changed unit in {c} stops the file", broken(c, far, len(good)), lambda s, f: bool(s))
    cats = [c for c in cols if rules["columns"][c]["kind"] == "category" and not rules["columns"][c]["open"]]
    if cats:
        expect(f"a new {cats[0]} is flagged", broken(cats[0], "never seen before"), lambda s, f: bool(f[0]))
    dates = [c for c in cols if rules["columns"][c]["kind"] == "date"]
    if dates:
        expect(f"nonsense in {dates[0]} is flagged", broken(dates[0], "soon"), lambda s, f: bool(f[0]))
    print(f"{sum(results)} of {len(results)} checks passed")
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
'''

RUNBOOK = '''# Runbook: {title}

Written by RoboIntern for `{file}`. Put these files in the folder that already holds train.py, predict.py and `{file}`.

## The first time

    pip install -r requirements.txt
    python train.py
    python guard.py learn       # training file -> contract.json
    python self_test.py         # proves that the guard catches broken files

{train_note}

## Every time you {verb}

{every}

| Exit code | safe_predict.py | monitor.py |
|---|---|---|
| 0 | done | {m0} |
| 1 | done, but some rows are flagged | {m1} |
| 2 | refused: nothing was written | - |

## As a scheduled job

Linux or macOS (crontab -e), every day at 6:

    0 6 * * * cd /path/to/this/folder && python safe_predict.py {cron_arg} >> run.log 2>&1

Windows, in a terminal:

    schtasks /create /sc daily /st 06:00 /tn "{task_name}" /tr "cmd /c cd /d C:\\path\\to\\this\\folder && python safe_predict.py {cron_arg} >> run.log 2>&1"

## What the guard checks in your file

{checks}

Limits you can change at the top of guard.py: WIDEN (how far outside the training range a number may lie), MAX_FLAGGED (the share
of flagged rows at which a file is refused).

## When something is flagged or drifts

1. Ask what changed in the source: a new category, another unit, a renamed column, a form that lets people skip a field.
2. If the data is wrong, fix the source and run again. Never retrain on broken data.
3. If the world changed, collect rows **with** the real outcome, add them to `{file}`, then run train.py and guard.py learn again.
4. Compare the new holdout score with the old one before you replace model.joblib. Keep the old file: that is your way back.

## Train again when

{retrain}

## What this pack does not do

It does not know whether the model is fair, legal or right for your decision, and drift in the inputs does not prove that the
predictions got worse. Only real outcomes show that.
'''


def _py(v, indent=0):
    """A Python literal that stays readable (long lists wrap)."""
    if isinstance(v, dict):
        return "{" + ", ".join("%s: %s" % (json.dumps(k), _py(x)) for k, x in v.items()) + "}"
    if isinstance(v, bool) or v is None:
        return str(v)
    if isinstance(v, list):
        one = "[" + ", ".join(json.dumps(x, ensure_ascii=False) for x in v) + "]"
        if len(one) <= 100:
            return one
        return "[\n" + "".join("    %s,\n" % json.dumps(x, ensure_ascii=False) for x in v) + "]"
    return json.dumps(v, ensure_ascii=False)


def _parts(spec, model):
    """The description sorted the way guard.py needs it."""
    cols, task = spec["columns"], spec["task"]
    series = task == "anomaly" and model in SERIES_MODELS

    def names(role, *types):
        return [c["name"] for c in cols if c["role"] == role and (not types or c["type"] in types)]
    target = (names("target") or [None])[0]
    time = (names("time") or [None])[0]
    rows_kind = "forecast" if task == "forecast" else "series" if series else "rows"
    tab = task in ("regression", "binary", "multiclass")
    num = names("feature", "numeric")
    if task == "anomaly" and target and any(c["name"] == target and c["type"] == "numeric" for c in cols):
        num = num + [target]  # the metric being watched is an input here
    read = spec.get("read") or {}
    kw: dict = {}
    if read.get("sep"):
        kw["sep"] = r"\s+" if read["sep"] == "ws" else read["sep"]
    if read.get("enc"):
        kw["encoding"] = read["enc"]
    if read.get("na"):
        kw["na_values"] = read["na"]
    if series:  # the detector only reads the clock, the series id and the metric
        num, feats = ([target] if target else []), False
    else:
        feats = True
    return {"kind": rows_kind, "target": target, "time": time, "groups": names("group"),
            "num": num, "bool": names("feature", "boolean") if feats else [], "cat": names("feature", "categorical") if feats else [],
            "text": names("feature", "text") if tab and not (model == "catboost" and task == "regression") else [],
            "dates": names("feature", "datetime") if feats and task != "forecast" else [],
            "known": [c["name"] for c in cols if c["role"] == "feature" and c["known"] and c["type"] in ("numeric", "boolean")] if task == "forecast" else [],
            "read": kw, "dec": read.get("dec") == ",", "dayfirst": bool(read.get("dayfirst"))}


def _checks(p):
    """What the guard will look at, in words (the preview and the runbook)."""
    out = []
    n = len(p["num"]) + len(p["bool"]) + len(p["cat"]) + len(p["text"]) + len(p["dates"]) + (1 if p["time"] else 0)
    out.append("All %d input columns are there, and none is completely blank" % n)
    show = lambda a: ", ".join("`%s`" % x for x in a[:4]) + (" and %d more" % (len(a) - 4) if len(a) > 4 else "")
    if p["num"]:
        out.append("Numbers stay near the range seen in training: " + show(p["num"]))
        out.append("A whole column that moved (euros became cents) stops the file")
    if p["cat"]:
        out.append("Categories the model never saw are named, with the closest known spelling: " + show(p["cat"]))
    if p["bool"]:
        out.append("True/false stays true or false: " + show(p["bool"]))
    if p["dates"] or p["time"]:
        out.append("Dates can be read and are not years off: " + show(p["dates"] + ([p["time"]] if p["time"] else [])))
    out.append("Blanks where training had none")
    if p["kind"] == "forecast":
        out.append("Repeated periods, gaps in time, and series that stopped reporting")
    return out


def build(spec, model, title):
    """-> {file name: text} for one clean spec."""
    p = _parts(spec, model)
    season = {"H": 24, "D": 7, "W": 52, "M": 12, "Q": 4, "Y": 1}[spec["freq"]]
    config = CONFIG % {
        "data": _py(spec["file"]), "read": _py(p["read"]), "dec": _py(p["dec"]), "dayfirst": _py(p["dayfirst"]), "task": _py(spec["task"]),
        "target": _py(p["target"]), "time": _py(p["time"]), "groups": _py(p["groups"]), "num": _py(p["num"]), "bool": _py(p["bool"]),
        "cat": _py(p["cat"]), "text": _py(p["text"]), "dates": _py(p["dates"]), "known": _py(p["known"])}
    kind = p["kind"]
    if kind == "forecast":
        every = ("    # 1. add the new real values to `%s`\n    python monitor.py            # how good was the last forecast?\n"
                 "    python safe_predict.py       # checks the file, forecasts, keeps a dated copy in forecasts/") % spec["file"]
        retrain = "- monitor.py exits with 1 twice in a row\n- you added a series, a driver, or a full new season of data\n- the business changed (a new price model, a new opening schedule)"
        words = ("the last forecast still beats the naive one", "the last forecast lost to the naive one", "forecast", "")
    elif kind == "series":
        every = "    python safe_predict.py recent.csv    # checks the file, then flags anomalies -> predictions.csv\n    python monitor.py recent.csv         # has the metric itself changed level?"
        retrain = "- never: this detector fits itself to the history you pass. Run guard.py learn again after the metric's normal level changed for good"
        words = ("steady", "something drifted", "check new data", "recent.csv")
    else:
        every = "    python safe_predict.py new.csv                # checks the file, predicts, adds a guard column\n    python monitor.py new.csv predictions.csv    # has the data drifted since training?"
        retrain = "- a key column shows DRIFT in two files in a row and the change is real\n- real outcomes come in and the score is clearly below the holdout score of train.py\n- the guard keeps flagging the same new category"
        words = ("steady", "something drifted", "have new rows", "new.csv")
    train_note = "Run `python guard.py learn` again after every train.py, so the contract always describes the model you use."
    book = RUNBOOK.format(title=title, file=spec["file"], train_note=train_note, verb=words[2], every=every, m0=words[0], m1=words[1], cron_arg=words[3],
                          task_name="RoboIntern " + "".join(ch for ch in title if ch.isalnum() or ch == " ")[:40].strip(), checks="\n".join("- " + c for c in _checks(p)), retrain=retrain)
    safe = {"forecast": SAFE_FORECAST, "series": SAFE_SERIES, "rows": SAFE_ROWS}[kind]
    monitor = MONITOR_FORECAST.replace("@@SEASON@@", str(season)) if kind == "forecast" else MONITOR_ROWS
    return {"guard.py": GUARD.replace("@@CONFIG@@", config), "safe_predict.py": safe, "monitor.py": monitor, "self_test.py": SELF_TEST, "RUNBOOK.md": book}


def _ready(spec, model):
    """(clean spec, slug, error)."""
    spec, slug = Specs.clean_spec(spec), Specs.clean_model(model)
    if not spec or not spec["columns"] or not slug:
        return None, None, "Describe your columns and pick a model first."
    p = _parts(spec, slug)
    if spec["task"] == "forecast" and not (p["time"] and p["target"]):
        return None, None, "Mark the time column t and the target y first."
    if not (p["num"] or p["bool"] or p["cat"] or p["text"] or p["dates"] or p["target"]):
        return None, None, "The model has no input columns yet."
    return spec, slug, None


@anvil.server.callable
def pack_preview(spec, model):
    """What this person's own pack would check. Free, for anyone; no code in the reply."""
    spec, slug, error = _ready(spec, model)
    if error:
        return C.fail(error)
    p = _parts(spec, slug)
    return C.ok(checks=_checks(p), kind=p["kind"], unlocked=bool(Lifetime.unlocked(C.me())), gate=bool(Lifetime.gate_on()))


@anvil.server.callable(require_user=True)
def make_pack(spec, model, title=""):
    """The pack itself: {"files": {name: text}}. Needs an account, and lifetime access while the gate is on."""
    me = C.require_user()
    if not Lifetime.unlocked(me):
        return C.fail(Lifetime.LOCKED_MESSAGE)
    spec, slug, error = _ready(spec, model)
    if error:
        return C.fail(error)
    if C.rate_limited("make_pack", 120, 3600):
        return C.fail("That's a lot of packs in one hour. Please try again later.")
    return C.ok(files=build(spec, slug, C.text(title, 120) or "your model"))
