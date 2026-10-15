# Interface Studio (upstream "figcraft"): patches run by scripts/patch-upstream.py before the generic passes.
# Uses that script's helpers and globals (sub, after_signature, find, rd, wr, UI, src, failures, NAME_RE, NAMES).
#
# The generic passes rename the capitalised product name in string literals. This file also renames the lowercase
# one (file extension, link scheme, helper names shown in hints), hides the website/Discord/GitHub links, the
# shared online server, the starter templates and the app's own theme choice, and gives the browser build real
# file handling: open and import through the browser's file picker or by dropping files, save and export as
# downloads.

import os
import re

ENGINE = "crates/engine/src"


def _fc_links():
    """No website, Discord or GitHub links anywhere; About shows the app itself only."""
    d = f"{UI}/dialogs.rs"
    sub(d, '    ui.hyperlink_to("getartcraft.com/apps/figcraft", "https://getartcraft.com/apps/figcraft");\n', "")
    sub(d, '    ui.hyperlink_to(tr("Join us on Discord"), "https://discord.gg/artcraft");\n', "")
    sub(d, '"Interface design and prototyping. A free, open-source, clean-room design tool written from scratch in Rust, part of the ArtCraft Crafting Apps."',
        '"Interface design and prototyping: screens, components, styles and clickable prototypes, right in your browser."')
    sub(d, 'tr("Dual-licensed MIT OR Apache-2.0. Made by the ArtCraft team and community.")', 'tr("Part of Rédiger. Your files stay on this device.")')
    # About: no Contributors tab of upstream accounts, no Models tab.
    sub(d, "pub const ALL: [AboutTab; 3] = [AboutTab::About, AboutTab::Contributors, AboutTab::Models];",
        "pub const ALL: [AboutTab; 1] = [AboutTab::About];")
    sub(f"{UI}/credits.rs", 'ui.hyperlink_to(c.name(names), format!("https://github.com/{}", c.login))', "ui.label(c.name(names))")
    # Help: no "Help page" (it opened the upstream site) in the help button, the menus or the command search.
    sub(f"{UI}/toolbar.rs", '            (tr("Help page"), "help.page"),\n', "")
    sub(f"{ENGINE}/catalog.rs", '    m!("Help", "Help page", "help.page"),\n', "")
    sub(f"{ENGINE}/cmd/view.rs", '        spec!("help.page", "Help page", "{}", false, |s, _| ui(s, "open.help")),\n', "")
    sub(f"{UI}/lib.rs", '"open.help" => self.services.open_url("https://getartcraft.com/apps/figcraft"),', '"open.help" => {}')


def _fc_online():
    """No shared online server: the upstream one is not used, and nothing offers it. Files stay on the device."""
    sub(f"{ENGINE}/live.rs", 'None => "wss://collab.craftapps.dev/",', 'None => "",')
    h = f"{UI}/home.rs"
    sub(h, """    const ALL: [(Section, Icon, &'static str); 3] = [
        (Section::Recents, Icon::Home, tr_noop("Recents")),
        (Section::Online, Icon::Online, tr_noop("Online")),
        (Section::Templates, Icon::Assets, tr_noop("Templates")),
    ];""", """    const ALL: [(Section, Icon, &'static str); 1] = [(Section::Recents, Icon::Home, tr_noop("Recents"))];""")
    sub(h, """    // Join a file someone shared: the join field, and what the join is doing.
    subheading(ui, t, tr("Join with a code"));
    ui.scope(|ui| {
        ui.set_max_width(540.0);
        if let Some(session) = crate::live::join_row(app, ui, 260.0) {
            app.ui.live.home_join = Some(session);
        }
        if let Some(session) = app.ui.live.home_join {
            crate::live::join_status(app, ui, t, session);
        }
    });
""", "")
    # Preferences: no server field.
    d = f"{UI}/dialogs.rs"
    p = find(d)
    if p:
        text = rd(p)
        start = text.find('                ui.label(tr("Server for online sharing"));')
        if start < 0:
            failures.append("figcraft dialogs.rs: server preference not found")
        else:
            start = text.rfind("            ui.add_space(8.0);\n", 0, start)
            end = text.find("            });\n", text.find('tr("Back to the FigCraft server")', start)) + len("            });\n")
            wr(p, text[:start] + text[end:])
            print(f"  patched {d} (no online server preference)")


