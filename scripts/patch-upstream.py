#!/usr/bin/env python3
"""Patch an upstream storytold app checkout before it is compiled to WebAssembly.

Usage: patch-upstream.py <slug> <upstream-checkout> <rediger-icons-dir>

What it does (and nothing else):
  1. Hides the Discord, website, GitHub and ArtCraft links the app draws (toolbar pill, welcome screen, About dialogs).
  2. Replaces ArtCraft logo/app-icon images with Rediger's icon, resized to the original dimensions.
  3. Switches off the app's own light/dark button so Rédiger's window bar is the one switch, and makes the app follow it.

Every edit is a small, compile-safe change (an early return, `if false &&`, or deleting a single statement).
A patch that does not apply fails the build, so a changed upstream is noticed instead of silently shipping links.
"""
import glob
import json
import os
import re
import shutil
import subprocess
import sys

slug, src, icons = sys.argv[1], sys.argv[2], sys.argv[3]
failures = []


def rd(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def wr(path, text):
    with open(path, "w", encoding="utf-8", newline="") as f:
        f.write(text)


def find(rel):
    p = os.path.join(src, rel)
    if not os.path.isfile(p):
        failures.append(f"missing file: {rel}")
        return None
    return p


def sub(rel, old, new, regex=False):
    """Replace exactly-found text (or a regex) in a file; record a failure if it is absent."""
    p = find(rel)
    if not p:
        return
    text = rd(p)
    if regex:
        out, n = re.subn(old, new, text, flags=re.M)
    else:
        n = text.count(old)
        out = text.replace(old, new)
    if n == 0:
        failures.append(f"patch did not apply in {rel}: {old[:70]!r}")
        return
    wr(p, out)
    print(f"  patched {rel} ({n}x)")


def after_signature(rel, signature, body):
    """Insert `body` right after a function signature line."""
    sub(rel, signature, signature + "\n" + body)


def drop_hyperlinks(rel):
    """Delete single-line `ui.hyperlink_to(...)` statements that point at Discord or the ArtCraft/app sites."""
    sub(
        rel,
        r"^[ \t]*ui\.hyperlink_to\([^;\n]*(?:discord\.gg/artcraft|getartcraft\.com|github\.com/storytold|links::(?:DISCORD|APP_PAGE|GITHUB|WEBSITE))[^;\n]*\);[ \t]*\n",
        "",
        regex=True,
    )


UI = "crates/ui-egui/src"


def delete_block(rel, marker, opener="if ui"):
    """Delete the `if ui ... {}` statement that contains the line holding `marker`."""
    p = find(rel)
    if not p:
        return
    lines = rd(p).split("\n")
    mi = next((i for i, l in enumerate(lines) if marker in l), None)
    if mi is None:
        failures.append(f"{rel}: marker not found: {marker!r}")
        return
    start = max(i for i in range(mi) if lines[i].strip() == opener)
    end = next(i for i in range(mi, len(lines)) if lines[i].strip() == "}")
    del lines[start:end + 1]
    wr(p, "\n".join(lines))
    print(f"  patched {rel} (removed lines {start + 1}-{end + 1})")


def patch_placeholders():
    """Apps must start empty: no demo project, sample deck, demo session or generated demo photos."""
    if slug == "filmcraft":
        sub("apps/filmcraft-web/src/lib.rs", 'let demo = !query_flag("empty");', "let demo = false;")
        sub(f"{UI}/panels/import_mode.rs", "for (i, (title, cmd, sub)) in cards.iter().enumerate() {", "for (i, (title, cmd, sub)) in cards.iter().take(1).enumerate() {")
        # Without a GPU compositor (no usable WebGPU) frames are composited on the CPU, which cannot keep up with a
        # half-resolution preview. Preview at quarter resolution while playing (full when paused) in that case only.
        sub("apps/filmcraft-web/src/lib.rs", 'set_info("compositor", json!("cpu"));',
            'set_info("compositor", json!("cpu"));\n                    app.ui.program.res = filmcraft_ui_egui::state::PlaybackRes::Quarter;')
        # The empty timeline offered an "Open Demo Project" button: remove it.
        tl = f"{UI}/panels/timeline.rs"
        sub(tl, 'let resp = ui.interact(b, egui::Id::new("tl-open-demo"), Sense::click());', "")
        sub(tl, 'app.auto.add("timeline.openDemo", b, "Open Demo Project");', "")
        sub(tl, "ui.painter().rect_filled(b, 13.0, if resp.hovered() { t.accent_hover } else { t.accent });", "")
        sub(tl, 'ui.painter().text(b.center(), Align2::CENTER_CENTER, tl!("Open Demo Project"), Tokens::semibold(12.0), Color32::WHITE);', "")
        sub(tl, r'if resp\.clicked\(\) \{\s*let _ = app\.session\.execute\("file\.openDemoProject", json!\(\{\}\)\);\s*\}', "", regex=True)
    elif slug == "soundcraft":
        sub("apps/soundcraft-web/src/web.rs", 'let engine = if query().contains("empty") { Engine::default() } else { soundcraft_engine::demo::demo_engine() };', "let engine = Engine::default();")
    elif slug == "deckcraft":
        sub("apps/deckcraft-web/src/web.rs", 'if !q.contains("blank") {', "if false {")
    elif slug == "designcraft":
        delete_block(f"{UI}/chrome.rs", '"file.newSample"')
        # No "Fill with Placeholder Text": not in the Type menu, the Properties panel or the command search.
        sub(f"{UI}/menus.rs", '            "cmd:type.fillWithPlaceholder",\n', "")
        sub(f"{UI}/panels/properties.rs", 'if outline_button(ui, crate::i18n::tr(&app.ui.language, "Fill with Placeholder Text"), fw).clicked() {',
            'if false && outline_button(ui, crate::i18n::tr(&app.ui.language, "Fill with Placeholder Text"), fw).clicked() {')
        sub("crates/engine/src/cmd/text.rs", 'cmd!("type.fillWithPlaceholder", "Fill with Placeholder Text", ["Type"],',
            'cmd!("type.fillWithPlaceholder", "Fill with Placeholder Text", [],')
    elif slug == "pdfcraft":
        # Tool panels list only what works: no "Coming in milestone" note, no Ready / milestone chips, no planned items.
        pn = f"{UI}/panels.rs"
        sub(pn, "    if let Availability::Planned(m) = g.availability {\n        egui::Frame::NONE.fill(t.accent_soft)",
            "    if let (true, Availability::Planned(m)) = (false, g.availability) {\n        egui::Frame::NONE.fill(t.accent_soft)")
        sub(pn, "            for item in s.items {\n", "            for item in s.items.iter().filter(|i| i.availability == Availability::Ready) {\n")
        sub(pn, """                ui.painter().rect_filled(r, CornerRadius::same(4), fill);
                ui.painter().text(r.center(), Align2::CENTER_CENTER, chip_label, font, cfg);""",
            "                let _ = (fill, cfg, chip_label, font);")
        sub(pn, "(None, Availability::Planned(m)) if resp.hovered() => {", "(None, Availability::Planned(m)) if false && resp.hovered() => {")
        sub(pn, 'Availability::Planned(m) => format!("{} {m} — {}", tl!("Planned for milestone"), tl!("open to see what it will include")),',
            'Availability::Planned(_) => tl!("Open to see its tools").to_string(),')
    elif slug == "lightcraft":
        sub("apps/lightcraft-web/src/web.rs", "match session.open_library_in(stores, true).cloned() {", "match session.open_library_in(stores, false).cloned() {")
        # No "This browser may delete the library when it runs short of space" notice at start-up.
        sub("apps/lightcraft-web/src/web.rs", "if !granted {", "if false && !granted {")
        # A fresh library name, so browsers that already seeded the demo photos start clean too.
        sub("apps/lightcraft-web/src/backup.rs", 'pub const DEFAULT_LIBRARY_DIR: &str = "library";', 'pub const DEFAULT_LIBRARY_DIR: &str = "library-start";')


def patch_branding():
    """No upstream app name or "open source" tagline in the start screen or the centred title bar text."""
    if slug == "photocraft":
        sub(f"{UI}/canvas.rs", 'layout_no_wrap(tl!("PhotoCraft").into(), crate::theme::semibold(38.0), t.text)', "layout_no_wrap(String::new(), crate::theme::semibold(38.0), t.text)")
        sub(f"{UI}/canvas.rs", 'layout_no_wrap(tl!("open source").into(), egui::FontId::proportional(13.0), t.text_faint)', "layout_no_wrap(String::new(), egui::FontId::proportional(13.0), t.text_faint)")
        # The title bar's centred text: nothing (instead of the app's old name) when no document is open. The chain may be on one line or
        # several, depending on the upstream version.
        sub(f"{UI}/panels.rs", r'(is_dirty\(\) \{ "  •" \} else \{ "" \}\)\)\s*)\.unwrap_or_else\(\|\| "PhotoCraft"\.into\(\)\);', r'\1.unwrap_or_else(|| String::new());', regex=True)
    elif slug == "designcraft":
        sub(f"{UI}/chrome.rs", 'None => "DesignCraft".to_string(),', "None => String::new(),")
        sub(f"{UI}/chrome.rs", 'Some(d) => format!("DesignCraft — {}", crate::rtl::isolate(&d.title())),', 'Some(d) => format!("{}", crate::rtl::isolate(&d.title())),')
        sub(f"{UI}/chrome.rs", 'egui::RichText::new(crate::i18n::tr(&app.ui.language, "Welcome to DesignCraft"))', 'egui::RichText::new("")')
    elif slug == "deckcraft":
        sub(f"{UI}/ribbon.rs", '.unwrap_or_else(|| "DeckCraft".into());', ".unwrap_or_else(String::new);")
    elif slug == "gridcraft":
        sub(f"{UI}/dialogs.rs", '"start" => Dialog::custom("start", "GridCraft", json!({})),', '"start" => Dialog::custom("start", "Start", json!({})),')
    elif slug == "pdfcraft":
        sub(f"{UI}/home.rs", 'egui::RichText::new(tl!("Welcome to PdfCraft"))', 'egui::RichText::new("")')
        sub(f"{UI}/home.rs", 'egui::RichText::new(tl!("An open-source PDF workbench — local, private, and scriptable."))', 'egui::RichText::new("A local, private PDF workbench.")')


# Every app name comes from src/brand.json (the site's single source of names), so a rename there reaches the text
# inside the compiled apps too. Each upstream project name maps to the name the site shows for it.
_here = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(_here, "..", "src", "brand.json"), encoding="utf-8") as _f:
    _brand = json.load(_f)
