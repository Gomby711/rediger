# Presentations (upstream "deckcraft"): patches run by scripts/patch-upstream.py before the generic passes.
# Uses that script's helpers and globals (sub, UI, ...).


def _dk_quiet_errors():
    """A command that cannot apply right now (Delete, Group, Copy, Undo with nothing to act on) does nothing.

    Upstream writes the engine's refusal into the status bar for every such key press. The shared patch words the
    refusal "Can't do that right now: ...", and this place leaves the status bar alone when it sees it."""
    sub(f"{UI}/lib.rs", """            Err(e) => self.set_status(e.clone()),""", """            // A command that cannot apply right now does nothing, as in any presentation tool.
            Err(e) if e.starts_with("Can't do that right now") || e.ends_with("clipboard is empty") => {}
            Err(e) => self.set_status(e.clone()),""")


def patch_app():
    _dk_quiet_errors()
