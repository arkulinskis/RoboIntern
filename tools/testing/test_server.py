"""Server tests against the strict mock of Anvil (tools/testing/mock).

    python tools/testing/test_server.py          -> prints ALL OK, or the first failure   (no -I: reads anvil.yaml)

call(name, ...) runs a server function the way the browser does: by name, with require_user enforced,
and the reply must be JSON (a datetime or a row in a reply fails here, like it would break the page).
Add tests for every new server function: the happy path, bad input, and someone who isn't allowed.
"""
import datetime as dt
import importlib
import json
import os
import pathlib
import shutil
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
PROJECT = HERE.parents[1]
_tmp = pathlib.Path(tempfile.mkdtemp())
shutil.copytree(PROJECT / "server_code", _tmp / "app")
(_tmp / "app" / "__init__.py").write_text("")
os.environ["ANVIL_APP_YAML"] = str(PROJECT / "anvil.yaml")  # the mock's tables follow the app's own schema
sys.path[:0] = [str(HERE / "mock"), str(_tmp)]
import anvil.server  # noqa: E402
import anvil.users  # noqa: E402
import anvil.secrets  # noqa: E402
anvil.secrets.SECRETS["admin_emails"] = "admin@example.com"  # the App Secret, faked
from anvil.tables import app_tables as T  # noqa: E402

M = {p.stem: importlib.import_module("app." + p.stem) for p in sorted((PROJECT / "server_code").glob("*.py"))}
now = dt.datetime.now(dt.timezone.utc)


def call(name, *args):
    r = anvil.server.call(name, *args)
    json.dumps(r)  # strict: must be JSON-able
    return r


def as_user(row):
    anvil.users.CURRENT[0] = row
    anvil.server.session.use(row.get_id() if row is not None else None)


def denied(name, *args):
    try:
        call(name, *args)
    except anvil.server.PermissionDenied:
        return True
    return False


def ok(r, msg=""):
    assert isinstance(r, dict) and r.get("ok"), (msg, r)
    return r


def bad(r, msg=""):
    assert isinstance(r, dict) and r.get("ok") is False and r.get("error"), (msg, r)
    return r


def person(email, name=None, **kw):
    return T.users.add_row(email=email, enabled=True, signed_up=now, display_name=name, **kw)


# ---------------------------------------------------------------------------------- accounts
admin = person("admin@example.com", "The Admin")
ana = person("ana@example.com", "Ana")
bob = person("bob@example.com")

as_user(None)
assert call("get_me") is None
assert denied("update_profile", "X")
as_user(admin)
assert call("get_me")["is_admin"] is True, "ADMIN_EMAILS become admins on first sign-in"
as_user(ana)
me = call("get_me")
assert me["name"] == "Ana" and me["is_admin"] is False
assert ana["last_seen"] is not None
as_user(bob)
assert call("get_me")["name"] == "Bob", "a name comes from the email when none is set"
bad(call("update_profile", " x "))
assert ok(call("update_profile", "  Bob   Stone "))["me"]["name"] == "Bob Stone"

# ---------------------------------------------------------------------------------- feedback
as_user(None)
bad(call("submit_feedback", "bug", "hi"))
ok(call("submit_feedback", "bug", "The button is broken", "guest@example.com", {"page": "#home", "evil": "x" * 9999}))
fb = T.feedback.search()[0]
assert fb["name"] == "Guest" and fb["email"] == "guest@example.com" and "evil" not in fb["context"] and fb["status"] == "new"
for i in range(4):
    ok(call("submit_feedback", "idea", "Idea number %d" % i))
bad(call("submit_feedback", "idea", "One too many this hour"), "rate limit")
as_user(ana)
ok(call("submit_feedback", "nonsense-kind", "Signed-in feedback"))
assert T.feedback.get(message="Signed-in feedback")["kind"] == "other"
assert denied("list_feedback")
as_user(admin)
lst = call("list_feedback")
assert lst["counts"]["new"] == 6 and len(lst["items"]) == 6
fid = lst["items"][0]["id"]
ok(call("set_feedback_status", fid, "done", "Fixed it"))
assert call("list_feedback", "done")["items"][0]["note"] == "Fixed it"
bad(call("set_feedback_status", fid, "weird"))
bad(call("set_feedback_status", "nope", "done"))
ok(call("delete_feedback", fid))
assert len(call("list_feedback")["items"]) == 5

