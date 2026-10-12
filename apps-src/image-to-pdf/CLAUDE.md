# Image to PDF — Process Handoff

This document captures the exact workflow used over two days to convert large-format
TIFF files (booth wall graphics) into print-ready, multi-page PDFs, with zero loss of
resolution, DPI, or image quality. Build this into a Chrome-accessible web app: upload
2+ TIFFs, pick settings, download a merged PDF.

## Core requirements (non-negotiable, from real user feedback)

1. **Never touch pixel dimensions or resample.** The output PDF's pixel width/height for
   each page must exactly equal the source TIFF's pixel width/height. No resizing, ever.
2. **Preserve DPI exactly**, unless the user explicitly asks to retag DPI to change the
   *physical print size* while keeping the *same pixels* (see "DPI retag" below) — that's
   a deliberate zero-resample scale trick, not an accident.
3. **Page order**: a file named `..._01.tif` is page 1, `..._02.tif` is page 2, etc.
   Always confirm this convention with the user per batch — it was explicit every time.
4. **Default to fully lossless** (zero compression) unless the user gives a file-size
   cap that lossless can't meet. Never silently choose lossy.
5. **When lossy is needed**, use JPEG at the **highest quality that fits the cap**, and
   **always force 4:4:4 chroma (no subsampling)** — see "Critical JPEG bug" below.
6. **Verify every single output** before delivering: re-derive DPI and pixel dimensions
   from the finished PDF and confirm they match source exactly. Never trust the
   conversion step blindly.

## Pipeline

### 1. Inspect every source TIFF before doing anything

```python
import tifffile
with tifffile.TiffFile(path) as tf:
    page = tf.pages[0]
    xres = page.tags['XResolution'].value
    dpi = xres[0] / xres[1]
    bits = page.bitspersample  # 8 or 16 (int or tuple)
    has_layers = page.tags.get('ImageSourceData') is not None
    shape = page.shape  # (height, width, channels)
```

Report back (or log): pixel dimensions, DPI, bit depth, and whether `ImageSourceData`
is present.

**`ImageSourceData` (tag 37724) matters**: this tag means the TIFF was saved from
Photoshop with "Layers" checked — it embeds the *actual* layers separately from a
flattened "compatibility" preview image that's what every other tool (including this
pipeline) reads. If the user reports an issue in the PDF that they say doesn't appear
in Photoshop, this is almost always why: Photoshop renders live from the real layers,
everyone else reads the (possibly stale) flattened preview. The fix is **not** a save
setting — it requires `Layer → Flatten Image` *then* re-export, so there's only one
real layer and nothing stale can be embedded. Verify the fix by checking the new file's
`ImageSourceData` tag is gone AND that Photoshop's TIFF Options dialog shows the "Layer
Compression" section fully greyed out before saving.

### 2. Decide: lossless or JPEG?

- **No size cap given, or cap is generous** → lossless. Always start here.
- **8-bit source** → embed TIFF directly, no intermediate step:
  ```python
  import img2pdf
  from PIL import Image
  Image.MAX_IMAGE_PIXELS = None  # REQUIRED — see gotchas
  with open(out_pdf, 'wb') as f:
      f.write(img2pdf.convert([tif1, tif2, ...]))
  ```
  img2pdf embeds the TIFF's pixel data as a Flate (zlib/PNG-style) stream — same math
  as PNG, fully reversible, no quality loss.
- **16-bit source** → img2pdf's direct TIFF path explicitly **refuses** 16-bit samples
  (`"PIL is unable to preserve more than 8 bits per sample"`). You must go through an
  intermediate 16-bit PNG first (PNG supports 16 bits/channel; standard Pillow does
  *not* support reading/writing 16-bit RGB PNG, so use the `pypng` package directly):
  ```python
  import tifffile, png
  arr = tifffile.imread(tif_path)  # uint16, (H, W, 3)
  h, w, c = arr.shape
  ppu = int(round(dpi / 0.0254))  # pixels-per-meter for the pHYs chunk
  writer = png.Writer(width=w, height=h, bitdepth=16, greyscale=False, alpha=False,
                       x_pixels_per_unit=ppu, y_pixels_per_unit=ppu,
                       unit_is_meter=True, compression=6)
  with open(png_path, 'wb') as f:
      writer.write(f, arr.reshape(h, w * c))
  ```
  Then feed the resulting PNGs to `img2pdf.convert([...])` same as above — img2pdf
  embeds non-interlaced PNG IDAT chunks directly (verify IHDR byte 12 == 0 i.e.
  non-interlaced), so this stays lossless end to end with correctly set
  `/BitsPerComponent 16` in the output PDF.
  **Always spot-check round-trip correctness** on a new pipeline before trusting it:
  read a few rows back out of the written PNG and `np.array_equal` them against the
  original TIFF array.

