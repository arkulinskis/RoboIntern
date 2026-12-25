from anvil import *
import anvil.js
from anvil.js import window

from ._anvil_designer import MachineTemplate

NULL = anvil.js.call(window.Function("return null"))  # "nothing drawn yet", typed for the validator


class Machine(MachineTemplate):
    """The 3D machine with the labelled example (RI.exampleMachine in ri-nd.js): columns run into a model and a
    prediction comes out; tapping a column tells its story. Drawn on show, disposed on hide."""

    def __init__(self, **properties):
        self.ctl = NULL
        super().__init__(**properties)

    @handle("", "show")
    def form_show(self, **event_args):
        self.destroy()
        self.ctl = window.RI.exampleMachine(self.dom_nodes["stage"], self.dom_nodes["words"])

    @handle("", "hide")
    def form_hide(self, **event_args):
        self.destroy()

    def destroy(self):
        if self.ctl is not None:
            self.ctl.destroy()
            self.ctl = NULL
