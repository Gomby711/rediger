// Build orchestration — CLAUDE.md §2 "Decide: lossless or JPEG?" → §4 "Assemble and verify".

import { pool, CancelledError, type Job } from "./pool";
import type { TiffInfo } from "./engine/tiff";
import type { PdfColorSpace, PdfPageSpec } from "./engine/pdf";
import type { VerifiedPage } from "./engine/verify";

export interface SourcePage {
  id: string;
  file: File;
  info: TiffInfo;
}

export interface BuildSettings {
  mode: "lossless" | "target";
  /** Target mode: size cap in bytes for the whole PDF. */
  capBytes: number;
  /** DPI retag (zero-resample physical-scale trick); null = keep source DPI. */
  retagDpi: number | null;
  deepVerify: boolean;
  title: string;
}

export interface Trial {
  quality: number;
  bytes: number;
  fits: boolean;
  exact: boolean;
}

export interface PageCheck {
  label: string;
  source: string;
  pdf: string;
  ok: boolean;
}

export type PageKind = "flate" | "jpeg-original" | "jpeg-reencoded";

export interface PageReport {
  index: number;
  kind: PageKind;
  name: string;
  srcWidth: number;
  srcHeight: number;
  srcDpiX: number;
  srcDpiY: number;
  srcBits: number;
  targetDpiX: number;
  targetDpiY: number;
  sourceHash?: string;
  pdf: VerifiedPage;
  checks: PageCheck[];
  ok: boolean;
}

export interface BuildResult {
  buildId: string;
  outName: string;
  fileName: string;
  size: number;
  encoding: "lossless" | "jpeg";
  quality: number | null;
  trials: Trial[];
  losslessBytes: number | null;
  reports: PageReport[];
  ok: boolean;
  durationMs: number;
  note: string;
}

export interface BuildEvents {
  stage(key: StageKey, state: "active" | "done" | "skipped" | "error", detail?: string): void;
  pageProgress(index: number, frac: number, label: string): void;
  trial(t: Trial): void;
  log(msg: string): void;
}

export type StageKey = "lossless" | "search" | "jpeg" | "assemble" | "verify";

const DEFAULT_DPI = 96; // img2pdf's default when a file carries no resolution
const PDF_OVERHEAD_PER_PAGE = 1200;

export function targetDpi(info: TiffInfo, retag: number | null): [number, number] {
  if (retag) return [retag, retag];
  return [info.dpiX ?? DEFAULT_DPI, info.dpiY ?? info.dpiX ?? DEFAULT_DPI];
}

function colorSpaceOf(info: TiffInfo): PdfColorSpace {
  return info.colorModel === "gray" ? "DeviceGray" : info.colorModel === "cmyk" ? "DeviceCMYK" : "DeviceRGB";
}

function overhead(pages: SourcePage[]): number {
  return 2048 + pages.reduce((a, p) => a + PDF_OVERHEAD_PER_PAGE + (p.info.icc?.length ?? 0), 0);
}

export function newBuildId(): string {
  const t = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(3)), (b) => b.toString(16).padStart(2, "0")).join("");
  return `${t.getFullYear()}${p(t.getMonth() + 1)}${p(t.getDate())}-${p(t.getHours())}${p(t.getMinutes())}${p(t.getSeconds())}-${rand}`;
}

export class Build {
  private jobs = new Set<Job<unknown>>();
  private cancelled = false;
  readonly buildId = newBuildId();
  private scratch: string[] = [];

  constructor(private pages: SourcePage[], private s: BuildSettings, private ev: BuildEvents) {}

  cancel() {
    this.cancelled = true;
    for (const j of this.jobs) j.cancel();
  }

  private run<T>(type: string, args: unknown[], onProgress?: (p: any) => void): Promise<T> {
    if (this.cancelled) return Promise.reject(new CancelledError());
    const job = pool.run<T>(type, args, onProgress);
    this.jobs.add(job as Job<unknown>);
    return job.promise.finally(() => this.jobs.delete(job as Job<unknown>));
  }

  private tmp(name: string) {
    const n = `${this.buildId}-${name}`;
    this.scratch.push(n);
    return n;
  }

