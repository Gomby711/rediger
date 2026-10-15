# Audio Editor (upstream "soundcraft"): patches run by scripts/patch-upstream.py before the generic passes.
# Uses that script's helpers and globals (sub, UI, ...).


def _sc_quiet_errors():
    """A command that cannot apply right now (Delete, Copy, Undo with nothing to act on) does nothing.

    Upstream writes the engine's refusal into the status bar for every such key press. A refusal is the engine's
    `Disabled` error; the status bar keeps what it said, and the caller still gets the error."""
    sub(f"{UI}/lib.rs", """            Err(e) => {
                self.ui.status = e.to_string();
                log::warn!("{id}: {e}");
                Err(e.to_string())
            }""", """            Err(e) => {
                // A command that cannot apply right now does nothing, as in any audio editor.
                if !matches!(e, soundcraft_engine::EngineError::Disabled(..)) {
                    self.ui.status = e.to_string();
                }
                log::warn!("{id}: {e}");
                Err(e.to_string())
            }""")


def patch_app():
    _sc_quiet_errors()
