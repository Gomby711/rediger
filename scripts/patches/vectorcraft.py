# Vector Studio (upstream "vectorcraft"): patches run by scripts/patch-upstream.py before the generic passes.
# Uses that script's helpers and globals (sub, after_signature, find, rd, wr, UI, src, failures).
#
# The app already starts empty (no demo document; the Home screen offers New / Open only), so it needs no
# placeholder patch. The generic passes rename "VectorCraft" in string literals and catalogs; this file hides
# the community/Discord/website/GitHub UI and switches off the app's own light/dark control.


def _vc_links():
    """No Discord pill, community card, website / app page / GitHub links, in any menu, dialog or screen."""
    # Help menu commands (Join Our Discord, Rédiger Website, app page, GitHub, and the links query the cards
    # read): registered nowhere, so neither the menus, the command palette nor the shortcut editor list them.
    after_signature("crates/engine/src/cmd/help.rs", "pub fn specs() -> Vec<CommandSpec> {",
                    "    if true {\n        return vec![];\n    }")
    m = f"{UI}/menus.rs"
    # The application menu (native Mac bar): About only.
    sub(m, 'vec![c("About VectorCraft", "help.about"), c("Join Our Discord", "help.discord")],',
        'vec![c("About VectorCraft", "help.about")],')
    # Help: the four link items and the separator after them.
    sub(m, """                c("Join Our Discord", "help.discord"),
                c("ArtCraft Website", "help.website"),
                c("VectorCraft on getartcraft.com", "help.appPage"),
                c("VectorCraft on GitHub", "help.github"),
                Sep,
                c("Search Commands…", "help.commandPalette"),""",
        """                c("Search Commands…", "help.commandPalette"),""")
    # A slice instead of a fixed-length array: the generic link pass recounts fixed-length tables in files it
    # edits and would miscount this one (its rows are not all string literals).
    sub(m, "    const SLOTS: [&str; 6] = [", "    const SLOTS: &[&str] = &[")
    # The app bar's compact Discord pill.
    sub(f"{UI}/chrome.rs", "let discord = search && room >= ", "let discord = false && search && room >= ")
    # The Discord button and link list (About dialog, Home screen) draw nothing.
    c = f"{UI}/community.rs"
    after_signature(c, "pub fn discord_button(app: &mut VectorcraftApp, ui: &mut Ui, large: bool) -> egui::Response {",
                    "    if true {\n        return ui.allocate_response(egui::Vec2::ZERO, Sense::hover());\n    }")
    after_signature(c, "pub fn links(app: &mut VectorcraftApp, ui: &mut Ui) {", "    if true {\n        return;\n    }")
    # Home screen: no "Community" heading.
    sub(f"{UI}/canvas.rs", """    ui.add_space(28.0);
    ui.label(egui::RichText::new(tl!("Community")).font(theme::semibold(14.0)).color(t.text));
    ui.add_space(10.0);
    crate::community::links(app, ui);
""", "")
    # About: no links block (nor its spacing).
    sub(f"{UI}/dialogs/about.rs", "    ui.add_space(12.0);\n    crate::community::links(app, ui);\n", "")
    # About › Contributors: names stay, but they no longer open GitHub profiles.
    sub(f"{UI}/credits.rs", "    if r.clicked() {\n        app.open_url(&url);", "    if false && r.clicked() {\n        app.open_url(&url);")


def _vc_credits():
    """About shows the app itself only: no Contributors tab of upstream accounts, no Models tab."""
    sub(f"{UI}/dialogs/about.rs", 'for (i, label) in [tl!("About"), tl!("Contributors"), tl!("Models")].into_iter().enumerate() {',
        'for (i, label) in [tl!("About")].into_iter().enumerate() {')
    # Exported EPS files carry the native data between markers named after the upstream project; read and written
    # through the same two constants, so a neutral name round-trips.
    sub("crates/eps/src/lib.rs", 'const BEGIN_DATA: &str = "%VectorCraft_BeginData: ";', 'const BEGIN_DATA: &str = "%VectorStudio_BeginData: ";')
    sub("crates/eps/src/lib.rs", 'const END_DATA: &str = "%VectorCraft_EndData";', 'const END_DATA: &str = "%VectorStudio_EndData";')


