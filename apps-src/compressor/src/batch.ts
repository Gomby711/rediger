import { compress, getCodec, type CodecId } from "./codecs";
import { icons } from "./icons";
import { formatBytes, recordSaving } from "./stats";
import { showToast } from "./toast";
import { buildZip } from "./zip";
import { isVideoFile, VIDEO_PRESETS, settingsFromPreset, probeVideo, type VideoPresetId } from "./video";

interface Row {
  file: File;
  status: "queued" | "working" | "done" | "error";
  progress: number;
  outName: string;
  data: Uint8Array | null;
  message: string;
}

const IMAGE_CODECS: CodecId[] = ["mozjpeg", "webp", "oxipng"];

async function imageToData(file: File): Promise<ImageData> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0);
  return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
}

export function renderBatch(app: HTMLElement, files: File[], onClose: () => void) {
  const rows: Row[] = files.map((file) => ({ file, status: "queued", progress: 0, outName: "", data: null, message: "" }));
  let codec: CodecId = "mozjpeg";
  let quality = 75;
  let videoPreset: VideoPresetId = "web-720";
  let running = false;
  let cancel = false;
  let activeCancel: (() => Promise<void>) | null = null;

  app.innerHTML = `
    <div class="batch">
      <button class="close-btn icon-btn" id="batch-close" title="Close">${icons.close}</button>
      <div class="batch-card">
        <div class="batch-head">
          <div>
            <h2>Batch compress</h2>
            <p id="batch-summary"></p>
          </div>
          <div class="batch-controls">
            <label>Images<select id="b-codec">${IMAGE_CODECS.map((c) => `<option value="${c}">${getCodec(c).label}</option>`).join("")}</select></label>
            <label class="b-quality">Quality <b id="b-q-val">75</b><input type="range" id="b-quality" min="1" max="100" value="75" /></label>
            <label>Videos<select id="b-video">${VIDEO_PRESETS.filter((p) => p.id !== "custom")
              .map((p) => `<option value="${p.id}">${p.label}</option>`)
              .join("")}</select></label>
          </div>
        </div>
        <div class="batch-belt" id="batch-belt">
          <div class="belt-track" id="belt-track">${Array.from({ length: 20 }, () => "▷ ").join("")}${Array.from({ length: 20 }, () => "▷ ").join("")}</div>
          <span class="belt-stamp" id="belt-stamp">📦</span>
        </div>
        <div class="batch-list" id="batch-list"></div>
        <div class="batch-foot">
          <button class="compress-btn shine-sweep" id="batch-run">Compress all</button>
          <button class="compress-btn secondary" id="batch-zip" disabled>Download .zip</button>
        </div>
      </div>
    </div>
  `;

  const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
  const list = $<HTMLDivElement>("#batch-list");
  const runBtn = $<HTMLButtonElement>("#batch-run");
  const zipBtn = $<HTMLButtonElement>("#batch-zip");

  const paint = (completedIndex?: number) => {
    const done = rows.filter((r) => r.status === "done");
    const savings = done.map((r) => (r.data ? (1 - r.data.length / r.file.size) : 0));
    const bestSaving = savings.length > 0 ? Math.max(...savings) : 0;

    list.innerHTML = rows
      .map((r, i) => {
        const saved = r.data ? Math.round((1 - r.data.length / r.file.size) * 1000) / 10 : 0;
        const thisSaving = r.data ? (1 - r.data.length / r.file.size) : 0;
        const sparkline = r.status === "done" && r.data ? (() => {
          const ratio = bestSaving > 0 ? thisSaving / bestSaving : 0;
          const isBest = Math.abs(thisSaving - bestSaving) < 0.001;
          const heights = [0.3, 0.5, 0.7, 0.85, 1].map(h => Math.max(2, Math.round(h * ratio * 14)));
          return `<span class="batch-sparkline">${heights.map(h => `<span style="height:${h}px;background:${isBest ? "#5cf29a" : "#3fd681"}"></span>`).join("")}</span>`;
        })() : "";
        return `
        <div class="batch-row ${r.status}" data-i="${i}">
          <div class="batch-name" title="${r.file.name}">${isVideoFile(r.file) ? "🎞" : "🖼"} ${r.file.name}</div>
          <div class="batch-bar"><span style="transform:scaleX(${r.status === "done" ? 1 : r.progress})"></span></div>
          <div class="batch-size">${
            r.status === "done" && r.data
              ? `${formatBytes(r.file.size)} → <b>${formatBytes(r.data.length)}</b> <em class="${saved < 0 ? "grew" : ""}">${saved >= 0 ? "↓" : "↑"}${Math.abs(saved).toFixed(1)}%</em>${sparkline}`
              : r.status === "error"
                ? `<em class="grew">${r.message}</em>`
                : formatBytes(r.file.size)
          }</div>
        </div>`;
      })
      .join("");
    const before = done.reduce((n, r) => n + r.file.size, 0);
    const after = done.reduce((n, r) => n + (r.data?.length ?? 0), 0);
    $("#batch-summary").textContent = done.length
      ? `${done.length}/${rows.length} done · ${formatBytes(before)} → ${formatBytes(after)} (saved ${formatBytes(Math.max(0, before - after))})`
      : `${rows.length} files ready`;
    zipBtn.disabled = done.length === 0;

    if (completedIndex !== undefined) {
      const stamp = document.querySelector<HTMLElement>("#belt-stamp");
      if (stamp) {
        stamp.classList.remove("bounce");
        void stamp.offsetWidth;
        stamp.classList.add("bounce");
      }
    }
  };
  paint();

  const updateRow = (i: number) => {
    const el = list.querySelector<HTMLElement>(`[data-i="${i}"] .batch-bar span`);
    if (el) el.style.transform = `scaleX(${rows[i].progress})`;
  };

  $<HTMLSelectElement>("#b-codec").addEventListener("change", (e) => (codec = (e.target as HTMLSelectElement).value as CodecId));
  $<HTMLSelectElement>("#b-video").addEventListener("change", (e) => (videoPreset = (e.target as HTMLSelectElement).value as VideoPresetId));
  $<HTMLInputElement>("#b-quality").addEventListener("input", (e) => {
    quality = Number((e.target as HTMLInputElement).value);
    $("#b-q-val").textContent = String(quality);
  });

  const usedNames = new Set<string>();
  const uniqueName = (name: string) => {
    let out = name;
    let n = 2;
    while (usedNames.has(out)) out = name.replace(/(\.[^.]+)$/, `-${n++}$1`);
    usedNames.add(out);
    return out;
  };

  runBtn.addEventListener("click", async () => {
    if (running) {
      cancel = true;
      await activeCancel?.();
      return;
    }
    running = true;
    cancel = false;
    runBtn.textContent = "Cancel";
    usedNames.clear();
    for (let i = 0; i < rows.length; i++) {
      if (cancel) break;
      const r = rows[i];
      r.status = "working";
      r.progress = 0.02;
      paint();
      try {
        const base = r.file.name.replace(/\.[^.]+$/, "");
        if (isVideoFile(r.file)) {
          const { compressVideo } = await import("./video");
          const info = await probeVideo(r.file);
          const job = compressVideo(r.file, info, settingsFromPreset(videoPreset), (p) => {
            r.progress = p;
            updateRow(i);
          });
          activeCancel = job.cancel;
          const { blob } = await job.promise;
          r.data = new Uint8Array(await blob.arrayBuffer());
          r.outName = uniqueName(`${base}-compressed.mp4`);
        } else {
          const data = await imageToData(r.file);
          r.progress = 0.4;
          updateRow(i);
          const { buffer } = await compress(data, codec, quality);
          r.data = new Uint8Array(buffer);
          r.outName = uniqueName(`${base}.${getCodec(codec).extension}`);
        }
        r.status = "done";
        recordSaving(r.file.size - r.data.length);
      } catch (err) {
        r.status = "error";
        r.message = cancel ? "canceled" : err instanceof Error ? err.message : "failed";
      } finally {
        activeCancel = null;
      }
      paint(i);
    }
    running = false;
    runBtn.textContent = "Compress again";
    if (!cancel) showToast("Batch finished", "check");
  });

  zipBtn.addEventListener("click", () => {
    const entries = rows.filter((r) => r.data).map((r) => ({ name: r.outName, data: r.data! }));
    const url = URL.createObjectURL(buildZip(entries));
    const a = document.createElement("a");
    a.href = url;
    a.download = "compressed.zip";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast(`Zipped ${entries.length} files`, "download");
  });

  $("#batch-close").addEventListener("click", async () => {
    cancel = true;
    await activeCancel?.();
    onClose();
  });
}
