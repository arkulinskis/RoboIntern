import json

import anvil.server
from anvil import *
from anvil.js import window

from ._anvil_designer import ChallengeTemplate
from ... import classroom, router, state

esc = state.esc
DRAFT = "ri-challenge-draft"


def scored(d):
    """How the error of a dataset is counted, in words."""
    if d["task"] == "binary":
        fp, fn = d["cost"]
        return "cost per 100 rows: %s for a false alarm, %s for a missed yes" % (fp, fn)
    if d["cost"]:
        return "average cost: %s for each %s too low, %s for each %s too high" % (d["cost"][0], d["unit"], d["cost"][1], d["unit"])
    return "average miss, in %s" % d["unit"]


class Challenge(ChallengeTemplate):
    """#challenge: the weekly dataset challenge (server: Weekly.py). This week's files, an entry from predictions.csv or a first
    one trained in the browser (RI.quickGuess), six lines of explanation with the checklist, the board, and last week's answers.
    Only the predictions, the chosen made-up name and the six lines are sent."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.name, self.names, self.guesses, self.data = "", [], None, None
        window.RI.takeChoice()   # coming back from the Lab: this page needs predictions, not the choice
        state.live(self.guess_label)
        for box in (self.what_box, self.why_box, self.left_box, self.wrong_box):
            state.set_control_attr(box, "maxlength", "240")
        state.set_control_attr(self.own_box, "inputmode", "decimal")
        state.acts(self, {"name": self._pick_name, "last_train": lambda a: self._last("train"), "last_new": lambda a: self._last("new")})
        self.load()

    def load(self):
        d = anvil.server.call("challenge_now")
        self.d, w = d, d["data"]
        self.dom_nodes["title"].textContent = w["title"]
        self.story.text = w["story"] + " All rows are invented."
        self.dom_nodes["facts"].innerHTML = "".join("<div><dt>%s</dt><dd>%s</dd></div>" % x for x in (
            ("Predict", "<code>%s</code>" % esc(w["target"])), ("Learn from", "%s rows" % w["rows"]), ("Predict for", "%s new rows" % w["new_rows"]),
            ("Counted as", esc(scored(w))), ("Beat this", "%s (%s)" % (d["lazy"]["error"], esc(d["lazy"]["who"]))), ("Closes", esc(state.date_time(d["closes"])))))
        self.column_drop.items = [("Choose a column", "")] + [(c, c) for c in d["columns"]]
        mine = d["mine"]
        self.leave_button.visible = bool(mine)
        self.enter_button.visible = bool(state.me())
        self.signin_button.visible = not state.me()
        self.enter_button.text = "Replace my entry" if mine else "Enter"
        self.dom_nodes["mine"].innerHTML = self._mine_html(mine) if mine else ""
        if mine:
            self.name, parts = mine["name"], mine["parts"]
            self.names = [mine["name"]] + [n for n in d["names"] if n != mine["name"]][:5]
        else:
            self.names = d["names"]
            self.name = self.names[0] if self.names else ""
            try:
                draft = json.loads(state.store_get(DRAFT, "{}"))
            except Exception:
                draft = {}
            parts = draft.get("parts") or {} if draft.get("week") == d["week"] else {}
        for box, key in ((self.what_box, "what"), (self.why_box, "why"), (self.left_box, "left"), (self.wrong_box, "wrong")):
            box.text = parts.get(key) or ""
        self.own_box.text = str(parts["own"]) if parts.get("own") is not None else ""
        self.column_drop.selected_value = parts.get("column") if parts.get("column") in d["columns"] else ""
        self._draw_names()
        self.dom_nodes["board"].innerHTML = self._board(d["board"], "Nobody has entered this week. The first entry stands alone at the top.")
        self._draw_last(d["last"])

    def _mine_html(self, m):
        return ('<div class="cw-note wk-mine"><p><b>You are in as %s.</b> Error so far: %s. Clear explanation: %d of 6. You can enter %s more this week.</p>%s</div>' % (
            esc(m["name"]), m["live"], m["clarity"], state.plural(m["left"], "time"), self._checks(m["checks"])))

    def _checks(self, got):
        return '<ul class="wk-checks">%s</ul>' % "".join('<li class="%s"><b>%s</b> %s</li>' % ("ok" if g else "no", "Yes" if g else "Not yet", esc(t)) for g, t in zip(got, self.d["checks"]))

    def _board(self, rows, empty):
        if not rows:
            return '<p class="muted">%s</p>' % esc(empty)
        return '<div class="cw-scroll" tabindex="0" role="region" aria-label="Entries"><table class="cw-table wk-board"><tr><th>Name</th><th>Error</th><th>Clear explanation</th></tr>%s</table></div>' % "".join(
            '<tr%s><td>%s%s</td><td>%s</td><td>%d of 6</td></tr>' % (' class="is-me"' if r["mine"] else "", esc(r["name"]), " (you)" if r["mine"] else "", r["error"], r["clarity"]) for r in rows)

    def _draw_last(self, x):
        self.last_part.visible = bool(x)
        if not x:
            return
        self.dom_nodes["last"].innerHTML = (
            '<h3>%s</h3><p>%s</p><p class="cw-trap"><b>What the data hid:</b> %s</p><p class="muted">Lazy guess on the final half: %s (%s).</p>%s'
            '<div class="ui-row"><button type="button" class="ui-btn sm" data-act="last_train">train.csv</button><button type="button" class="ui-btn sm" data-act="last_new">new rows with the answers</button></div>') % (
            esc(x["data"]["title"]), esc(x["data"]["story"]), esc(x["trap"]), x["lazy"]["error"], esc(x["lazy"]["who"]), self._board(x["board"], "Nobody entered last week."))

    # ---- names
    def _draw_names(self):
        self.dom_nodes["names"].innerHTML = "".join('<button type="button" class="cw-name%s" aria-pressed="%s" data-act="name" data-arg="%s">%s</button>' % (
            " on" if n == self.name else "", "true" if n == self.name else "false", esc(n), esc(n)) for n in self.names)

    def _pick_name(self, name):
        self.name = name
        self._draw_names()
        self.dom_nodes["names"].querySelector('[aria-pressed="true"]').focus()

    # ---- the files
    def _files(self):
        if self.data is None:
            self.data = state.call("challenge_files", "now")
        return self.data

    @handle("train_button", "click")
    def train_button_click(self, **event_args):
        f = self._files()
        if f:
            window.RI.saveText("train.csv", f["train"])

    @handle("new_button", "click")
    def new_button_click(self, **event_args):
        f = self._files()
        if f:
            window.RI.saveText("new.csv", f["new"])

    @handle("lab_button", "click")
    def lab_button_click(self, **event_args):
        f = self._files()
        if f:
            w = self.d["data"]
            classroom.to_lab({"name": "train.csv", "text": f["train"], "target": w["target"], "task": w["task"], "group": w["group"]}, "Weekly challenge: " + w["title"],
                             "Counted as: %s. Set the same costs in the Lab, take train.py and predict.py, and run them on your computer." % scored(w), "Back with my predictions", "challenge")

    def _last(self, which):
        f = state.call("challenge_files", "last")
        if f:
            window.RI.saveText("last-week-%s.csv" % ("train" if which == "train" else "answers"), f[which])

    # ---- the predictions
    @handle("file_button", "click")
    def file_button_click(self, **event_args):
        raw = str(window.RI.pickFile(".csv,text/csv", 2000000) or "")
        if not raw:
            return
        f = json.loads(raw)
        if f.get("big"):
            state.toast("That file is too big for a list of predictions.", "error")
            return
        r = json.loads(str(window.RI.predictionsOf(f["text"])))
        n = self.d["data"]["new_rows"]
        if r.get("error"):
            state.toast(r["error"], "error")
        elif len(r["values"]) != n:
            state.toast("There are %d new rows, and this file has %s." % (n, state.plural(len(r["values"]), "prediction")), "error")
        else:
            self.guesses = r["values"]
            self.guess_label.text = "%s: %d predictions, ready." % (f["name"], n)

    @handle("quick_button", "click")
    def quick_button_click(self, **event_args):
        f = self._files()
        if not f:
            return
        w = self.d["data"]
        self.quick_button.enabled = False
        self.guess_label.text = "Training two small models in this browser..."
        try:
            r = json.loads(str(window.RI.quickGuess(f["train"], f["new"], json.dumps({"target": w["target"], "task": w["task"], "group": w["group"], "cost": w["cost"]}))))
        finally:
            self.quick_button.enabled = True
        self.guesses = r["values"]
        self.guess_label.text = "Ready: %d predictions from %s. In its own test the error was about %s." % (len(r["values"]), r["model"], r["error"])

    # ---- entering
    def _parts(self):
        own = (self.own_box.text or "").strip().replace(",", ".")
        try:
            own = float(own) if own else None
        except ValueError:
            own = None
        return {"what": self.what_box.text or "", "column": self.column_drop.selected_value or "", "why": self.why_box.text or "", "left": self.left_box.text or "", "own": own, "wrong": self.wrong_box.text or ""}

    @handle("signin_button", "click")
    def signin_button_click(self, **event_args):
        state.store_set(DRAFT, json.dumps({"week": self.d["week"], "parts": self._parts()}))
        router.remember_after("#challenge")
        router.go("auth", "signup")

    @handle("enter_button", "click")
    def enter_button_click(self, **event_args):
        if not self.guesses:
            state.toast("Add your predictions first: your file, or a first entry made here.", "error")
            return
        r = anvil.server.call("challenge_enter", self.d["week"], self.name, self.guesses, self._parts())
        if not r.get("ok"):
            if r.get("names"):
                self.names, self.name = r["names"], r["names"][0]
                self._draw_names()
            state.toast(r["error"], "error")
            return
        state.store_set(DRAFT, "{}")
        state.toast("You're in.", "ok")
        self.load()
        self.dom_nodes["mine"].scrollIntoView()

    @handle("leave_button", "click")
    def leave_button_click(self, **event_args):
        if confirm("Your name, predictions score and explanation are deleted.", title="Take your entry back?", buttons=[("Keep it", False), ("Delete it", True)], role="app-dialog"):
            if state.call("challenge_leave"):
                state.toast("Your entry is deleted.", "ok")
                self.load()
