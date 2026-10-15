# Video Editor (upstream "filmcraft"): patches run by scripts/patch-upstream.py before the generic passes.
# Uses that script's helpers and globals (sub, UI, ...).


def _fm_quiet_errors():
    """A command that cannot apply right now (Delete, Copy, Undo with nothing to act on) does nothing.

    Upstream writes the engine's refusal into the status bar for every such key press. The shared patch words the
    refusal "Can't do that right now: ...", and these places leave the status bar alone when they see it."""
    sub(f"{UI}/lib.rs", """                if let Err(e) = menus::invoke(self, ctx, &cmd, params) {
                    self.ui.status = e;
                }""", """                if let Err(e) = menus::invoke(self, ctx, &cmd, params) {
                    // A command that cannot apply right now does nothing, as in any editor.
                    if !e.starts_with("Can't do that right now") {
                        self.ui.status = e;
                    }
                }""")
    sub(f"{UI}/lib.rs", """            if let Err(e) = menus::invoke(self, ctx, &id, params) {
                self.ui.status = e;
            }""", """            if let Err(e) = menus::invoke(self, ctx, &id, params) {
                if !e.starts_with("Can't do that right now") {
                    self.ui.status = e;
                }
            }""")
    sub(f"{UI}/lib.rs", """                if let Err(e) = menus::invoke(self, &ctx, &id, json!({})) {
                    self.ui.status = e;
                }""", """                if let Err(e) = menus::invoke(self, &ctx, &id, json!({})) {
                    if !e.starts_with("Can't do that right now") {
                        self.ui.status = e;
                    }
                }""")


def patch_app():
    _fm_quiet_errors()