  async execute(): Promise<BuildResult> {
    const t0 = performance.now();
    const pages = this.pages;
    const s = this.s;
    const dpis = pages.map((p) => targetDpi(p.info, s.retagDpi));
    const trials: Trial[] = [];
    let encoding: "lossless" | "jpeg" = "lossless";
    let quality: number | null = null;
    let specs: PdfPageSpec[] = [];
    let sourceHashes: (string | undefined)[] = [];
    const kinds: PageKind[] = pages.map((p) => (p.info.format === "jpeg" ? "jpeg-original" : "flate"));
    let losslessBytes: number | null = null;
    let note = "";
    const cap = s.mode === "target" ? s.capBytes : 0;
    const ovh = overhead(pages);

    try {
      // 1. Always start lossless (CLAUDE.md core requirement 4).
      this.ev.stage("lossless", "active");
      const streamCap = cap ? Math.max(1, cap - ovh) : 0;
      const compressed = new Array(pages.length).fill(0);
      let overCap = false;
      const jobs = pages.map((p, i) => {
        const name = this.tmp(`p${i + 1}.flate`);
        return this.run<{ aborted: boolean; length?: number; hash?: string; compressed?: number }>(
          "lossless", [p.file, p.info, name, streamCap],
          (pr) => {
            compressed[i] = pr.compressed ?? compressed[i];
            this.ev.pageProgress(i, (pr.rows ?? 0) / p.info.height, "Lossless (Flate)");
            if (cap && !overCap && compressed.reduce((a, b) => a + b, 0) > streamCap) {
              overCap = true;
              this.ev.log(`Lossless output passed the ${fmtBytes(cap)} cap while encoding — stopping lossless and switching to the JPEG quality search.`);
              for (const j of this.jobs) j.cancel();
            }
          },
        ).then((r) => ({ ...r, name }));
      });
      const settled = await Promise.allSettled(jobs);
      if (this.cancelled) throw new CancelledError();
      const failed = settled.find((r) => r.status === "rejected" && !(r.reason instanceof CancelledError)) as PromiseRejectedResult | undefined;
      if (failed) throw failed.reason;
      // Fingerprints of original JPEGs (passthrough jobs usually finish even if lossless overflows the cap).
      const preHashes = settled.map((r) => (r.status === "fulfilled" ? r.value.hash : undefined));

      if (!overCap && settled.every((r) => r.status === "fulfilled" && !r.value.aborted)) {
        const res = settled.map((r) => (r as PromiseFulfilledResult<{ length?: number; hash?: string; name: string }>).value);
        losslessBytes = res.reduce((a, r) => a + (r.length ?? 0), 0) + ovh;
        if (!cap || losslessBytes <= cap) {
          specs = res.map((r, i) => this.spec(pages[i], dpis[i], r.name, r.length!, kinds[i] === "jpeg-original" ? "DCTDecode" : "FlateDecode"));
          sourceHashes = res.map((r) => r.hash);
          this.ev.stage("lossless", "done", `${fmtBytes(losslessBytes)} — fully lossless`);
          if (cap) note = `Lossless fits under your ${fmtBytes(cap)} cap, so no JPEG was used.`;
        } else {
          overCap = true;
        }
      } else {
        overCap = true;
      }

      if (overCap) {
        this.ev.stage("lossless", "done", losslessBytes ? `${fmtBytes(losslessBytes)} — over the cap` : "over the cap");
        await this.cleanup(this.scratch.splice(0));
        encoding = "jpeg";
        // Original JPEGs are never re-compressed (that would lose quality twice); only TIFF/PNG pages are.
        const reIdx = pages.map((_, i) => i).filter((i) => kinds[i] !== "jpeg-original");
        const fixed = pages.reduce((a, p, i) => a + (kinds[i] === "jpeg-original" ? p.file.size : 0), 0);
        if (!reIdx.length || fixed + ovh > cap) {
          throw new Error(`The JPEG files alone add up to ${fmtBytes(fixed + ovh)}, over your ${fmtBytes(cap)} cap. They are already compressed, and compressing them again would lose quality twice — raise the cap, or export smaller JPEGs from the original artwork.`);
        }
        const bad = reIdx.map((i) => pages[i]).find((p) => !(p.info.colorModel === "rgb" || (p.info.colorModel === "gray" && p.info.bitsPerSample >= 8)));
        if (bad) {
          throw new Error(`Lossless output is larger than your ${fmtBytes(cap)} cap, and “${bad.file.name}” is ${bad.info.colorModel?.toUpperCase()} ${bad.info.bitsPerSample}-bit, which can't be JPEG-encoded without converting its colors. Raise the cap, or convert that file to RGB in Photoshop if a JPEG is acceptable.`);
        }
        const big = reIdx.map((i) => pages[i]).find((p) => p.info.width > 65535 || p.info.height > 65535);
        if (big) throw new Error(`“${big.file.name}” is ${big.info.width}×${big.info.height}px — larger than JPEG's 65,535px limit. Raise the cap so lossless can be used.`);

        // 2. Highest quality that fits: probe downward from 100, then bisect.
        this.ev.stage("search", "active");
        const predict = async (q: number): Promise<number> => {
          const sizes = await Promise.all(reIdx.map((i) => {
            const p = pages[i];
            return this.run<{ predicted: number }>("jpegStats", [p.file, p.info, q, dpis[i]], (pr) =>
              this.ev.pageProgress(i, pr.rows / p.info.height, `Measuring quality ${q}`)).then((r) => r.predicted);
          }));
          return sizes.reduce((a, b) => a + b, 0) + fixed + ovh;
        };
        const tried = new Map<number, number>();
        const fits = async (q: number) => {
          const bytes = await predict(q);
          tried.set(q, bytes);
          const t = { quality: q, bytes, fits: bytes <= cap, exact: false };
          trials.push(t);
          this.ev.trial(t);
          return t.fits;
        };
        const probes = [100, 99, 97, 95, 92, 90, 85, 80, 75, 70, 60, 50, 40, 30, 20, 10, 5, 1];
        let lo = 0, hi = 0; // lo = highest known fit, hi = lowest known miss
        for (const q of probes) {
          if (await fits(q)) { lo = q; break; }
          hi = q;
        }
        if (!lo) throw new Error(`Even JPEG quality 1 would be ${fmtBytes(tried.get(1)!)}, over your ${fmtBytes(cap)} cap.`);
        let a = lo + 1, b = hi - 1;
        while (hi && a <= b) {
          const mid = (a + b) >> 1;
          if (await fits(mid)) { lo = mid; a = mid + 1; } else { b = mid - 1; }
        }
        this.ev.stage("search", "done", `quality ${lo}`);

        // 3. Encode at that quality; confirm the real size (step down if stuffing pushed it over).
        this.ev.stage("jpeg", "active");
        for (let q = lo; q >= 1; q--) {
          const names = pages.map((_, i) => (kinds[i] === "jpeg-original" ? "" : this.tmp(`p${i + 1}-q${q}.jpg`)));
          const lens = await Promise.all(pages.map((p, i) => kinds[i] === "jpeg-original"
            ? Promise.resolve(p.file.size)
            : this.run<{ length: number }>("jpegEncode", [p.file, p.info, q, dpis[i], names[i]], (pr) =>
              this.ev.pageProgress(i, ((pr.pass === 2 ? 1 : 0) + pr.rows / p.info.height) / 2, `JPEG q${q} · 4:4:4 · pass ${pr.pass}/2`)).then((r) => r.length)));
          const total = lens.reduce((x, y) => x + y, 0) + ovh;
          const t = { quality: q, bytes: total, fits: total <= cap, exact: true };
          trials.push(t);
          this.ev.trial(t);
          if (t.fits) {
            quality = q;
            specs = pages.map((p, i) => this.spec(p, dpis[i], names[i], lens[i], "DCTDecode"));
            reIdx.forEach((i) => (kinds[i] = "jpeg-reencoded"));
            sourceHashes = pages.map((_, i) => (kinds[i] === "jpeg-original" ? preHashes[i] : undefined));
            break;
          }
          await this.cleanup(names.filter(Boolean));
        }
        if (quality === null) throw new Error("Could not fit the PDF under the cap at any JPEG quality.");
        this.ev.stage("jpeg", "done", `quality ${quality}, 4:4:4`);
        note = `Lossless would be ${losslessBytes ? fmtBytes(losslessBytes) : `over ${fmtBytes(cap)}`}; used JPEG quality ${quality} (highest that fits), 4:4:4 chroma.`;
      }

      // 4. Assemble.
      this.ev.stage("assemble", "active");
      const outName = this.tmp("out.pdf");
      this.scratch.pop(); // keep the final PDF
      const { size } = await this.run<{ size: number }>("assemble", [specs, outName, { title: s.title, buildId: this.buildId }], (pr) =>
        this.ev.pageProgress(-1, pr.frac, "Assembling"));
      this.ev.stage("assemble", "done", fmtBytes(size));
      await this.cleanup(this.scratch.splice(0));

      // 5. Verify from the finished PDF's bytes.
      this.ev.stage("verify", "active");
      const verified = await this.run<VerifiedPage[]>("verify", [outName, s.deepVerify], (pr) =>
        this.ev.pageProgress(pr.page, pr.frac, "Verifying pixels"));
      const reports = this.compare(verified, dpis, sourceHashes, kinds);
      const ok = reports.length === pages.length && reports.every((r) => r.ok) && (!cap || size <= cap);
      this.ev.stage("verify", ok ? "done" : "error", ok ? "all checks passed" : "mismatch found");

      return {
        buildId: this.buildId,
        outName,
        fileName: `${safeName(s.title)}.pdf`,
        size,
        encoding,
        quality,
        trials,
        losslessBytes,
        reports,
        ok,
        durationMs: performance.now() - t0,
        note,
      };
    } catch (e) {
      await this.cleanup(this.scratch.splice(0));
      throw e;
    }
  }

