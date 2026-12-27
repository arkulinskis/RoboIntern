"""What the class pages share: a choice in words, the comparison after closing, and the way into the Lab.

    choice_html(c)                one student's choice as a line of HTML
    results_html(r, teacher)      the comparison (Classes.results); with teacher=True also who chose what
    to_lab(file, title, text, button, back)   open a class, lesson or challenge file in the Lab, with a way back
    seats() / seat(code) / keep(s) / drop(s)  the classes this browser is in (no account)
"""
import json

from anvil.js import window

from . import ri, state

esc = state.esc
KEY = "ri-classes"


def seats():
    try:
        return [s for s in json.loads(state.store_get(KEY, "[]")) if isinstance(s, dict) and s.get("member")]
    except Exception:
        return []


def seat(code):
    code = "".join(c for c in str(code or "").upper() if c.isalnum())
    for s in seats():
        if s.get("code") == code:
            return s
    return None


def keep(s):
    state.store_set(KEY, json.dumps([s] + [x for x in seats() if x["member"] != s["member"]]))


def drop(s):
    state.store_set(KEY, json.dumps([x for x in seats() if x["member"] != s["member"]]))


def to_lab(f, title, text, button, back):
    window.RI.openInLab(json.dumps({"name": f["name"], "text": f["text"], "target": f.get("target"), "task": f.get("task"), "group": f.get("group"),
                                    "for": {"title": title, "text": text, "button": button, "back": back}}))


def choice_html(c):
    bits = ["<b>%s</b>" % esc(ri.model_name(c.get("model")))]
    if c.get("metric"):
        bits.append("judged by " + esc(c["metric"]))
    if c.get("ignored"):
        bits.append("without " + ", ".join("<code>%s</code>" % esc(x) for x in c["ignored"][:6]))
    if c.get("group"):
        bits.append("rows of one <code>%s</code> kept together" % esc(c["group"]))
    if c.get("gain") is not None:
        bits.append("gain over the lazy guess %+d%%" % c["gain"])
    return ", ".join(bits)


def _bars(title, items, n, name=None, limit=8):
    if not items:
        return ""
    rows = "".join('<li><span>%s</span><i aria-hidden="true"><b style="width:%d%%"></b></i><em>%d of %d</em></li>' % (
        ("<code>%s</code>" % esc(x["what"])) if name is None else esc(name(x["what"])), round(100.0 * x["n"] / max(n, 1)), x["n"], n) for x in items[:limit])
    return "<h4>%s</h4><ul class=\"cw-bars\">%s</ul>" % (esc(title), rows)


def results_html(r, teacher=False):
    if not r:
        return ""
    out = ""
    if r.get("few"):
        out = '<p class="muted">Fewer than three answers came in, so there are no counts: they would show who chose what.</p>'
    elif not r["n"]:
        out = '<p class="muted">Nobody has handed in yet.</p>'
    else:
        out = ('<div class="cw-res">' + "<div>" + _bars("Models", r.get("models"), r["n"], ri.model_name) + "</div><div>" + _bars("Judged by", r.get("metrics"), r["n"], str) + "</div><div>"
               + (_bars("Left out", r.get("left_out"), r["n"]) or "<h4>Left out</h4><p class=\"muted\">Nobody left a column out.</p>") + "</div></div>")
        g = r.get("gains")
        if g:
            out += "<p>Gain over the lazy guess in the Lab: from %+d%% to %+d%%, middle %+d%% (%s with a file).</p>" % (g["low"], g["top"], g["mid"], state.plural(g["n"], "answer"))
    if r.get("trap"):
        out += '<p class="cw-trap"><b>%s</b> %s</p>' % ("What the data hides (students see this after closing):" if teacher else "What the data hides:", esc(r["trap"]))
    if teacher and r.get("who"):
        out += '<details class="lb-more-of"><summary>Who chose what (only you see this)</summary><div class="cw-scroll" tabindex="0" role="region" aria-label="Answers by student"><table class="cw-table"><tr><th>Student</th><th>Choice</th><th>Reason</th></tr>' + "".join(
            "<tr><td>%s%s</td><td>%s</td><td>%s</td></tr>" % (("<b>%s</b><br>" % esc(w["label"])) if w["label"] else "", esc(w["name"]), choice_html(w["choice"]), esc(w["reason"]).replace("\n", "<br>")) for w in r["who"]) + "</table></div></details>"
    return out