def _fc_no_share():
    """No Share button: live sessions need a server or a desktop host, neither of which this app uses. Export stays
    in the Design panel, the menus and the command search."""
    r = f"{UI}/right.rs"
    sub(r, """    let sresp = ui.interact(share, ui.id().with("share"), Sense::click()).tip(tr("Share: live session, export"));
    ui.painter().rect_filled(share, CornerRadius::same(6), if sresp.hovered() { t.accent_hover } else { ACCENT });
    ui.painter().galley(share.center() - label.size() / 2.0, label, Color32::WHITE);
    crate::live::share_popover(app, &sresp);
""", "    let _ = label;\n")


def _fc_no_templates():
    """No starter files with made-up content: Home offers New and Open, and the template gallery is gone."""
    h = f"{UI}/home.rs"
    sub(h, """        subheading(ui, t, tr("Start from a template"));
        let shown: Vec<&Template> = TEMPLATES.iter().take(FIRST_RUN).collect();
        template_grid(app, ui, t, &shown);
        ui.add_space(12.0);
        if widgets::button(ui, tr("See all templates"), false, true).clicked() {
            app.ui.home_view.section = Section::Templates;
        }
        return;""", "        return;")
    sub(h, "Section::Templates => templates(app, ui, &t),", "Section::Templates => recents(app, ui, &t),")
    sub(f"{ENGINE}/catalog.rs", '    m!("File", "New from template…", "file.newFromTemplate"),\n', "")
    # Getting started: the sharing tip (no Share button here) becomes one about saving.
    sub(h, '''(tr_noop("Share with a code"), tr_noop("Start sharing with the Share button, then pass on the code it gives"), "collab.share"),''',
        '''(tr_noop("Save your work"), tr_noop("Save downloads the file; open it here again to keep working"), "file.save"),''')


def _fc_appearance():
    """Rédiger's window bar is the one light/dark switch: the app follows the system appearance (which Rédiger makes
    report the window bar's choice), whatever its saved theme says, and offers no theme choice of its own."""
    sub(f"{UI}/lib.rs", "let dark = match self.session.prefs.theme.as_str() {", 'let dark = match "system" {')
    sub(f"{UI}/dialogs.rs", """            ui.horizontal(|ui| {
                ui.label(tr("Theme"));
                for (l, c) in [(tr_noop("Light"), "view.themeLight"), (tr_noop("Dark"), "view.themeDark"), (tr_noop("System"), "view.themeSystem")] {
                    if ui.selectable_label(app.session.prefs.theme.eq_ignore_ascii_case(l), tr(l)).clicked() {
                        app.run(c, json!({}));
                    }
                }
            });
            ui.add_space(8.0);
""", "")
    # The title bar's own sun/moon button.
    tb = f"{UI}/tabs.rs"
    sub(tb, """        let tresp = ui.interact(theme_r, ui.id().with("theme"), Sense::click()).tip(tr("Toggle light/dark theme"));
        if tresp.hovered() {
            ui.painter().rect_filled(theme_r, CornerRadius::same(5), t.hover);
        }
        icons::paint(ui.painter(), theme_r.shrink(7.0), if app.ui.dark { Icon::Sun } else { Icon::Moon }, t.icon);
        if tresp.clicked() {
            let cmd = if app.ui.dark { "view.themeLight" } else { "view.themeDark" };
            app.run(cmd, json!({}));
        }
""", "        let _ = theme_r;\n")
    c = f"{ENGINE}/catalog.rs"
    for line in ('    m!("View/Theme", "Light", "view.themeLight"),\n', '    m!("View/Theme", "Dark", "view.themeDark"),\n',
                 '    m!("View/Theme", "Follow system", "view.themeSystem"),\n'):
        sub(c, line, "")


