# Motion Graphics (upstream "effectcraft"): patches run by scripts/patch-upstream.py before the generic passes.
# Uses that script's helpers and globals (sub, wrap_off, UI, src). The generic passes rename the product in string
# literals and catalogs; this file hides every link out of the app, starts it empty and hands the light/dark choice
# to Rédiger's window bar.


def _ec_links():
    """No Discord pill, community block, sibling-app list, website, home page, GitHub, feedback or tutorial links."""
    h = f"{UI}/header.rs"
    # The header's Discord pill and its GitHub / home page icons.
    first = '    let label = p.layout_no_wrap(tr("Discord").to_string(), Tokens::semibold(12.0), Color32::WHITE);'
    sub(h, first, "    if false {\n" + first)
    sub(h, "        rx = r.min.x - 4.0;\n    }\n    // Appearance:", "        rx = r.min.x - 4.0;\n    }\n    }\n    // Appearance:")
    # The home screen's Community block and its list of the other upstream apps (it ends the function).
    wrap_off(f"{UI}/panels/home.rs", "    // Community links at the foot (below the pages when the window is short).",
             '            let _ = app.session.execute("help.sibling", json!({"app": slug}));\n        }\n    }\n')
    # About: no link list, and the About tab only (no Contributors tab of upstream accounts, no Models tab).
    d = f"{UI}/panels/dialogs.rs"
    sub(d, "    for (icon, label, url, c) in links {", "    for (icon, label, url, c) in links.into_iter().take(0) {")
    sub(d, 'const ABOUT_TABS: [(&str, &str); 3] = [("About", "about"), ("Contributors", "contributors"), ("Models", "models")];',
        'const ABOUT_TABS: [(&str, &str); 1] = [("About", "about")];')
    # Help menu: only what works inside the app. (These run before the generic rename, so they match upstream text.)
    m = "crates/engine/src/menus.rs"
    for line in ('  EffectCraft Help... | help.docs {"page":"help"} | F1\n', '  Scripting Help... | help.docs {"page":"scripting"}\n',
                 '  Expression Reference... | help.docs {"page":"expressions"}\n', '  Effect Reference... | help.docs {"page":"effects"}\n',
                 "  Online Tutorials... | help.onlineTutorials\n", "  Join the ArtCraft Discord... | help.discord\n",
                 "  Provide Feedback... | help.reportIssue\n", "  ArtCraft Website | help.website\n",
                 "  EffectCraft Home Page | help.appPage\n", "  EffectCraft on GitHub | help.github\n",
                 "  Open Demo Project | file.openDemoProject\n"):
        sub(m, line, "")
    sub(m, "  ---\n  ---\n  [!mac] ---\n", "  [!mac] ---\n")  # the separators the removed groups leave behind
    # The same commands leave the command search too.
    c = "crates/engine/src/commands/help.rs"
    for prefix in ('        cmd!("help.docs", ', '        cmd!("help.discord", ', '        cmd!("help.website", ', '        cmd!("help.appPage", ',
                   '        cmd!("help.github", ', '        cmd!("help.onlineTutorials", ', '        cmd!("help.reportIssue", '):
        p = find(c)
        if not p:
            return
        lines = rd(p).split("\n")
        hit = [i for i, l in enumerate(lines) if l.startswith(prefix)]
        if len(hit) != 1 or not lines[hit[0]].rstrip().endswith("),"):
            failures.append(f"{c}: one-line command not found: {prefix.strip()}")
            continue
        del lines[hit[0]]
        wr(p, "\n".join(lines))
    print(f"  patched {c} (link commands removed)")


def _ec_empty():
    """Start with an empty project: no demo on a first visit and no Open Demo Project tile."""
    sub("apps/effectcraft-web/src/app.rs", "                if !restored && !empty {\n                    let _ = session.execute(\"file.openDemoProject\", json!({}));",
        "                if false && !restored && !empty {\n                    let _ = session.execute(\"file.openDemoProject\", json!({}));")
    sub(f"{UI}/panels/home.rs", '        ("Open Demo Project", "file.openDemoProject", Icon::Play),\n', "")


