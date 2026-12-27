"""Class workspace: an instructor makes a class, students join with a code, hand in their choices, and compare after closing.

    class_look(code), class_join(code, name, label), class_return(code, key)   anyone with the code (no account, no email)
    class_student(pass), class_file(pass, task), class_hand_in(pass, task, choice, reason), class_leave(pass)
                                       pass = {"klass", "member", "key"} kept in the student's browser; the key is checked every time
    class_list, class_open(id), class_make, class_rename, class_new_code, class_delete, class_remove_member, class_task_add,
    class_task_time, class_task_delete                                         the signed-in owner of that class only

Students may be minors. So: made-up names from Names.py, one optional line only the teacher can read, no email, no ranking,
no word a classmate typed is ever shown to others. After closing time everybody sees how often each choice was made;
who made it is in class_open only. Under MIN_SHOWN answers students see no counts at all.
Student data files stay with students: only column names, the choice and the reason are sent. The one file on the server is
the practice file the teacher adds on purpose (ours, or an upload that passed look_over()).
Simultaneous saves: joining writes to the class row, handing in writes to the member row and reads the task row, so two at
the same moment run one after the other.
"""
import csv
import datetime as dt
import hashlib
import hmac
import io
import random
import re
import typing

import anvil.server
import anvil.tables as tables
from anvil.tables import app_tables

from . import common as C
from . import Lessons, Lifetime, Names, Specs, Teaching

LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
FREE = {"classes": 1, "students": 10, "tasks": 30}
PACK = {"classes": 20, "students": 150, "tasks": 60}
MAX_BYTES, MAX_ROWS, MAX_COLS = 500000, 2000, 40
MIN_SHOWN = 3
GONE = "This class no longer exists."
NOT_YOU = "This browser is no longer in that class. Join again, or use your return key."
METRICS = ("Cost per 100 rows", "ROC AUC", "Balanced accuracy", "Accuracy", "RMSE", "MAE", "Pinball loss (your cost per miss)")
PRIVATE = re.compile(r"^(e[-_ ]?mail|phone|telephone|mobile|first[-_ ]?name|last[-_ ]?name|full[-_ ]?name|surname|birth[-_ ]?(date|day)|date[-_ ]?of[-_ ]?birth|dob|street|(home[-_ ]?)?address|iban|passport.*|ssn|social[-_ ]?security.*)$", re.I)
EMAIL = re.compile(r"[^@\s,;]+@[^@\s,;]+\.[a-z]{2,}", re.I)
PHONE = re.compile(r"(\+\d[\d ().-]{7,}\d)|(\(?\b\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b)")


def limits(user):
    return PACK if Lifetime.has_class_pack(user) else FREE


def _hash(key):
    return hashlib.sha256(re.sub(r"[^A-Z0-9]", "", str(key or "").upper()).encode("utf-8")).hexdigest()


def _word(n):
    r = random.SystemRandom()
    return "".join(r.choice(LETTERS) for _ in range(n))


def _by_code(code):
    code = re.sub(r"[^A-Z0-9]", "", str(code or "").upper())[:12]
    return app_tables.classes.get(code=code) if len(code) == 8 else None


def _seat(p):
    """(class, member) for a student's pass, or (None, None)."""
    if not isinstance(p, dict):
        return None, None
    m = C.row_by_id(app_tables.class_members, p.get("member"))
    if m is None or m["klass"] is None or m["klass"].get_id() != p.get("klass") or not hmac.compare_digest(m["secret"] or "", _hash(p.get("key"))):
        return None, None
    return m["klass"], m


def _mine(class_id):
    """The class if the signed-in person owns it, else None (the same answer for 'not yours' and 'not there')."""
    me = C.require_user()
    k = C.row_by_id(app_tables.classes, class_id)
    return k if k is not None and k["owner"] == me else None


def _aware(v):
    return v if v is None or v.tzinfo else v.replace(tzinfo=dt.timezone.utc)


def closed(task):
    return task["closes"] is not None and _aware(task["closes"]) <= C.now()