def _fc_mark():
    """The app's own mark (a curled tail) becomes an interface frame, as on Rédiger's icon for the app."""
    p = find(f"{UI}/icons.rs")
    if not p:
        return
    text = rd(p)
    start = text.find("        Logo => {\n")
    end = text.find("            p.dot(7.25, 6.5, 0.85);\n        }\n", start)
    if start < 0 or end < 0:
        failures.append("figcraft icons.rs: Logo drawing not found")
        return
    end += len("            p.dot(7.25, 6.5, 0.85);\n        }\n")
    wr(p, text[:start] + """        Logo => {
            p.rect(2.0, 3.0, 14.0, 13.0, 1.5);
            p.line(2.0, 6.0, 14.0, 6.0);
            p.line(4.5, 8.5, 4.5, 11.0);
            p.line(7.5, 8.5, 11.5, 8.5);
            p.line(7.5, 11.0, 10.0, 11.0);
        }
""" + text[end:])
    print(f"  patched {UI}/icons.rs (app mark)")


# The lowercase name, wherever a person can read it: the file extension, the invite link scheme, helper names in
# hints, the plugin manifest's file name. Applied inside string literals of every compiled source file and to the
# translation catalogs (keys and values alike, so translations still match), always the same way.
LOWER = [
    (re.compile(r"figcraft://"), "studio://"),
    (re.compile(r"figcraft-plugin\.json"), "plugin.json"),
    (re.compile(r"figcraft-(server|cli)\b"), r"studio-\1"),
    (re.compile(r"\.figcraft\b"), ".interface"),
    (re.compile(r'(?<=")figcraft(?=")'), "interface"),
    (re.compile(r"figcraft"), "studio"),
]


def _lower(s):
    for pat, rep in LOWER:
        s = pat.sub(rep, s)
    return s


def _strings_only(line):
    out, pos, inside = [], 0, False
    for m in re.finditer(r'(?<!\\)"', line):
        seg = line[pos:m.start()]
        # A literal is the quote run: include the quotes so `"figcraft"` matches as a whole.
        out.append(_lower('"' + seg + '"')[1:-1] if inside else seg)
        out.append('"')
        pos, inside = m.end(), not inside
    tail = line[pos:]
    out.append(_lower(tail) if inside else tail)
    return "".join(out)


def _fc_lowercase():
    # The invite link scheme is matched without its "://" in one place: the same new name as the links.
    sub("crates/collab-net/src/invite.rs", 'scheme.eq_ignore_ascii_case("figcraft")', 'scheme.eq_ignore_ascii_case("studio")')
    files = 0
    for root, dirs, fs in os.walk(src):
        dirs[:] = [d for d in dirs if d not in (".git", "target", "node_modules", "docs", "tests", "packaging", ".github", "xtask", "examples", "plugins")]
        for f in fs:
            full = os.path.join(root, f)
            rel = os.path.relpath(full, src).replace(os.sep, "/")
            if f == "build.rs" or re.search(r"_tests?\.rs$", f):
                continue
            if f.endswith(".rs"):
                text = rd(full)
                if "figcraft" not in text:
                    continue
                # Lines that are code paths (`use figcraft_engine::…`) have no literal to change; comments are left.
                new = "\n".join(_strings_only(l) if '"' in l and "figcraft" in l and not l.lstrip().startswith("//") else l for l in text.split("\n"))
            elif f.endswith(".toml") and "/locales/" in rel:
                text = rd(full)
                # Entries for text the app no longer shows (the old About blurb and licence line, the Discord link).
                kept = [l for l in text.split("\n") if not re.match(r'"(?:[^"]*Discord|Interface design and prototyping\. A free|Dual-licensed)', l)]
                new = _lower(TEAM_RE.sub("Rédiger", NAME_RE.sub(lambda x: NAMES[x.group(1)], "\n".join(kept))))
            else:
                continue
            if new != text:
                wr(full, new)
                files += 1
    print(f"  renamed the lowercase name in {files} files")


WEBFS = r'''//! Files in the browser: what was picked or dropped, and what the app saved, by path. A save also hands the file to
//! the page, which downloads it.

use std::cell::RefCell;
use std::collections::HashMap;

thread_local! {
    static FILES: RefCell<HashMap<String, Vec<u8>>> = RefCell::new(HashMap::new());
    static WRITTEN: RefCell<Vec<(String, Vec<u8>)>> = const { RefCell::new(Vec::new()) };
}

/// Make `bytes` readable at `path`.
pub fn put(path: &str, bytes: Vec<u8>) {
    FILES.with(|f| f.borrow_mut().insert(path.to_string(), bytes));
}

pub fn get(path: &str) -> Option<Vec<u8>> {
    FILES.with(|f| f.borrow().get(path).cloned())
}

/// A save: kept for reading back, and queued for the page to download.
pub fn write(path: &str, bytes: &[u8]) {
    put(path, bytes.to_vec());
    WRITTEN.with(|w| w.borrow_mut().push((path.to_string(), bytes.to_vec())));
}

/// The files saved since the last call, oldest first.
pub fn take_written() -> Vec<(String, Vec<u8>)> {
    WRITTEN.with(|w| std::mem::take(&mut *w.borrow_mut()))
}

/// The bytes at `path` (for code outside this crate that reads files).
pub fn read(path: &str) -> std::io::Result<Vec<u8>> {
    get(path).ok_or_else(|| std::io::Error::new(std::io::ErrorKind::NotFound, path.to_string()))
}
'''

