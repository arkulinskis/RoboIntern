"""The weekly dataset challenge. Runs by itself: every Monday (UTC) the next dataset of Teaching.LIST, with fresh rows.

    challenge_now()                      this week, the board, your entry, and last week with its answers (anyone)
    challenge_files(which)               the CSV files: "train" and "new" of this week, or last week's with the answers
    challenge_enter(name, guesses, parts)   signed-in people: one entry each, a new one replaces the old one
    challenge_leave()                    take your entry back

Fair play: the seed of each week's rows is random and lives in the database, so the answers can't be worked out from this
code. While the week runs, the board shows the error on one half of the new rows; the other half decides when the week closes.
Clarity is a checklist of six rules (CHECKS), not an opinion: it sees whether each part is there, and it can compare your own
estimate with the real error. It can't judge whether an explanation is right, and the page says so.
What people write is shown to nobody but themselves; names come from Names.py. An empty board says that it is empty.
"""
import datetime as dt
import random
import re
import typing

import anvil.server
import anvil.tables as tables
from anvil.tables import app_tables

from . import common as C
from . import Names, Teaching

START = dt.date(2026, 12, 21)   # the Monday of the first dataset
MAX_TRIES = 25                  # entries per person and week: enough to improve, too few to guess the answers
CHECKS = ["Says what it predicts in 5 to 30 words, without jargon", "Names the column that matters most", "Says why that column matters, in 5 words or more",
          "Says what was left out or checked, and why", "Your own estimate was within a quarter of the real error", "Says where it will be wrong, in 5 words or more"]
JARGON = re.compile(r"\b(rmse|mae|auc|roc|f1|hyper\w*|gradient\w*|boost\w*|xgb\w*|lightgbm|random forest|regress\w*|classif\w*|overfit\w*|regulari\w*|epoch\w*|feature\w*|algorithm\w*|cross.valid\w*)\b", re.I)


def monday(day=None):
    day = day or C.now().date()
    return day - dt.timedelta(days=day.weekday())