# The original project names are kept only here, at build time; nothing the site serves carries them.
with open(os.path.join(_here, "upstream.json"), encoding="utf-8") as _f:
    _upstream = json.load(_f)
NAMES = {_upstream[s]: b["name"] for s, b in _brand.items() if s in _upstream}
NAMES["PdfCraft"] = NAMES.get("PDFCraft", "PDF Editor")  # upstream spells it both ways
NAMES["ArtCraft"] = "Rédiger"
# Apps whose builds come before their hub listing still need their names swapped.
NAMES.setdefault("EffectCraft", "Motion Graphics")
NAMES.setdefault("VectorCraft", "Vector Studio")
NAMES.setdefault("FigCraft", "Interface Studio")
ROUTE = _brand.get(slug, {}).get("route") or {"effectcraft": "motion-graphics", "vectorcraft": "vector-studio", "figcraft": "interface-studio"}.get(slug, slug)
VOWEL_NAMES = sorted({n for n in NAMES.values() if n[:1] in "AEIOU"})
VOWEL_RE = re.compile(r"\b([Aa]) (" + "|".join(map(re.escape, VOWEL_NAMES or ["^"])) + r")\b")
# A name may also follow a "\n" escape inside a string ("About\nGridCraft"), where the n is not a real letter.
NAME_RE = re.compile(r"(?:(?<![A-Za-z0-9_])|(?<=\\n))(" + "|".join(NAMES) + r")(?![A-Za-z0-9_])")
NAME_CODE_RE = re.compile(r"(?:(?<![A-Za-z0-9_])|(?<=\\n))(" + "|".join(NAMES) + r")(?![A-Za-z0-9_]|::|\()")
TEAM_RE = re.compile(r"(?<![\w/.@-])[Ss]torytold(?![\w/.-])")


def rename_in_strings(line):
    """Rename app names inside the string literals of one source line (code outside quotes is left alone)."""
    out, pos, inside = [], 0, False
    for m in re.finditer(r'(?<!\\)"', line):
        seg = line[pos:m.start()]
        if inside:
            seg = NAME_RE.sub(lambda x: NAMES[x.group(1)], seg)
            seg = TEAM_RE.sub("Rédiger", seg).replace("Crafting Apps", "Apps")
        out.append(seg + '"')
        pos, inside = m.end(), not inside
    tail = line[pos:]
    if inside:
        tail = TEAM_RE.sub("Rédiger", NAME_RE.sub(lambda x: NAMES[x.group(1)], tail)).replace("Crafting Apps", "Apps")
    return "".join(out) + tail


