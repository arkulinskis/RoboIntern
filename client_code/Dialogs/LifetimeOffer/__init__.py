import anvil.server
from anvil import *
from anvil.js import window

from ._anvil_designer import LifetimeOfferTemplate
from ... import lifetime


class LifetimeOffer(LifetimeOfferTemplate):
    """The lifetime offer: price, what is paid and what stays free, and the button to Stripe Checkout. Shows the
    right words for signed-out people (sign in first), buyers waiting for review, and owners."""

    def __init__(self, feature=None, product="", **properties):
        super().__init__(**properties)
        s = lifetime.status(refresh=True)
        self.s, self.product = s, product
        if product == "class":
            self._class_pack(s, feature)
            return
        cur = "$" if s.get("currency", "USD") == "USD" else str(s.get("currency", "")) + " "
        price = float(s.get("price", 34))
        self.price_label.text = "%s%s once" % (cur, int(price) if price.is_integer() else "%.2f" % price)
        self.title_label.text = "%s: lifetime access" % s.get("name", "")
        if feature:
            self.feature_label.text, self.feature_label.visible = "%s is part of lifetime access." % feature, True
        self.paid_list.text = "\n".join("+ " + p for p in s.get("paid") or [])
        self.free_list.text = "\n".join("- " + p for p in s.get("free") or [])
        self.free_head.visible = self.free_list.visible = bool(s.get("free"))
        self.test_note.visible = bool(s.get("test_mode"))
        st = s.get("state")
        if st == "signed_out":
            self.buy_button.text = "Sign in to buy"
        elif st == "owned":
            self.buy_button.visible = False
            self.price_note.text = "You have lifetime access. Thank you!"
        elif st == "free":
            self.buy_button.visible = False
            self.price_note.text = "Everything is free right now."
        elif st == "pending":
            self.buy_button.visible = False
            self.price_note.text = "Your purchase is being checked. Everything is unlocked meanwhile."

    def _class_pack(self, s, reason):
        """The same dialog for the class pack: its own price, lists and state."""
        p = s.get("class_pack") or {}
        self.title_label.text = "The class pack"
        self.price_label.text = "$%s once" % p.get("price")
        self.price_note.text = "For one instructor. No subscription, no price per student. It does not include lifetime access to the Lab extras."
        self.feature_label.text, self.feature_label.visible = reason or "", bool(reason)
        self.paid_list.text = "\n".join("+ " + x for x in p.get("paid") or [])
        self.free_head.text = "Free, and complete"
        self.free_list.text = "\n".join("- " + x for x in p.get("free") or [])
        self.test_note.visible = bool(s.get("test_mode"))
        self.buy_button.text = "Get the class pack"
        if p.get("owned"):
            self.buy_button.visible = False
            self.price_note.text = "You have the class pack. Thank you!"
        elif not s.get("gate"):
            self.buy_button.visible = False
            self.price_note.text = "Everything is free right now."
        elif s.get("state") == "signed_out":
            self.buy_button.text = "Sign in to buy"

    @handle("close_button", "click")
    def close_button_click(self, **event_args):
        self.raise_event("x-close-alert", value=None)

    @handle("buy_button", "click")
    def buy_button_click(self, **event_args):
        if self.s.get("state") == "signed_out":
            self.raise_event("x-close-alert", value=None)
            window.location.hash = "#auth"
            return
        label = self.buy_button.text
        self.buy_button.enabled = False
        self.buy_button.text = "Opening Stripe..."
        r = anvil.server.call("lifetime_checkout", self.product)
        if not r.get("ok"):
            self.buy_button.enabled, self.buy_button.text = True, label
            self.message.text, self.message.visible = r.get("error") or "That didn't work.", True
            return
        window.location.href = r["url"]
