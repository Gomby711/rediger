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


def _pc_touch_menus():
    """Menus open on a finger tap (phones, tablets, touch laptops).

    Upstream opens a menu title on the frame egui's press flag is set ("press, drag to an item, release"). For a finger
    that flag stays set for several frames, so the menu opened on the first and shut on the next. The press is now the
    frame the title becomes down, so it happens once; a click whose press was not handled also toggles the menu. A mouse
    press makes the title down on its own frame, so a mouse behaves exactly as before."""
    sub(f"{UI}/menus.rs", """fn title_press(ctx: &egui::Context, title: &egui::Response) -> Option<egui::SetOpenCommand> {
    // A press this frame on the title (still down, or a whole click within one frame).
    let pressed = ctx.input(|i| i.pointer.primary_pressed()) && (title.is_pointer_button_down_on() || title.clicked());
    if !pressed {
        return None;
    }""", """fn title_press(ctx: &egui::Context, title: &egui::Response) -> Option<egui::SetOpenCommand> {
    // A press this frame on the title (still down, or a whole click within one frame).
    let down = title.is_pointer_button_down_on();
    let was_key = egui::Id::new(("rd-title-was-down", title.id));
    let handled_key = egui::Id::new(("rd-title-press-handled", title.id));
    let (was, handled) = ctx.data(|d| (d.get_temp::<bool>(was_key).unwrap_or(false), d.get_temp::<bool>(handled_key).unwrap_or(false)));
    let primary_down = ctx.input(|i| i.pointer.primary_down());
    // The press is the moment the title becomes "down" (a finger leaves egui's own press flag set for several frames, which
    // opened the menu and shut it again on the next frame); a click whose press was not handled (a whole tap inside one frame)
    // counts too.
    let pressed = (down && !was) || (title.clicked() && !handled);
    ctx.data_mut(|d| {
        d.insert_temp(was_key, down);
        d.insert_temp(handled_key, if primary_down { handled || pressed } else { false });
    });
    if !pressed {
        return None;
    }""")
    sub(f"{UI}/press_menu.rs", """    let pressed = ctx.input(|i| i.pointer.primary_pressed()) && (button.is_pointer_button_down_on() || button.clicked());
    if !pressed {
        return None;
    }""", """    let down = button.is_pointer_button_down_on();
    let was_key = egui::Id::new(("rd-press-was-down", button.id));
    let handled_key = egui::Id::new(("rd-press-handled", button.id));
    let (was, handled) = ctx.data(|d| (d.get_temp::<bool>(was_key).unwrap_or(false), d.get_temp::<bool>(handled_key).unwrap_or(false)));
    let primary_down = ctx.input(|i| i.pointer.primary_down());
    // The press is the moment the button becomes "down"; a click whose press was not handled counts too (see menus.rs).
    let pressed = (down && !was) || (button.clicked() && !handled);
    ctx.data_mut(|d| {
        d.insert_temp(was_key, down);
        d.insert_temp(handled_key, if primary_down { handled || pressed } else { false });
    });
    if !pressed {
        return None;
    }""")


def patch_app():
    _pc_quiet_shortcuts()
    _pc_touch_menus()