def _ec_appearance():
    """Rédiger's window bar is the one light/dark switch: the app always follows the system appearance (which Rédiger
    makes report the window bar's choice) and the header's appearance button is gone."""
    wrap_off(f"{UI}/header.rs", "    // Appearance: Sync with System, Light, Dark (a monitor, sun or moon), one click to the next.",
             '    app.auto.add("header.appearance", r, &tip);\n    rx = r.min.x - 4.0;\n')
    sub("crates/engine/src/prefs.rs", """        let light = match self.appearance_mode.as_str() {
            "light" => true,
            "auto" => system_light == Some(true),
            _ => false,
        };""", """        let light = system_light.unwrap_or(self.appearance_mode == "light");""")
    sub(f"{UI}/theme.rs", """    match appearance_mode {
        "auto" => egui::ThemePreference::System,
        _ if light => egui::ThemePreference::Light,
        _ => egui::ThemePreference::Dark,
    }""", """    let _ = (appearance_mode, light);
    egui::ThemePreference::System""")


def _ec_names():
    """The product name where the generic passes don't reach: the install manifest and the XML project's root tag."""
    sub("apps/effectcraft-web/web/manifest.webmanifest", '"name": "EffectCraft",', '"name": "Motion Graphics",')
    sub("apps/effectcraft-web/web/manifest.webmanifest", '"short_name": "EffectCraft",', '"short_name": "Motion Graphics",')
    # XML project files are written and read through this one constant, so a neutral tag round-trips.
    sub("crates/engine/src/xml_project.rs", 'const ROOT: &str = "EffectCraftProject";', 'const ROOT: &str = "MotionGraphicsProject";')


def _ec_embedded():
    """The scripting runtime, sample scripts and animation presets are text files compiled into the app; the
    generic passes only read Rust sources, so the product name is swapped in these here."""
    import os
    count = 0
    for base in ("crates", "extensions"):
        for root, dirs, fs in os.walk(os.path.join(src, base)):
            dirs[:] = [d for d in dirs if d not in ("tests", "target")]
            for f in fs:
                if not f.endswith((".js", ".jsx", ".json")):
                    continue
                full = os.path.join(root, f)
                text = rd(full)
                new = text.replace("EffectCraft", "Motion Graphics").replace("ArtCraft", "Rédiger")
                if new != text:
                    wr(full, new)
                    count += 1
    print(f"  renamed the product in {count} embedded script and preset files")


def _ec_no_service_worker():
    """No offline service worker: a cache-first copy would outlive updates and Rédiger's sign-in."""
    sub("apps/effectcraft-web/web/index.html", 'if ("serviceWorker" in navigator && !new URLSearchParams(location.search).has("nosw")) {',
        'if (false && "serviceWorker" in navigator) {')


def _ec_no_placeholders():
    """Nothing in the app but the user's own work: no built-in templates (the user's saved ones stay), no guided
    tutorials, and no Learn tab or tutorial menu items."""
    sub("crates/engine/src/templates.rs", "    let mut v = vec![];\n    for b in BUILTINS {", "    let mut v = vec![];\n    for b in BUILTINS.iter().take(0) {")
    after_signature("crates/engine/src/learn.rs", "pub fn tutorials() -> Vec<Tutorial> {", "    if true {\n        return vec![];\n    }")
    sub(f"{UI}/panels/home.rs", '[("Home", Icon::Home), ("Templates", Icon::Grid), ("Learn", Icon::Sparkle)]', '[("Home", Icon::Home), ("Templates", Icon::Grid)]')
    m = "crates/engine/src/menus.rs"
    sub(m, "  Learn | help.inAppTutorials\n", "")
    sub(m, "  ---\n  In-App Tutorials... | help.inAppTutorials\n", "")
    sub("crates/engine/src/commands/help.rs", r'        cmd!\("help\.inAppTutorials",[\s\S]*?\n        \)\),\n', "", regex=True)


def _ec_quiet_errors():
    """A command that cannot apply right now (Delete, Duplicate, Copy, Undo with nothing to act on) does nothing.

    Upstream writes the engine's refusal into the status bar for every such menu or key press. The shared patch words
    the refusal "Can't do that right now: ...", and this place leaves the status bar alone when it sees it."""
    sub(f"{UI}/menus.rs", """    if let Err(e) = &r {
        app.ui.status = e.clone();
    } else if COPY_COMMANDS.contains(&id) && app.session.state.text_edit.is_none() {""", """    if let Err(e) = &r {
        // A command that cannot apply right now does nothing, as in any motion tool.
        if !e.starts_with("Can't do that right now") {
            app.ui.status = e.clone();
        }
    } else if COPY_COMMANDS.contains(&id) && app.session.state.text_edit.is_none() {""")


def patch_app():
    _ec_links()
    _ec_empty()
    _ec_appearance()
    _ec_names()
    _ec_embedded()
    _ec_no_service_worker()
    _ec_no_placeholders()
    _ec_quiet_errors()
