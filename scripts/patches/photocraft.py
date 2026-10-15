# Photo Studio (upstream "photocraft"): patches run by scripts/patch-upstream.py before the generic passes.
# Uses that script's helpers and globals (sub, UI, ...).


def _pc_quiet_shortcuts():
    """A shortcut for a command that is simply not applicable right now does nothing.

    Upstream says "layer.group is not available: not available in the current state" in the status bar, with the
    command's internal name and no real reason. Shortcuts that have a reason ("nothing to undo", "no selection") still
    say why."""
    sub(f"{UI}/shortcut_dispatch.rs", """        let template = "{label} is not available: {reason}";
        app.ui.status = crate::i18n::fmt(tl!(template), &[("label", crate::i18n::tr_id(crate::i18n::current(), id, &label(id))), ("reason", tl!(&why))]);
        app.ui.status_error = true;
        Outcome::Disabled(why)""", """        let template = "{label} is not available: {reason}";
        // A command that is simply not applicable right now (no reason beyond that) does nothing, as in any photo editor;
        // one with a reason ("nothing to undo", "no selection") still says why.
        if why != "not available in the current state" {
            app.ui.status = crate::i18n::fmt(tl!(template), &[("label", crate::i18n::tr_id(crate::i18n::current(), id, &label(id))), ("reason", tl!(&why))]);
            app.ui.status_error = true;
        }
        Outcome::Disabled(why)""")


def patch_app():
    _pc_quiet_shortcuts()