# ---------------------------------------------------------------------------------- admin
as_user(ana)
for fn, args in [("admin_overview", ()), ("list_users", ()), ("set_admin", (bob.get_id(), True)), ("demo_load", ()), ("demo_remove", ())]:
    assert denied(fn, *args), fn
as_user(admin)
ov = call("admin_overview")
assert ov["users"] == 3 and ov["admins"] == 1 and ov["feedback_new"] == 5 and ov["snippets"] == 0
assert len(call("list_users")["users"]) == 3 and len(call("list_users", "bob")["users"]) == 1
ok(call("set_admin", bob.get_id(), True))
assert bob["is_admin"] is True
bad(call("set_admin", admin.get_id(), False), "can't remove your own admin")
ok(call("set_enabled", bob.get_id(), False))
assert bob["enabled"] is False
bad(call("set_enabled", admin.get_id(), False))
ok(call("set_enabled", bob.get_id(), True))
ok(call("set_admin", bob.get_id(), False))
assert bob["is_admin"] is False

# ---------------------------------------------------------------------------------- demo data + the commons
SPEC = {"columns": [{"name": "date", "type": "datetime", "role": "time"}, {"name": "store", "type": "categorical", "role": "group"},
                    {"name": "promo", "type": "boolean", "role": "feature", "key": True, "known": True},
                    {"name": "sales", "type": "numeric", "role": "target"}, {"name": "evil", "type": "<script>", "role": "boss"}],
        "task": "forecast", "freq": "D", "horizon": 14, "rows": "m", "weights": {"acc": 0.5, "interp": 0.25, "speed": "x"},
        "intervals": True, "file": "sales.csv", "values": [1, 2, 3]}
FILES = {"train": "print('hi')\r\n", "predict": "x = 1", "requirements": "pandas", "junk": "no"}

# the new tasks and the tuning flag survive cleaning; unknown tasks don't
cs = M["Specs"].clean_spec({"columns": [{"name": "amount", "type": "numeric"}], "task": "anomaly", "tune": 1})
assert cs["task"] == "anomaly" and cs["tune"] is True
assert M["Specs"].clean_spec({"task": "cluster"})["task"] == "cluster" and M["Specs"].clean_spec({"task": "evil"})["task"] == "regression"
assert M["Specs"].clean_spec({})["tune"] is False

as_user(None)
com = call("list_commons")
n_demo = len(M["DemoData"].DEMO_SNIPPETS)
assert M["DemoData"].state() == "loaded" and com["total"] == n_demo, "demo loads on first visit"
assert all(not s["mine"] for s in com["items"]) and com["items"][0]["author"]
assert "email" not in json.dumps(com) or "@" not in json.dumps(com), "no emails in the commons"
assert call("list_commons", "churn")["total"] == 2, "search by title"
assert call("list_commons", None, "lgbm")["total"] == 1 and call("list_commons", None, None, "binary")["total"] == 2
cited = call("list_commons", None, None, None, "cited")["items"]
assert cited[0]["cites"] >= cited[-1]["cites"]
demo_id = com["items"][0]["id"]
assert call("get_snippet", demo_id)["snippet"]["files"] is None, "demo listings are generated in the browser"
assert not call("get_snippet", demo_id)["snippet"]["can_edit"]
bad(call("get_snippet", "nope"))
assert denied("get_notebook") and denied("save_snippet", None, {}) and denied("fork_snippet", demo_id) and denied("save_dataset", None, "x", SPEC)

# ---------------------------------------------------------------------------------- notebook: listings
as_user(ana)
nb = call("get_notebook")
assert nb["snippets"] == [] and nb["stats"]["snippets"] == 0
bad(call("save_snippet", None, {"title": "x", "model": "lgbm", "spec": SPEC}), "title too short")
bad(call("save_snippet", None, {"title": "Sales", "model": "Bad Model!", "spec": SPEC}), "bad model slug")
bad(call("save_snippet", None, {"title": "Sales", "model": "lgbm", "spec": "nope"}), "spec must be a dict")
bad(call("save_snippet", None, "nope"))
r = ok(call("save_snippet", None, {"title": "Sales forecast", "model": "lgbm", "spec": SPEC, "files": FILES,
                                   "notes": "My notes", "tags": ["Retail ", "retail", "a b", "x" * 50], "is_public": False}))["snippet"]
