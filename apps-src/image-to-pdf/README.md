# Image to PDF

Part of Rédiger, opens at /image-to-pdf.

Turn large TIFF, PNG and JPEG graphics into one print-ready, multi-page PDF without losing a single pixel. Pixel dimensions and DPI are preserved, and every page is checked after the build. The app runs entirely in Chrome, so your files never leave your computer.

This is the workflow from [`CLAUDE.md`](./CLAUDE.md) (tifffile → img2pdf / pypng / Pillow), rebuilt to run in the browser:

| CLAUDE.md step | In the app |
|---|---|
| §1 Inspect every TIFF (px, DPI, bit depth, `ImageSourceData`) | Runs automatically when you drop files. Each card shows px, DPI, bit depth/color, print size, compression and ICC profile. If the file has Photoshop layers it gets a warning with the Flatten → re-export fix. |
| Page order `_01`, `_02`, … | Pages sort by the trailing `_NN` number. You can drag or use the arrows to reorder, and you have to confirm the order before every build. |
| §2 Lossless by default | Pixels are stored exactly (Flate, the same math as PNG/img2pdf). 8- and 16-bit are both kept at their native bit depth, never resampled. |
| §2 Size cap → highest JPEG quality that fits | The app tries lossless first. If that is over the cap, it measures q100, 99, 97, 95… then narrows down to the best quality that fits. Every trial is shown. |
| §3 Always `subsampling=0` | Every JPEG is 4:4:4, and there is no option to turn it off. The verifier reads the JPEG header to confirm it. |
| §4 Verify every output | The finished PDF is parsed again from disk. For each page it re-derives px, MediaBox, inches and DPI and compares them with the source. With the deep check on, it also decodes every pixel back out and matches it against the source. |
| DPI retag | Changes the print size while keeping exactly the same pixels. |
| Failure mode 2 (cut-off corners) | Click a thumbnail to view raw source pixels at 100%, straight from the TIFF. |
| Failure mode 4 (chunked delivery) | An optional split download. Part names include a unique build ID, so parts from different builds can't get mixed up. |
| Failure mode 5 (stale files) | Dropping a file with the same name replaces the old one. Each card shows the file's modified time. |

**PNG** files go through the same pixel-exact Flate path as TIFF. That covers 8/16-bit, palette, and 1/2/4-bit gray; transparency must be acknowledged before it is dropped. DPI comes from the file's pHYs chunk, rounded back to whole DPI values such as 150 or 300. **JPEG** files are embedded byte-for-byte, as img2pdf does. They are never decoded or re-compressed, so they lose no more quality. Adobe CMYK JPEGs get the correct /Decode inversion. In target-size mode, only TIFF/PNG pages are ever re-encoded.

**HEIC / HEIF** (iPhone photos) are decoded once by libheif (WebAssembly, loaded only when a HEIC file is dropped) into exact RGB pixels, which then take the lossless path and are verified pixel by pixel. HEIC itself is a lossy camera format; the app adds no loss on top, never resizes, and applies the photo's rotation so portrait shots come out upright. **Camera-rotated JPEGs** stay byte-for-byte untouched; the PDF page gets /Rotate so they display upright.

**Phones and tablets:** works in Safari and Chrome on iOS/iPadOS 16.4+ and in Chrome on Android. On iPhone/iPad the save button opens the share sheet (tap Save to Files); elsewhere it downloads normally. In portrait on a phone the layout calms down: page cards show only pixels, DPI and print size (everything else is one tap away under Details, and anything needing a decision stays visible), extra options sit under "More options", page-order confirmation and Build live in a bar fixed to the bottom of the screen, and the Save button comes right after the result. Every control is at least 44 px. The animations are the same as on desktop.

Files are recognized by their content, not their extension. You can drop folders, and the file picker has no type filter.

Supported TIFF input: 8 and 16-bit RGB, grayscale and CMYK, plus 1-bit bitmaps. Compression can be LZW, ZIP, PackBits or none, with or without the horizontal predictor. Files can be little- or big-endian, interleaved or per-channel, striped or tiled, and classic TIFF or BigTIFF. Embedded ICC profiles are carried into the PDF. CMYK is never silently converted to RGB for JPEG; you get an error that explains why.

## Motion

