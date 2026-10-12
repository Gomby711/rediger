// Detects the real format from the file's first bytes — never from the extension,
// which can be missing, uppercase, or wrong.

import { inspectTiff, type ImageInfo } from "./tiff";
import { inspectPng } from "./png";
import { inspectJpegFile } from "./jpegsrc";

export async function sniffFormat(file: Blob): Promise<"tiff" | "png" | "jpeg" | null> {
  const b = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if ((b[0] === 0x49 && b[1] === 0x49 && (b[2] === 42 || b[2] === 43) && b[3] === 0) ||
      (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0 && (b[3] === 42 || b[3] === 43))) return "tiff";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  return null;
}

export async function inspectImage(file: Blob): Promise<ImageInfo> {
  const fmt = await sniffFormat(file);
  if (fmt === "tiff") return inspectTiff(file);
  if (fmt === "png") return inspectPng(file);
  if (fmt === "jpeg") return inspectJpegFile(file);
  const b = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (b[0] === 0x38 && b[1] === 0x42 && b[2] === 0x50 && b[3] === 0x53) throw new Error("This is a Photoshop document (PSD/PSB), not an image export. In Photoshop use File → Save a Copy → TIFF (or PNG/JPEG), then drop that file here.");
  throw new Error("Not a TIFF, PNG or JPEG file.");
}