sid = r["id"]
assert r["can_edit"] and r["mine"] and not r["is_public"] and r["task"] == "forecast" and r["target"] == "sales"
assert r["files"]["train"] == "print('hi')\n" and "junk" not in r["files"], "files cleaned"
assert r["tags"][0] == "retail" and len(r["tags"]) == 3, r["tags"]
row = T.snippets.get_by_id(sid)
assert row["spec"]["columns"][-1] == {"name": "evil", "type": "numeric", "role": "feature", "key": False, "known": False}
assert "values" not in row["spec"] and row["spec"]["weights"]["speed"] == round(1 / 3.0, 4), "spec cleaned, no sample values"
ok(call("save_snippet", sid, {"starred": True}))
assert T.snippets.get_by_id(sid)["starred"] is True and T.snippets.get_by_id(sid)["title"] == "Sales forecast", "partial update keeps the rest"
nb = call("get_notebook")
assert nb["stats"]["snippets"] == 1 and nb["snippets"][0]["no"] == 1
assert call("get_snippet", sid)["snippet"]["can_edit"]
as_user(bob)
bad(call("get_snippet", sid), "private listings stay private")
bad(call("save_snippet", sid, {"title": "Hijack"}), "can't edit someone else's listing")
bad(call("delete_snippet", sid))
bad(call("fork_snippet", sid), "can't fork a private listing")
as_user(ana)
ok(call("save_snippet", sid, {"is_public": True}))
as_user(None)
assert call("list_commons")["total"] == n_demo + 1 and not call("get_snippet", sid)["snippet"]["can_edit"]
as_user(bob)
fork = ok(call("fork_snippet", sid))["snippet"]
assert fork["mine"] and not fork["is_public"] and fork["forked_from"]["id"] == sid and fork["title"] == "Sales forecast"
assert T.snippets.get_by_id(sid)["cites"] == 1, "forking cites the original"
own = ok(call("fork_snippet", fork["id"]))["snippet"]
assert own["title"].startswith("Copy of") and T.snippets.get_by_id(fork["id"])["cites"] == 0, "copying your own doesn't cite"
ok(call("delete_snippet", own["id"]))
demo_fork = ok(call("fork_snippet", demo_id))["snippet"]
assert demo_fork["files"] is None and demo_fork["spec"]["columns"]

# ---------------------------------------------------------------------------------- notebook: data descriptions
as_user(ana)
bad(call("save_dataset", None, "x", SPEC))
bad(call("save_dataset", None, "Empty", {"columns": []}))
ds = ok(call("save_dataset", None, "Store sales", SPEC))["dataset"]
assert ds["ncols"] == 5 and ds["target"] == "sales" and ds["spec"]["task"] == "forecast" and "values" not in ds["spec"]
ok(call("save_dataset", ds["id"], "Store sales v2", SPEC))
assert [d["name"] for d in call("list_datasets")["datasets"]] == ["Store sales v2"]
as_user(bob)
bad(call("save_dataset", ds["id"], "Mine now", SPEC))
bad(call("delete_dataset", ds["id"]))
assert call("list_datasets")["datasets"] == []
as_user(ana)
ok(call("delete_dataset", ds["id"]))
assert call("list_datasets")["datasets"] == []

# ---------------------------------------------------------------------------------- admin: commons moderation, demo data
as_user(ana)
assert denied("admin_commons") and denied("admin_unpublish", sid)
as_user(admin)
assert len(call("admin_commons")["items"]) == n_demo + 1
ov = call("admin_overview")
assert ov["snippets"] == 3 and ov["public"] == n_demo + 1 and ov["datasets"] == 0
ok(call("admin_unpublish", sid))
bad(call("admin_unpublish", "nope"))
as_user(bob)
bad(call("get_snippet", sid), "unpublished = private again")
assert call("get_snippet", fork["id"])["snippet"].get("forked_from") is None, "a private source isn't linked"
as_user(admin)
assert call("get_snippet", sid)["ok"], "admins can read private listings (moderation)"
ok(call("demo_remove"))
assert M["DemoData"].state() == "removed" and call("list_commons")["total"] == 0, "removing demo data"
assert not T.users.search(is_demo=True)
assert T.snippets.get_by_id(demo_fork["id"])["forked_from"] is None, "a real fork of a demo listing survives its removal"
as_user(None)
call("list_commons")
assert M["DemoData"].state() == "removed", "removed demo data doesn't come back by itself"
as_user(admin)
ok(call("demo_load"))
ok(call("demo_load"))
assert call("list_commons")["total"] == n_demo, "reloading replaces the demo instead of doubling it"
ok(call("delete_snippet", fork["id"]), "admins can delete any listing")
as_user(ana)
ok(call("delete_snippet", sid))
assert call("get_notebook")["snippets"] == []

