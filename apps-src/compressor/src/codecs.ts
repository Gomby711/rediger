export type CodecId = "mozjpeg" | "oxipng" | "webp" | "browser-jpeg" | "browser-png" | "browser-webp";

export interface CodecOption {
  id: CodecId;
  label: string;
  /** file extension used for the downloaded file */
  extension: string;
  mimeType: string;
  /** true = uses a real wasm codec (jSquash); false = native canvas.toBlob */
  wasm: boolean;
  /** true = the "quality" control is an effort/level (0-6) rather than a 0-100 quality */
  isLevelBased: boolean;
}

export const CODECS: CodecOption[] = [
  { id: "mozjpeg", label: "MozJPEG", extension: "jpg", mimeType: "image/jpeg", wasm: true, isLevelBased: false },
  { id: "oxipng", label: "OxiPNG", extension: "png", mimeType: "image/png", wasm: true, isLevelBased: true },
  { id: "webp", label: "WebP", extension: "webp", mimeType: "image/webp", wasm: true, isLevelBased: false },
  { id: "browser-jpeg", label: "Browser JPEG", extension: "jpg", mimeType: "image/jpeg", wasm: false, isLevelBased: false },
  { id: "browser-png", label: "Browser PNG", extension: "png", mimeType: "image/png", wasm: false, isLevelBased: false },
  { id: "browser-webp", label: "Browser WebP", extension: "webp", mimeType: "image/webp", wasm: false, isLevelBased: false },
];

export function getCodec(id: CodecId): CodecOption {
  const codec = CODECS.find((c) => c.id === id);
  if (!codec) throw new Error(`Unknown codec ${id}`);
  return codec;
}

// --- Advanced settings ------------------------------------------------
// These mirror the real encoder option structs the wasm codecs accept
// (the same ones Squoosh's own Options panel exposes), not invented UI.

export type AdvancedFieldSpec =
  | { key: string; label: string; type: "boolean"; default: boolean }
  | { key: string; label: string; type: "select"; options: { value: number; label: string }[]; default: number };

export const ADVANCED_FIELDS: Partial<Record<CodecId, AdvancedFieldSpec[]>> = {
  mozjpeg: [
    { key: "progressive", label: "Progressive", type: "boolean", default: true },
    { key: "baseline", label: "Baseline", type: "boolean", default: false },
    { key: "arithmetic", label: "Arithmetic coding", type: "boolean", default: false },
    { key: "optimize_coding", label: "Optimize Huffman tables", type: "boolean", default: true },
    {
      key: "chroma_subsample",
      label: "Chroma subsampling",
      type: "select",
      options: [
        { value: 1, label: "4:4:4 (best quality)" },
        { value: 2, label: "4:2:0 (smaller file)" },
      ],
      default: 2,
    },
  ],
  webp: [
    { key: "lossless", label: "Lossless", type: "boolean", default: false },
    { key: "use_sharp_yuv", label: "Sharp YUV", type: "boolean", default: false },
    {
      key: "method",
      label: "Encoding method (slower = smaller)",
      type: "select",
      options: [0, 1, 2, 3, 4, 5, 6].map((v) => ({ value: v, label: String(v) })),
      default: 4,
    },
  ],
  oxipng: [
    { key: "interlace", label: "Interlacing", type: "boolean", default: false },
    { key: "optimiseAlpha", label: "Optimize alpha channel", type: "boolean", default: true },
  ],
};

export type AdvancedOptions = Record<string, number | boolean>;

export function defaultAdvancedOptions(codecId: CodecId): AdvancedOptions {
  const fields = ADVANCED_FIELDS[codecId] ?? [];
  const opts: AdvancedOptions = {};
  for (const field of fields) opts[field.key] = field.default;
  return opts;
}

interface CompressResult {
  buffer: ArrayBuffer;
  mimeType: string;
}

/**
 * Runs the real jSquash/WASM codecs (the same builds Squoosh itself ships)
 * for mozjpeg/oxipng/webp, or falls back to native canvas.toBlob for the
 * "Browser" options, which is how Squoosh's own "Browser" codec works too.
 */
export async function compress(
  imageData: ImageData,
  codecId: CodecId,
  quality: number,
  advanced: AdvancedOptions = {},
): Promise<CompressResult> {
  const codec = getCodec(codecId);

  if (!codec.wasm) {
    return compressWithCanvas(imageData, codec.mimeType, quality / 100);
  }

  switch (codecId) {
    case "mozjpeg": {
      const { default: encode } = await import("@jsquash/jpeg/encode");
      const buffer = await encode(imageData, { quality, ...advanced } as any);
      return { buffer, mimeType: codec.mimeType };
    }
    case "webp": {
      const { default: encode } = await import("@jsquash/webp/encode");
      const buffer = await encode(imageData, { quality, ...advanced } as any);
      return { buffer, mimeType: codec.mimeType };
    }
    case "oxipng": {
      const { default: encodePng } = await import("@jsquash/png/encode");
      const { default: optimise } = await import("@jsquash/oxipng/optimise");
      const rawPng = await encodePng(imageData);
      // quality (0-100) is mapped to oxipng's effort level (0-6, higher = smaller/slower)
      const level = Math.round((quality / 100) * 6);
      const buffer = await optimise(rawPng, { level, ...advanced } as any);
      return { buffer, mimeType: codec.mimeType };
    }
    default:
      throw new Error(`Unhandled codec ${codecId}`);
  }
}

function compressWithCanvas(imageData: ImageData, mimeType: string, quality: number): Promise<CompressResult> {
  const canvas = document.createElement("canvas");
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  const ctx = canvas.getContext("2d")!;
  ctx.putImageData(imageData, 0, 0);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) return reject(new Error("canvas.toBlob failed"));
        resolve({ buffer: await blob.arrayBuffer(), mimeType });
      },
      mimeType,
      quality,
    );
  });
}