def _tasks(k):
    return list(app_tables.class_tasks.search(tables.order_by("created", ascending=False), klass=k))


# ---------------------------------------------------------------------------------------------- students
@anvil.server.callable
def class_look(code):
    """What a code opens: the class title and a few free names to choose from."""
    if C.rate_limited("class_look", 30, 600):
        return C.fail("Too many tries. Wait a few minutes.")
    k = _by_code(code)
    if k is None:
        return C.fail("No class has this code. Check it with your teacher: 8 letters and numbers.")
    taken = [m["name"] for m in app_tables.class_members.search(klass=k)]
    return C.ok(klass=k.get_id(), title=k["title"], names=Names.suggest(taken), full=(k["joined"] or 0) >= limits(k["owner"])["students"])


@tables.in_transaction
def _join(class_id, name, label, key, limit):
    k = app_tables.classes.get_by_id(class_id)
    if k is None:
        return "gone", None
    n = k["joined"] or 0
    if n >= limit:
        return "full", None
    k["joined"] = n + 1   # everybody who joins writes here: two at once run one after the other
    if any(m["name"] == name for m in app_tables.class_members.search(klass=k)):
        k["joined"] = n
        return "taken", None
    return "ok", app_tables.class_members.add_row(klass=k, name=name, label=label, secret=_hash(key), joined=C.now(), seen=C.now(), handed_in=0)


@anvil.server.callable
def class_join(code, name, label=""):
    if C.rate_limited("class_join", 8, 600):
        return C.fail("Too many tries. Wait a few minutes.")
    k = _by_code(code)
    if k is None:
        return C.fail("No class has this code.")
    if not Names.valid(name):
        return C.fail("Pick one of the names.")
    label = C.text(label, 40)
    if EMAIL.search(label):
        return C.fail("Please leave your email out. A first name or a seat number is enough.")
    key = _word(12)
    state, m = _join(k.get_id(), name, label, key, limits(k["owner"])["students"])
    if state == "taken":
        return dict(C.fail("Somebody just took that name. Here are others."), names=Names.suggest([x["name"] for x in app_tables.class_members.search(klass=k)]))
    if state != "ok":
        return C.fail("This class is full. Tell your teacher." if state == "full" else GONE)
    return C.ok(seat={"klass": k.get_id(), "member": m.get_id(), "key": key[:4] + "-" + key[4:8] + "-" + key[8:], "title": k["title"], "name": name, "code": k["code"]})


@anvil.server.callable
def class_return(code, key):
    """Back on another device: the return key alone finds the seat."""
    if C.rate_limited("class_return", 10, 600):
        return C.fail("Too many tries. Wait a few minutes.")
    k = _by_code(code)
    clean = re.sub(r"[^A-Z0-9]", "", str(key or "").upper())
    m = app_tables.class_members.get(klass=k, secret=_hash(clean)) if k is not None and len(clean) == 12 else None
    if m is None:
        return C.fail("That key does not belong to this class.")
    return C.ok(seat={"klass": k.get_id(), "member": m.get_id(), "key": clean[:4] + "-" + clean[4:8] + "-" + clean[8:], "title": k["title"], "name": m["name"], "code": k["code"]})


def _task(t, m=None):
    s = t["source"] or {}
    d = Teaching.BY.get(s.get("key")) if s.get("kind") == "ours" else None
    out = {"id": t.get_id(), "title": t["title"], "note": t["note"] or "", "closes": C.iso(t["closes"]), "closed": closed(t),
           "data": {"name": s.get("name"), "target": s.get("target"), "task": s.get("task"), "group": s.get("group") or "", "columns": s.get("columns") or [], "rows": s.get("rows"),
                    "ours": d is not None, "story": d["story"] if d else ""}}
    if m is not None:
        a = _answer_of(t, m)
        out["mine"] = dict(a["choice"] or {}, reason=a["reason"] or "", updated=C.iso(a["updated"])) if a is not None else None
        if out["closed"]:
            out["results"] = results(t, for_teacher=False)
    return out