# ---------------------------------------------------------------------------------- production pack, listing limit, CSV reading options
import ast
PSPEC = {"task": "binary", "rows": "s", "file": "customers.csv", "read": {"sep": ";", "dec": ",", "enc": "cp1252", "dayfirst": True, "evil": "x", "na": ["-999", 3]},
         "columns": [{"name": "plan", "type": "categorical", "role": "feature"}, {"name": "spend", "type": "numeric", "role": "feature"}, {"name": 'od"d\nname', "type": "numeric", "role": "feature"},
                     {"name": "churned", "type": "boolean", "role": "target"}]}
read = M["Specs"].clean_spec(PSPEC)["read"]
assert read["sep"] == ";" and read["dec"] == "," and "evil" not in read, read
as_user(None)
prev = call("pack_preview", PSPEC, "lgbm")
assert prev["checks"] and not prev["gate"], prev
assert denied("make_pack", PSPEC, "lgbm", "T") and denied("listing_room")
as_user(ana)
pack = ok(call("make_pack", PSPEC, "lgbm", "Churn"))["files"]
assert {"guard.py", "safe_predict.py", "monitor.py", "self_test.py", "RUNBOOK.md"} <= set(pack), list(pack)
for n, text in pack.items():
    if n.endswith(".py"):
        ast.parse(text)
bad(call("make_pack", {"columns": []}, "lgbm", "Empty"))
LT = M["Lifetime"]
assert LT.unlocked(ana) and call("listing_room")["left"] is None, "no limit while payments are off"
was = LT.gate_on, LT.unlocked
try:
    LT.gate_on = lambda *a, **k: True
    LT.unlocked = lambda *a, **k: False
    bad(call("make_pack", PSPEC, "lgbm", "Churn"), "locked without lifetime access")
    data = {"title": "One more", "model": "lgbm", "task": "binary", "spec": PSPEC, "files": {"train": "a", "predict": "b", "requirements": "c"}}
    made = [ok(call("save_snippet", None, data))["snippet"]["id"] for _ in range(call("listing_room")["left"])]
    assert len(made) == 5 and call("listing_room")["left"] == 0
    bad(call("save_snippet", None, data), "the sixth listing asks for lifetime access")
    ok(call("save_snippet", made[0], {"starred": True}), "existing listings stay editable")
    for i in made:
        ok(call("delete_snippet", i))
finally:
    LT.gate_on, LT.unlocked = was

# ---------------------------------------------------------------------------------- practice data, classes
import re as _re  # noqa: E402
TE, CL, WE, LE = M["Teaching"], M["Classes"], M["Weekly"], M["Lessons"]
slugs = set(_re.findall(r"slug: '([a-z0-9-]+)'", (PROJECT / "theme" / "assets" / "ri-engine.js").read_text(encoding="utf-8")))
assert not (M["Specs"].MODELS - slugs), "Specs.MODELS names models the engine doesn't have: %s" % (M["Specs"].MODELS - slugs)
for d in TE.LIST:
    a, b = TE.make(d["key"], "s1"), TE.make(d["key"], "s1")
    assert a == b and a != TE.make(d["key"], "s2"), "the same seed gives the same rows"
    head = a["train"].split("\n")[0].split(",")
    assert d["target"] in head and d["target"] not in a["new"].split("\n")[0].split(",") and len(a["answers"]) == d["m"]
    assert TE.error(d, a["answers"], a["answers"]) == 0 < TE.lazy(d, a["train"], a["answers"])[1]

