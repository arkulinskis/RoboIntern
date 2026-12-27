"""Model cards: one page about one model, for somebody who doesn't write code. Private until the owner makes a link; the link can
be ended at any moment. The browser sends only the parts the owner ticked, and never a row of data.

    card_list(), card_save(token or None, data), card_end(token), card_delete(token)    the signed-in owner
    card_get(token)                                                                     anyone with the link, while it is live
"""
import random
import re
import typing

import anvil.server
import anvil.tables as tables
from anvil.tables import app_tables

from . import common as C

MAX_CARDS = 20
TEXTS = {"title": 90, "purpose": 400, "not_for": 400, "limits": 600, "model": 60, "task": 40, "target": 80, "metric": 60, "cost": 300, "data": 300, "size": 120, "by": 80, "made": 10}
LISTS = {"columns": 40, "left_out": 40, "results": 12, "groups": 24}
LETTERS = "abcdefghjkmnpqrstuvwxyz23456789"


def clean(d):
    """Only the fields a card has, as short text. Results and groups are {label, value, note} lines."""
    d, out = d if isinstance(d, dict) else {}, {}
    for k, n in TEXTS.items():
        v = C.text(d.get(k), n, multiline=k in ("purpose", "not_for", "limits"))
        if v:
            out[k] = v
    for k, n in LISTS.items():
        v: typing.Any = d.get(k) if isinstance(d.get(k), list) else []
        if k in ("results", "groups"):
            v = [{"label": C.text(x.get("label"), 60), "value": C.text(x.get("value"), 60), "note": C.text(x.get("note"), 140)} for x in v[:n] if isinstance(x, dict) and x.get("label")]
        else:
            v = [C.text(x, 80) for x in v[:n] if C.text(x, 80)]
        if v:
            out[k] = v
    return out


def _own(token):
    me = C.require_user()
    r = app_tables.model_cards.get(token=token) if isinstance(token, str) and token else None
    return r if r is not None and r["owner"] == me else None


@anvil.server.callable(require_user=True)
def card_list():
    me = C.require_user()
    rows = app_tables.model_cards.search(tables.order_by("updated", ascending=False), owner=me)
    return C.ok(cards=[{"token": r["token"], "title": (r["data"] or {}).get("title") or "Model card", "live": not r["ended"], "updated": C.iso(r["updated"]), "data": r["data"] or {}} for r in rows])


@tables.in_transaction
def _add(user_id, data, token):
    me: typing.Any = app_tables.users.get_by_id(user_id)
    me["last_seen"] = C.now()   # two clicks at once: the second waits, then counts again
    if len(app_tables.model_cards.search(owner=me)) >= MAX_CARDS:
        return None
    return app_tables.model_cards.add_row(owner=me, token=token, data=data, ended=False, created=C.now(), updated=C.now())


@anvil.server.callable(require_user=True)
def card_save(token, data):
    me, data = C.require_user(), clean(data)
    if not data.get("title") or not data.get("purpose"):
        return C.fail("A card needs a title and one sentence about what the model is for.")
    if token:
        r = _own(token)
        if r is None:
            return C.fail("This card no longer exists.")
        r.update(data=data, ended=False, updated=C.now())
        return C.ok(token=r["token"])
    rnd = random.SystemRandom()
    r = _add(me.get_id(), data, "".join(rnd.choice(LETTERS) for _ in range(20)))
    return C.ok(token=r["token"]) if r is not None else C.fail("You have %d cards. Delete an old one first." % MAX_CARDS)


@anvil.server.callable(require_user=True)
def card_end(token):
    r = _own(token)
    if r is None:
        return C.fail("This card no longer exists.")
    r.update(ended=True, updated=C.now())
    return C.ok()


@anvil.server.callable(require_user=True)
def card_delete(token):
    r = _own(token)
    if r is not None:
        r.delete()
    return C.ok()


@anvil.server.callable
def card_get(token):
    """The card behind a link. An ended link answers exactly like one that never existed."""
    if not re.fullmatch(r"[a-z0-9]{20}", str(token or "")):
        return C.fail("This link has ended, or it was never there.")
    r = app_tables.model_cards.get(token=token)
    if r is None or r["ended"]:
        return C.fail("This link has ended, or it was never there.")
    me = C.me()
    return C.ok(card=r["data"] or {}, updated=C.iso(r["updated"]), mine=me is not None and r["owner"] == me)