def _answer_of(t, m):
    rows = sorted(app_tables.class_answers.search(task=t, member=m), key=lambda r: C.iso(r["created"]) or "")
    return rows[0] if rows else None


@anvil.server.callable
def class_student(seat):
    """A student's page: the tasks, their own answers, and the comparison for closed tasks."""
    k, m = _seat(seat)
    if m is None:
        return dict(C.fail(NOT_YOU), out=True)
    return C.ok(title=k["title"], name=m["name"], label=m["label"] or "", tasks=[_task(t, m) for t in _tasks(k)])


def _data(t):
    s = t["source"] or {}
    text = Teaching.make(s["key"], s.get("seed") or "class", s.get("rows"))["train"] if s.get("kind") == "ours" else t["data"] or ""
    return C.ok(name=s.get("name") or "data.csv", text=text, target=s.get("target"), task=s.get("task"), group=s.get("group") or "", title=t["title"])


@anvil.server.callable
def class_file(seat, task_id):
    k, m = _seat(seat)
    t = C.row_by_id(app_tables.class_tasks, task_id)
    if m is None or t is None or t["klass"] != k:
        return C.fail(NOT_YOU if m is None else "This task was taken away.")
    return _data(t)


def clean_choice(c, source):
    """Only words we know: classmates see these, so nothing somebody typed may pass."""
    c = c if isinstance(c, dict) else {}
    cols = [str(x) for x in (source.get("columns") or [])]
    gain = c.get("gain")
    gain = max(-999, min(100, int(gain))) if isinstance(gain, (int, float)) and gain == gain and abs(gain) < 1e9 else None
    ignored: typing.Any = c.get("ignored") if isinstance(c.get("ignored"), list) else []
    return {"task": c.get("task") if c.get("task") in Specs.TASKS else "", "model": c.get("model") if c.get("model") in Specs.MODELS else "",
            "metric": c.get("metric") if c.get("metric") in METRICS else "", "target": c.get("target") if c.get("target") in cols else "",
            "time": c.get("time") if c.get("time") in cols else "", "group": c.get("group") if c.get("group") in cols else "",
            "ignored": [x for x in cols if x in ignored], "gain": gain}


@tables.in_transaction
def _hand_in(task_id, member_id, choice, reason):
    t, m = app_tables.class_tasks.get_by_id(task_id), app_tables.class_members.get_by_id(member_id)
    if t is None or m is None:
        return "gone"
    if closed(t):
        return "closed"
    m["handed_in"] = (m["handed_in"] or 0) + 1   # one student, two tabs: the second waits for the first
    m["seen"] = C.now()
    a = _answer_of(t, m)
    if a is None:
        app_tables.class_answers.add_row(task=t, member=m, choice=choice, reason=reason, created=C.now(), updated=C.now())
    else:
        a.update(choice=choice, reason=reason, updated=C.now())
    return "ok"


@anvil.server.callable
def class_hand_in(seat, task_id, choice, reason=""):
    if C.rate_limited("class_hand_in", 40, 600):
        return C.fail("Too many tries. Wait a few minutes.")
    k, m = _seat(seat)
    if m is None:
        return dict(C.fail(NOT_YOU), out=True)
    t = C.row_by_id(app_tables.class_tasks, task_id)
    if t is None or t["klass"] != k:
        return C.fail("This task was taken away.")
    ch = clean_choice(choice, t["source"] or {})
    if not ch["model"]:
        return C.fail("Pick a model in the Lab first.")
    state = _hand_in(t.get_id(), m.get_id(), ch, C.text(reason, 600, multiline=True))
    if state != "ok":
        return C.fail("Too late: this task has closed." if state == "closed" else "This task was taken away.")
    return C.ok(task=_task(app_tables.class_tasks.get_by_id(task_id), m))