WEB_RS = r'''//! The browser shell: web `Services` and the eframe web runner. Files come in through the browser's file picker or
//! by dropping them on the page, and go out as downloads.

use std::cell::RefCell;
use std::path::PathBuf;
use std::rc::Rc;

use figcraft_engine::Session;
use figcraft_engine::webfs;
use figcraft_ui_egui::i18n::tr;
use figcraft_ui_egui::{FigApp, Services};
use serde_json::json;
use wasm_bindgen::JsCast as _;
use wasm_bindgen::prelude::Closure;

const CANVAS_ID: &str = "studio_canvas";
const LOADING_ID: &str = "studio_loading";

pub fn start() {
    eframe::WebLogger::init(log::LevelFilter::Warn).ok();
    wasm_bindgen_futures::spawn_local(async {
        let Some(document) = web_sys::window().and_then(|w| w.document()) else {
            log::error!("no document");
            return;
        };
        let Some(canvas) = document.get_element_by_id(CANVAS_ID).and_then(|e| e.dyn_into::<web_sys::HtmlCanvasElement>().ok()) else {
            log::error!("missing <canvas id=\"{CANVAS_ID}\">");
            return;
        };
        let mut options = eframe::WebOptions::default();
        // `?webgl`: force the WebGL2 backend (headless browsers whose WebGPU adapter request returns nothing).
        if query().contains("webgl")
            && let eframe::egui_wgpu::WgpuSetup::CreateNew(create) = &mut options.wgpu_options.wgpu_setup
        {
            create.instance_descriptor.backends = eframe::wgpu::Backends::GL;
        }
        let result = eframe::WebRunner::new()
            .start(
                canvas,
                options,
                Box::new(|cc| {
                    let reduce_motion = web_sys::window().and_then(|w| w.match_media("(prefers-reduced-motion: reduce)").ok().flatten());
                    let session = Session::new();
                    let inbox: Inbox = Rc::default();
                    let services = WebServices { reduce_motion, inbox: inbox.clone(), ctx: cc.egui_ctx.clone() };
                    let mut fig = FigApp::new(session, Box::new(services));
                    // Start on the Home screen (New design file, Open file), not in a blank file.
                    fig.run("file.close", json!({"index": 0, "force": true}));
                    fig.ui.home = true;
                    Ok(Box::new(WebShell { fig, inbox, ctx: cc.egui_ctx.clone() }))
                }),
            )
            .await;
        if let Some(el) = document.get_element_by_id(LOADING_ID) {
            match result {
                Ok(()) => el.remove(),
                Err(e) => el.set_inner_html(&format!("<p>Interface Studio couldn't start: {e:?}</p><p>It needs a browser with WebGPU or WebGL2.</p>")),
            }
        }
    });
}

fn query() -> String {
    web_sys::window().and_then(|w| w.location().search().ok()).unwrap_or_default()
}

/// A file that arrived from the picker (`purpose`: the dialog's title) or a drop (`purpose` empty).
struct Arrival {
    purpose: String,
    name: String,
    bytes: Vec<u8>,
}

type Inbox = Rc<RefCell<Vec<Arrival>>>;

/// Read a browser file into the inbox, then wake the app.
fn receive(file: web_sys::File, purpose: String, inbox: Inbox, ctx: egui::Context) {
    wasm_bindgen_futures::spawn_local(async move {
        let Ok(buf) = wasm_bindgen_futures::JsFuture::from(file.array_buffer()).await else { return };
        let bytes = js_sys::Uint8Array::new(&buf).to_vec();
        inbox.borrow_mut().push(Arrival { purpose, name: file.name(), bytes });
        ctx.request_repaint();
    });
}

/// Hand `bytes` to the browser as a download named `name`.
fn download(name: &str, bytes: &[u8]) {
    let Some(document) = web_sys::window().and_then(|w| w.document()) else { return };
    let parts = js_sys::Array::of1(&js_sys::Uint8Array::from(bytes));
    let props = web_sys::BlobPropertyBag::new();
    props.set_type("application/octet-stream");
    let Ok(blob) = web_sys::Blob::new_with_u8_array_sequence_and_options(&parts, &props) else { return };
    let Ok(url) = web_sys::Url::create_object_url_with_blob(&blob) else { return };
    if let Some(a) = document.create_element("a").ok().and_then(|e| e.dyn_into::<web_sys::HtmlAnchorElement>().ok()) {
        a.set_href(&url);
        a.set_download(name);
        a.click();
    }
    // Revoked a little later: the download has started by then.
    let later = Closure::once_into_js(move || {
        let _ = web_sys::Url::revoke_object_url(&url);
    });
    if let Some(w) = web_sys::window() {
        let _ = w.set_timeout_with_callback_and_timeout_and_arguments_0(later.unchecked_ref(), 30_000);
    }
}

struct WebShell {
    fig: FigApp,
    inbox: Inbox,
    ctx: egui::Context,
}

impl WebShell {
    /// Files dropped on the page: read in the background, then opened (nothing open) or placed on the canvas.
    fn take_drops(&mut self, ctx: &egui::Context) {
        let dropped = ctx.input_mut(|i| std::mem::take(&mut i.raw.dropped_files));
        for f in dropped {
            if let Some(file) = f.web_file() {
                receive(file.clone(), String::new(), self.inbox.clone(), self.ctx.clone());
            }
        }
    }

    fn take_arrivals(&mut self) {
        let arrivals = std::mem::take(&mut *self.inbox.borrow_mut());
        for a in arrivals {
            let path = format!("/{}", a.name);
            webfs::put(&path, a.bytes);
            let p = a.purpose.as_str();
            let fig = &mut self.fig;
            let open = p == tr("Open") || (p.is_empty() && (fig.ui.home || fig.session.docs.is_empty()));
            if open {
                if fig.run("file.open", json!({"path": path})).is_some() {
                    fig.ui.home = false;
                }
            } else if p.is_empty() || p == tr("Import") || p == tr("Place image") {
                fig.run("file.import", json!({"path": path}));
            } else if p == tr("Add library") {
                if fig.run("library.add", json!({"path": path})).is_some() {
                    fig.toast(tr("Library added"));
                }
            } else if p == tr("Import variables") {
                fig.run("variable.import", json!({"variables": path}));
            } else if p == tr("Choose image") {
                fig.run("file.placeImage", json!({"path": path}));
            }
        }
    }

    fn send_downloads(&mut self) {
        for (path, bytes) in webfs::take_written() {
            let name = path.rsplit('/').next().unwrap_or(&path).to_string();
            download(&name, &bytes);
        }
    }
}

impl eframe::App for WebShell {
    // `FigApp::ui` runs its own per-frame logic first (fonts, theme), like the desktop app.
    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        let ctx = ui.ctx().clone();
        self.take_drops(&ctx);
        self.take_arrivals();
        self.fig.ui(ui);
        self.send_downloads();
    }
}

/// Browser services: the file picker, downloads for saves, links in a new tab.
struct WebServices {
    /// `prefers-reduced-motion: reduce` (it follows the setting while the page is open).
    reduce_motion: Option<web_sys::MediaQueryList>,
    inbox: Inbox,
    ctx: egui::Context,
}

impl Services for WebServices {
    /// Shows the browser's file picker; the file arrives a moment later (see `WebShell::take_arrivals`).
    fn pick_open(&mut self, title: &str, exts: &[&str]) -> figcraft_ui_egui::DialogFuture {
        let _ = (|| -> Option<()> {
            let document = web_sys::window().and_then(|w| w.document())?;
            let input = document.create_element("input").ok()?.dyn_into::<web_sys::HtmlInputElement>().ok()?;
            input.set_type("file");
            input.set_accept(&exts.iter().map(|e| format!(".{e}")).collect::<Vec<_>>().join(","));
            let (purpose, inbox, ctx, picked) = (title.to_string(), self.inbox.clone(), self.ctx.clone(), input.clone());
            let on_change = Closure::once_into_js(move || {
                if let Some(file) = picked.files().and_then(|f| f.get(0)) {
                    receive(file, purpose, inbox, ctx);
                }
            });
            input.set_onchange(Some(on_change.unchecked_ref()));
            input.click();
            Some(())
        })();
        Box::pin(std::future::ready(None))
    }
    /// Saves go to the downloads: the file is written under its name and the page downloads it.
    fn pick_save(&mut self, _title: &str, name: &str, exts: &[&str]) -> figcraft_ui_egui::DialogFuture {
        // An export of an unnamed selection suggests only its extension (".png"): give it a name.
        let name = name.trim();
        let name = match name.rsplit_once('.') {
            _ if name.is_empty() => format!("Design.{}", exts.first().copied().unwrap_or("png")),
            Some(("", ext)) => format!("Design.{ext}"),
            _ if !name.contains('.') && !exts.is_empty() && exts.iter().all(|e| *e == name) => format!("Design.{name}"),
            _ => name.to_string(),
        };
        Box::pin(std::future::ready(Some(PathBuf::from(format!("/{name}")))))
    }
    fn pick_folder(&mut self, _title: &str) -> figcraft_ui_egui::DialogFuture {
        Box::pin(std::future::ready(Some(PathBuf::from("/"))))
    }
    fn open_url(&mut self, url: &str) {
        let Some(window) = web_sys::window() else { return };
        if let Err(e) = window.open_with_url_and_target(url, "_blank") {
            log::error!("couldn't open {url}: {e:?}");
        }
    }
    fn reduce_motion(&self) -> bool {
        self.reduce_motion.as_ref().is_some_and(web_sys::MediaQueryList::matches)
    }
    /// The browser's language (`navigator.language`).
    fn system_language(&self) -> Option<String> {
        web_sys::window().and_then(|w| w.navigator().language())
    }
    /// The Gamepad API's controllers with the standard mapping (its button order is the layout's;
    /// others are skipped). Browsers list controllers once one of their buttons is pressed.
    fn gamepad_held(&mut self) -> u32 {
        let Some(pads) = web_sys::window().and_then(|w| w.navigator().get_gamepads().ok()) else { return 0 };
        let mut held = 0;
        for pad in pads.iter().filter_map(|p| p.dyn_into::<web_sys::Gamepad>().ok()) {
            if pad.mapping() != web_sys::GamepadMappingType::Standard {
                continue;
            }
            for (i, b) in pad.buttons().iter().take(32).enumerate() {
                if b.dyn_into::<web_sys::GamepadButton>().is_ok_and(|b| b.pressed()) {
                    held |= 1 << i;
                }
            }
        }
        held
    }
}
'''


