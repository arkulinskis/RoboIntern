import json

from anvil import *

from ._anvil_designer import ClassesTemplate
from ... import classroom, lifetime, router, state

esc = state.esc


class Classes(ClassesTemplate):
    """#classes: for instructors. What a class is, your classes, and a new one. Visitors read what it does and can join one with a
    code. Server: class_list, class_make (Classes.py). The class itself is Pages/ClassRoom, a student's page Pages/Join."""

    def __init__(self, args=(), **properties):
        super().__init__(**properties)
        self.member_part.visible = bool(state.me())
        self.guest_part.visible = not state.me()
        state.set_control_attr(self.title_box, "maxlength", "60")
        state.set_control_attr(self.code_box, "autocapitalize", "characters")
        pack = lifetime.status().get("class_pack") or {}
        gate = lifetime.gate_on()
        self.dom_nodes["price"].innerHTML = (
            "<div><h3>Free</h3><ul>%s</ul></div><div><h3>Class pack: $%s once</h3><ul>%s</ul></div>" % (
                "".join("<li>%s</li>" % esc(x) for x in pack.get("free") or []), esc(pack.get("price")), "".join("<li>%s</li>" % esc(x) for x in pack.get("paid") or []))
            if gate else "<div><h3>Free right now</h3><ul>%s</ul></div>" % "".join("<li>%s</li>" % esc(x) for x in (pack.get("paid") or [])[:2]))
        self.pack_button.visible = gate and not pack.get("owned")
        mine = classroom.seats()
        self.dom_nodes["seats"].innerHTML = "".join('<li><a href="%s">%s</a> <span class="muted">as %s</span></li>' % (router.href("join", s["code"]), esc(s["title"]), esc(s["name"])) for s in mine)
        self.dom_nodes["seats_box"].hidden = not mine
        if state.me():
            self.load()

    def load(self):
        d = state.call("class_list")
        if not d:
            return
        rows = d["classes"]
        self.dom_nodes["list"].innerHTML = "".join(
            '<li><a class="cw-class" href="%s"><b>%s</b><span>%s, %s</span><code>%s</code></a></li>' % (
                router.href("class", k["id"]), esc(k["title"]), state.plural(k["students"], "student"), state.plural(k["tasks"], "task"), esc(k["code"][:4] + " " + k["code"][4:])) for k in rows)
        self.none_label.visible = not rows
        self.room_label.text = "%d of %s, up to %d students each" % (len(rows), state.plural(d["limits"]["classes"], "class", "classes"), d["limits"]["students"])

    @handle("make_button", "click")
    @handle("title_box", "pressed_enter")
    def make_button_click(self, **event_args):
        import anvil.server
        r = anvil.server.call("class_make", self.title_box.text or "")
        if r.get("ok"):
            router.go("class", r["id"])
        elif r.get("locked"):
            lifetime.offer(r["error"], product="class")
        else:
            state.toast(r["error"], "error")

    @handle("join_button", "click")
    @handle("code_box", "pressed_enter")
    def join_button_click(self, **event_args):
        code = "".join(c for c in (self.code_box.text or "").upper() if c.isalnum())
        if len(code) != 8:
            state.toast("A class code has 8 letters and numbers.", "error")
            return
        router.go("join", code)

    @handle("pack_button", "click")
    def pack_button_click(self, **event_args):
        lifetime.offer(product="class")
