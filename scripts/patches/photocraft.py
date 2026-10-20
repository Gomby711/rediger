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

    Upstream opens a menu title on the frame its press starts ("press, drag to an item, release"). A finger does not
    hover before it touches, so egui reports that frame's press before the title is hit-tested, and the later release only
    as a click; the check for the press frame never sees both, so the menu never opens. A press that is seen one frame
    late (the title is down and was not before), or a click whose press was not handled, now opens or closes the menu
    too; a mouse press is handled on its own frame, so a mouse behaves exactly as before."""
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
    let mut pressed = ctx.input(|i| i.pointer.primary_pressed()) && (down || title.clicked());
    // A finger: the press is seen a frame late (down, and not down before), or only the release is seen (a click nobody handled).
    pressed = pressed || (down && !was) || (title.clicked() && !handled);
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
    let mut pressed = ctx.input(|i| i.pointer.primary_pressed()) && (down || button.clicked());
    // A finger: the press is seen a frame late, or only the release is seen (see menus.rs).
    pressed = pressed || (down && !was) || (button.clicked() && !handled);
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