def key_for(mon):
    return Teaching.LIST[((mon - START).days // 7) % len(Teaching.LIST)]["key"]


@tables.in_transaction
def _week(mon_iso, key):
    """The stored week. Made by its first visitor; a settings row that always exists makes a second one wait."""
    lock = app_tables.app_settings.get(key="challenge")
    if lock is None:
        lock = app_tables.app_settings.add_row(key="challenge", value={"weeks": 0})
    row = app_tables.challenge_weeks.get(week=mon_iso)
    if row is None:
        lock["value"] = {"weeks": int((lock["value"] or {}).get("weeks") or 0) + 1}
        seed = "%032x" % random.SystemRandom().getrandbits(128)
        o = Teaching.make(key, seed)
        row = app_tables.challenge_weeks.add_row(week=mon_iso, key=key, seed=seed, train=o["train"], fresh=o["new"], answers=o["answers"], entries=0, created=C.now())
    return row


def week(mon):
    row = app_tables.challenge_weeks.get(week=mon.isoformat())
    return row if row is not None else _week(mon.isoformat(), key_for(mon))


def _half(row):
    """Which rows are scored while the week runs (the others decide at the end)."""
    n = len(row["answers"])
    order = list(range(n))
    random.Random(row["seed"] + "half").shuffle(order)
    return sorted(order[:n // 2]), sorted(order[n // 2:])


def _score(row, guesses, idx):
    d = Teaching.BY[row["key"]]
    return Teaching.error(d, [row["answers"][i] for i in idx], [guesses[i] for i in idx])


def _lazy(row, idx):
    who, err = Teaching.lazy(Teaching.BY[row["key"]], row["train"], [row["answers"][i] for i in idx])
    return {"who": who, "error": round(err, 4)}


def _board(row, me, final):
    rows = [r for r in app_tables.challenge_entries.search(week=row) if r["user"] is not None]
    key = "final" if final else "live"
    rows.sort(key=lambda r: (round(r[key], 2), -(r["clarity"] or 0), C.iso(r["updated"])))
    return [{"name": r["name"], "error": round(r[key], 2), "clarity": r["clarity"] or 0, "mine": me is not None and r["user"] == me} for r in rows[:100]]


def _entry(row, me, closed):
    r = app_tables.challenge_entries.get(week=row, user=me) if me is not None else None
    if r is None:
        return None
    return {"name": r["name"], "live": round(r["live"], 2), "final": round(r["final"], 2) if closed else None, "parts": r["parts"] or {}, "clarity": r["clarity"] or 0, "checks": checks(r["parts"] or {}, r["live"]),
            "tries": r["tries"] or 0, "left": max(0, MAX_TRIES - (r["tries"] or 0))}


@anvil.server.callable
def challenge_now():
    me, mon = C.me(), monday()
    row = week(mon)
    d = Teaching.BY[row["key"]]
    live, _ = _half(row)
    cols = row["fresh"].split("\n", 1)[0].split(",")
    out = {"week": row["week"], "closes": (mon + dt.timedelta(days=7)).isoformat() + "T00:00:00+00:00", "data": Teaching.public(d), "columns": cols, "lazy": _lazy(row, live), "board": _board(row, me, False),
           "mine": _entry(row, me, False), "checks": CHECKS, "names": Names.suggest([r["name"] for r in app_tables.challenge_entries.search(week=row)]), "last": None}
    prev = app_tables.challenge_weeks.get(week=(mon - dt.timedelta(days=7)).isoformat())
    if prev is not None:
        p = Teaching.BY[prev["key"]]
        _, rest = _half(prev)
        out["last"] = {"week": prev["week"], "data": Teaching.public(p), "trap": p["trap"], "lazy": _lazy(prev, rest), "board": _board(prev, me, True), "mine": _entry(prev, me, True)}
    return C.ok(**out)


@anvil.server.callable
def challenge_files(which="now"):
    if which == "last":
        row = app_tables.challenge_weeks.get(week=(monday() - dt.timedelta(days=7)).isoformat())
        if row is None:
            return C.fail("There was no challenge last week.")
        d, lines = Teaching.BY[row["key"]], row["fresh"].strip().split("\n")
        return C.ok(key=row["key"], train=row["train"], new="\n".join([lines[0] + "," + d["target"]] + [x + "," + str(a) for x, a in zip(lines[1:], row["answers"])]) + "\n")
    row = week(monday())
    return C.ok(key=row["key"], train=row["train"], new=row["fresh"], data=Teaching.public(Teaching.BY[row["key"]]))


def read_guesses(d, values, n):
    """(message, None) or (None, clean list). Accepts what predict.py writes in its prediction column."""
    if not isinstance(values, list) or len(values) != n:
        return "The file needs one prediction for each of the %d new rows, in the same order. This one has %s." % (n, len(values) if isinstance(values, list) else 0), None
    out = []
    for i, v in enumerate(values):
        s = str(v if v is not None else "").strip().lower()
        if d["task"] == "binary":
            g = {"yes": "yes", "true": "yes", "1": "yes", "1.0": "yes", "no": "no", "false": "no", "0": "no", "0.0": "no"}.get(s)
        else:
            try:
                g = float(s)
                g = g if abs(g) < 1e9 else None   # also refuses nan and inf
            except ValueError:
                g = None
        if g is None:
            return "Row %d of the predictions is %s. Write %s in every row." % (i + 1, '"%s"' % C.text(s, 20) if s else "empty", "yes or no" if d["task"] == "binary" else "a number"), None
        out.append(g)
    return None, out


def _words(s):
    return len(re.findall(r"\w+", s or ""))


def checks(p, live):
    own = p.get("own")
    return [5 <= _words(p.get("what")) <= 30 and not JARGON.search(p.get("what") or ""), bool(p.get("column")), _words(p.get("why")) >= 5, _words(p.get("left")) >= 5,
            isinstance(own, (int, float)) and live is not None and abs(own - live) <= 0.25 * max(live, 1e-9), _words(p.get("wrong")) >= 5]


@tables.in_transaction
def _enter(week_iso, user_id, name, live, final, parts, clarity):
    row: typing.Any = app_tables.challenge_weeks.get(week=week_iso)
    row["entries"] = (row["entries"] or 0) + 1   # everybody who enters writes here: two at once run one after the other
    me = app_tables.users.get_by_id(user_id)
    mine = app_tables.challenge_entries.get(week=row, user=me)
    if any(r["name"] == name and r["user"] != me for r in app_tables.challenge_entries.search(week=row)):
        return "taken"
    if mine is None:
        app_tables.challenge_entries.add_row(week=row, user=me, name=name, live=live, final=final, parts=parts, clarity=clarity, tries=1, created=C.now(), updated=C.now())
        return "ok"
    if (mine["tries"] or 0) >= MAX_TRIES:
        return "enough"
    mine.update(name=name, live=live, final=final, parts=parts, clarity=clarity, tries=(mine["tries"] or 0) + 1, updated=C.now())
    return "ok"


@anvil.server.callable(require_user=True)
def challenge_enter(week_iso, name, guesses, parts):
    me, mon = C.require_user(), monday()
    if week_iso != mon.isoformat():
        return C.fail("That week has closed. Reload the page for this week's data.")
    if not Names.valid(name):
        return C.fail("Pick one of the names.")
    row = week(mon)
    d = Teaching.BY[row["key"]]
    problem, g = read_guesses(d, guesses, len(row["answers"]))
    if problem:
        return C.fail(problem)
    p, cols = parts if isinstance(parts, dict) else {}, row["fresh"].split("\n", 1)[0].split(",")
    own = p.get("own")
    clean = {"what": C.text(p.get("what"), 240), "column": p.get("column") if p.get("column") in cols else "", "why": C.text(p.get("why"), 240), "left": C.text(p.get("left"), 240),
             "own": round(float(own), 4) if isinstance(own, (int, float)) and 0 <= own < 1e9 else None, "wrong": C.text(p.get("wrong"), 240)}
    first, rest = _half(row)
    live, final = _score(row, g, first), _score(row, g, rest)
    state = _enter(row["week"], me.get_id(), name, live, final, clean, sum(checks(clean, live)))
    if state == "taken":
        return dict(C.fail("Somebody just took that name. Pick another."), names=Names.suggest([r["name"] for r in app_tables.challenge_entries.search(week=row)]))
    if state == "enough":
        return C.fail("That was your last try for this week: %d entries." % MAX_TRIES)
    return C.ok()


@anvil.server.callable(require_user=True)
def challenge_leave():
    me = C.require_user()
    row = app_tables.challenge_weeks.get(week=monday().isoformat())
    r = app_tables.challenge_entries.get(week=row, user=me) if row is not None else None
    if r is not None:
        r.delete()
    return C.ok()