def _fc_web_files():
    """Real files in the browser build (upstream's web build had no file dialogs)."""
    # The engine reads and writes through an in-memory store on the web.
    p = os.path.join(src, ENGINE, "webfs.rs")
    wr(p, WEBFS)
    sub(f"{ENGINE}/lib.rs", "\npub mod live;\n", "\npub mod live;\n#[cfg(target_arch = \"wasm32\")]\npub mod webfs;\n")
    f = f"{ENGINE}/cmd/file.rs"
    sub(f, """#[cfg(target_arch = "wasm32")]
fn read(path: &str) -> Result<Vec<u8>> {
    Err(EngineError::Other(format!("{path}: no file system in the browser")))
}""", """#[cfg(target_arch = "wasm32")]
fn read(path: &str) -> Result<Vec<u8>> {
    crate::webfs::get(path).ok_or_else(|| EngineError::Other(format!("{path}: not found")))
}""")
    sub(f, """#[cfg(target_arch = "wasm32")]
pub(crate) fn write(path: &str, _bytes: &[u8]) -> Result<()> {
    Err(EngineError::Other(format!("{path}: no file system in the browser")))
}""", """#[cfg(target_arch = "wasm32")]
pub(crate) fn write(path: &str, bytes: &[u8]) -> Result<()> {
    crate::webfs::write(path, bytes);
    Ok(())
}""")
    sub(f, """pub(crate) fn read_capped(path: &str, max: u64) -> Result<Vec<u8>> {
""", """pub(crate) fn read_capped(path: &str, max: u64) -> Result<Vec<u8>> {
    #[cfg(target_arch = "wasm32")]
    {
        let b = read(path)?;
        if b.len() as u64 > max {
            return Err(EngineError::Other(format!("{path}: not a file of at most {max} bytes")));
        }
        return Ok(b);
    }
    #[allow(unreachable_code)]
""")
    # An image fill picked from a file reads it through the same store.
    sub(f"{UI}/colorpicker.rs", "let Ok(bytes) = std::fs::read(&p) else { return };",
        "let rd_read = { #[cfg(target_arch = \"wasm32\")] { figcraft_engine::webfs::read(&p.to_string_lossy()) } #[cfg(not(target_arch = \"wasm32\"))] { std::fs::read(&p) } };\n                                    let Ok(bytes) = rd_read else { return };")
    # The browser shell, and what it needs from the browser.
    wr(os.path.join(src, "apps/figcraft-web/src/web.rs"), WEB_RS)
    c = "apps/figcraft-web/Cargo.toml"
    # Upstream already depends on js-sys and most of these web-sys features; the file picker needs three more.
    sub(c, '"Gamepad", "GamepadButton", "GamepadMappingType"] }', '"Gamepad", "GamepadButton", "GamepadMappingType", "HtmlInputElement", "File", "FileList"] }')
    sub(c, "log = { workspace = true }\n", "log = { workspace = true }\nserde_json = { workspace = true }\n")
    h = "apps/figcraft-web/index.html"
    # Rédiger builds every app with WebAssembly SIMD on; wasm-opt has to be told, or it rejects the module.
    sub(h, 'data-wasm-opt-params="--enable-bulk-memory', 'data-wasm-opt-params="--enable-simd --enable-mutable-globals --enable-bulk-memory')
    sub(h, "figcraft_canvas", "studio_canvas")
    # The page's script and module files are named after the binary: a neutral name for both.
    sub(h, 'data-bin="figcraft-web"', 'data-bin="studio-web"')
    sub(c, '[[bin]]\nname = "figcraft-web"', '[[bin]]\nname = "studio-web"')
    sub(h, "figcraft_loading", "studio_loading")