@tables.in_transaction
def _drop_member(member_id):
    m = app_tables.class_members.get_by_id(member_id)
    if m is None:
        return False
    k = m["klass"]
    for a in app_tables.class_answers.search(member=m):
        a.delete()
    m.delete()
    if k is not None:
        k["joined"] = max(0, (k["joined"] or 1) - 1)
    return True


@anvil.server.callable
def class_leave(seat):
    """A student takes everything back: seat, name, answers."""
    k, m = _seat(seat)
    if m is None:
        return C.ok()
    _drop_member(m.get_id())
    return C.ok()


# ---------------------------------------------------------------------------------------------- the comparison
def results(t, for_teacher):
    rows = [r for r in app_tables.class_answers.search(task=t) if r["member"] is not None]
    s = t["source"] or {}
    d = Teaching.BY.get(s.get("key")) if s.get("kind") == "ours" else None
    out = {"n": len(rows), "trap": d["trap"] if d else ""}
    if not for_teacher and len(rows) < MIN_SHOWN:
        return dict(out, few=True)
    picks = [r["choice"] or {} for r in rows]

    def count(values):
        n = {}
        for v in values:
            if v:
                n[v] = n.get(v, 0) + 1
        return [{"what": v, "n": n[v]} for v in sorted(n, key=lambda x: (-n[x], x))]
    gains = sorted(p["gain"] for p in picks if p.get("gain") is not None)
    out.update(models=count(p.get("model") for p in picks), metrics=count(p.get("metric") for p in picks), left_out=count(x for p in picks for x in (p.get("ignored") or [])),
               groups=count(p.get("group") for p in picks), gains={"low": gains[0], "mid": Teaching.median(gains), "top": gains[-1], "n": len(gains)} if len(gains) >= MIN_SHOWN else None)
    if for_teacher:
        out["who"] = sorted(({"member": r["member"].get_id(), "name": r["member"]["name"], "label": r["member"]["label"] or "", "choice": r["choice"] or {}, "reason": r["reason"] or "",
                              "updated": C.iso(r["updated"])} for r in rows), key=lambda x: str(x["label"] or x["name"]).lower())
    return out


# ---------------------------------------------------------------------------------------------- the teacher
@anvil.server.callable(require_user=True)
def class_list():
    me = C.require_user()
    rows = sorted(app_tables.classes.search(owner=me), key=lambda r: C.iso(r["created"]) or "", reverse=True)
    return C.ok(classes=[{"id": k.get_id(), "title": k["title"], "code": k["code"], "students": k["joined"] or 0, "tasks": len(app_tables.class_tasks.search(klass=k)),
                          "created": C.iso(k["created"])} for k in rows], limits=limits(me), pack=Lifetime.has_class_pack(me), gate=Lifetime.gate_on())


@tables.in_transaction
def _make(user_id, title, code, limit):
    me: typing.Any = app_tables.users.get_by_id(user_id)
    if app_tables.classes.get(code=code) is not None:
        return None
    me["last_seen"] = C.now()   # two clicks at once: the second waits, then counts again
    if len(app_tables.classes.search(owner=me)) >= limit:
        return False
    return app_tables.classes.add_row(owner=me, title=title, code=code, joined=0, created=C.now())


@anvil.server.callable(require_user=True)
def class_make(title):
    me = C.require_user()
    title = C.text(title, 60)
    if len(title) < 2:
        return C.fail("Give the class a name, for example Statistics 2, spring.")
    lim = limits(me)
    for _ in range(5):
        k = _make(me.get_id(), title, _word(8), lim["classes"])
        if k is False:
            return dict(C.fail("The free plan holds one class. Delete it, or get the class pack for up to 20." if lim is FREE else "You have %d classes. Delete one first." % lim["classes"]), locked=lim is FREE)
        if k is not None:
            return C.ok(id=k.get_id())
    return C.fail("That didn't work. Please try again.")


