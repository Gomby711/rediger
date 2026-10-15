import qrcode from "qrcode-generator";
import { canvasBlob } from "./util";

/** A QR code for some text, as an SVG string, with a quiet zone around it. */
export function qrSvg(text: string, fg = "#000", bg = "#fff"): string {
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  const n = q.getModuleCount(), pad = 3, size = n + pad * 2;
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + pad} ${y + pad}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="${bg}"/><path d="${d}" fill="${fg}"/></svg>`;
}
/** The same code as a PNG at a given width. */
export async function qrPng(text: string, px = 1024): Promise<Blob> {
  const svg = qrSvg(text);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = c.height = px;
  const g = c.getContext("2d")!;
  g.imageSmoothingEnabled = false;
  g.drawImage(img, 0, 0, px, px);
  return canvasBlob(c, "png");
}
