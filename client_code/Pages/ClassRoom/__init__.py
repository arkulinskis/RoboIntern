import anvil.server
from anvil import *
from anvil.js import window

from ._anvil_designer import ClassRoomTemplate
from ... import classroom, lifetime, router, state

esc = state.esc


class ClassRoom(ClassRoomTemplate):
    """#class/<id>: one class, for the instructor who made it. The code to share, the tasks with what came in, the students.
    Server: class_open and the class_* functions of Classes.py (each checks that the class is yours). New tasks: Dialogs/NewTask."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.id = args[0] if args else ""
        state.heading(self.title, 1)
        state.acts(self, {"close": self._close, "reopen": self._reopen, "delete": self._delete_task, "file": self._file, "remove": self._remove})
        self.load()

    def load(self):
        d = anvil.server.call("class_open", self.id)
        self.main_part.visible = bool(d.get("ok"))
        self.gone_part.visible = not d.get("ok")
        if not d.get("ok"):
            return
        self.d = d
        self.title.text = d["title"]
        self.link = str(window.location.origin) + "/#join/" + d["code"]
        self.dom_nodes["code"].textContent = d["code"][:4] + " " + d["code"][4:]
        self.dom_nodes["tasks"].innerHTML = "".join(self._task_html(t) for t in d["tasks"])
        self.no_tasks.visible = not d["tasks"]
        n = len(d["members"])
        self.count_label.text = "%s of %d" % (state.plural(n, "student"), d["limits"]["students"])
        self.dom_nodes["members"].innerHTML = "".join(
            '<li><span><b>%s</b>%s</span><button type="button" class="ui-btn sm ghost" data-act="remove" data-arg="%s">Remove<span class="ui-sr"> %s</span></button></li>' % (
                esc(m["label"] or m["name"]), (" <span class=\"muted\">%s</span>" % esc(m["name"])) if m["label"] else "", esc(m["id"]), esc(m["name"])) for m in d["members"])
        self.more_button.visible = d["gate"] and not d["pack"]

    def _task_html(self, t):
        i = esc(t["id"])
        data = t["data"]
        when = ("Closed %s" if t["closed"] else "Open until %s") % esc(state.date_time(t["closes"]))
        acts = ('<button type="button" class="ui-btn sm" data-act="reopen" data-arg="%s">Open again for a day</button>' if t["closed"] else
                '<button type="button" class="ui-btn sm primary" data-act="close" data-arg="%s">Close now and compare</button>') % i
        return ('<article class="cw-task"><header><h3>%s</h3><span class="cw-when%s">%s</span></header>%s<p class="muted">%s: predict <code>%s</code>, %s rows. %s handed in.</p>%s<div class="ui-row">%s'
                '<button type="button" class="ui-btn sm ghost" data-act="file" data-arg="%s">Open the file in the Lab</button><button type="button" class="ui-btn sm ghost" data-act="delete" data-arg="%s">Delete</button></div></article>') % (
            esc(t["title"]), " is-closed" if t["closed"] else "", when, ("<p>%s</p>" % esc(t["note"]).replace("\n", "<br>")) if t["note"] else "", esc(data["name"]), esc(data["target"]), esc(data["rows"]),
            t["results"]["n"], classroom.results_html(t["results"], teacher=True), acts, i, i)

    # ---- the class
    @handle("copy_button", "click")
    def copy_button_click(self, **event_args):
        window.RI.copy(self.link)

    @handle("code_button", "click")
    def code_button_click(self, **event_args):
        if confirm("The old code and link stop working for newcomers. Students who are in stay in.", title="Make a new code?", buttons=[("Cancel", False), ("New code", True)], role="app-dialog"):
            if state.call("class_new_code", self.id):
                self.load()

    @handle("new_button", "click")
    def new_button_click(self, **event_args):
        from ...Dialogs.NewTask import NewTask
        r = alert(NewTask(class_id=self.id), buttons=[], role="app-dialog", large=True)
        if r == "locked":
            lifetime.offer("That lesson is part of the class pack.", product="class")
        elif r:
            self.load()

    @handle("more_button", "click")
    def more_button_click(self, **event_args):
        lifetime.offer(product="class")
        self.load()

    @handle("delete_button", "click")
    def delete_button_click(self, **event_args):
        if confirm("All tasks, students and answers of “%s” are deleted for good." % self.d["title"], title="Delete this class?", buttons=[("Cancel", False), ("Delete it all", True)], role="app-dialog"):
            if state.call("class_delete", self.id):
                state.toast("The class and everything in it is deleted.", "ok")
                router.go("classes")

    def _remove(self, member_id):
        if confirm("Their answers are deleted too.", title="Remove this student?", buttons=[("Cancel", False), ("Remove", True)], role="app-dialog"):
            if state.call("class_remove_member", self.id, member_id):
                self.load()

    # ---- one task
    def _close(self, task_id):
        if confirm("The class sees the comparison right away, without names. You can open the task again.", title="Close this task now?", buttons=[("Cancel", False), ("Close it", True)], role="app-dialog"):
            if state.call("class_task_time", task_id, None):
                self.load()

    def _reopen(self, task_id):
        if state.call("class_task_time", task_id, str(window.RI.isoIn(24))):
            state.toast("Open again until this time tomorrow.", "ok")
            self.load()

    def _delete_task(self, task_id):
        if confirm("The answers to it are deleted too.", title="Delete this task?", buttons=[("Cancel", False), ("Delete", True)], role="app-dialog"):
            if state.call("class_task_delete", task_id):
                self.load()

    def _file(self, task_id):
        f = state.call("class_task_file", task_id)
        if f:
            classroom.to_lab(f, f["title"], "You are looking at the class file.", "Back to the class", router.href("class", self.id).lstrip("#"))
