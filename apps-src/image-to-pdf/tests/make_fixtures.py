"""Generate a matrix of TIFF variants for end-to-end testing.

Content mixes smooth gradients, noise and thin colored lines/"text" strokes —
CLAUDE.md §3: always test on text-heavy content, not just photos.
"""
import os
import sys

import numpy as np
import tifffile
from PIL import ImageCms

OUT = sys.argv[1] if len(sys.argv) > 1 else "tests/fixtures"
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)


def art(h, w, c, bits):
    y, x = np.mgrid[0:h, 0:w].astype(np.float64)
    maxv = (1 << bits) - 1
    chans = []
    for k in range(c):
        g = (x / max(w - 1, 1)) * (0.6 + 0.1 * k) + (y / max(h - 1, 1)) * (0.4 - 0.1 * k)
        g = g + 0.08 * np.sin((x + 3 * k) / 7.0) * np.cos(y / 11.0)
        chans.append(g)
    a = np.stack(chans, -1)
    a = (a - a.min()) / (a.max() - a.min() + 1e-9)
    a = (a * maxv).astype(np.uint16 if bits == 16 else np.uint8)
    # thin colored lines and blocky "glyphs"
    for i in range(0, h, 23):
        a[i, :, :] = maxv if c < 3 else np.array([maxv, 0, maxv // 3, 0][:c])
    for j in range(5, w, 37):
        a[:, j, :] = 0 if c < 3 else np.array([0, maxv, 0, maxv // 2][:c])
    for _ in range(60):
        yy, xx = rng.integers(0, max(1, h - 12)), rng.integers(0, max(1, w - 30))
        a[yy:yy + 9, xx:xx + 2, :] = rng.integers(0, maxv, c)
        a[yy:yy + 2, xx:xx + 26, :] = rng.integers(0, maxv, c)
    # some noise so compression isn't trivial
    noise = rng.integers(0, max(2, maxv // 64), a.shape)
    a = np.clip(a.astype(np.int64) + noise, 0, maxv).astype(a.dtype)
    return a


srgb = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()

cases = []

# Batch A: the common Photoshop variants.
a1 = art(900, 1400, 3, 8)
tifffile.imwrite(f"{OUT}/A_Wall_01.tif", a1, photometric="rgb", compression="lzw", predictor=2,
                 rowsperstrip=16, resolution=(150, 150), resolutionunit="inch", byteorder="<",
                 iccprofile=srgb, software="Adobe Photoshop 25.0 (test)")
a2 = art(1100, 1300, 3, 16)
tifffile.imwrite(f"{OUT}/A_Wall_02.tif", a2, photometric="rgb", compression="zlib", predictor=2,
                 rowsperstrip=8, resolution=(300, 300), resolutionunit="inch", byteorder=">")
a3 = art(700, 1000, 4, 8)
tifffile.imwrite(f"{OUT}/A_Wall_03.tif", a3, photometric="separated", compression="packbits",
                 rowsperstrip=32, resolution=(200, 200), resolutionunit="inch")
a4 = art(800, 900, 1, 16)[..., 0]
tifffile.imwrite(f"{OUT}/A_Wall_04.tif", a4, photometric="minisblack", tile=(256, 256),
                 resolution=(118.11023622047244, 118.11023622047244), resolutionunit="centimeter")
a5 = art(640, 1024, 3, 8)
tifffile.imwrite(f"{OUT}/A_Wall_05.tif", np.moveaxis(a5, -1, 0), photometric="rgb", planarconfig="separate",
                 compression="lzw", rowsperstrip=40, resolution=(120, 120), resolutionunit="inch")

# Batch B: edge cases.
b1 = art(500, 777, 3, 8)
alpha = np.full((500, 777, 1), 255, np.uint8)
alpha[:100, :100] = 0
tifffile.imwrite(f"{OUT}/B_Edge_01.tif", np.concatenate([b1, alpha], -1), photometric="rgb",
                 extrasamples=[2], compression="zlib", resolution=(100, 100), resolutionunit="inch")
b2 = art(512, 700, 3, 8)
tifffile.imwrite(f"{OUT}/B_Edge_02.tif", b2, photometric="rgb", compression="lzw", resolution=(150, 150),
                 resolutionunit="inch", extratags=[(37724, 7, 4096, bytes(4096), False)])
b3 = art(1000, 600, 3, 8)
tifffile.imwrite(f"{OUT}/B_Edge_03.tif", b3, photometric="rgb", bigtiff=True, compression="zlib", predictor=2,
                 resolution=(72, 72), resolutionunit="inch")
b4 = art(333, 555, 3, 16)
tifffile.imwrite(f"{OUT}/B_Edge_04.tif", b4, photometric="rgb", rowsperstrip=333, resolution=(240, 240),
                 resolutionunit="inch", byteorder="<")  # uncompressed, single strip
b5 = art(301, 403, 1, 8)[..., 0]
tifffile.imwrite(f"{OUT}/B_Edge_05.tif", b5, photometric="miniswhite", compression="packbits",
                 resolution=(96, 96), resolutionunit="inch")
b6 = (art(257, 389, 1, 8)[..., 0] > 128)
tifffile.imwrite(f"{OUT}/B_Edge_06.tif", b6, photometric="minisblack", compression="packbits",
                 resolution=(600, 600), resolutionunit="inch")
b7 = art(410, 610, 3, 8)
tifffile.imwrite(f"{OUT}/B_Edge_07.tif", b7, photometric="rgb", compression="lzw", predictor=2,
                 rowsperstrip=410)  # no DPI at all; one LZW strip for the whole image

# Batch C: JPEG target-size test (RGB 8 + 16 + gray).
c1 = art(1500, 2200, 3, 8)
tifffile.imwrite(f"{OUT}/C_Jpeg_01.tif", c1, photometric="rgb", compression="lzw", resolution=(150, 150), resolutionunit="inch")
c2 = art(1200, 1800, 3, 16)
tifffile.imwrite(f"{OUT}/C_Jpeg_02.tif", c2, photometric="rgb", compression="zlib", resolution=(150, 150), resolutionunit="inch")
c3 = art(900, 1300, 1, 8)[..., 0]
tifffile.imwrite(f"{OUT}/C_Jpeg_03.tif", c3, photometric="minisblack", compression="zlib", resolution=(150, 150), resolutionunit="inch")

print("wrote fixtures to", OUT)

# Batch D: PNG + JPEG sources.
import png as pypng
from PIL import Image

d1 = art(700, 1100, 3, 8)
Image.fromarray(d1, "RGB").save(f"{OUT}/D_Mixed_01.png", dpi=(150, 150), icc_profile=srgb)
d2 = art(600, 900, 4, 16)  # RGBA 16-bit via pypng, 300 dpi
w2 = pypng.Writer(width=900, height=600, bitdepth=16, greyscale=False, alpha=True,
                  x_pixels_per_unit=round(300 / 0.0254), y_pixels_per_unit=round(300 / 0.0254), unit_is_meter=True)
with open(f"{OUT}/D_Mixed_02.png", "wb") as fh:
    w2.write(fh, d2.reshape(600, 900 * 4))
d3 = Image.fromarray(art(500, 640, 3, 8), "RGB").quantize(colors=64)
d3.save(f"{OUT}/D_Mixed_03.png", dpi=(200, 200))
d4 = (art(400, 555, 1, 8)[..., 0] >> 4).astype(np.uint8)  # 4-bit gray
w4 = pypng.Writer(width=555, height=400, bitdepth=4, greyscale=True)
with open(f"{OUT}/D_Mixed_04.png", "wb") as fh:
    w4.write(fh, d4)
d5 = art(800, 1200, 3, 8)
Image.fromarray(d5, "RGB").save(f"{OUT}/D_Mixed_05.jpg", quality=92, dpi=(150, 150), subsampling=0)
d6 = art(500, 700, 4, 8)
Image.fromarray(d6, "CMYK").save(f"{OUT}/D_Mixed_06.jpeg", quality=90, dpi=(200, 200))
d7 = art(450, 650, 1, 8)[..., 0]
Image.fromarray(d7, "L").save(f"{OUT}/D_Mixed_07.JPG", quality=88, progressive=True)  # no DPI
print("wrote PNG/JPEG fixtures")

# Batch E: iPhone-style photos — HEIC (one flagged as rotated) and a sideways-flagged JPEG.
try:
    import pillow_heif
    pillow_heif.register_heif_opener()
    e1 = art(900, 1200, 3, 8)
    Image.fromarray(e1, "RGB").save(f"{OUT}/E_Phone_01.heic", quality=90)
    ex = Image.Exif(); ex[274] = 6  # "rotate 90° clockwise to display"
    Image.fromarray(art(600, 800, 3, 8), "RGB").save(f"{OUT}/E_Phone_02.heic", quality=90, exif=ex.tobytes())
    Image.fromarray(art(500, 750, 3, 8), "RGB").save(f"{OUT}/E_Phone_03.jpg", quality=92, subsampling=0, exif=ex.tobytes())
    print("wrote HEIC fixtures")
except ImportError:
    print("pillow-heif not installed: skipping HEIC fixtures")