later = (now + dt.timedelta(days=3)).isoformat()
as_user(ana)
cid = ok(call("class_make", "Statistics 2"))["id"]
kl = ok(call("class_open", cid))
code = kl["code"]
tid = ok(call("class_task_add", cid, {"title": "Parcels", "note": "Look closely", "closes": later, "source": {"kind": "ours", "key": "parcels"}}))["id"]
bad(call("class_task_add", cid, {"title": "x", "closes": "2020-01-01T00:00:00Z", "source": {"kind": "ours", "key": "parcels"}}), "closing time in the past")
up = "size,shop,late\n" + "\n".join("%d,A%d,%s" % (i, i % 3, "yes" if i % 4 else "no") for i in range(40)) + "\n"
src = {"kind": "file", "name": "shop.csv", "text": up, "target": "late", "task": "binary"}
bad(call("class_task_add", cid, {"closes": later, "source": src}), "not confirmed")
src["sure"] = True
fid = ok(call("class_task_add", cid, {"closes": later, "source": src}))["id"]
for text in (up.replace("A1", "kim@example.com", 1), up.replace("A1", "+371 2912 3456", 1), up.replace("shop,", "phone,", 1), "a,b\n1,2\n", up + "1,A,yes\n" * 2100, "a,b\n" + "x" * 600000):
    bad(call("class_task_add", cid, {"closes": later, "source": dict(src, text=text)}), "personal details, too small, too long, too big")
# students: no account
as_user(None)
bad(call("class_look", "AAAAAAAA"))
look = ok(call("class_look", code[:4].lower() + " " + code[4:]))
assert look["title"] == "Statistics 2" and len(look["names"]) == 6 and "owner" not in look and "ana" not in json.dumps(look).lower()
bad(call("class_join", code, "Ana from room 4", ""), "no typed names")
seats = [ok(call("class_join", code, n, "seat %d" % i))["seat"] for i, n in enumerate(look["names"][:4])]
assert bad(call("class_join", code, look["names"][0], ""))["names"], "a taken name offers others"
s0, s1 = seats[0], seats[1]
page = ok(call("class_student", s0))
assert len(page["tasks"]) == 2 and page["name"] == look["names"][0]
assert ok(call("class_file", s0, tid))["text"].startswith("weight_kg,") and ok(call("class_file", s0, fid))["text"] == up
bad(call("class_student", dict(s0, key="AAAA-AAAA-AAAA")), "wrong key")
bad(call("class_student", dict(s0, member=s1["member"])), "another student's seat with my key")
bad(call("class_student", None))
pick = {"task": "binary", "model": "logreg", "metric": "ROC AUC", "target": "damaged", "ignored": ["claim_number", "<b>rude</b>"], "gain": 61, "note": "rude"}
ok(call("class_hand_in", s0, tid, pick, "My secret reason"))
ok(call("class_hand_in", s0, tid, dict(pick, model="rf"), "Better reason"))
bad(call("class_hand_in", s0, tid, dict(pick, model="rude words"), ""), "only models we know")
bad(call("class_hand_in", dict(s0, key="x"), tid, pick, ""))
mine = [t for t in ok(call("class_student", s0))["tasks"] if t["id"] == tid][0]
assert mine["mine"]["model"] == "rf" and mine["mine"]["ignored"] == ["claim_number"] and "results" not in mine, "own answer, no comparison before closing"
assert "rude" not in json.dumps(mine)
other = [t for t in ok(call("class_student", s1))["tasks"] if t["id"] == tid][0]
assert other["mine"] is None and "reason" not in json.dumps(other), "another student sees nothing of it"
back = ok(call("class_return", code, s0["key"].lower()))["seat"]
assert back["member"] == s0["member"] and back["name"] == s0["name"]
bad(call("class_return", code, "AAAA-AAAA-AAAA"))
as_user(bob)
for name, args in (("class_open", (cid,)), ("class_rename", (cid, "Mine now")), ("class_new_code", (cid,)), ("class_task_add", (cid, {"closes": later, "source": {"kind": "ours", "key": "cafe"}})),
                   ("class_remove_member", (cid, s0["member"])), ("class_task_time", (tid, None)), ("class_task_file", (tid,))):
    bad(call(name, *args), "another instructor: " + name)
call("class_delete", cid)
call("class_task_delete", tid)
as_user(ana)
assert len(ok(call("class_open", cid))["tasks"]) == 2 and call("class_open", cid)["title"] == "Statistics 2", "another instructor's delete did nothing"
as_user(None)
for i, s in enumerate(seats[1:3]):
    ok(call("class_hand_in", s, tid, dict(pick, gain=50 + i), "r%d" % i))
