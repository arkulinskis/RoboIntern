"""The data description ("spec") that the Lab builds and the code generator reads, cleaned for storage.

A spec never holds sample values: only column names, their types and roles, and the task settings.
    {"columns": [{"name", "type", "role", "key", "known"}], "task", "freq", "horizon", "rows",
     "weights": {"acc", "interp", "speed"}, "intervals", "missing", "tune", "file", "read", "judge", "fair"}
judge = what a wrong answer costs, fair = columns whose groups are compared in train.py (names, never values);
read = how to open a file that isn't a plain comma CSV (separator, decimal comma, encoding, blank marks) or None.
Kept in step with RI.cleanSpec in theme/assets/ri-engine.js.
"""
import re

from . import common as C

TYPES = ("numeric", "categorical", "datetime", "boolean", "text", "id")
ROLES = ("feature", "target", "time", "group", "ignore")
TASKS = ("forecast", "regression", "binary", "multiclass", "anomaly", "cluster")
MODELS = frozenset("naive linreg ridge lasso enet logreg glm knn svm gp bayesridge nb tree rf extra hgb xgb lgbm catboost qgbm mlp lstm gru tcn transformer arima ets "
                   "theta prophet var nbeats tft chronos timesfm iforest lof ocsvm robustcov stl kmeans gmm hdbscan agglo".split())  # RI.MODELS in ri-engine.js (test_server checks)
FREQS = ("H", "D", "W", "M", "Q", "Y")
ROWS = ("xs", "s", "m", "l", "xl")
FILES = ("train", "predict", "requirements")
MAX_COLUMNS = 400
MAX_FILE = 80000


def _num(v, lo, hi, dflt):
    try:
        v = float(v)
    except (TypeError, ValueError):
        return dflt
    if v != v:  # NaN
        return dflt
    return max(lo, min(hi, v))


def clean_spec(spec):
    """A spec from the browser -> a safe spec, or None if it isn't one."""
    if not isinstance(spec, dict):
        return None
    cols, seen = [], set()
    for c in (spec.get("columns") or [])[:MAX_COLUMNS]:
        if not isinstance(c, dict):
            continue
        name = C.text(c.get("name"), 120)
        if not name or name in seen:
            continue
        seen.add(name)
        cols.append({"name": name,
                     "type": c.get("type") if c.get("type") in TYPES else "numeric",
                     "role": c.get("role") if c.get("role") in ROLES else "feature",
                     "key": bool(c.get("key")), "known": bool(c.get("known"))})
    w = spec.get("weights") if isinstance(spec.get("weights"), dict) else {}
    return {"columns": cols,
            "task": spec.get("task") if spec.get("task") in TASKS else "regression",
            "freq": spec.get("freq") if spec.get("freq") in FREQS else "D",
            "horizon": int(_num(spec.get("horizon"), 1, 1000, 14)),
            "rows": spec.get("rows") if spec.get("rows") in ROWS else "m",
            "weights": {k: round(_num(w.get(k), 0, 1, 1 / 3.0), 4) for k in ("acc", "interp", "speed")},
            "intervals": bool(spec.get("intervals")), "missing": bool(spec.get("missing")), "tune": bool(spec.get("tune")),
            "file": C.text(spec.get("file"), 120) or "data.csv", "read": clean_read(spec.get("read")),
            "judge": clean_judge(spec.get("judge")), "fair": clean_fair(spec.get("fair"), cols)}


def clean_judge(j):
    """What a wrong answer costs (same rules as RI.cleanJudge), or None."""
    if not isinstance(j, dict):
        return None
    out: dict = {}

    def num(v, lo, hi):
        v = _num(v, 0, hi, 0)
        return round(max(lo, v), 3) if v > 0 else None
    fp, fn, times = num(j.get("fp"), 0.001, 1e9), num(j.get("fn"), 0.001, 1e9), num(j.get("times"), 1, 1000)
    if fp and fn:
        out.update(fp=fp, fn=fn)
    if j.get("miss") in ("even", "big", "under", "over"):
        out["miss"] = j["miss"]
        if times and j["miss"] in ("under", "over"):
            out["times"] = times
    if j.get("count") in ("rows", "classes"):
        out["count"] = j["count"]
    return out or None


def clean_fair(names, cols):
    """The columns whose groups are compared (names only, at most 3; same rules as RI.cleanFair)."""
    ok = [c["name"] for c in cols if c["role"] != "target" and c["type"] not in ("text", "datetime")]
    out = []
    for n in names if isinstance(names, list) else []:
        if isinstance(n, str) and n in ok and n not in out:
            out.append(n)
    return out[:3]


def clean_read(r):
    """How to read the file when it isn't a plain comma CSV (same rules as RI.cleanRead), or None."""
    if not isinstance(r, dict):
        return None
    out = {}
    if r.get("sep") in (";", "\t", "|", "ws"):
        out["sep"] = r["sep"]
    if r.get("dec") == ",":
        out["dec"] = ","
    if r.get("enc") in ("cp1252", "utf-16"):
        out["enc"] = r["enc"]
    if r.get("dayfirst"):
        out["dayfirst"] = True
    if r.get("dedupe"):
        out["dedupe"] = True
    for key, most in (("na", 8), ("money", 60)):
        items = [x[:120] for x in (r.get(key) if isinstance(r.get(key), list) else []) if isinstance(x, str) and x][:most]
        if items:
            out[key] = items
    return out or None


def clean_files(files):
    if files is None:
        return None
    if not isinstance(files, dict):
        return None
    out = {}
    for k in FILES:
        v = files.get(k)
        if isinstance(v, str):
            out[k] = v.replace("\r\n", "\n")[:MAX_FILE]
    return out or None


def clean_tags(tags):
    out = []
    for t in (tags if isinstance(tags, list) else [])[:8]:
        t = re.sub(r"[^a-z0-9+#._-]", "", C.text(t, 24).lower().replace(" ", "-"))
        if t and t not in out:
            out.append(t)
    return out


def clean_model(model):
    m = C.text(model, 40).lower()
    return m if re.fullmatch(r"[a-z0-9-]{2,40}", m) else None


def target_of(spec):
    for c in (spec or {}).get("columns") or []:
        if c.get("role") == "target":
            return c.get("name")
    return None
