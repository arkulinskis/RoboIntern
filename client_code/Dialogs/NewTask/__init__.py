import json

import anvil.server
from anvil import *
from anvil.js import window

from ._anvil_designer import NewTaskTemplate
from ... import state

esc = state.esc
TASKS = [("yes or no", "binary"), ("one of several classes", "multiclass"), ("a number", "regression")]


class NewTask(NewTaskTemplate):
    """New task for a class: one of our datasets, a lesson, or an upload with a clear "your students get this file" step.
    Closes with the new task's id, "locked" (a lesson of the class pack), or None. preset = a lesson's slug."""

    def __init__(self, class_id=None, preset="", **properties):
        super().__init__(**properties)
        self.class_id, self.file = class_id, None
        self.check_part.visible = False
        self.sets = (state.call("class_datasets") or {}).get("sets", [])
        self.lessons = (state.call("lesson_list") or {}).get("lessons", [])
        self.source_drop.items = [(s["title"], "ours:" + s["key"]) for s in self.sets] + [("Lesson: " + x["title"] + ("" if x["open"] else " (class pack)"), "lesson:" + x["slug"]) for x in self.lessons] + [("A file of my own", "file")]
        self.source_drop.selected_value = "lesson:" + preset if preset else self.source_drop.items[0][1]
        self.task_drop.items = TASKS
        self.dom_nodes["closes"].value = window.RI.localIn(72)
        for box, n in ((self.title_box, "80"), (self.note_box, "800")):
            state.set_control_attr(box, "maxlength", n)
        self.draw()

    @handle("source_drop", "change")
    def draw(self, **event_args):
        v = self.source_drop.selected_value
        self.file_part.visible = v == "file"
        kind, _, key = v.partition(":")
        about = ""
        for s in self.sets:
            if v == "ours:" + s["key"]:
                about = "%s Predict %s, %d rows. The trap: %s" % (s["story"], s["target"], s["rows"], s["trap"])
        for x in self.lessons:
            if v == "lesson:" + x["slug"]:
                about = x["aim"] + " Slides, handout and answers are on the Lessons page."
        self.about_label.text = about + (" All rows are invented." if about else "")
        self.about_label.visible = bool(about)

    @handle("file_button", "click")
    def file_button_click(self, **event_args):
        raw = str(window.RI.pickFile(".csv,.txt,.tsv,text/csv", 500000) or "")
        if not raw:
            return
        f = json.loads(raw)
        if f.get("big"):
            return self._say("That file is over 500 KB. Give the class a smaller sample.")
        look = json.loads(str(window.RI.peek(f["text"])))
        if look.get("error"):
            return self._say(look["error"])
        self._say("")
        self.file = f
        self.target_drop.items = look["columns"]
        self.target_drop.selected_value = look["columns"][-1]
        self.check_part.visible = True
        self.dom_nodes["preview"].innerHTML = "<p><b>%s</b>: %s rows, %d columns. The first rows:</p><div class=\"cw-scroll\" tabindex=\"0\" role=\"region\" aria-label=\"First rows\"><table class=\"cw-table\"><tr>%s</tr>%s</table></div>" % (
            esc(f["name"]), look["rows"], len(look["columns"]), "".join("<th>%s</th>" % esc(c) for c in look["columns"]), "".join("<tr>%s</tr>" % "".join("<td>%s</td>" % esc(c) for c in r) for r in look["head"]))
        self.sure_box.checked = False

    def _say(self, text):
        self.message.text, self.message.visible = text, bool(text)

    @handle("cancel_button", "click")
    def cancel_button_click(self, **event_args):
        self.raise_event("x-close-alert", value=None)

    @handle("add_button", "click")
    def add_button_click(self, **event_args):
        kind, _, key = self.source_drop.selected_value.partition(":")
        if kind == "file":
            if not self.file:
                return self._say("Choose the file first.")
            if not self.sure_box.checked:
                return self._say("Please tick the box: your students will get this file.")
            src = {"kind": "file", "name": self.file["name"], "text": self.file["text"], "target": self.target_drop.selected_value, "task": self.task_drop.selected_value, "sure": True}
        else:
            src = {"kind": kind, "key": key, "slug": key}
        self.add_button.enabled = False
        try:
            r = anvil.server.call("class_task_add", self.class_id, {"title": self.title_box.text, "note": self.note_box.text, "closes": str(window.RI.isoOf(self.dom_nodes["closes"].value)), "source": src})
        finally:
            self.add_button.enabled = True
        if r.get("ok"):
            state.toast("Your class can start.", "ok")
            self.raise_event("x-close-alert", value=r["id"])
        elif r.get("locked"):
            self.raise_event("x-close-alert", value="locked")
        else:
            self._say(r["error"])