def patch_names():
    """Show no upstream product or team name anywhere in the UI: swap each for what the app does."""
    files = 0
    for root, dirs, fs in os.walk(src):
        dirs[:] = [d for d in dirs if d not in (".git", "target", "node_modules", "docs", "tests", "packaging", ".github")]
        for f in fs:
            full = os.path.join(root, f)
            rel = os.path.relpath(full, src).replace(os.sep, "/")
            catalog = f.endswith((".json", ".tsv", ".ftl", ".po", ".csv")) and ("/locales/" in rel or "/i18n/" in rel)
            if not (f.endswith(".rs") or catalog or (f == "index.html" and rel.startswith("apps/"))):
                continue
            try:
                text = rd(full)
            except UnicodeDecodeError:
                continue
            if f.endswith(".html") or catalog:
                new = TEAM_RE.sub("Rédiger", NAME_RE.sub(lambda x: NAMES[x.group(1)], text)).replace("Crafting Apps", "Apps")
            else:
                # Whole file, so multi-line string literals are covered; word boundaries keep identifiers intact.
                new = TEAM_RE.sub("Rédiger", NAME_CODE_RE.sub(lambda x: NAMES[x.group(1)], text)).replace("Crafting Apps", "Apps")
            if VOWEL_NAMES:  # "a Audio Editor" becomes "an Audio Editor"
                new = VOWEL_RE.sub(lambda x: x.group(1) + "n " + x.group(2), new)
            if new != text:
                wr(full, new)
                files += 1
    # Embedded documents shown inside an app.
    for rel in ("docs/whats-new.md",):
        p = os.path.join(src, rel)
        if os.path.isfile(p):
            text = rd(p)
            wr(p, TEAM_RE.sub("Rédiger", NAME_RE.sub(lambda x: NAMES[x.group(1)], text)).replace("Crafting Apps", "Apps"))
            files += 1
    print(f"  renamed app and team names in {files} files")


# ---- Origin text: no "open source", project links, family names or logos anywhere a person can read them.
LINK_IDS = r"(?:help|app)\.(?:discord|website|appPage|app_page|github|reportIssue|report_issue|artcraft|artcraftWebsite|feedback|help|issues|releases|community)"
LINK_LABEL = re.compile(r'"[^"\n]*(?:Discord|discord\.gg|getartcraft|GitHub|github\.com/storytold|Report an [Ii]ssue|Send Feedback|[Ww]ebsite|Source code|community board|web page|more creative apps)[^"\n]*"')
# Something that is a link target: a link constant, an http(s) address, or one we already blanked.
LINK_TARGET = re.compile(r"links::|\b(?:DISCORD|WEBSITE|APP_PAGE|ARTCRAFT_WEBSITE|GITHUB|ISSUES|FEEDBACK|RELEASES_PAGE|APPS)\b|https?:|about:blank")
LINK_TUPLE = re.compile(r'\((?:tl!\()?"[^"\n]*(?:Discord|GitHub|getartcraft|Report an [Ii]ssue|[Ww]ebsite|web page| page|more creative apps)[^"\n]*"\)?, [^()\n]*(?:links::|DISCORD|WEBSITE|APP_PAGE|GITHUB|ISSUES|"https?:[^"]*"|about:blank)[^()\n]*\),?\s*')
# ("Label", "appPage") pairs whose second part names a link command, and ribbon key tips for the community button.
LABEL_ID_TUPLE = re.compile(r'\("[^"\n]*", "(?:help\.)?(?:appPage|app_page|github|website|issues|discord|reportIssue|artcraftWebsite)"\),?\s*')
KEYTIP = re.compile(r'c\("[^"\n]*Discord[^"\n]*", "[^"\n]*"\),\s*')
ID_TUPLE = re.compile(r'\("(?:help|app)\.(?:discord|website|appPage|app_page|github|reportIssue|report_issue|artcraft|artcraftWebsite|feedback|issues|releases|community)", [^()\n]*\),?\s*')
ORIGIN_URL = re.compile(r"https?://(?:discord\.gg/artcraft|(?:www\.)?getartcraft\.com[^\"\s)<>]*|github\.com/storytold/[^\"\s)<>]*)")
OPEN_SOURCE = [
    (re.compile(r"[Oo]pen-[Ss]ource-"), ""),
    (re.compile(r"\b([Aa])n (?:free,? )?open[- ]source,? "), r"\1 "),
    (re.compile(r",? (?:and )?open[- ]source\b"), ""),
    (re.compile(r"\b[Oo]pen[- ][Ss]ource[.,]? ?"), ""),
]
FIXED_ARRAY = re.compile(r"((?:pub(?:\([a-z]+\))? )?(?:const|static) \w+: \[[^\[\]=\n]+; )(\d+)(\] = \[)")


def fix_array_lengths(text):
    """After entries were removed from a fixed-length table (`const X: [T; 5] = [...]`), make its declared length match
    what is left. Elements are counted as the lines in the table that start like its first element does."""
    out, pos = [], 0
    for m in FIXED_ARRAY.finditer(text):
        line_end = text.find("\n", m.end())
        if "]" in text[m.end():line_end if line_end >= 0 else len(text)]:
            continue  # a one-line table: left alone (the link rules never shorten those)
        close = re.compile(r"\n[ \t]*\];").search(text, m.end())
        if not close:
            continue
        body = text[m.end():close.start()]
        rows = [l.strip() for l in body.split("\n") if l.strip() and not l.strip().startswith("//")]
        if rows:
            head = re.match(r'[A-Za-z_]+\s*\{|\(|[A-Za-z_]+!?\(|"', rows[0])
            if not head:
                continue
            n = sum(1 for r in rows if r.startswith(head.group(0)))
        else:
            n = 0  # every entry was removed
        if n != int(m.group(2)):
            out.append(text[pos:m.start(2)] + str(n))
            pos = m.end(2)
    out.append(text[pos:])
    return "".join(out)


def in_strings(line, pattern, repl):
    """Apply a regex replacement only inside the string literals of one source line."""
    out, pos, inside = [], 0, False
    for m in re.finditer(r'(?<!\\)"', line):
        seg = line[pos:m.start()]
        out.append((pattern.sub(repl, seg) if inside else seg) + '"')
        pos, inside = m.end(), not inside
    tail = line[pos:]
    return "".join(out) + (pattern.sub(repl, tail) if inside else tail)