Each part of the app has exactly one animation, and no moment plays two animations together or one after another (`src/fx.ts`, bottom of `src/style.css`). Full-screen moments run for 3 s or less, never block the conversion running underneath, and are skipped entirely when the OS asks for reduced motion.

| When | Animation (one per moment, never chained) |
|---|---|
| Page load / refresh | Pixels fly in and assemble the logo, pages stack, the wordmark rises (click to skip) |
| Drop screen | Three angled film reels roll behind the drop zone, top and bottom left → right, middle right → left (the screen's only motion; the glow is still). On computers without graphics acceleration they step at film's 24 frames a second so they keep moving without slowing the page. Shots come from `src/assets/reels/` and are shuffled on every load; add more with `python scripts/reels.py <files or folder>` |
| First visit | Three short tips spotlight the drop zone, the page-order checkbox and Build; they never block clicks and don't come back once dismissed |
| Dragging files over | Drop screen: the drop zone leans toward the cursor and glows. Page list: the whole window becomes one "Drop to add N files" frame |
| Files dropped | Projector: each file is a frame that passes through the lit gate as it's checked, with a live count (and a size gauge for files over 500 MB) |
| Preview arrives | Thumbnail paints in top to bottom (a re-dropped file's thumbnail slides in instead) |
| Hovering a thumbnail | A 3× loupe follows the pointer (mouse/trackpad only) |
| Reordering | Drag: the dragged card lifts and page numbers flip like a departure board. Arrow buttons: the two cards slide past each other |
| Removing a page | The card crumples away |
| Duplicate _NN numbers | The clashing page badges shake once |
| Warning on a card | "How to fix" flips the card to show the steps |
| Card needs a decision | Soft amber (or red, for errors) pulse until it's resolved |
| Settings | Lossless/Target slides its thumb; Retag DPI shows the page growing or shrinking around the same pixels; Split download shows the PDF cracking into parts; Deep pixel check sends one scan line down each thumbnail; the PDF name stamps onto a small file icon |
| Confirming page order | The checkmark draws itself |
| Build pressed | Printing press: each page feeds through the rollers, is stamped LOSSLESS and lands on the PDF stack |
| Encoding | Thumbnails fill with color behind a scan line, with live tickers and a per-step icon |
| Size-cap search | A quality dial swings to each JPEG quality tested, beside a chart of every trial against your cap |
| Verifying | Source and PDF copies slide together and merge into a teal check |
| Finished | A clapperboard snaps shut on "Verified" with the page count, size and file name (if you're on another tab, its icon pulses instead) |
| Build fails / cancelled | Fails: the page stack tips over beside a calm explanation. Cancel: progress drains back to zero |
| Download | The PDF drops into a film canister and the lid spins shut, one turn per split part, while the save dialog / share sheet opens (it never delays the save) |
| Back to the drop screen | Start over: the cards wind onto a film reel by the button. Logo: everything collapses into the logo |
| Theme switch | A soft circle in the new theme's color scales out from the toggle, then dissolves |
| Pixel inspector | The 100% crop zooms out of the clicked spot and resolves from blur to sharp |

## Use it

Requires Chrome or Edge 102+, or Safari / iOS 16.4+.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in dist/ — host anywhere (Vercel, Netlify, GitHub Pages)
```

## How it works

- TIFFs are decoded strip by strip (`src/engine/rows.ts`, `decoders.ts`) in Web Workers that run in parallel. Page streams and the final PDF go to the browser's private on-disk storage (OPFS) rather than RAM, so multi-gigabyte jobs don't crash the tab.
- The JPEG encoder (`src/engine/jpeg.ts`) uses the same IJG quality tables as Pillow, with optimized Huffman tables (`optimize=True`), and is hard-wired to 4:4:4.
- `src/engine/verify.ts` is a separate PDF parser that shares no state with the writer.

## Tests

```bash
pip install tifffile img2pdf pillow numpy pikepdf imagecodecs playwright pillow-heif
python tests/make_fixtures.py /tmp/fx
npm run build && npx vite preview --port 4173 &
python tests/e2e.py http://localhost:4173 /tmp/fx /tmp/out
```

The test suite drives the real app in Chromium across 15 TIFF variants and 7 PNG/JPEG variants, plus a simulated OS drag-and-drop. It checks every pixel of the output with pikepdf, compares page geometry against img2pdf itself, compares JPEG quality and size against Pillow at the same `q`, and covers the CMYK size-cap error.
