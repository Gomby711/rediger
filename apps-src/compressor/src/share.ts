import { showToast } from "./toast";

/** Copies an encoded image to the clipboard. Browsers only accept PNG there, so it's re-encoded losslessly from the decoded pixels. */
export async function copyImageToClipboard(buffer: ArrayBuffer, mimeType: string) {
  try {
    const bitmap = await createImageBitmap(new Blob([buffer], { type: mimeType }));
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
    const png = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("toBlob failed"))), "image/png"));
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    showToast("Copied to clipboard", "check");
  } catch (err) {
    console.error(err);
    showToast("Clipboard blocked by the browser", "close");
  }
}

/**
 * Lets the user drag the result straight out of the app into a folder, an email or an upload field.
 * Uses Chrome's `DownloadURL` drag type; other browsers simply ignore the drag and the button still works.
 */
export function makeDragOut(el: HTMLElement, get: () => { url: string; name: string; mime: string } | null) {
  el.draggable = true;
  el.addEventListener("dragstart", (e) => {
    const file = get();
    if (!file || !e.dataTransfer) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.effectAllowed = "copy";
    e.dataTransfer.setData("DownloadURL", `${file.mime}:${file.name}:${file.url}`);
    el.classList.add("dragging-out");
  });
  el.addEventListener("dragend", () => el.classList.remove("dragging-out"));
}

/* ---------- Preset export / import ---------- */

export interface PresetFile {
  app: "compressor";
  kind: "image" | "video";
  version: 1;
  settings: Record<string, unknown>;
}

export function exportPreset(kind: PresetFile["kind"], settings: Record<string, unknown>) {
  const data: PresetFile = { app: "compressor", kind, version: 1, settings };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `compressor-${kind}-preset.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  showToast("Preset exported", "check");
}

export function importPreset(kind: PresetFile["kind"]): Promise<Record<string, unknown> | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      try {
        const parsed = JSON.parse(await file.text()) as PresetFile;
        if (!["compressor", "pluh"].includes(parsed.app as string) || parsed.kind !== kind || typeof parsed.settings !== "object") throw new Error("wrong preset");
        showToast("Preset imported", "check");
        resolve(parsed.settings);
      } catch {
        showToast(`Not a ${__APP_NAME__} ${kind} preset`, "close");
        resolve(null);
      }
    };
    input.click();
  });
}