as_user(ana)
ok(call("class_task_time", tid))
who = [t for t in call("class_open", cid)["tasks"] if t["id"] == tid][0]["results"]
assert who["n"] == 3 and [w["label"] for w in who["who"]] == ["seat 0", "seat 1", "seat 2"] and who["who"][0]["reason"] == "Better reason"
as_user(None)
bad(call("class_hand_in", s0, tid, pick, ""), "closed")
page = ok(call("class_student", seats[3]))
res = [t for t in page["tasks"] if t["id"] == tid][0]["results"]
assert res["n"] == 3 and res["models"] == [{"what": "logreg", "n": 2}, {"what": "rf", "n": 1}] and res["left_out"] == [{"what": "claim_number", "n": 3}] and res["trap"]
for word in ["who", "reason", "seat 0"] + look["names"][:3]:
    assert word not in json.dumps(page), "the class never sees who: " + word
ok(call("class_leave", seats[1]))
as_user(ana)
res = [t for t in call("class_open", cid)["tasks"] if t["id"] == tid][0]["results"]
assert res["n"] == 2 and len(call("class_open", cid)["members"]) == 3, "leaving takes the answers along"
as_user(None)
assert [t for t in call("class_student", s0)["tasks"] if t["id"] == tid][0]["results"].get("few"), "under three answers there are no counts"
as_user(ana)
old = code
code = ok(call("class_new_code", cid))["code"]
as_user(None)
bad(call("class_look", old))
ok(call("class_student", s0), "a student stays in when the code changes")
# limits while payments are on
was = LT.gate_on
try:
    LT.gate_on = lambda *a, **k: True
    as_user(ana)
    assert bad(call("class_make", "Second"))["locked"] and call("class_list")["limits"]["students"] == 10
    bad(call("class_task_add", cid, {"closes": later, "source": {"kind": "lesson", "slug": "costs"}}), "a lesson of the pack")
    ok(call("class_task_add", cid, {"closes": later, "source": {"kind": "lesson", "slug": "leak"}}))
    T.classes.get(code=code)["joined"] = 10
    as_user(None)
    assert call("class_look", code)["full"]
    bad(call("class_join", code, look["names"][5], ""), "full")
    assert call("lesson_get", "costs")["locked"] and "answers" not in call("lesson_get", "leak") and call("lesson_get", "leak")["handout"]
    assert denied("lesson_answers", "leak")
    bad(call("lesson_data", "costs"))
    as_user(bob)
    assert bad(call("lesson_answers", "leak"))["need"] == "class"
    as_user(ana)
    assert len(ok(call("lesson_answers", "leak"))["answers"]) == 6
    assert bad(call("lesson_answers", "costs"))["locked"]
    row = T.lifetime_purchases.add_row(user=ana, email="ana@example.com", status="paid", amount=2900, created=now, product="")
    assert LT.unlocked(ana) and not LT.has_class_pack(ana), "lifetime access does not open the class pack"
    row["product"] = "class"
    assert LT.unlocked(ana) and LT.has_class_pack(ana), "the class pack includes lifetime access"
    ok(call("lesson_answers", "costs"))
    second = ok(call("class_make", "Second"))["id"]
    row["status"] = "refunded"
    bad(call("lesson_answers", "costs"), "refunded")
    ok(call("class_delete", second))
    row.delete()
finally:
    LT.gate_on = was
as_user(ana)
ok(call("class_delete", cid))
assert not list(T.class_members.search()) and not list(T.class_tasks.search()) and not list(T.class_answers.search()), "deleting a class leaves nothing behind"

# ---------------------------------------------------------------------------------- the weekly challenge
as_user(None)
c0 = ok(call("challenge_now"))
assert c0["board"] == [] and c0["mine"] is None and c0["last"] is None and "answers" not in json.dumps(c0) and "trap" not in json.dumps(c0)
files = ok(call("challenge_files", "now"))
assert set(files) == {"ok", "key", "train", "new", "data"} and files["data"]["target"] not in files["new"].split("\n")[0].split(",")
bad(call("challenge_files", "last"))
wk = T.challenge_weeks.get(week=c0["week"])
assert denied("challenge_enter", c0["week"], c0["names"][0], wk["answers"], {})
as_user(ana)
parts = {"what": "How long a guest will wait at the counter.", "column": c0["columns"][0], "why": "More people ahead means a longer wait", "left": "The playlist number is only noise here", "own": 0.0, "wrong": "On days when a machine breaks down"}
half = [("no" if a == "yes" else a) if isinstance(a, str) else a + 1 for a in wk["answers"]]
bad(call("challenge_enter", c0["week"], "Kim Smith", half, parts), "no typed names")
bad(call("challenge_enter", c0["week"], c0["names"][0], half[:-1], parts), "a row is missing")
bad(call("challenge_enter", c0["week"], c0["names"][0], ["maybe"] * len(half), parts))
bad(call("challenge_enter", c0["week"], c0["names"][0], [float("nan")] * len(half), parts))
bad(call("challenge_enter", "2020-01-06", c0["names"][0], half, parts), "a closed week")
ok(call("challenge_enter", c0["week"], c0["names"][0], half, parts))
c1 = call("challenge_now")
assert c1["mine"]["final"] is None and c1["mine"]["live"] > 0 and c1["mine"]["checks"] == [True, True, True, True, False, True] and c1["board"][0]["mine"]
as_user(bob)
bad(call("challenge_enter", c0["week"], c0["names"][0], half, parts), "the name is taken")
ok(call("challenge_enter", c0["week"], c0["names"][1], wk["answers"], dict(parts, own=0, what="An RMSE with gradient boosting")))
c2 = call("challenge_now")
assert [b["error"] for b in c2["board"]][0] == 0 and c2["board"][0]["clarity"] == 5, c2["board"]
for word in ("guest will wait", "ana@", "final"):
    assert word not in json.dumps([c2["board"], c2["data"]]), "nobody reads what others wrote"