CRAFT_WORD = re.compile(r"(?<![A-Za-z0-9_])Craft(?![A-Za-z0-9_])")
INFLECTED_RE = re.compile(r"(?:(?<![A-Za-z0-9_])|(?<=\\n))(" + "|".join(sorted(NAMES, key=len, reverse=True)) + r")[a-zà-ž]{1,4}(?![A-Za-z0-9_])")
OTHER_FAMILY = re.compile(r"(?<![A-Za-z0-9_])[A-Z][a-z]+Craft(?![A-Za-z0-9_]|::|\()")
LOWER_C = {k[0] + k[1:].replace("Craft", "craft"): v for k, v in NAMES.items() if k.endswith("Craft")}
LOWER_C_RE = re.compile(r"(?<![A-Za-z0-9_])(" + "|".join(LOWER_C) + r")(?![A-Za-z0-9_])")
# Our mark (the R from the site icon, 64-unit box) for apps that draw the original logo as a vector path.
R_MARK = "M19 13 H35 C43.3 13 49 18.4 49 25.5 C49 31 45.6 35.2 40.6 36.9 L50.5 51 H40.4 L31.8 38.2 H28.5 V51 H19 Z M28.5 21 V30.6 H34.6 C37.8 30.6 39.6 28.8 39.6 25.8 C39.6 22.8 37.8 21 34.6 21 Z"


def fit_mark(viewbox):
    """The R mark scaled and centred into another logo's viewBox (minx, miny, w, h)."""
    vx, vy, vw, vh = viewbox
    s = min(vw, vh) / 64 * 0.9
    ox, oy = vx + vw / 2 - (34 - 5) * s, vy + vh / 2 - 32 * s  # the R is centred at (29, 32) in its box
    out, cmd, nums = [], None, []
    toks = re.findall(r"[MHVCLZ]|-?\d+(?:\.\d+)?", R_MARK)
    i = 0
    while i < len(toks):
        t = toks[i]
        if t in "MHVCLZ":
            cmd = t
            out.append(t)
            i += 1
            continue
        if cmd == "H":
            out.append(f"{(float(t) - 5) * s + ox:.2f}"); i += 1
        elif cmd == "V":
            out.append(f"{float(t) * s + oy:.2f}"); i += 1
        else:
            out.append(f"{(float(t) - 5) * s + ox:.2f},{float(toks[i + 1]) * s + oy:.2f}"); i += 2
    return " ".join(out)


def strip_link_lines(text):
    """Delete Help-menu entries, About links and similar one-line link items pointing at the original project."""
    lines, changed, out = text.split("\n"), False, []
    for line in lines:
        s = line.strip()
        gone = False
        if "let " not in s and "=>" not in s and not s.startswith("//"):
            if (s.startswith('("') or s.startswith('uic!("') or s.startswith('c("')) and s.endswith(("),", ")),")) and (
                    re.match(r'(?:uic!\(|c\(|\()"' + LINK_IDS + '"', s) or (LINK_LABEL.search(s) and LINK_TARGET.search(s))):
                gone = True
            elif s.startswith(("c(\"", "Link {")) and s.endswith(("),", "},")) and re.search(r'"' + LINK_IDS + '"', s):
                gone = True
            elif s.startswith("link(ui, ") and s.endswith(");") and (LINK_LABEL.search(s) or re.match(r'link\(ui, "(?:discord|website|appPage|github|reportIssue)"', s)):
                gone = True
            elif s.startswith("ui.hyperlink_to(") and s.endswith(");") and (LINK_LABEL.search(s) or re.search(r"storytold|getartcraft|discord", s, re.I)):
                gone = True
        if gone:
            changed = True
            continue
        if ("[(" in s or "vec![" in s) and (LINK_TUPLE.search(s) or ID_TUPLE.search(s) or LABEL_ID_TUPLE.search(s) or KEYTIP.search(s)):
            new = KEYTIP.sub("", LABEL_ID_TUPLE.sub("", ID_TUPLE.sub("", LINK_TUPLE.sub("", line))))
            new = re.sub(r"(?<=in )\[\s*\]", '[("", ""); 0]', new)
            if new != line:
                changed = True
                line = new
        out.append(line)
    text = "\n".join(out)
    if changed:
        text = fix_array_lengths(text)
    return text, changed


def patch_origin():
    files = 0
    for root, dirs, fs in os.walk(src):
        dirs[:] = [d for d in dirs if d not in (".git", "target", "node_modules", "docs", "tests", "packaging", ".github", "vendor", "xtask")]
        for f in fs:
            full = os.path.join(root, f)
            rel = os.path.relpath(full, src).replace(os.sep, "/")
            catalog = f.endswith((".json", ".tsv", ".ftl", ".po", ".csv")) and ("/locales/" in rel or "/i18n/" in rel)
            html = f == "index.html" and rel.startswith("apps/")
            webjs = f.endswith(".js") and re.match(r"apps/[^/]+-web/", rel) is not None
            if not (f.endswith(".rs") or catalog or html or webjs) or re.search(r"(^|/)tests?(/|\.rs$)|_tests?\.rs$", rel):
                continue
            try:
                text = rd(full)
            except UnicodeDecodeError:
                continue
            new = text
            if webjs:  # helper scripts shipped as-is: only their comments mention the project
                new = TEAM_RE.sub("Rédiger", NAME_RE.sub(lambda x: NAMES[x.group(1)], new))
            if catalog:
                # Translations put grammatical endings on names ("PdfCraftu", "ArtCrafti"): keep just the new name.
                new = INFLECTED_RE.sub(lambda x: NAMES[x.group(1)], new)
                new = CRAFT_WORD.sub("Classic", new)
            elif f.endswith(".rs"):
                new = "\n".join(in_strings(l, INFLECTED_RE, lambda x: NAMES[x.group(1)]) if '"' in l else l for l in new.split("\n"))
            if f.endswith(".rs"):
                new, _ = strip_link_lines(new)
                new = re.sub(r"(pub const SIBLINGS: &\[\(&str, &str, &str\)\] = &\[)[\s\S]*?(\];)", r"\1\2", new)
                m = re.search(r'const MARK_PATH: &str = "[^"]*";', new)
                vb = re.search(r"viewBox (-?[\d.]+) (-?[\d.]+) ([\d.]+) ([\d.]+)", new)
                if m and vb:
                    new = new.replace(m.group(0), f'const MARK_PATH: &str = "{fit_mark(tuple(float(v) for v in vb.groups()))}";')
                new = "\n".join(LOWER_C_RE.sub(lambda x: LOWER_C[x.group(1)], l) if '"' in l else l for l in new.split("\n"))
                # A colour theme literally named "Craft" (shown in the theme lists) becomes "Classic"; only inside strings.
                new = "\n".join(in_strings(l, CRAFT_WORD, "Classic") if '"' in l and "Craft" in l else l for l in new.split("\n"))
            for pat, rep in OPEN_SOURCE:
                new = pat.sub(rep, new)
            new = ORIGIN_URL.sub("about:blank", new)
            new = re.sub(r"discord\.gg/artcraft|getartcraft\.com(?:/apps/\w+)?|github\.com/storytold(?:/[\w.-]+)*", "", new)
            new = OTHER_FAMILY.sub("Rédiger", new)
            if new != text:
                wr(full, new)
                files += 1
    print(f"  removed origin text, links and marks in {files} files")


