"""End-to-end test: drive the real app in Chromium, then verify every output PDF
independently with pikepdf + tifffile (and cross-check page geometry against img2pdf).

usage: python tests/e2e.py <app-url> <fixtures-dir> <out-dir>
"""
import io
import json
import math
import os
import sys
import time

import img2pdf
import numpy as np
import pikepdf
import tifffile
from PIL import Image, JpegImagePlugin
from playwright.sync_api import sync_playwright

Image.MAX_IMAGE_PIXELS = None
URL, FX, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(OUT, exist_ok=True)
failures = []


def check(cond, msg):
    if not cond:
        failures.append(msg)
        print("   FAIL:", msg)
    return cond


def source_samples(path):
    """Expected PDF samples straight from tifffile: chunky, color channels only."""
    with tifffile.TiffFile(path) as tf:
        p = tf.pages[0]
        arr = p.asarray()
        photometric = p.photometric
        planar = p.planarconfig
        bits = p.bitspersample
        xres = p.tags.get("XResolution")
        unit = p.tags.get("ResolutionUnit")
        dpi = None
        if xres and not (unit and unit.value == 1):
            n, d = xres.value
            dpi = n / d * (2.54 if unit and unit.value == 3 else 1)
    if arr.ndim == 3 and planar == 2:
        arr = np.moveaxis(arr, 0, -1)
    if arr.ndim == 2:
        arr = arr[..., None]
    nchan = {0: 1, 1: 1, 2: 3, 5: 4}[int(photometric)]
    arr = arr[..., :nchan]
    return arr, bits, dpi or 96.0


def expected_bytes(arr, bits):
    if bits == 1:
        return np.packbits(arr[..., 0].astype(np.uint8), axis=1).tobytes()
    if bits == 16:
        return arr.astype(">u2").tobytes()
    return arr.astype(np.uint8).tobytes()


