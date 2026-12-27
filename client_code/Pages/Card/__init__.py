import json

import anvil.server
from anvil import *
from anvil.js import window

from ._anvil_designer import CardTemplate
from ... import readout, router, state

esc = state.esc
# what can be ticked: (key, label, the card's fields it covers, on at the start)
PARTS = [("model", "Model and kind of question", ("model", "task"), True), ("metric", "How it is judged", ("metric", "cost"), True), ("results", "The results", ("results",), True),
         ("size", "How much data, and whether it is enough", ("data", "size"), True), ("target", "The column it predicts", ("target",), False), ("columns", "The columns it looks at", ("columns",), False),
         ("left_out", "The columns left out", ("left_out",), False), ("groups", "Errors by group", ("groups",), False)]


def _n(x):
    """A number for a reader: 1,840 or 12.3 or 0.41 (no "{:,}" here: the browser's Python lacks it)."""
    if abs(x) >= 100:
        return ("-" if x < 0 else "") + readout._commas(abs(round(x)))
    return "%.1f" % x if abs(x) >= 10 else "%.2f" % x


def results_of(text):
    """(results, groups) lines for the card from what train.py printed (readout.parse)."""
    m, out, groups = readout.parse(text), [], []

    def add(label, value, note=""):
        out.append({"label": label, "value": value, "note": note})

    if m.get("race"):
        r = m["race"]
        add("Gain over the lazy guess", "%+.0f%%" % r["gain"], "%+.0f%% to %+.0f%% across the folds, better in %d of %d" % (r["low"], r["top"], r["wins"], r["of"]))
    if "mae" in m:
        add("Typical miss", _n(m["mae"]), ("the lazy guess misses by %s" % _n(m["mae_base"])) if m.get("mae_base") is not None else "")
    if "cost" in m:
        add("Cost per 100 rows", _n(m["cost"]))
    if "misses" in m:
        add("Missed", "%d of %d" % (m["misses"], m["miss_of"]))
        add("False alarms", "%d of %d" % (m["alarms"], m["alarm_of"]))
    if "auc" in m:
        add("Ranking (ROC AUC)", "%.2f" % m["auc"], "0.5 is guessing, 1 is perfect")
    if "bal_acc" in m:
        add("Balanced accuracy", "%.0f%%" % (100 * m["bal_acc"]))
    if "accuracy" in m:
        add("Right answers", "%.0f%%" % (100 * m["accuracy"]), ("always the most common answer: %.0f%%" % (100 * m["majority"])) if m.get("majority") is not None else "")
    if "coverage" in m:
        add("Inside the stated range", "%.0f%%" % m["coverage"], ("the aim was %.0f%%" % m["coverage_target"]) if m.get("coverage_target") else "")
    if "holdout_rows" in m:
        add("Tested on", "%s rows it had not seen" % readout._commas(m["holdout_rows"]))
    for g in m.get("groups_checked") or []:
        small = ("too few rows to say: " + ", ".join(g["small"][:4])) if g["small"] else ""
        if g["gap"] is None:
            groups.append({"label": "%s, %s" % (g["column"], g["what"]), "value": "unclear", "note": small})
        else:
            note = "could be chance" if g.get("chance") else "more than chance explains"
            groups.append({"label": "%s, %s" % (g["column"], g["what"]), "value": "gap of %s%s" % (_n(g["gap"]), " points" if g.get("points") else ""), "note": "; ".join(x for x in ("between " + g.get("between", ""), note, small) if x)})
    return out[:12], groups[:24]