def _fc_quiet_errors():
    """A command that cannot apply right now does nothing, instead of showing the engine's raw message.

    Pressing Delete, Backspace, Duplicate, Group, Forward, Back and most other shortcuts with nothing selected used to
    show "command `edit.delete` is not available right now: nothing is selected (pass `ids`)". In a design tool that is
    simply a no-op. "Select one layer" style guidance still shows, without the command's internal name."""
    sub(f"{UI}/lib.rs", """        let msg = e.to_string();
        log::warn!("{id}: {msg}");
        self.toast(msg.clone());
        self.ui.last_error = Some(msg);""", """        let msg = e.to_string();
        log::warn!("{id}: {msg}");
        if matches!(e, figcraft_engine::EngineError::Disabled(..)) {
            return;
        }
        let shown = match e {
            figcraft_engine::EngineError::BadParams { msg, .. } if msg.to_lowercase().starts_with("select") => {
                let mut c = msg.chars();
                c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default()
            }
            _ => msg.clone(),
        };
        self.toast(shown);
        self.ui.last_error = Some(msg);""")


def _fc_code_names():
    """Code that names a kind of file after the product (an enum variant, not text) gets a neutral name first, so the
    name pass (which renames the product name wherever it stands alone) never turns it into two words."""
    n = 0
    for root, dirs, fs in os.walk(src):
        dirs[:] = [d for d in dirs if d not in (".git", "target", "node_modules")]
        for f in fs:
            if not f.endswith(".rs"):
                continue
            full = os.path.join(root, f)
            text = rd(full)
            new = re.sub(r"(?<=::)FigCraft\b(?!\()", "Native", text)
            new = re.sub(r"(?m)^(\s*)FigCraft,\s*$", r"\1Native,", new)
            if new != text:
                wr(full, new)
                n += 1
    print(f"  neutral code names in {n} files")


def patch_app():
    _fc_code_names()
    _fc_links()
    _fc_online()
    _fc_no_share()
    _fc_no_templates()
    _fc_appearance()
    _fc_mark()
    _fc_web_files()
    _fc_quiet_errors()
    _fc_lowercase()
