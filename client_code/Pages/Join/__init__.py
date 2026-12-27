import json

import anvil.server
from anvil import *
from anvil.js import window

from ._anvil_designer import JoinTemplate
from ... import classroom, router, state

esc = state.esc


class Join(JoinTemplate):
    """#join/<code>[/<task id>]: a student's side of a class. No account: the browser keeps a seat {class, member, key}
    (classroom.py), and the server checks that key every time. First visit: pick a made-up name. After that: the tasks, the way
    into the Lab, handing in the choice the Lab brought back (RI.takeChoice), and the comparison once a task is closed."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.code = "".join(c for c in (args[0] if args else "").upper() if c.isalnum())
        self.name = ""
        self.names = []
        self.hand_task = None
        self.choice = None
        state.heading(self.title, 1)
        state.heading(self.class_title, 1)
        state.set_control_attr(self.label_box, "maxlength", "40")
        state.set_control_attr(self.reason_box, "maxlength", "600")
        state.acts(self, {"name": self._pick_name, "lab": self._lab, "reason": self._edit})
        self.seat = classroom.seat(self.code)
        for part in (self.join_part, self.class_part, self.gone_part, self.hand_part, self.new_part):
            part.visible = False
        if self.seat:
            self.load()
            raw = str(window.RI.takeChoice() or "")
            if raw and len(args) > 1 and self.class_part.visible:
                self._start_hand_in(args[1], json.loads(raw))
        else:
            self._look()

    # ---- joining
    def _look(self):
        r = anvil.server.call("class_look", self.code)
        if not r.get("ok"):
            self.gone_label.text = r["error"]
            self.gone_part.visible = True
            return
        self.join_part.visible = True
        self.title.text = r["title"]
        self.full_label.visible = r["full"]
        self.form_part.visible = not r["full"]
        self._show_names(r["names"])

    def _show_names(self, names):
        self.names, self.name = names, names[0] if names else ""
        self._draw_names()

    def _draw_names(self):
        self.dom_nodes["names"].innerHTML = "".join('<button type="button" class="cw-name%s" aria-pressed="%s" data-act="name" data-arg="%s">%s</button>' % (
            " on" if n == self.name else "", "true" if n == self.name else "false", esc(n), esc(n)) for n in self.names)

    def _pick_name(self, name):
        self.name = name
        self._draw_names()
        self.dom_nodes["names"].querySelector('[aria-pressed="true"]').focus()

    @handle("other_button", "click")
    def other_button_click(self, **event_args):
        r = state.call("class_look", self.code)
        if r:
            self._show_names(r["names"])

    @handle("join_button", "click")
    def join_button_click(self, **event_args):
        r = anvil.server.call("class_join", self.code, self.name, self.label_box.text or "")
        if r.get("ok"):
            return self._sit(r["seat"], True)
        if r.get("names"):
            self._show_names(r["names"])
        state.toast(r["error"], "error")

    @handle("back_button", "click")
    @handle("key_box", "pressed_enter")
    def back_button_click(self, **event_args):
        r = state.call("class_return", self.code, self.key_box.text or "")
        if r:
            self._sit(r["seat"], False)

    def _sit(self, seat, new):
        classroom.keep(seat)
        self.seat = seat
        self.join_part.visible = False
        self.load()
        self.new_part.visible = new
        window.scrollTo(0, 0)

    # ---- the class
    def load(self):
        r = anvil.server.call("class_student", self.seat)
        if not r.get("ok"):
            classroom.drop(self.seat)
            self.seat = None
            state.toast(r["error"], "error")
            self._look()
            return
        self.d = r
        self.class_part.visible = True
        self.class_title.text = r["title"]
        self.who_label.text = "You are %s%s" % (r["name"], (". Your teacher also sees: " + r["label"]) if r["label"] else "")
        self.dom_nodes["key"].textContent = self.seat["key"]
        self.dom_nodes["key2"].textContent = self.seat["key"]
        self.dom_nodes["tasks"].innerHTML = "".join(self._task_html(t) for t in r["tasks"])
        self.no_tasks.visible = not r["tasks"]

    def _task_html(self, t):
        d, mine, i = t["data"], t.get("mine"), esc(t["id"])
        body = ("<p>%s</p>" % esc(t["note"]).replace("\n", "<br>")) if t["note"] else ""
        if d.get("story"):
            body += "<p>%s <span class=\"muted\">(All rows are invented.)</span></p>" % esc(d["story"])
        body += "<p class=\"muted\">Predict <code>%s</code> from %s rows.</p>" % (esc(d["target"]), esc(d["rows"]))
        if mine:
            body += "<p class=\"cw-mine\"><b>You handed in:</b> %s</p>%s" % (classroom.choice_html(mine), ("<p class=\"cw-reason\">%s</p>" % esc(mine["reason"]).replace("\n", "<br>")) if mine["reason"] else "")
        if t["closed"]:
            res = t.get("results") or {}
            body += "<h4>%s handed in</h4>%s" % (state.plural(res.get("n", 0), "student"), classroom.results_html(res))
        else:
            body += '<div class="ui-row"><button type="button" class="ui-btn sm primary" data-act="lab" data-arg="%s">%s</button>%s</div>' % (
                i, "Change it in the Lab" if mine else "Open it in the Lab", ('<button type="button" class="ui-btn sm" data-act="reason" data-arg="%s">Change my reason</button>' % i) if mine else "")
        return '<article class="cw-task"><header><h3>%s</h3><span class="cw-when%s">%s</span></header>%s</article>' % (
            esc(t["title"]), " is-closed" if t["closed"] else "", ("Closed %s" if t["closed"] else "Open until %s") % esc(state.date_time(t["closes"])), body)

    def _find(self, task_id):
        return [t for t in self.d["tasks"] if t["id"] == task_id][0]

    def _lab(self, task_id):
        f = state.call("class_file", self.seat, task_id)
        if f:
            t = self._find(task_id)
            classroom.to_lab(f, t["title"], "Pick a model, a score and what to leave out. Then hand it in. Only the choice is sent.", "Hand in this choice", router.href("join", self.code, task_id).lstrip("#"))

    # ---- handing in
    def _start_hand_in(self, task_id, choice):
        hits = [t for t in self.d["tasks"] if t["id"] == task_id]
        if not hits or hits[0]["closed"]:
            state.toast("This task has closed.", "error")
            return
        self.hand_task, self.choice = hits[0], choice
        self.hand_part.visible = True
        self.dom_nodes["choice"].innerHTML = classroom.choice_html(choice)
        self.hand_title.text = hits[0]["title"]
        self.reason_box.text = (hits[0].get("mine") or {}).get("reason") or ""

    def _edit(self, task_id):
        t = self._find(task_id)
        self._start_hand_in(task_id, {k: v for k, v in t["mine"].items() if k not in ("reason", "updated")})
        self.hand_part.scroll_into_view()
        self.reason_box.focus()

    @handle("hand_button", "click")
    def hand_button_click(self, **event_args):
        r = state.call("class_hand_in", self.seat, self.hand_task["id"], self.choice, self.reason_box.text or "")
        if r:
            state.toast("Handed in. You can change it until the task closes.", "ok")
            self.hand_part.visible = False
            self.load()

    @handle("not_yet_button", "click")
    def not_yet_button_click(self, **event_args):
        self.hand_part.visible = False

    @handle("copy_key_button", "click")
    def copy_key_button_click(self, **event_args):
        window.RI.copy(self.seat["key"])

    @handle("leave_button", "click")
    def leave_button_click(self, **event_args):
        if confirm("Your name and your answers in this class are deleted.", title="Leave this class?", buttons=[("Stay", False), ("Leave and delete", True)], role="app-dialog"):
            if state.call("class_leave", self.seat):
                classroom.drop(self.seat)
                state.toast("Your name and answers are deleted.", "ok")
                router.go("classes")