- **Cap given that lossless can't meet** → high-quality JPEG. Test qualities
  iteratively (try 100, 99, 97, 95...) — **quality 100 is often dramatically larger
  than 99 for almost no visible gain** (seen 862MB → 48MB dropping from 100 to 99 on
  one real file). Don't assume 100 is "safe" just because it's the max; measure.

  ```python
  from PIL import Image
  import numpy as np, tifffile
  arr = tifffile.imread(tif_path)
  if bits_in > 8:
      arr = ((arr.astype(np.uint32) * 255 + 32767) // 65535).astype(np.uint8)  # correct rounding, not truncation
  im = Image.fromarray(arr, mode="RGB")
  im.save(jpg_path, "JPEG", quality=q, dpi=(dpi, dpi), optimize=True, subsampling=0)
  ```

### 3. CRITICAL JPEG bug this pipeline hit in production — always force `subsampling=0`

PIL's JPEG encoder defaults to 4:2:0 chroma subsampling **even at quality=100** unless
`subsampling=0` is passed explicitly. Quality only controls luma (brightness)
quantization — chroma subsampling is a *separate* knob that silently discards 3/4 of
the color resolution. This produced visibly "choppy"/blurred **colored text and thin
lines** that the user caught immediately, while photographic gradient content looked
fine (which is why it wasn't caught at first — always test on text-heavy content, not
just photos). **Always pass `subsampling=0`.** This is non-negotiable, bake it into
every JPEG call in the app, no toggle to turn it off.

### 4. Assemble and verify

```python
import img2pdf
with open(out_pdf, 'wb') as f:
    f.write(img2pdf.convert(page_files_in_order))  # order matters: _01, _02, ...
```

Then **always** re-derive and print/log the actual result from the PDF bytes, don't
trust the inputs:

```python
import re
data = open(out_pdf, 'rb').read()
widths  = re.findall(rb'/Width (\d+)', data)
heights = re.findall(rb'/Height (\d+)', data)
boxes   = re.findall(rb'/MediaBox\s*\[([^\]]*)\]', data)  # may have decimal values, don't assume ints
filt    = set(re.findall(rb'/Filter\s*/?\[?/?(\w+)', data))  # {'FlateDecode'} = lossless, DCTDecode present = JPEG used
for i, box in enumerate(boxes):
    bw, bh = float(box.split()[2]), float(box.split()[3])
    w, h = int(widths[i]), int(heights[i])
    dpi_x = w / (bw / 72)
    print(f"page {i+1}: {w}x{h}px  {bw/72:.3f}in x {bh/72:.3f}in  dpi={dpi_x:.2f}")
```

Compare every page's px/in/dpi against the source TIFF's own values before calling the
job done. This caught real bugs (see "Known failure modes" below) that would otherwise
have shipped silently.

## DPI retag (zero-resample physical-scale trick)

Sometimes the user wants the *same pixels* printed at a *different physical size*
(e.g., "HalfRes" at 300 DPI vs "FullRes" at 150 DPI for the same artwork, printed at
2x the physical dimensions). This is **not resampling** — just rewrite the TIFF's
XResolution/YResolution tags, pixel data untouched:

```python
arr = tifffile.imread(src)
tifffile.imwrite(dst, arr, photometric='rgb', compression='lzw',
                  resolution=(new_dpi, new_dpi), resolutionunit='inch')
```

Then build the PDF from `dst` as normal. Verify the new MediaBox reflects the new
physical size with the *same* pixel dimensions as the source.

## Known failure modes (don't repeat these)

