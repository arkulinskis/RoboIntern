import anvil.server
from anvil import *
from anvil.js import window

from ._anvil_designer import LessonsTemplate
from ... import classroom, lifetime, router, state

esc = state.esc
TABS = (("slides", "Slides"), ("handout", "Handout"), ("answers", "Answers"))


class Lessons(LessonsTemplate):
    """#lessons: the one-hour lessons. #lessons/<slug>[/slides|handout|answers]: one lesson; Print makes a page per slide.
    Slides and handout: lesson_get. The answers come from the server only for an instructor with a class (lesson_answers)."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.slug = args[0] if args else ""
        self.tab = args[1] if len(args) > 1 and args[1] in [t[0] for t in TABS] else "slides"
        self.at = 0
        self.list_part.visible = not self.slug
        self.one_part.visible = bool(self.slug)
        state.heading(self.title, 1)
        state.acts(self, {"tab": self._go_tab})
        if self.slug:
            self.load()
        else:
            self._draw_list()

    def _draw_list(self):
        d = state.call("lesson_list")
        if not d:
            return
        self.dom_nodes["list"].innerHTML = "".join(
            '<li><a href="%s"><h2>%s</h2><p>%s</p><p class="muted">One hour. %d slides, a handout, answers, and %s invented rows. %s</p></a></li>' % (
                router.href("lessons", x["slug"]), esc(x["title"]), esc(x["aim"]), x["slides"], x["data"]["rows"], ("Free." if x["free"] else "Open for you." if x["open"] else "Part of the class pack.") if d["gate"] else "Free right now.")
            for x in d["lessons"])

    def load(self):
        r = anvil.server.call("lesson_get", self.slug)
        if not r.get("ok"):
            state.toast(r["error"], "error")
            router.go("lessons")
            return
        self.d = r
        self.title.text = r["title"]
        self.aim.text = r["aim"]
        self.need.text = "You need: " + r["need"]
        self.dom_nodes["plan"].innerHTML = "".join("<li><b>%s min</b><span>%s</span></li>" % (esc(a), esc(b)) for a, b in r["plan"])
        self.locked_part.visible = r["locked"]
        self.open_part.visible = not r["locked"]
        self.use_button.visible = not r["locked"]
        if not r["locked"]:
            self.draw()

    def _go_tab(self, tab):
        self.tab = tab
        router.replace("lessons", self.slug, tab)
        self.draw()
        state.focus_on(self.dom_nodes["tabs"])

    def draw(self):
        self.dom_nodes["tabs"].innerHTML = "".join('<button type="button" class="%s" aria-pressed="%s" data-act="tab" data-arg="%s">%s</button>' % ("on" if k == self.tab else "", "true" if k == self.tab else "false", k, v) for k, v in TABS)
        self.slide_nav.visible = self.tab == "slides"
        self.say_box.visible = self.tab == "slides"
        self.print_button.visible = True
        box = self.dom_nodes["body"]
        if self.tab == "slides":
            box.innerHTML = "".join('<section class="ls-slide"><h2>%s</h2>%s%s<footer>%d of %d</footer>%s</section>' % (
                esc(s["t"]), "".join("<p>%s</p>" % esc(p) for p in s.get("p", [])), ("<ul>%s</ul>" % "".join("<li>%s</li>" % esc(x) for x in s["l"])) if s.get("l") else "", n + 1, len(self.d["slides"]),
                '<aside class="ls-say"><b>For the teacher.</b> %s</aside>' % esc(s["say"])) for n, s in enumerate(self.d["slides"]))
            self._show_slide(self.at)
        elif self.tab == "handout":
            box.innerHTML = '<article class="ls-paper"><header><h2>%s</h2><p>Name or seat: <span class="ls-blank"></span></p></header><ol>%s</ol><footer>All rows in the file are invented.</footer></article>' % (esc(self.d["title"]), "".join(self._question(q) for q in self.d["handout"]))
        else:
            self._draw_answers(box)

    def _question(self, q):
        body = "<p>%s</p>" % esc(q["q"])
        if q.get("table"):
            cols = q["table"]
            body += '<div class="cw-scroll" tabindex="0" role="region" aria-label="Table to fill in"><table class="ls-fill"><tr>%s</tr>%s</table></div>' % ("".join("<th>%s</th>" % esc(c) for c in cols), "".join(
                "<tr>%s</tr>" % "".join("<td>%s</td>" % esc(row[i] if i < len(row) else "") for i in range(len(cols))) for row in q["rows"]))
        return "<li>%s%s</li>" % (body, '<div class="ls-line"></div>' * q.get("lines", 0))

    def _draw_answers(self, box):
        if not state.me():
            box.innerHTML = '<div class="cw-note"><p>The answers are for instructors. Sign in with a free account and make a class, then they open here.</p><a class="ui-btn primary" href="#auth">Sign in</a></div>'
            self.print_button.visible = False
            return
        r = anvil.server.call("lesson_answers", self.slug)
        if not r.get("ok"):
            box.innerHTML = '<div class="cw-note"><p>%s</p><a class="ui-btn primary" href="#classes">Your classes</a></div>' % esc(r["error"])
            self.print_button.visible = False
            return
        asked = [q["q"] for q in self.d["handout"]] + ["Exit question"]
        box.innerHTML = '<article class="ls-paper"><header><h2>Answers: %s</h2></header><ol>%s</ol><footer>For feedback, not for grades: we can\'t check who is a teacher, so somebody with an account and a class can read these too.</footer></article>' % (
            esc(self.d["title"]), "".join("<li><p class=\"muted\">%s</p><p>%s</p></li>" % (esc(q), esc(a)) for q, a in zip(asked, r["answers"])))

    # ---- one slide at a time on screen, all of them on paper
    def _show_slide(self, at):
        n = len(self.d["slides"])
        self.at = max(0, min(n - 1, at))
        for i in range(n):
            el = self.dom_nodes["body"].querySelector("section:nth-of-type(%d)" % (i + 1))
            if el:
                el.className = "ls-slide on" if i == self.at else "ls-slide"
        self.say_text.text = self.d["slides"][self.at]["say"]
        self.slide_label.text = "Slide %d of %d" % (self.at + 1, n)
        self.before_button.enabled = self.at > 0
        self.after_button.enabled = self.at < n - 1

    @handle("before_button", "click")
    def before_button_click(self, **event_args):
        self._show_slide(self.at - 1)

    @handle("after_button", "click")
    def after_button_click(self, **event_args):
        self._show_slide(self.at + 1)

    @handle("full_button", "click")
    def full_button_click(self, **event_args):
        el = self.dom_nodes["body"]
        if getattr(el, "requestFullscreen", None):
            el.requestFullscreen()
        else:
            state.toast("This browser has no full screen here. Zoom in instead.")

    @handle("print_button", "click")
    def print_button_click(self, **event_args):
        window.print()

    @handle("lab_button", "click")
    def lab_button_click(self, **event_args):
        f = state.call("lesson_data", self.slug)
        if f:
            classroom.to_lab(f, f["title"], "The practice file of this lesson.", "Back to the lesson", "lessons/" + self.slug)

    @handle("use_button", "click")
    def use_button_click(self, **event_args):
        if not state.me():
            router.remember_after(router.href("lessons", self.slug))
            router.go("auth", "signup")
            return
        rows = (state.call("class_list") or {}).get("classes") or []
        if not rows:
            state.toast("Make a class first. The lesson is then one of the datasets of a new task.")
            router.go("classes")
            return
        pick = rows[0]["id"] if len(rows) == 1 else alert("Which class?", title="Use this lesson", buttons=[(k["title"], k["id"]) for k in rows[:8]], role="app-dialog")
        if not pick:
            return
        from ...Dialogs.NewTask import NewTask
        r = alert(NewTask(class_id=pick, preset=self.slug), buttons=[], role="app-dialog", large=True)
        if r and r != "locked":
            router.go("class", pick)

    @handle("pack_button", "click")
    def pack_button_click(self, **event_args):
        lifetime.offer(self.d["title"] + " is part of the class pack.", product="class")
        self.load()