def _vc_no_placeholders():
    """No placeholder content anywhere: no Fill with Placeholder Text in the Type menu or the command search, and no
    preference that fills new type with it (it stays off)."""
    sub(f"{UI}/menus.rs", '                c("Fill with Placeholder Text", "type.fillPlaceholder"),\n', "")
    sub("crates/engine/src/cmd/typemenu.rs", """        cmd!(
            "type.fillPlaceholder",
            "Fill with Placeholder Text",
            ["Type"],
            None,
            "{ids?|id?} replace selected text with placeholder text (area type is filled to its frame) → {ids}",
            has_selection,
            fill_placeholder
        ),
""", "")


def _vc_appearance():
    """Rédiger's window bar is the one light/dark switch: the app follows the system appearance (which Rédiger
    makes report the window bar's choice), keeping the saved brightness only within the same family."""
    p = f"{UI}/prefs_dialog.rs"
    sub(p, """    if let Some(b) = Brightness::parse(&p.ui_brightness)
        && b != app.ui.brightness
    {
        app.ui.brightness = b;
    }""", """    let chosen = Brightness::parse(&p.ui_brightness).unwrap_or(app.ui.brightness);
    let followed = match (ctx.system_theme(), chosen) {
        (None, b) => b,
        (Some(egui::Theme::Light), b @ (Brightness::Light | Brightness::MediumLight)) => b,
        (Some(egui::Theme::Light), _) => Brightness::Light,
        (Some(_), b @ (Brightness::Dark | Brightness::MediumDark)) => b,
        (Some(_), _) => Brightness::MediumDark,
    };
    if followed != app.ui.brightness {
        app.ui.brightness = followed;
    }""")
    # Preferences › User Interface: no Brightness choice.
    sub(p, "    for sp in specs {\n        if sp.section != section {",
        '    for sp in specs.into_iter().filter(|s| s.key != "uiBrightness" && s.key != "placeholderText") {\n        if sp.section != section {')
    # The command palette: no "UI Brightness" entry.
    sub(f"{UI}/palette.rs", "    for c in menus::UI_COMMANDS {\n        items.push(",
        '    for c in menus::UI_COMMANDS.iter().filter(|c| c.0 != "window.brightness") {\n        items.push(')


def _vc_quiet_errors():
    """A command that cannot apply right now (Delete, Group, Copy, Undo with nothing to act on) does nothing.

    Upstream writes the engine's refusal into the status bar for every such key press. The shared patch words the
    refusal "Can't do that right now: ...", and these two places leave the status bar alone when they see it."""
    sub(f"{UI}/lib.rs", """        match &r {
            Err(e) => self.ui.status = e.clone(),
            Ok(v) => {
                if id == "file.new" {""", """        match &r {
            // A command that cannot apply right now does nothing, as in any design tool.
            Err(e) if e.starts_with("Can't do that right now") => {}
            Err(e) => self.ui.status = e.clone(),
            Ok(v) => {
                if id == "file.new" {""")
    sub(f"{UI}/menus.rs", """    if let Err(e) = app.run(id, p) {
        app.status(e);
    } else if matches!(id, "object.pattern.make" | "object.pattern.edit") {""", """    if let Err(e) = app.run(id, p) {
        // A command that cannot apply right now does nothing; the status bar keeps what it said.
        if !e.starts_with("Can't do that right now") {
            app.status(e);
        }
    } else if matches!(id, "object.pattern.make" | "object.pattern.edit") {""")


def patch_app():
    _vc_links()
    _vc_credits()
    _vc_no_placeholders()
    _vc_appearance()
    _vc_quiet_errors()