SPEED_PROFILE = {"opt-level": "3", "lto": '"fat"', "codegen-units": "1"}
# The two largest apps do not finish with whole-program optimisation in one codegen unit: the build runs past the
# CI time limit or the machine runs out of memory. Thin LTO with a few codegen units keeps opt-level 3 and compiles in
# a fraction of the time and memory.
if slug in ("photocraft", "vectorcraft"):
    SPEED_PROFILE = {"opt-level": "3", "lto": '"thin"', "codegen-units": "4"}


def set_profile(text, name, keys):
    """Set keys in [profile.<name>] of a Cargo.toml (adding the section if it is missing)."""
    m = re.search(r"(?ms)^\[profile\." + re.escape(name) + r"\]\s*\n(.*?)(?=^\[|\Z)", text)
    if not m:
        return text.rstrip("\n") + f"\n\n[profile.{name}]\n" + "".join(f"{k} = {v}\n" for k, v in keys.items())
    body = m.group(1)
    for k, v in keys.items():
        if re.search(rf"(?m)^{re.escape(k)}\s*=", body):
            body = re.sub(rf"(?m)^{re.escape(k)}\s*=.*$", f"{k} = {v}", body)
        else:
            body = f"{k} = {v}\n" + body
    return text[:m.start(1)] + body + text[m.end(1):]


def patch_speed():
    """Compile every app for speed rather than download size: timelines, playback, scrolling and live counters all run
    on the browser's main thread, so faster code is smoother code. Whole-program optimisation, one codegen unit,
    opt-level 3, and wasm-opt at -O3."""
    p = find("Cargo.toml")
    if p:
        text = rd(p)
        new = set_profile(text, "release", SPEED_PROFILE)
        for prof in ("web", "wasm-release"):  # the profiles some apps' web builds use (they inherit from release)
            if re.search(r"(?m)^\[profile\." + re.escape(prof) + r"\]", new):
                new = set_profile(new, prof, SPEED_PROFILE)
        # Per-crate overrides beat the profile's own opt-level, and some apps build most of their code for size
        # ("s"/"z", including the interface code that runs on every frame). Every crate is built for speed instead.
        new, n = re.subn(r'(?ms)^(\[profile\.(?:release|web|wasm-release)\.package[^\]]*\]\s*\n)(.*?)(?=^\[|\Z)',
                         lambda m: m.group(1) + re.sub(r'opt-level\s*=\s*("[sz]"|[0-2])', "opt-level = 3", m.group(2)), new)
        if n:
            print(f"  {n} per-crate build overrides set to opt-level 3")
        if new != text:
            wr(p, new)
            print("  build profiles set for speed")
    html = os.path.join(src, "apps", f"{slug}-web", "index.html")
    if os.path.isfile(html):
        t = rd(html)
        n = re.sub(r'data-wasm-opt="[^"]*"', 'data-wasm-opt="3"', t)
        if n != t:
            wr(html, n)
            print("  wasm-opt set to -O3")


def wrap_off(rel, first, last):
    """Switch a block of statements off: `if false {` before the line starting `first`, `}` after the text `last`."""
    sub(rel, first, "if false {\n" + first)
    sub(rel, last, last + "}\n")