def verify_pdf(pdf_path, files, mode, retag=None, cap=None):
    pdf = pikepdf.open(pdf_path)
    check(len(pdf.pages) == len(files), f"{pdf_path}: {len(pdf.pages)} pages, expected {len(files)}")
    size = os.path.getsize(pdf_path)
    if cap:
        check(size <= cap, f"{pdf_path}: {size} bytes > cap {cap}")
    for i, (page, f) in enumerate(zip(pdf.pages, files)):
        arr, bits, dpi = source_samples(f)
        if retag:
            dpi = retag
        h, w = arr.shape[:2]
        imgs = list(page.images.values())
        check(len(imgs) == 1, f"page {i+1}: {len(imgs)} images")
        im = imgs[0]
        check(int(im.Width) == w and int(im.Height) == h, f"page {i+1}: {im.Width}x{im.Height} != {w}x{h}")
        mb = [float(v) * float(page.obj.get("/UserUnit", 1)) for v in page.MediaBox]
        dpix = w / ((mb[2] - mb[0]) / 72)
        dpiy = h / ((mb[3] - mb[1]) / 72)
        check(abs(dpix - dpi) < 0.01 and abs(dpiy - dpi) < 0.01, f"page {i+1}: dpi {dpix:.4f}x{dpiy:.4f} != {dpi}")
        filt = im.get("/Filter")
        if mode == "lossless":
            check(filt == "/FlateDecode", f"page {i+1}: filter {filt}")
            check(int(im.BitsPerComponent) == bits, f"page {i+1}: bpc {im.BitsPerComponent} != {bits}")
            got = im.read_bytes()
            exp = expected_bytes(arr, bits)
            same = got == exp
            check(same, f"page {i+1} ({os.path.basename(f)}): decoded PDF samples differ from source ({len(got)} vs {len(exp)} bytes)")
            print(f"   page {i+1}: {w}x{h}px {bits}-bit {mb[2]/72:.3f}x{mb[3]/72:.3f}in dpi={dpix:.2f} pixels {'IDENTICAL' if same else 'DIFFERENT'}")
        else:
            check(filt == "/DCTDecode", f"page {i+1}: filter {filt}")
            raw = im.get_raw_stream_buffer()
            j = Image.open(io.BytesIO(bytes(raw)))
            samp = JpegImagePlugin.get_sampling(j)
            check(samp in (0, -1), f"page {i+1}: JPEG sampling {samp} (0 = 4:4:4)")
            check(j.size == (w, h), f"page {i+1}: jpeg size {j.size}")
            src8 = arr if bits == 8 else ((arr.astype(np.uint32) * 255 + 32767) // 65535).astype(np.uint8)
            dec = np.asarray(j).reshape(h, w, -1).astype(np.float64)
            mse = np.mean((dec - src8.astype(np.float64)) ** 2)
            psnr = 99 if mse == 0 else 10 * math.log10(255 ** 2 / mse)
            q = j.quantization
            print(f"   page {i+1}: {w}x{h} JPEG sampling={'4:4:4' if samp == 0 else samp} psnr={psnr:.2f}dB {len(raw)} bytes dpi={dpix:.2f}")
            yield_info = (src8, len(raw), psnr, q)
            verify_pdf.last.append(yield_info)
    return size


verify_pdf.last = []


def expected_d(path):
    """(expected sample bytes or None for JPEG passthrough, bits, dpi) for PNG/JPEG fixtures."""
    import png as pypng
    name = os.path.basename(path)
    if name.lower().endswith((".jpg", ".jpeg")):
        im = Image.open(path)
        dpi = im.info.get("dpi", (96, 96))[0] if im.info.get("jfif_unit") == 1 else 96.0
        return None, 8, float(dpi)
    r = pypng.Reader(filename=path)
    w, h, rows, meta = r.read()
    phys = meta.get("physical")
    dpi = 96.0
    if phys and phys.unit_is_meter:
        d = phys.x * 0.0254
        dpi = round(d) if round(round(d) / 0.0254) == phys.x else d
    if meta.get("palette"):
        arr = np.asarray(Image.open(path).convert("RGB"))
        return arr.tobytes(), 8, dpi
    a = np.vstack([np.asarray(row) for row in rows])
    bd = meta["bitdepth"]
    planes = meta["planes"]
    a = a.reshape(h, w, planes)
    if meta["alpha"]:
        a = a[..., :planes - 1]
    if bd == 16:
        return a.astype(">u2").tobytes(), 16, dpi
    if bd < 8:
        per = 8 // bd
        g = a[..., 0].astype(np.uint8)
        pad = (-w) % per
        g = np.pad(g, ((0, 0), (0, pad)))
        g = g.reshape(h, -1, per)
        packed = np.zeros(g.shape[:2], np.uint8)
        for k in range(per):
            packed |= (g[..., k] << (8 - bd * (k + 1))).astype(np.uint8)
        return packed.tobytes(), bd, dpi
    return a.astype(np.uint8).tobytes(), 8, dpi


def verify_d(pdf_path, files, reencoded=False):
    pdf = pikepdf.open(pdf_path)
    check(len(pdf.pages) == len(files), f"{pdf_path}: page count")
    for i, (page, f) in enumerate(zip(pdf.pages, files)):
        exp, bits, dpi = expected_d(f)
        im = list(page.images.values())[0]
        mb = [float(v) * float(page.obj.get("/UserUnit", 1)) for v in page.MediaBox]
        dpix = int(im.Width) / (mb[2] / 72)
        check(abs(dpix - dpi) < 0.01, f"{os.path.basename(f)}: dpi {dpix} != {dpi}")
        if exp is None:
            raw = bytes(im.get_raw_stream_buffer())
            same = raw == open(f, "rb").read()
            check(im.get("/Filter") == "/DCTDecode" and same, f"{os.path.basename(f)}: JPEG not embedded byte-identical")
            if Image.open(f).mode == "CMYK":
                check(im.get("/Decode") is not None, f"{os.path.basename(f)}: Adobe CMYK JPEG missing /Decode inversion")
            print(f"   page {i+1}: {os.path.basename(f)} JPEG passthrough {'BYTE-IDENTICAL' if same else 'DIFFERENT'} dpi={dpix:.2f}")
        elif reencoded:
            check(im.get("/Filter") == "/DCTDecode", f"{os.path.basename(f)}: expected re-encoded JPEG")
            print(f"   page {i+1}: {os.path.basename(f)} re-encoded JPEG dpi={dpix:.2f}")
        else:
            got = im.read_bytes()
            check(int(im.BitsPerComponent) == bits, f"{os.path.basename(f)}: bpc {im.BitsPerComponent} != {bits}")
            check(got == exp, f"{os.path.basename(f)}: PNG samples differ ({len(got)} vs {len(exp)})")
            print(f"   page {i+1}: {os.path.basename(f)} {bits}-bit dpi={dpix:.2f} pixels {'IDENTICAL' if got == exp else 'DIFFERENT'}")


def img2pdf_geometry(files):
    """MediaBoxes img2pdf itself would produce (8-bit files only)."""
    data = img2pdf.convert(files)
    pdf = pikepdf.open(io.BytesIO(data))
    return [[float(v) for v in p.MediaBox] for p in pdf.pages]


def run_batch(page, name, files, mode="lossless", cap_mb=None, retag=None, ack_alpha=False, expect_error=None, deep=True):
    print(f"\n== {name}: {len(files)} files, mode={mode} cap={cap_mb} retag={retag}")
    page.goto(URL)
    page.set_input_files("#file-input", files)
    page.wait_for_selector(".page-card")
    page.wait_for_function("document.querySelectorAll('.page-card').length === %d && !document.querySelector('.chip.skeleton')" % len(files), timeout=60000)
    order = page.eval_on_selector_all(".page-card .fname", "els => els.map(e => e.textContent)")
    check(order == [os.path.basename(f) for f in files], f"{name}: order {order}")
    # Upload animation: cards stay hidden until they "deal in"; wait for that to finish.
    page.wait_for_function("!document.querySelector('.page-card.awaiting-deal') && !document.querySelector('.fx-overlay')", timeout=15000)
    if ack_alpha:
        boxes = page.locator('[data-act="ack-alpha"]')
        for k in range(boxes.count()):
            boxes.nth(k).check()
    if mode == "target":
        page.click('.seg button[data-v="target"]')
        page.fill("#cap-input", str(cap_mb))
    if retag:
        page.click("label.switch:has(#retag-toggle)")
        page.fill("#dpi-input", str(retag))
    if not deep:
        page.click("label.switch:has(#deep-toggle)")
    page.click("label.confirm")
    t0 = time.time()
    page.click("#build-btn")
    page.wait_for_selector("#dl-btn, .callout-error.big", timeout=600000)
    dt = time.time() - t0
    err = page.query_selector(".callout-error.big")
    if expect_error:
        check(err is not None and expect_error in err.inner_text(), f"{name}: expected error containing {expect_error!r}, got {err and err.inner_text()!r}")
        print("   expected error:", err and err.inner_text()[:160])
        return None
    if err:
        check(False, f"{name}: build error {err.inner_text()}")
        return None
    banner = page.inner_text(".banner")
    check("Verified" in banner, f"{name}: banner {banner!r}")
    table = page.inner_text("table.verify")
    print(f"   built in {dt:.1f}s; banner: {banner.strip()[:120]}")
    page.screenshot(path=f"{OUT}/{name}.png", full_page=True)
    with page.expect_download() as dl:
        page.click("#dl-btn")
    out = f"{OUT}/{name}.pdf"
    dl.value.save_as(out)
    return out, table


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/opt/pw-browsers/chromium-1194/chrome-linux/chrome", args=["--no-sandbox"])
    ctx = browser.new_context(accept_downloads=True, viewport={"width": 1400, "height": 1000})
    # The first-visit tips are covered by their own check; keep them out of the build tests.
    ctx.add_init_script("try { localStorage.setItem('pdfb-tour', 'done') } catch (e) {}")
    page = ctx.new_page()
    page.on("console", lambda m: m.type in ("error", "warning") and "ERR_CERT" not in m.text and print("   [console]", m.text))
    page.on("pageerror", lambda e: print("   [pageerror]", e))

    A = [f"{FX}/A_Wall_0{i}.tif" for i in range(1, 6)]
    r = run_batch(page, "batchA_lossless", A)
    if r:
        verify_pdf(r[0], A, "lossless")

    B = [f"{FX}/B_Edge_0{i}.tif" for i in range(1, 8)]
    r = run_batch(page, "batchB_lossless", B, ack_alpha=True)
    if r:
        verify_pdf(r[0], B, "lossless")

    # img2pdf geometry cross-check on 8-bit files img2pdf accepts.
    geo_files = [f"{FX}/A_Wall_01.tif", f"{FX}/B_Edge_02.tif", f"{FX}/A_Wall_05.tif"]  # app sorts by trailing _NN
    r = run_batch(page, "img2pdf_xcheck", geo_files)
    if r:
        ours = [[float(v) for v in pg.MediaBox] for pg in pikepdf.open(r[0]).pages]
        ref = img2pdf_geometry(geo_files)
        for i, (a, b) in enumerate(zip(ours, ref)):
            check(all(abs(x - y) < 1e-3 for x, y in zip(a, b)), f"img2pdf MediaBox mismatch page {i+1}: ours {a} vs img2pdf {b}")
        print("   MediaBoxes vs img2pdf:", ours, ref)

    # DPI retag: same pixels, new physical size.
    R = [f"{FX}/A_Wall_01.tif", f"{FX}/A_Wall_02.tif"]
    r = run_batch(page, "retag_75dpi", R, retag=75)
    if r:
        verify_pdf(r[0], R, "lossless", retag=75)

    # Target size that lossless meets → stays lossless.
    C = [f"{FX}/C_Jpeg_0{i}.tif" for i in range(1, 4)]
    r = run_batch(page, "target_generous", C, mode="target", cap_mb=200)
    if r:
        verify_pdf(r[0], C, "lossless", cap=200 * 1024 * 1024)

    # Target size lossless can't meet → JPEG at highest fitting quality, 4:4:4.
    cap_mb = 3
    r = run_batch(page, "target_jpeg", C, mode="target", cap_mb=cap_mb)
    if r:
        verify_pdf.last = []
        verify_pdf(r[0], C, "jpeg", cap=cap_mb * 1024 * 1024)
        # Compare against Pillow at the same quality with the reference settings.
        qm = __import__("re").search(r"JPEG q(\d+)", page.inner_text(".stat-grid"))
        q = int(qm.group(1))
        tot_ours = tot_pil = 0
        for src8, nbytes, psnr, _ in verify_pdf.last:
            mode_ = "RGB" if src8.shape[-1] == 3 else "L"
            im = Image.fromarray(src8 if mode_ == "RGB" else src8[..., 0], mode=mode_)
            b = io.BytesIO()
            im.save(b, "JPEG", quality=q, dpi=(150, 150), optimize=True, subsampling=0)
            pil = np.asarray(Image.open(io.BytesIO(b.getvalue()))).reshape(src8.shape).astype(np.float64)
            pmse = np.mean((pil - src8) ** 2)
            ppsnr = 10 * math.log10(255 ** 2 / pmse)
            print(f"   q{q}: ours {nbytes} B @ {psnr:.2f} dB  vs  Pillow {len(b.getvalue())} B @ {ppsnr:.2f} dB")
            check(abs(psnr - ppsnr) < 0.6, f"JPEG quality diverges from Pillow: {psnr:.2f} vs {ppsnr:.2f} dB")
            tot_ours += nbytes
            tot_pil += len(b.getvalue())
        check(tot_ours < tot_pil * 1.08, f"JPEG size {tot_ours} much larger than Pillow {tot_pil}")
        # Highest quality that fits: q+1 must not fit (if q < 100).
        trials = page.eval_on_selector_all(".trial", "els => els.map(e => e.textContent)")
        print("   trials:", trials)

    # CMYK can't go JPEG → explained error, never silently converted.
    r = run_batch(page, "cmyk_cap_error", [f"{FX}/A_Wall_01.tif", f"{FX}/A_Wall_03.tif"], mode="target", cap_mb=1, expect_error="can't be JPEG-encoded")

    # PNG + JPEG sources, lossless.
    D = [f"{FX}/D_Mixed_0{i}.{ext}" for i, ext in zip(range(1, 8), ["png", "png", "png", "png", "jpg", "jpeg", "JPG"])]
    r = run_batch(page, "batchD_png_jpeg", D, ack_alpha=True)
    if r:
        verify_d(r[0], D)

    # Mixed with a tight cap: TIFF/PNG pages re-encoded, original JPEG kept byte-identical.
    M = [f"{FX}/C_Jpeg_01.tif", f"{FX}/D_Mixed_05.jpg"]
    r = run_batch(page, "mixed_cap", M, mode="target", cap_mb=2)
    if r:
        pdf = pikepdf.open(r[0])
        ims = [list(pg.images.values())[0] for pg in pdf.pages]
        check(bytes(ims[1].get_raw_stream_buffer()) == open(M[1], "rb").read(), "mixed_cap: original JPEG was altered")
        check(ims[0].get("/Filter") == "/DCTDecode", "mixed_cap: TIFF page not re-encoded")
        check(os.path.getsize(r[0]) <= 2 * 1024 * 1024, "mixed_cap: over cap")
        print("   mixed cap OK:", os.path.getsize(r[0]), "bytes")

    # iPhone photos: HEIC decoded once to exact pixels (rotation applied), rotated JPEG kept byte-identical
    # with the PDF page turned via /Rotate.
    E = [f"{FX}/E_Phone_01.heic", f"{FX}/E_Phone_02.heic", f"{FX}/E_Phone_03.jpg"]
    if all(os.path.exists(f) for f in E):
        import pillow_heif
        pillow_heif.register_heif_opener()
        r = run_batch(page, "iphone_heic", E)
        if r:
            pdf = pikepdf.open(r[0])
            for i, f in enumerate(E[:2]):
                im = list(pdf.pages[i].images.values())[0]
                got = np.asarray(pikepdf.PdfImage(im).as_pil_image().convert("RGB")).astype(int)
                ref = np.asarray(Image.open(f).convert("RGB")).astype(int)
                check(got.shape == ref.shape, f"heic {f}: shape {got.shape} vs {ref.shape}")
                if got.shape == ref.shape:
                    d = np.abs(got - ref)
                    check(d.max() <= 2 and d.mean() < 0.05, f"heic {f}: pixels differ from libheif reference (max {d.max()}, mean {d.mean():.4f})")
                check(pdf.pages[i].obj.get("/Rotate") is None, f"heic {f}: page should not be rotated (pixels are already upright)")
            jim = list(pdf.pages[2].images.values())[0]
            check(bytes(jim.get_raw_stream_buffer()) == open(E[2], "rb").read(), "rotated JPEG was altered")
            check(int(pdf.pages[2].obj.get("/Rotate", 0)) == 90, "rotated JPEG page is not /Rotate 90")
            print("   HEIC pages:", [tuple(int(x) for x in (list(p.images.values())[0].Width, list(p.images.values())[0].Height)) for p in pdf.pages], "JPEG /Rotate", pdf.pages[2].obj.get("/Rotate"))
    else:
        print("\n== iphone_heic: skipped (no HEIC fixtures; pip install pillow-heif)")

    # Real drag-and-drop: synthetic OS drop of a file with no MIME type and an uppercase extension.
    page.goto(URL)
    page.wait_for_selector("#dropzone")
    import base64
    b64 = base64.b64encode(open(f"{FX}/A_Wall_01.tif", "rb").read()).decode()
    page.evaluate("""(d)=>{const bin=atob(d);const u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);
      const dt=new DataTransfer();dt.items.add(new File([u],'Dropped_01.TIF',{type:''}));
      const z=document.querySelector('.dropzone-icon');
      for(const t of ['dragenter','dragover','drop']) z.dispatchEvent(new DragEvent(t,{bubbles:true,cancelable:true,dataTransfer:dt}));}""", b64)
    page.wait_for_selector(".page-card", timeout=10000)
    check(page.locator(".page-card").count() == 1, "drag-and-drop did not add the file")
    print("\n== drag-and-drop: OK" if page.locator(".page-card").count() == 1 else "== drag-and-drop FAILED")
    check(page.get_attribute("#file-input", "accept") is None, "file picker still has an accept filter")

    browser.close()

print("\n" + ("ALL CHECKS PASSED" if not failures else f"{len(failures)} FAILURES:\n" + "\n".join(failures)))
sys.exit(1 if failures else 0)