@anvil.server.callable(require_user=True)
def class_open(class_id):
    k = _mine(class_id)
    if k is None:
        return dict(C.fail(GONE), out=True)
    me = C.require_user()
    members = sorted(app_tables.class_members.search(klass=k), key=lambda m: (m["label"] or m["name"]).lower())
    lim = limits(me)
    return C.ok(id=k.get_id(), title=k["title"], code=k["code"], limits=lim, pack=lim is PACK, gate=Lifetime.gate_on(),
                members=[{"id": m.get_id(), "name": m["name"], "label": m["label"] or "", "joined": C.iso(m["joined"])} for m in members],
                tasks=[dict(_task(t), results=results(t, for_teacher=True), lesson=(t["source"] or {}).get("lesson") or "") for t in _tasks(k)])


@anvil.server.callable(require_user=True)
def class_rename(class_id, title):
    k, title = _mine(class_id), C.text(title, 60)
    if k is None:
        return C.fail(GONE)
    if len(title) < 2:
        return C.fail("Give the class a name.")
    k["title"] = title
    return C.ok()


@anvil.server.callable(require_user=True)
def class_new_code(class_id):
    """The old code stops working for newcomers. Students who are in stay in."""
    k = _mine(class_id)
    if k is None:
        return C.fail(GONE)
    k["code"] = _word(8)
    return C.ok(code=k["code"])


@anvil.server.callable(require_user=True)
def class_remove_member(class_id, member_id):
    k = _mine(class_id)
    m = C.row_by_id(app_tables.class_members, member_id)
    if k is None or m is None or m["klass"] != k:
        return C.fail("That student is no longer in this class.")
    _drop_member(m.get_id())
    return C.ok()


def _wipe_task(t):
    for a in app_tables.class_answers.search(task=t):
        a.delete()
    t.delete()


def wipe(k):
    """Delete a class with everything in it."""
    for t in _tasks(k):
        _wipe_task(t)
    for m in app_tables.class_members.search(klass=k):
        m.delete()
    k.delete()


@anvil.server.callable(require_user=True)
def class_delete(class_id):
    k = _mine(class_id)
    if k is not None:
        wipe(k)
    return C.ok()


def look_over(text):
    """Is this upload safe to hand to a class? (message, None) or (None, {columns, rows})."""
    if not isinstance(text, str) or not text.strip():
        return "That file is empty.", None
    if len(text.encode("utf-8")) > MAX_BYTES:
        return "That file is over 500 KB. Give the class a smaller sample.", None
    first = text.lstrip("\ufeff").split("\n", 1)[0]
    sep = max(",;\t|", key=first.count)
    try:
        rows = [r for r in csv.reader(io.StringIO(text.lstrip("\ufeff")), delimiter=sep) if any(c.strip() for c in r)]
    except csv.Error:
        return "That file can't be read as a CSV.", None
    head, body = [h.strip() for h in rows[0]], rows[1:]
    if len(head) < 2 or len(head) > MAX_COLS or len(set(head)) != len(head) or not all(head):
        return "The first row must hold 2 to %d different column names." % MAX_COLS, None
    if not 20 <= len(body) <= MAX_ROWS:
        return "The file has %d rows. A class file holds 20 to %d." % (len(body), MAX_ROWS), None
    for h in head:
        if PRIVATE.match(h):
            return "The column %s looks like personal details. Take it out first: a class file must not hold data about real people." % C.text(h, 40), None
    for r in body:
        for i, c in enumerate(r):
            if EMAIL.search(c) or PHONE.search(c):
                return "The column %s holds something that looks like an email address or a phone number. Take it out first." % C.text(head[i] if i < len(head) else "?", 40), None
    return None, {"columns": [h[:80] for h in head], "rows": len(body)}


def _when(iso):
    """The closing time from the browser (UTC ISO text): between now and a year from now, or None."""
    try:
        t = _aware(dt.datetime.fromisoformat(str(iso or "").replace("Z", "+00:00")))
    except ValueError:
        return None
    return t if t and C.now() < t < C.now() + dt.timedelta(days=370) else None