def patch_appearance():
    """Rédiger has one light/dark switch, in the window bar around every app, and it applies to the app inside.
    Each app's own appearance button is switched off, and the app follows the system appearance whatever its saved
    preference says. Rédiger makes the system appearance inside an app report the window bar's choice (see
    scripts/assemble.mjs), so the app turns light or dark with the rest of the site, live."""
    if slug == "photocraft":
        sub("crates/ui-egui/src/panels.rs", "if icons_shown >= 2 {\n                        let button = icons::button(ui, theme_icon",
            "if false && icons_shown >= 2 {\n                        let button = icons::button(ui, theme_icon")
        sub("crates/ui-egui/src/prefs_ui.rs", """    let light = match interface.appearance_mode {
        AppearanceMode::Light => true,
        AppearanceMode::Dark => false,
        AppearanceMode::Auto => system == Some(egui::Theme::Light),
    };""", """    let light = match system {
        Some(theme) => theme == egui::Theme::Light,
        None => matches!(interface.appearance_mode, AppearanceMode::Light),
    };""")
    elif slug == "lightcraft":
        sub("crates/ui-egui/src/panels/topbar.rs", "            // Appearance Mode: a click steps Auto",
            "            if false {\n            // Appearance Mode: a click steps Auto")
        sub("crates/ui-egui/src/panels/topbar.rs", "            });\n            let _ = Align2::CENTER_CENTER;",
            "            });\n            }\n            let _ = Align2::CENTER_CENTER;")
        sub("crates/ui-egui/src/state.rs", """        let light = match self.appearance_mode {
            AppearanceMode::Light => true,
            AppearanceMode::Dark => false,
            AppearanceMode::Auto => system == Some(egui::Theme::Light),
        };""", """        let light = match system {
            Some(theme) => theme == egui::Theme::Light,
            None => matches!(self.appearance_mode, AppearanceMode::Light),
        };""")
    elif slug == "filmcraft":
        wrap_off("crates/ui-egui/src/header.rs", "    // Appearance Mode: click for the next one",
                 "        crate::panels::settings::cycle_appearance(app, ui.ctx());\n    }\n")
        sub("crates/engine/src/settings.rs", """        let light = match self.appearance_mode.as_str() {
            "light" => true,
            "auto" => system_light == Some(true),
            _ => false,
        };""", """        let light = system_light.unwrap_or(self.appearance_mode == "light");""")
    elif slug == "soundcraft":
        sub("crates/ui-egui/src/theme.rs", """    match mode {
        ThemeMode::Light => true,
        ThemeMode::Dark => false,
        ThemeMode::System => ctx.system_theme() == Some(egui::Theme::Light),
    }""", """    match ctx.system_theme() {
        Some(theme) => theme == egui::Theme::Light,
        None => mode == ThemeMode::Light,
    }""")
    elif slug == "wordcraft":
        sub("crates/ui-egui/src/lib.rs", "        let effective = match self.ui.theme {", "        let effective = match theme::Appearance::System {")
        sub("crates/ui-egui/src/lib.rs", "self.ui.theme.is_dark(self.ctx", "theme::Appearance::System.is_dark(self.ctx")
    elif slug == "gridcraft":
        wrap_off("crates/ui-egui/src/ribbon.rs", "                // Quick light/dark switch (#194)",
                 "                theme.context_menu(|ui| theme_choices(app, ui));\n")
        sub("crates/ui-egui/src/lib.rs", "        let preference = match (\n            self.ui.system_theme,", "        let preference = match (\n            true,")
    elif slug == "pdfcraft":
        wrap_off("crates/ui-egui/src/chrome.rs", "                    let (icon, label) = match app.theme_preference {",
                 '                    egui::Popup::context_menu(&response).id(response.id.with("theme_menu")).show(|ui| appearance_menu(app, ui));\n')
        sub("crates/ui-egui/src/lib.rs", "        let kind = self.theme_preference.resolve(system, ThemeKind::Light);",
            "        let kind = ThemePreference::System.resolve(system, ThemeKind::Light);")
    elif slug == "designcraft":
        # No switch of its own; its brightness follows the system within the chosen family (high contrast is kept).
        sub("crates/ui-egui/src/lib.rs", """        if self.restyle {
            theme::apply(ctx, &theme::Tokens::for_brightness(self.ui.brightness));""", """        let rediger_system = ctx.system_theme();
        let rediger_key = egui::Id::new("rediger-system-theme");
        if self.restyle || ctx.data(|d| d.get_temp::<Option<egui::Theme>>(rediger_key)) != Some(rediger_system) {
            ctx.data_mut(|d| d.insert_temp(rediger_key, rediger_system));
            let chosen = self.ui.brightness;
            let brightness = match (rediger_system, chosen) {
                (_, theme::Brightness::HighContrast) | (None, _) => chosen,
                (Some(egui::Theme::Light), theme::Brightness::Light | theme::Brightness::MediumLight) => chosen,
                (Some(egui::Theme::Light), _) => theme::Brightness::Light,
                (Some(_), theme::Brightness::Dark | theme::Brightness::MediumDark) => chosen,
                (Some(_), _) => theme::Brightness::MediumDark,
            };
            theme::apply(ctx, &theme::Tokens::for_brightness(brightness));""")


def patch_links():
    if slug == "photocraft":
        after_signature(f"{UI}/links.rs", "pub fn discord_button(app: &mut PhotocraftApp, ui: &mut egui::Ui, min_width: f32) -> egui::Response {",
                        "    if true {\n        return ui.allocate_response(egui::Vec2::ZERO, egui::Sense::hover());\n    }")
        after_signature(f"{UI}/links.rs", "pub fn link_row(app: &mut PhotocraftApp, ui: &mut egui::Ui) {", "    if true {\n        return;\n    }")
        # Newer upstream versions no longer have this Discord room check, so it only applies where it is still there.
        _panels = os.path.join(src, UI, "panels.rs")
        if os.path.isfile(_panels) and "if ui.available_width() >= DISCORD_ROOM {" in rd(_panels):
            sub(f"{UI}/panels.rs", "if ui.available_width() >= DISCORD_ROOM {", "if false && ui.available_width() >= DISCORD_ROOM {")

    elif slug == "filmcraft":
        h = f"{UI}/header.rs"
        sub(h, "ui.painter().rect_filled(r, 12.0, if resp.hovered() { t.accent_hover } else { t.accent });", "")
        sub(h, "icons::paint(ui.painter(), Rect::from_center_size(pos2(r.min.x + 14.0, r.center().y), vec2(14.0, 14.0)), Icon::Chat, Color32::WHITE);", "")
        sub(h, "ui.painter().galley(pos2(r.min.x + 25.0, r.center().y - g.size().y / 2.0), g, Color32::WHITE);", "")
        sub(h, '.on_hover_text(tl!("Join the ArtCraft Discord (discord.gg/artcraft)"))', "")
        sub(h, r"if resp\.clicked\(\) \{(\s*)crate::links::open\(app, ui\.ctx\(\), crate::links::DISCORD\);",
            r"if false && resp.clicked() {\1crate::links::open(app, ui.ctx(), crate::links::DISCORD);", regex=True)
        m = f"{UI}/panels/import_mode.rs"
        sub(m, "let logo = crate::brand::paint_wordmark(ui, rect.min + vec2(24.0, y), 15.0, app.ui.dark);", "let logo: Option<egui::Rect> = None;")
        sub(m, 'ui.painter().text(pos2(tx, rect.min.y + y), Align2::LEFT_CENTER, tl!("Community"), Tokens::semibold(15.0), t.text);', "let _ = tx;")
        sub(m, "crate::links::ALL.iter().take(4).enumerate()", "crate::links::ALL.iter().take(0).enumerate()")

    elif slug == "designcraft":
        after_signature(f"{UI}/chrome.rs", "fn community_card(app: &mut DesignApp, ui: &mut egui::Ui) {", "    if true {\n        return;\n    }")
        after_signature(f"{UI}/about.rs", "pub fn discord_button(ui: &mut egui::Ui, label: &str, size: egui::Vec2) -> bool {", "    if true {\n        return false;\n    }")

    elif slug == "wordcraft":
        sub(f"{UI}/lib.rs", "show_discord: true,", "show_discord: false,")
        sub(f"{UI}/ribbon.rs", 'big(ui, app, "discord", "Community\\nDiscord", "ui.discord", json!({}), false);', "")
        sub(f"{UI}/backstage.rs", '[("About", "about"), ("Discord community", "discord")]', '[("About", "about")]')
        drop_hyperlinks(f"{UI}/dialogs.rs")

    elif slug == "pdfcraft":
        # The toolbar Discord button (the helper has been renamed upstream before, so match both spellings).
        sub(f"{UI}/chrome.rs", r'if (widgets::ghost_button(?:_sized)?\(ui, "messages-square", "Discord")', r"if false && \1", regex=True)
        # Remove the whole "Join the ArtCraft community" card on the home screen (a single statement).
        p = find(f"{UI}/home.rs")
        if p:
            lines = rd(p).split("\n")
            start = next((i for i, l in enumerate(lines) if "egui::Frame::NONE" in l and any("community_links" in x for x in lines[i:i + 20])), None)
            if start is None:
                failures.append("pdfcraft home.rs: community card not found")
            else:
                end = next(i for i in range(start, len(lines)) if lines[i].strip() == "});" and any("community_links" in x for x in lines[start:i]))
                del lines[start:end + 1]
                wr(p, "\n".join(lines))
                print(f"  patched {UI}/home.rs (removed lines {start + 1}-{end + 1})")

    elif slug == "lightcraft":
        sub(f"{UI}/panels/topbar.rs", '("discord", Icon::Chat, "Join the ArtCraft community on Discord", "app.discord"),', "")
        # About dialog: no community button (an empty, invisible response keeps the code around it unchanged).
        _dlg = os.path.join(src, "crates", "ui-egui", "src", "panels", "dialogs.rs")
        if os.path.isfile(_dlg) and "let r = ui.add(discord).on_hover_text(crate::links::DISCORD);" in rd(_dlg):
            sub(f"{UI}/panels/dialogs.rs", "let r = ui.add(discord).on_hover_text(crate::links::DISCORD);", "let _ = discord;\n                            let r = ui.allocate_response(egui::Vec2::ZERO, egui::Sense::hover());")
        else:
            # Newer upstream builds the button with the Button builder: drop the whole button and its click handler.
            sub(f"{UI}/panels/dialogs.rs",
                r'[ \t]*let r = crate::button::Button::new\("[^"\n]*Discord"\)\n(?:[^\n]*\n)*?[ \t]*\.show\(ui\);\n[ \t]*if r\.clicked\(\) \{\n[^\n]*links::DISCORD\);\n[ \t]*\}\n',
                "", regex=True)

    elif slug == "deckcraft":
        drop_hyperlinks(f"{UI}/dialogs.rs")
    elif slug == "gridcraft":
        drop_hyperlinks(f"{UI}/dialogs.rs")
    elif slug == "soundcraft":
        drop_hyperlinks(f"{UI}/panels.rs")


