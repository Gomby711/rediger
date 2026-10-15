# Word (upstream "wordcraft"): patches run by scripts/patch-upstream.py before the generic passes.
# Uses that script's helpers and globals (sub, UI, ...).


def _wc_quiet_errors():
    """A command that cannot apply right now (Delete, Copy, Undo with nothing to act on) does nothing.

    Upstream writes the command's refusal into the status bar for every such key press. The shared patch words the
    refusal "Can't do that right now: ...", and this place leaves the status bar alone when it sees it."""
    sub(f"{UI}/lib.rs", """        self.after_command(id);
        if let Err(e) = &r {
            self.status(e.clone());
        }
        r""", """        self.after_command(id);
        if let Err(e) = &r {
            // A command that cannot apply right now does nothing, as in any word processor.
            if !e.starts_with("Can't do that right now") {
                self.status(e.clone());
            }
        }
        r""")


def patch_app():
    _wc_quiet_errors()