@anvil.server.callable(require_user=True)
def class_task_add(class_id, data):
    """data: {title, note, closes, source: {kind "ours", key} | {kind "lesson", slug} | {kind "file", name, text, target, task, sure}}"""
    k = _mine(class_id)
    if k is None:
        return C.fail(GONE)
    me, data = C.require_user(), data if isinstance(data, dict) else {}
    if len(app_tables.class_tasks.search(klass=k)) >= limits(me)["tasks"]:
        return C.fail("This class holds as many tasks as it can. Delete an old one first.")
    closes = _when(data.get("closes"))
    if closes is None:
        return C.fail("Pick a closing time in the future, at most a year from now.")
    src: typing.Any = data.get("source") if isinstance(data.get("source"), dict) else {}
    text: typing.Any = None
    if src.get("kind") == "lesson":
        les = Lessons.BY.get(src.get("slug"))
        if les is None or not Lessons.allowed(les, me):
            return dict(C.fail("That lesson is part of the class pack."), locked=True)
        src = {"kind": "ours", "key": les["data"], "seed": Lessons.SEED, "lesson": les["slug"]}
    if src.get("kind") == "ours":
        d = Teaching.BY.get(src.get("key"))
        if d is None:
            return C.fail("Pick one of the datasets.")
        seed = src.get("seed") if src.get("seed") == Lessons.SEED else "class"
        head = Teaching.make(d["key"], seed, 2, 1)["train"].split("\n")[0].split(",")
        source = {"kind": "ours", "key": d["key"], "seed": seed, "lesson": src.get("lesson") or "", "name": d["key"] + ".csv", "target": d["target"], "task": d["task"], "group": d["group"], "columns": head, "rows": d["n"]}
    elif src.get("kind") == "file":
        if src.get("sure") is not True:
            return C.fail("Please confirm that the file holds no data about real people.")
        problem, facts = look_over(src.get("text"))
        if problem:
            return C.fail(problem)
        if src.get("target") not in facts["columns"]:
            return C.fail("Pick the column the class should predict.")
        name = re.sub(r"[^A-Za-z0-9._ -]", "", C.text(src.get("name"), 60)) or "class.csv"
        source = {"kind": "file", "name": name, "target": src["target"], "task": src.get("task") if src.get("task") in ("binary", "multiclass", "regression") else "", "columns": facts["columns"], "rows": facts["rows"]}
        text = str(src["text"])
    else:
        return C.fail("Pick a dataset, or upload one.")
    title = C.text(data.get("title"), 80) or str(Teaching.BY[source["key"]]["title"] if source["kind"] == "ours" else source["name"])
    t = app_tables.class_tasks.add_row(klass=k, title=title, note=C.text(data.get("note"), 800, multiline=True), source=source, data=text, closes=closes, created=C.now())
    return C.ok(id=t.get_id())


def _my_task(task_id):
    me = C.require_user()
    t = C.row_by_id(app_tables.class_tasks, task_id)
    return t if t is not None and t["klass"] is not None and t["klass"]["owner"] == me else None


@anvil.server.callable(require_user=True)
def class_task_time(task_id, closes=None):
    """A new closing time (UTC ISO), or None = close now."""
    t = _my_task(task_id)
    if t is None:
        return C.fail("This task no longer exists.")
    when = _when(closes) if closes else C.now()
    if when is None:
        return C.fail("Pick a closing time in the future, at most a year from now.")
    t["closes"] = when
    return C.ok()


@anvil.server.callable(require_user=True)
def class_task_delete(task_id):
    t = _my_task(task_id)
    if t is not None:
        _wipe_task(t)
    return C.ok()


@anvil.server.callable(require_user=True)
def class_task_file(task_id):
    t = _my_task(task_id)
    return _data(t) if t is not None else C.fail("This task no longer exists.")


@anvil.server.callable(require_user=True)
def class_datasets():
    """What the teacher can choose from, with the trap (students see it after closing)."""
    C.require_user()
    return C.ok(sets=[dict(Teaching.public(d), trap=d["trap"]) for d in Teaching.LIST])