1. **`PIL.Image.DecompressionBombError`** on large images (>~179 megapixels). Fix:
   `Image.MAX_IMAGE_PIXELS = None` at the top of every script that touches PIL,
   including inside img2pdf's own internal PIL usage.

2. **Rounded photo corners / drop shadows that look "cut off"** are very often **not**
   a pipeline bug — they can be genuinely baked into the source artwork (confirmed by
   cropping raw, unprocessed TIFF pixel data directly and seeing the same shape). Before
   assuming it's a bug: crop the exact region straight from `tifffile.imread()`, no PDF
   or JPEG involved, and look. If it's there, it's source content, not something this
   pipeline introduced.

3. **Attempted automated "fix" for rounded corners (do NOT reuse this approach as-is)**:
   tried detecting background color and extending the last real-photo pixel downward
   per-column to square off corners. Failed twice in production:
   - v1: unbounded fill depth created long dark streaks where a column's nearest
     "photo-like" pixel (by color-distance) was actually just a dark interior detail
     far from the real edge.
   - v2 (bounded depth + luminance gate to skip ambiguous dark corners): fixed the
     streak, but created a **different, subtler bug** — a faint horizontal banding line
     running across the *entire page width*, because many unrelated cards' bottom edges
     happened to land at a similar y-coordinate, and the fill fired independently in
     each column.
   **Lesson**: don't ship a corner-squaring auto-fix without exhaustively re-rendering
   and visually inspecting the *entire* page (not just the one corner tested) — defects
   from this kind of per-column heuristic can appear anywhere the fill condition
   coincidentally triggers, not just where you tested. If the app offers an auto-fix
   feature for this, gate it behind a clear "experimental, inspect full output" warning,
   or better: don't build it at all and instead tell users to fix the source art in
   Photoshop (Content-Aware Fill / Generative Fill) and re-upload.

4. **Chat/delivery size limits** (30MB per file in the originating workflow) required
   splitting large PDFs into byte-range chunks (`split -b 25m`) with **unique part-file
   names per delivery** — reusing the same part filenames across a redo caused the
   user's old and new parts to collide/mix on reassembly, producing a corrupted file
   that looked like "nothing changed." If the app ever needs to chunk a download for
   any reason, make each chunk's name unique per build (e.g. include a hash or
   timestamp), never a fixed `part_00`, `part_01`, ... scheme reused across rebuilds.

5. **Always re-pull source files fresh, never trust a local cache**, when a user says
   "I re-exported, try again." Folder/file IDs change on re-upload even when the share
   link stays the same — check the actual file ID returned, not just "did the fetch
   succeed," to confirm whether new content was actually retrieved.

## Suggested app shape

- Upload UI: drag-and-drop 2+ TIFFs, specify/confirm page order (default: sort by
  trailing `_NN` in filename).
- Auto-run the inspection step (section 1) on upload, surface DPI/bit-depth/size/
  layer-data-warning to the user before building anything.
- Mode selector: "Lossless (recommended)" vs "Target file size" (with a size input —
  if chosen, iteratively try JPEG qualities to find the best one under the cap, same
  as section 2).
- Optional: "Scale to different DPI" control implementing the retag trick above,
  clearly labeled as not changing pixel content.
- After build: show the verification table from section 4 (px, physical in, DPI per
  page) side-by-side with the source values, so the user can see at a glance nothing
  drifted — don't make them take it on faith.
- Output: single PDF download, or auto-chunked with unique names per build if it
  exceeds whatever size limit the deployment target has.

## Reference libraries

- `tifffile` — reading TIFF pixel data and tags reliably, including 16-bit.
- `img2pdf` — assembling images into PDF without re-encoding (lossless TIFF/PNG
  passthrough, direct JPEG embed).
- `pypng` (`png` module) — only library used here that correctly writes 16-bit RGB PNG;
  Pillow cannot.
- `Pillow` (`PIL`) — JPEG encoding when lossy is needed; remember `MAX_IMAGE_PIXELS`
  and `subsampling=0`.

## Where this lives

This app is part of the Rédiger site. Its source is `apps-src/image-to-pdf/` in the Rédiger repository and
it is built into the site by `scripts/build-local-apps.mjs` (run by the deploy workflow and `scripts/deploy.ps1`). Everything runs in the
browser; nothing is uploaded.