class Card(CardTemplate):
    """#card: write a model card. It starts from the Lab (RI.takeCard) or empty; ticks decide what is on it, and the page beside
    the form is exactly what a reader gets (RI.cardHtml). Print it without an account, or make a private link (Cards.py).
    #card/<token>: the card behind a link, for anybody, while it is live. #card/edit/<token>: the owner's own card."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.token, self.live, self.draft = "", False, {}
        self.on = {k for k, _, _, first in PARTS if first}
        view = bool(args) and args[0] != "edit"
        self.edit_part.visible, self.gone_part.visible, self.view_part.visible = not view, False, view
        if view:
            self._view(args[0])
            return
        state.set_control_attr(self.title_box, "maxlength", "90")
        state.set_control_attr(self.by_box, "maxlength", "80")
        for box, n in ((self.purpose_box, 400), (self.not_box, 400), (self.limits_box, 600)):
            state.set_control_attr(box, "maxlength", str(n))
        state.acts(self, {"part": self._tick, "open": lambda t: router.go("card", "edit", t), "delete": self._delete})
        self.cards = []
        if state.me():
            self.cards = (state.call("card_list") or {}).get("cards") or []
        raw = str(window.RI.takeCard() or "")
        if len(args) > 1:
            hits = [c for c in self.cards if c["token"] == args[1]]
            if hits:
                self._load_saved(hits[0])
        elif raw:
            self._load_draft(json.loads(raw))
        for box, key in ((self.title_box, "title"), (self.purpose_box, "purpose"), (self.not_box, "not_for"), (self.limits_box, "limits"), (self.by_box, "by")):
            box.text = self.draft.get(key) or ""
        self.draw()

    # ---- somebody else's view
    def _view(self, token):
        r = anvil.server.call("card_get", token)
        self.view_part.visible, self.gone_part.visible = bool(r.get("ok")), not r.get("ok")
        if r.get("ok"):
            self.dom_nodes["view"].innerHTML = str(window.RI.cardHtml(json.dumps(r["card"])))
            self.token = token
            self.own_button.visible = r["mine"]

    @handle("own_button", "click")
    def own_button_click(self, **event_args):
        router.go("card", "edit", self.token)

    # ---- the draft
    def _load_draft(self, d):
        rows = d.pop("rows", None)
        self.on = set(d.pop("on", None) or self.on)
        self.token = d.pop("token", "") or ""
        d.pop("fair", None)
        if rows and not d.get("data"):
            d["data"] = "%s rows" % readout._commas(rows)
        self.draft = {k: v for k, v in d.items() if v}

    def _load_saved(self, c):
        self.token, self.live, self.draft = c["token"], c["live"], dict(c["data"])
        self.on = {k for k, _, fields, _ in PARTS if any(self.draft.get(f) for f in fields)}

    def _card(self):
        """What a reader gets: the words, and only the ticked parts."""
        out = {k: (box.text or "").strip() for k, box in (("title", self.title_box), ("purpose", self.purpose_box), ("not_for", self.not_box), ("limits", self.limits_box), ("by", self.by_box))}
        for k, _, fields, _ in PARTS:
            if k in self.on:
                out.update({f: self.draft[f] for f in fields if self.draft.get(f)})
        out["made"] = str(window.RI.localIn(0))[:10]
        return {k: v for k, v in out.items() if v}

    def draw(self):
        self.dom_nodes["parts"].innerHTML = "".join('<label class="mc-tick%s"><input type="checkbox" data-act="part" data-arg="%s"%s%s> <span>%s</span></label>' % (
            "" if self._has(fields) else " is-off", k, " checked" if k in self.on and self._has(fields) else "", "" if self._has(fields) else " disabled", esc(label) + ("" if self._has(fields) else " (nothing yet)")) for k, label, fields, _ in PARTS)
        self.preview()
        self.save_button.visible = bool(state.me())
        self.signin_button.visible = not state.me()
        self.save_button.text = "Save the changes" if self.token and self.live else "Make a private link"
        self.link_part.visible = bool(self.token and self.live)
        self.end_button.visible = bool(self.token and self.live)
        if self.token:
            self.link_label.text = str(window.location.origin) + "/" + router.href("card", self.token)
        self.list_part.visible = bool(self.cards)
        self.dom_nodes["cards"].innerHTML = "".join(
            '<li><span><b>%s</b> <span class="muted">%s</span></span><span class="ui-row"><button type="button" class="ui-btn sm" data-act="open" data-arg="%s">Open<span class="ui-sr"> %s</span></button><button type="button" class="ui-btn sm ghost" data-act="delete" data-arg="%s">Delete<span class="ui-sr"> %s</span></button></span></li>' % (
                esc(c["title"]), "Link is live" if c["live"] else "Link ended", esc(c["token"]), esc(c["title"]), esc(c["token"]), esc(c["title"])) for c in self.cards)

    def _has(self, fields):
        return any(self.draft.get(f) for f in fields)

    def preview(self):
        self.dom_nodes["preview"].innerHTML = str(window.RI.cardHtml(json.dumps(self._card())))

    @handle("title_box", "change")
    @handle("purpose_box", "change")
    @handle("not_box", "change")
    @handle("limits_box", "change")
    @handle("by_box", "change")
    def words_change(self, **event_args):
        self.preview()

    def _tick(self, key):
        if key in self.on:
            self.on.discard(key)
        else:
            self.on.add(key)
        self.preview()

    @handle("read_button", "click")
    def read_button_click(self, **event_args):
        results, groups = results_of(self.paste_box.text or "")
        if not results and not groups:
            state.toast("No numbers from train.py in there. Paste the whole printout.", "error")
            return
        self.draft["results"], self.draft["groups"] = results, groups
        self.on.add("results")
        self.paste_box.text = ""
        self.draw()
        state.toast("Read. The results are on the card" + (". Errors by group stay off until you tick them." if groups and "groups" not in self.on else "."), "ok")

    # ---- out of here
    @handle("print_button", "click")
    @handle("print2_button", "click")
    def print_button_click(self, **event_args):
        window.print()

    @handle("signin_button", "click")
    def signin_button_click(self, **event_args):
        window.RI.cardStart = json.dumps(dict(self.draft, on=sorted(self.on), token=self.token, **{k: v for k, v in self._card().items() if k in ("title", "purpose", "not_for", "limits", "by")}))
        router.remember_after("#card")
        router.go("auth", "signup")

    @handle("save_button", "click")
    def save_button_click(self, **event_args):
        r = state.call("card_save", self.token or None, self._card())
        if r:
            self.token, self.live = r["token"], True
            self.cards = (state.call("card_list") or {}).get("cards") or []
            router.replace("card", "edit", self.token)
            self.draw()
            state.toast("Saved. Only people with the link can read it.", "ok")

    @handle("copy_button", "click")
    def copy_button_click(self, **event_args):
        window.RI.copy(self.link_label.text)

    @handle("end_button", "click")
    def end_button_click(self, **event_args):
        if state.call("card_end", self.token):
            self.live = False
            self.cards = (state.call("card_list") or {}).get("cards") or []
            self.draw()
            state.toast("The link has ended. Whoever opens it now sees nothing.", "ok")

    def _delete(self, token):
        if confirm("The card and its link are gone for good.", title="Delete this card?", buttons=[("Cancel", False), ("Delete", True)], role="app-dialog"):
            if state.call("card_delete", token):
                self.cards = [c for c in self.cards if c["token"] != token]
                if token == self.token:
                    router.go("card")
                else:
                    self.draw()