  private spec(p: SourcePage, dpi: [number, number], name: string, length: number, filter: "FlateDecode" | "DCTDecode"): PdfPageSpec {
    const info = p.info;
    const jpeg = filter === "DCTDecode";
    const original = info.format === "jpeg";
    return {
      streamName: name,
      sourceFile: original ? p.file : undefined,
      streamLength: length,
      width: info.width,
      height: info.height,
      bitsPerComponent: jpeg ? 8 : info.bitsPerSample,
      colorSpace: colorSpaceOf(info),
      channels: info.colorChannels,
      icc: info.icc,
      filter,
      pngPredictor: !jpeg,
      invert: info.photometric === 0 || (original && info.colorModel === "cmyk" && !!info.jpeg?.adobe),
      dpiX: dpi[0],
      dpiY: dpi[1],
      rotate: original ? rotationOf(info.orientation) : 0,
    };
  }

  private compare(verified: VerifiedPage[], dpis: [number, number][], hashes: (string | undefined)[], kinds: PageKind[]): PageReport[] {
    return this.pages.map((p, i) => {
      const v = verified[i];
      const info = p.info;
      const [tx, ty] = dpis[i];
      const checks: PageCheck[] = [];
      const kind = kinds[i];
      if (!v) {
        return { index: i, kind, name: p.file.name, srcWidth: info.width, srcHeight: info.height, srcDpiX: info.dpiX ?? DEFAULT_DPI, srcDpiY: info.dpiY ?? DEFAULT_DPI, srcBits: info.bitsPerSample, targetDpiX: tx, targetDpiY: ty, pdf: v, checks: [{ label: "Page present", source: "yes", pdf: "missing", ok: false }], ok: false };
      }
      const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.005, b * 1e-6);
      checks.push({ label: "Pixel size", source: `${info.width} × ${info.height}`, pdf: `${v.width} × ${v.height}`, ok: v.width === info.width && v.height === info.height });
      checks.push({ label: "DPI", source: `${fmtD(tx)} × ${fmtD(ty)}`, pdf: `${fmtD(v.dpiX)} × ${fmtD(v.dpiY)}`, ok: near(v.dpiX, tx) && near(v.dpiY, ty) });
      checks.push({ label: "Print size", source: `${fmtIn(info.width / tx)} × ${fmtIn(info.height / ty)} in`, pdf: `${fmtIn(v.inchesW)} × ${fmtIn(v.inchesH)} in`, ok: Math.abs(v.inchesW - info.width / tx) < 0.001 && Math.abs(v.inchesH - info.height / ty) < 0.001 });
      const rot = info.format === "jpeg" ? rotationOf(info.orientation) : 0;
      if (rot || v.rotate) checks.push({ label: "Orientation", source: rot ? `turned ${rot}°` : "upright", pdf: v.rotate ? `page rotated ${v.rotate}°` : "upright", ok: (v.rotate ?? 0) === rot });
      checks.push({ label: "Fills page", source: "edge to edge", pdf: v.fillsPage ? "edge to edge" : "no", ok: v.fillsPage });
      if (kind === "jpeg-original") {
        checks.push({ label: "Encoding", source: "original JPEG", pdf: v.filter === "DCTDecode" ? "original JPEG" : v.filter, ok: v.filter === "DCTDecode" });
        checks.push({ label: "Bit depth", source: "8-bit", pdf: `${v.bitsPerComponent}-bit`, ok: v.bitsPerComponent === 8 });
        checks.push({ label: "Chroma", source: "as in your file", pdf: v.jpegSampling ?? "unknown", ok: true });
        if (hashes[i] !== undefined && v.rawHash !== undefined) {
          checks.push({ label: "Every pixel", source: "original JPEG bytes", pdf: v.rawHash === hashes[i] ? "byte-identical" : "DIFFERENT", ok: v.rawHash === hashes[i] });
        }
      } else if (kind === "flate") {
        checks.push({ label: "Encoding", source: "lossless", pdf: v.filter === "FlateDecode" ? "Flate (lossless)" : v.filter, ok: v.filter === "FlateDecode" });
        checks.push({ label: "Bit depth", source: `${info.bitsPerSample}-bit`, pdf: `${v.bitsPerComponent}-bit`, ok: v.bitsPerComponent === info.bitsPerSample });
        if (hashes[i] !== undefined && v.pixelHash !== undefined) {
          checks.push({ label: "Every pixel", source: "source samples", pdf: v.pixelHash === hashes[i] ? "identical" : "DIFFERENT", ok: v.pixelHash === hashes[i] });
        }
      } else {
        checks.push({ label: "Encoding", source: "JPEG (size cap)", pdf: v.filter === "DCTDecode" ? "JPEG (DCT)" : v.filter, ok: v.filter === "DCTDecode" });
        const sampOk = v.jpegSampling === "4:4:4" || v.jpegSampling === "grayscale (no chroma)";
        checks.push({ label: "Chroma", source: "4:4:4 required", pdf: v.jpegSampling ?? "unknown", ok: sampOk });
      }
      for (const issue of v.issues) checks.push({ label: "Issue", source: "", pdf: issue, ok: false });
      return {
        index: i, kind, name: p.file.name, srcWidth: info.width, srcHeight: info.height,
        srcDpiX: info.dpiX ?? DEFAULT_DPI, srcDpiY: info.dpiY ?? DEFAULT_DPI, srcBits: info.bitsPerSample,
        targetDpiX: tx, targetDpiY: ty, sourceHash: hashes[i], pdf: v, checks, ok: checks.every((c) => c.ok),
      };
    });
  }

  private async cleanup(names: string[]) {
    if (!names.length) return;
    try { await pool.run("remove", [names]).promise; } catch { /* best effort */ }
  }
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(n < 10 * 1024 ** 2 ? 2 : 1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

export function fmtD(n: number): string {
  return Math.abs(n - Math.round(n)) < 0.005 ? String(Math.round(n)) : n.toFixed(2);
}

export function fmtIn(n: number): string {
  return n.toFixed(3).replace(/\.?0+$/, "");
}

function safeName(s: string): string {
  return (s.trim() || "wall").replace(/[\\/:*?"<>|]+/g, "_");
}

/** EXIF orientation → PDF page /Rotate (clockwise). Mirrored orientations can't be expressed and stay 0. */
export function rotationOf(orientation: number): number {
  return orientation === 3 ? 180 : orientation === 6 ? 90 : orientation === 8 ? 270 : 0;
}