wk["week"] = (dt.date.fromisoformat(c0["week"]) - dt.timedelta(days=7)).isoformat()   # a week later
c3 = call("challenge_now")
assert c3["board"] == [] and c3["last"]["trap"] and c3["last"]["mine"]["final"] == 0 and len(c3["last"]["board"]) == 2
assert files["data"]["target"] in ok(call("challenge_files", "last"))["new"].split("\n")[0].split(",")
ok(call("challenge_leave"))
row = T.challenge_entries.get(week=wk, user=ana)
row["tries"] = WE.MAX_TRIES

# ---------------------------------------------------------------------------------- model cards
as_user(ana)
bad(call("card_save", None, {"title": "Late bikes"}), "a purpose is needed")
card = {"title": "Late bikes", "purpose": "Keep a spare bike ready.", "results": [{"label": "Gain", "value": "35%"}, "junk"], "columns": ["trip_km"], "rows_of_data": [[1, 2]], "sample": "1,2,3"}
tok = ok(call("card_save", None, card))["token"]
as_user(None)
got = ok(call("card_get", tok))
assert got["card"]["results"] == [{"label": "Gain", "value": "35%", "note": ""}] and "sample" not in got["card"] and "rows_of_data" not in got["card"] and "ana" not in json.dumps(got)
assert denied("card_list") and denied("card_end", tok)
as_user(bob)
bad(call("card_end", tok))
bad(call("card_save", tok, card))
call("card_delete", tok)
as_user(ana)
ok(call("card_end", tok))
as_user(None)
gone = bad(call("card_get", tok))
assert gone == call("card_get", "a" * 20) == call("card_get", None), "an ended link looks like no link"
as_user(ana)
ok(call("card_save", tok, card))
as_user(None)
ok(call("card_get", tok))
as_user(ana)
ok(call("card_delete", tok))

# ---------------------------------------------------------------------------------- Privacy & Terms
if "legal_server" in M:
    as_user(ana)
    st = call("legal_state")
    assert st["signedIn"] and st["accepted_version"] is None
    ok(call("legal_accept", st["version"], "signup"))
    assert ana["legal_source"] == "signup" and call("legal_state")["accepted_version"] == st["version"]

# ---------------------------------------------------------------------------------- every callable is covered by a permission check
# A callable that changes data without require_user / a C.require_* check is a security hole. List the public ones here.
PUBLIC = {"log_client_error", "session_ping", "get_me", "submit_feedback", "list_commons", "get_snippet", "legal_state", "legal_accept", "lifetime_status", "lifetime_confirm",
          "class_look", "class_join", "class_return", "class_student", "class_file", "class_hand_in", "class_leave",  # students: no account, the code or their own key is checked
          "challenge_now", "challenge_files", "lesson_list", "lesson_get", "lesson_data", "card_get",  # read only
          "pack_preview"}  # pack_preview: a list of checks for the caller's own column names, nothing stored
for name, (f, need) in sorted(anvil.server.CALLABLES.items()):
    if name in PUBLIC:
        continue
    assert need, "%s is callable by anyone: add require_user=True (or list it in PUBLIC in test_server.py)" % name

print("ALL OK (%d server functions)" % len(anvil.server.CALLABLES))