def replace_images():
    """Swap ArtCraft app icons and logos for Rediger's icon, keeping each file's pixel size."""
    try:
        from PIL import Image
    except ImportError:
        if os.environ.get("CI"):
            failures.append("Pillow is required in CI to replace the ArtCraft images")
        else:
            print("  Pillow not installed: skipping image replacement")
        return
    png = os.path.join(icons, f"{ROUTE}.png")
    svg = os.path.join(icons, f"{ROUTE}.svg")
    pat = re.compile(r"(^|/)(assets/app-icons?/.*\.(png|svg)|docs/brand/[^/]*(artcraft|mark|logo)[^/]*\.(png|svg))$", re.I)
    count = 0
    for root, dirs, files in os.walk(src):
        dirs[:] = [d for d in dirs if d not in (".git", "target", "node_modules")]
        for f in files:
            full = os.path.join(root, f)
            rel = os.path.relpath(full, src).replace(os.sep, "/")
            if not pat.search(rel):
                continue
            if f.lower().endswith(".svg"):
                shutil.copyfile(svg, full)
            else:
                try:
                    w, h = Image.open(full).size
                except Exception:
                    continue
                icon = Image.open(png).convert("RGBA")
                scale = min(w / icon.width, h / icon.height)
                icon = icon.resize((max(1, round(icon.width * scale)), max(1, round(icon.height * scale))), Image.LANCZOS)
                canvas = Image.new("RGBA", (w, h), (0, 0, 0, 0))
                canvas.paste(icon, ((w - icon.width) // 2, (h - icon.height) // 2), icon)
                canvas.save(full, "PNG")
            count += 1
    print(f"  replaced {count} ArtCraft image files with Rediger's icon")


def patch_wasm_compat():
    """Small upstream leftovers: code that only builds natively, and names the other patches can't reach. Each fix applies only while the problem is present."""
    if slug == "filmcraft":
        # Exported OpenTimelineIO files label generator clips with the upstream product's name; the generator itself
        # travels in the clip's metadata, so a neutral label changes nothing on re-import.
        p = os.path.join(src, "crates/interchange/src/otio.rs")
        if os.path.isfile(p):
            text = rd(p)
            if '"FilmCraftGenerator"' in text:
                wr(p, text.replace('"FilmCraftGenerator"', '"CustomGenerator"'))
                print("  patched crates/interchange/src/otio.rs (neutral generator label)")
    if slug == "photocraft":
        # tile_overlay.rs (#4217) imports Rayon at the top level, but Rayon is a native-only dependency.
        p = os.path.join(src, "crates/ui-egui/src/tile_overlay.rs")
        if os.path.isfile(p):
            text = rd(p)
            # Newer upstream already gates the import with #[cfg(not(target_arch = "wasm32"))]; removing only the `use`
            # line would leave that attribute on the next import and hide it from the web build.
            if "\nuse rayon::prelude::*;\n" in text and '#[cfg(not(target_arch = "wasm32"))]\nuse rayon::prelude::*;' not in text:
                text = text.replace("\nuse rayon::prelude::*;\n", "\n").replace("distinct.par_iter()", "distinct.iter()")
                wr(p, text)
                print("  patched crates/ui-egui/src/tile_overlay.rs (Rayon is native-only)")


def patch_wasm_process_id():
    """`std::process::id()` panics on wasm32-unknown-unknown ("no pids on this platform"). Upstream's engine calls it at
    startup to seed an instance id (recovery.rs), which stops the web build before it draws anything. Skip it there."""
    path = os.path.join(src, "crates", "engine", "src", "recovery.rs")
    if not os.path.isfile(path):
        return
    text = rd(path)
    old = "        h.write_u32(std::process::id());\n"
    if old in text and '#[cfg(not(target_arch = "wasm32"))]\n' + old not in text:
        wr(path, text.replace(old, '        #[cfg(not(target_arch = "wasm32"))]\n' + old, 1))
        print("  patched crates/engine/src/recovery.rs (process id is native-only)")


def patch_friendly_errors():
    """A refusal reads as plain words in every app's status bar and toast.

    Upstream words it "command `edit.delete` is not available right now: nothing is selected (pass `ids`)", with the
    command's internal name and a hint meant for scripts. It becomes "Can't do that right now: nothing is selected"."""
    # Only where the engine words refusals that way (PDF Editor's engine words its errors differently and keeps its own text).
    _eng = os.path.join(src, "crates", "engine", "src", "lib.rs")
    _pat = r'#\[error\("(?:command `\{0\}` is not available right now|`\{0\}` is not available|not available): \{(\d)\}"\)\]'
    if os.path.isfile(_eng) and re.search(_pat, rd(_eng)):
        sub("crates/engine/src/lib.rs", _pat, r'#[error("Can' + "'" + r't do that right now: {\1}")]', regex=True)
    # "invalid parameters for `gap.move`: no gap there" reads "Can't do that: no gap there". Only where the engine words it
    # that way; an app that words it otherwise keeps its own text.
    _lib = os.path.join(src, "crates", "engine", "src", "lib.rs")
    if os.path.isfile(_lib):
        _text = rd(_lib)
        _out, _hits = re.subn(r'#\[error\("invalid parameters for `\{cmd\}`: \{msg\}"\)\]', '#[error("Can' + "'" + 't do that: {msg}")]', _text)
        if _hits:
            wr(_lib, _out)
    n = 0
    for dirpath, _dirs, files in os.walk(os.path.join(src, "crates", "engine", "src")):
        for name in files:
            if name.endswith(".rs"):
                path = os.path.join(dirpath, name)
                text = rd(path)
                if "nothing is selected (pass `ids`)" in text:
                    wr(path, text.replace("nothing is selected (pass `ids`)", "nothing is selected"))
                    n += 1
    print(f"  plain-words refusals (engine messages tidied in {n} files)")


# Apps added later keep their own patches in scripts/patches/<slug>.py, run here with this script's helpers
# (sub, after_signature, wrap_off, find, rd, wr, UI, src, failures). Each defines patch_app().
_extra = os.path.join(_here, "patches", f"{slug}.py")
if os.path.isfile(_extra):
    with open(_extra, encoding="utf-8") as _f:
        exec(compile(_f.read(), _extra, "exec"))

RD_FONTS_RS = """//! Rédiger: Geist leads the interface font families; every other face stays behind
//! them as a fallback, so scripts Geist does not cover (CJK, Arabic, ...) still draw. Document fonts are not touched.
use egui::{FontData, FontDefinitions, FontFamily};
use std::sync::Arc;

macro_rules! face {
    ($n:literal) => {
        include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/rd-fonts/", $n))
    };
}

fn lead(d: &mut FontDefinitions, family: FontFamily, key: &str) {
    if let Some(list) = d.families.get_mut(&family) {
        list.retain(|n| n != key);
        list.insert(0, key.to_owned());
    }
}

pub fn apply(mut d: FontDefinitions) -> FontDefinitions {
    if d.font_data.contains_key("rd-geist") {
        return d;
    }
    let faces: [(&str, &'static [u8]); 5] = [
        ("rd-geist", face!("Geist-Regular.ttf")),
        ("rd-geist-medium", face!("Geist-Medium.ttf")),
        ("rd-geist-semibold", face!("Geist-SemiBold.ttf")),
        ("rd-geist-bold", face!("Geist-Bold.ttf")),
        ("rd-geist-mono", face!("GeistMono-Regular.ttf")),
    ];
    for (key, bytes) in faces {
        d.font_data.insert(key.to_owned(), Arc::new(FontData::from_static(bytes)));
    }
    lead(&mut d, FontFamily::Proportional, "rd-geist");
    lead(&mut d, FontFamily::Monospace, "rd-geist-mono");
    for (name, key) in [
        ("ui", "rd-geist"),
        ("medium", "rd-geist-medium"),
        ("semibold", "rd-geist-semibold"),
        ("ui-semibold", "rd-geist-semibold"),
        ("bold", "rd-geist-bold"),
        ("ui-bold", "rd-geist-bold"),
        ("mono", "rd-geist-mono"),
    ] {
        lead(&mut d, FontFamily::Name(name.into()), key);
    }
    d
}
"""


def patch_fonts():
    """Geist for the interface text in every app: one module, and every interface
    `set_fonts(...)` call is wrapped so the faces lead the families the app builds."""
    ui_dir = os.path.join(src, "crates", "ui-egui")
    lib = os.path.join(ui_dir, "src", "lib.rs")
    if not os.path.isfile(lib):
        failures.append("fonts: crates/ui-egui/src/lib.rs not found")
        return
    dst = os.path.join(ui_dir, "rd-fonts")
    os.makedirs(dst, exist_ok=True)
    for f in ("Geist-Regular", "Geist-Medium", "Geist-SemiBold", "Geist-Bold", "GeistMono-Regular"):
        shutil.copy(os.path.join(_here, "fonts", f + ".ttf"), dst)
    wr(os.path.join(ui_dir, "src", "rd_fonts.rs"), RD_FONTS_RS)
    text = rd(lib)
    m = re.search(r"^(?:pub )?mod \w+;", text, flags=re.M)
    if not m:
        failures.append("fonts: no module declaration in lib.rs")
        return
    wr(lib, text[:m.start()] + "pub(crate) mod rd_fonts;\n" + text[m.start():])
    wrapped = 0
    for path in glob.glob(os.path.join(ui_dir, "src", "**", "*.rs"), recursive=True):
        rel = os.path.relpath(path, ui_dir).replace(os.sep, "/")
        if "/tests/" in rel or rel.endswith("tests.rs") or rel.endswith("rd_fonts.rs") or "/examples/" in rel:
            continue
        t = rd(path)
        out, i, n = [], 0, 0
        for mm in re.finditer(r"\.set_fonts\(", t):
            if mm.start() < i:
                continue
            start = mm.end()
            depth, j = 1, start
            while j < len(t) and depth:
                depth += (t[j] == "(") - (t[j] == ")")
                j += 1
            inner = t[start:j - 1]
            if "rd_fonts" in inner:
                continue
            out.append(t[i:start] + "crate::rd_fonts::apply(" + inner + ")")
            i = j - 1
            n += 1
        if n:
            out.append(t[i:])
            wr(path, "".join(out))
            wrapped += n
            print(f"  fonts: wrapped {n} set_fonts call(s) in {rel}")
    if not wrapped:
        failures.append("fonts: no set_fonts call found to wrap")


print(f"patching {slug}")
if "patch_app" in globals():
    patch_app()
patch_links()
patch_placeholders()
patch_branding()
patch_appearance()
patch_speed()
patch_wasm_process_id()
patch_wasm_compat()
replace_images()
patch_names()
patch_origin()
patch_friendly_errors()
patch_fonts()
if failures:
    print("\nPATCH FAILURES:")
    for f in failures:
        print(" -", f)
    sys.exit(1)
print("ok")
