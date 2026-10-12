// TIFF inspection — the browser equivalent of CLAUDE.md §1:
//   tifffile.TiffFile(path).pages[0] → pixel dimensions, DPI, bit depth,
//   ImageSourceData (tag 37724) presence.
// Only the first IFD (page 0) is used, same as the reference pipeline.

export const TAG = {
  NewSubfileType: 254,
  ImageWidth: 256,
  ImageLength: 257,
  BitsPerSample: 258,
  Compression: 259,
  Photometric: 262,
  FillOrder: 266,
  StripOffsets: 273,
  Orientation: 274,
  SamplesPerPixel: 277,
  RowsPerStrip: 278,
  StripByteCounts: 279,
  XResolution: 282,
  YResolution: 283,
  PlanarConfig: 284,
  ResolutionUnit: 296,
  Software: 305,
  DateTime: 306,
  Predictor: 317,
  ColorMap: 320,
  TileWidth: 322,
  TileLength: 323,
  TileOffsets: 324,
  TileByteCounts: 325,
  InkSet: 332,
  ExtraSamples: 338,
  SampleFormat: 339,
  ICCProfile: 34675,
  ImageSourceData: 37724,
} as const;

export const COMPRESSION_NAMES: Record<number, string> = {
  1: "None",
  2: "CCITT RLE",
  3: "CCITT G3",
  4: "CCITT G4",
  5: "LZW",
  6: "Old JPEG",
  7: "JPEG",
  8: "ZIP (Deflate)",
  32773: "PackBits",
  32946: "ZIP (Deflate)",
  34712: "JPEG 2000",
  50000: "ZSTD",
  50001: "WebP",
};

const SUPPORTED_COMPRESSION = new Set([1, 5, 8, 32773, 32946]);

export type ColorModel = "gray" | "rgb" | "cmyk";

export type SourceFormat = "tiff" | "png" | "jpeg";

export interface PngLayout {
  colorType: number;
  bitDepth: number;
  /** Bytes per source scanline (without the filter byte). */
  rawRowBytes: number;
  /** Bytes per complete pixel for PNG filtering (min 1). */
  filterBpp: number;
  /** RGB palette for color type 3. */
  palette: Uint8Array | null;
  /** File byte ranges of the IDAT chunk payloads, in order. */
  idat: [number, number][];
}

export interface JpegLayout {
  /** Adobe APP14 marker present (CMYK data stored inverted, as Photoshop writes it). */
  adobe: boolean;
  progressive: boolean;
}

/** Inspection result for any supported source image (TIFF, PNG or JPEG). */
export interface TiffInfo {
  format: SourceFormat;
  png?: PngLayout;
  jpeg?: JpegLayout;
  littleEndian: boolean;
  bigTiff: boolean;
  width: number;
  height: number;
  bitsPerSample: number;
  samplesPerPixel: number;
  photometric: number;
  /** Color model of the channels that go into the PDF. */
  colorModel: ColorModel | null;
  /** Number of color channels (1, 3, 4); the rest of samplesPerPixel are extra samples. */
  colorChannels: number;
  extraSamples: number[];
  /** True when an extra sample is real transparency (associated/unassociated alpha). */
  hasAlpha: boolean;
  compression: number;
  compressionName: string;
  predictor: number;
  planar: number;
  sampleFormat: number;
  fillOrder: number;
  orientation: number;
  /** Strip or tile layout. */
  tiled: boolean;
  segWidth: number;
  segHeight: number;
  offsets: number[];
  byteCounts: number[];
  dpiX: number | null;
  dpiY: number | null;
  resolutionUnit: number;
  hasImageSourceData: boolean;
  imageSourceDataBytes: number;
  icc: Uint8Array | null;
  software: string;
  dateTime: string;
  multiPage: boolean;
  /** Blocking problems: the file can't be built until these are resolved. */
  errors: string[];
  /** Non-blocking notes surfaced to the user. */
  warnings: string[];
}

interface Entry {
  tag: number;
  type: number;
  count: number;
  /** Absolute file offset of the value bytes. */
  valueOffset: number;
  /** Inline value bytes when they fit in the entry. */
  inline: Uint8Array | null;
}

const TYPE_SIZE: Record<number, number> = {
  1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 13: 4, 16: 8, 17: 8, 18: 8,
};

async function readBytes(file: Blob, offset: number, length: number): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(offset, offset + length).arrayBuffer());
}

class Reader {
  private dv: DataView;
  constructor(private bytes: Uint8Array, private le: boolean) {
    this.dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  u8(o: number) { return this.bytes[o]; }
  u16(o: number) { return this.dv.getUint16(o, this.le); }
  u32(o: number) { return this.dv.getUint32(o, this.le); }
  u64(o: number) { return Number(this.dv.getBigUint64(o, this.le)); }
  i8(o: number) { return this.dv.getInt8(o); }
  i16(o: number) { return this.dv.getInt16(o, this.le); }
  i32(o: number) { return this.dv.getInt32(o, this.le); }
  i64(o: number) { return Number(this.dv.getBigInt64(o, this.le)); }
  f32(o: number) { return this.dv.getFloat32(o, this.le); }
  f64(o: number) { return this.dv.getFloat64(o, this.le); }
}

async function entryBytes(file: Blob, e: Entry): Promise<Uint8Array> {
  if (e.inline) return e.inline;
  return readBytes(file, e.valueOffset, e.count * (TYPE_SIZE[e.type] ?? 1));
}

async function entryNumbers(file: Blob, e: Entry, le: boolean): Promise<number[]> {
  const bytes = await entryBytes(file, e);
  const r = new Reader(bytes, le);
  const out: number[] = new Array(e.count);
  const size = TYPE_SIZE[e.type] ?? 1;
  for (let i = 0; i < e.count; i++) {
    const o = i * size;
    switch (e.type) {
      case 1: case 7: out[i] = r.u8(o); break;
      case 6: out[i] = r.i8(o); break;
      case 3: out[i] = r.u16(o); break;
      case 8: out[i] = r.i16(o); break;
      case 4: case 13: out[i] = r.u32(o); break;
      case 9: out[i] = r.i32(o); break;
      case 5: { const d = r.u32(o + 4); out[i] = d === 0 ? 0 : r.u32(o) / d; break; }
      case 10: { const d = r.i32(o + 4); out[i] = d === 0 ? 0 : r.i32(o) / d; break; }
      case 11: out[i] = r.f32(o); break;
      case 12: out[i] = r.f64(o); break;
      case 16: case 18: out[i] = r.u64(o); break;
      case 17: out[i] = r.i64(o); break;
      default: out[i] = r.u8(o);
    }
  }
  return out;
}

async function entryString(file: Blob, e: Entry): Promise<string> {
  const bytes = await entryBytes(file, e);
  let end = bytes.indexOf(0);
  if (end < 0) end = bytes.length;
  return new TextDecoder("latin1").decode(bytes.subarray(0, end)).trim();
}

export async function inspectTiff(file: Blob): Promise<TiffInfo> {
  const head = await readBytes(file, 0, 16);
  if (head.length < 8) throw new Error("File is too small to be a TIFF.");
  const order = String.fromCharCode(head[0], head[1]);
  if (order !== "II" && order !== "MM") throw new Error("Not a TIFF file (missing II/MM byte-order mark).");
  const le = order === "II";
  const hr = new Reader(head, le);
  const magic = hr.u16(2);
  let bigTiff = false;
  let ifdOffset: number;
  if (magic === 42) {
    ifdOffset = hr.u32(4);
  } else if (magic === 43) {
    bigTiff = true;
    if (hr.u16(4) !== 8) throw new Error("Unsupported BigTIFF offset size.");
    ifdOffset = hr.u64(8);
  } else {
    throw new Error(`Not a TIFF file (magic number ${magic}).`);
  }

  // Read the IFD entry table.
  const countBytes = await readBytes(file, ifdOffset, bigTiff ? 8 : 2);
  const cr = new Reader(countBytes, le);
  const n = bigTiff ? cr.u64(0) : cr.u16(0);
  const entrySize = bigTiff ? 20 : 12;
  const tableStart = ifdOffset + (bigTiff ? 8 : 2);
  const table = await readBytes(file, tableStart, n * entrySize + (bigTiff ? 8 : 4));
  const tr = new Reader(table, le);
  const entries = new Map<number, Entry>();
  const inlineCap = bigTiff ? 8 : 4;
  for (let i = 0; i < n; i++) {
    const o = i * entrySize;
    const tag = tr.u16(o);
    const type = tr.u16(o + 2);
    const count = bigTiff ? tr.u64(o + 4) : tr.u32(o + 4);
    const valOff = o + (bigTiff ? 12 : 8);
    const total = count * (TYPE_SIZE[type] ?? 1);
    const e: Entry = { tag, type, count, valueOffset: 0, inline: null };
    if (total <= inlineCap) e.inline = table.slice(valOff, valOff + total);
    else e.valueOffset = bigTiff ? tr.u64(valOff) : tr.u32(valOff);
    entries.set(tag, e);
  }
  const nextIfd = bigTiff ? tr.u64(n * entrySize) : tr.u32(n * entrySize);

  const nums = async (tag: number): Promise<number[] | null> => {
    const e = entries.get(tag);
    return e ? entryNumbers(file, e, le) : null;
  };
  const num = async (tag: number, dflt: number): Promise<number> => {
    const v = await nums(tag);
    return v && v.length ? v[0] : dflt;
  };
  const str = async (tag: number): Promise<string> => {
    const e = entries.get(tag);
    return e ? entryString(file, e) : "";
  };

  const errors: string[] = [];
  const warnings: string[] = [];

  const width = await num(TAG.ImageWidth, 0);
  const height = await num(TAG.ImageLength, 0);
  const spp = await num(TAG.SamplesPerPixel, 1);
  const bpsArr = (await nums(TAG.BitsPerSample)) ?? [1];
  const bps = bpsArr[0];
  if (bpsArr.some((b) => b !== bps)) errors.push(`Mixed bits per sample (${bpsArr.join(", ")}) is not supported.`);
  const compression = await num(TAG.Compression, 1);
  const photometric = await num(TAG.Photometric, spp >= 3 ? 2 : 1);
  const predictor = await num(TAG.Predictor, 1);
  const planar = await num(TAG.PlanarConfig, 1);
  const sampleFormat = (await nums(TAG.SampleFormat))?.[0] ?? 1;
  const fillOrder = await num(TAG.FillOrder, 1);
  const orientation = await num(TAG.Orientation, 1);
  const extraSamples = (await nums(TAG.ExtraSamples)) ?? [];
  const resolutionUnit = await num(TAG.ResolutionUnit, 2);
  const xres = (await nums(TAG.XResolution))?.[0] ?? null;
  const yres = (await nums(TAG.YResolution))?.[0] ?? null;

  const tiled = entries.has(TAG.TileWidth);
  let segWidth = width;
  let segHeight = height;
  let offsets: number[] = [];
  let byteCounts: number[] = [];
  if (tiled) {
    segWidth = await num(TAG.TileWidth, 0);
    segHeight = await num(TAG.TileLength, 0);
    offsets = (await nums(TAG.TileOffsets)) ?? [];
    byteCounts = (await nums(TAG.TileByteCounts)) ?? [];
  } else {
    segHeight = Math.min(await num(TAG.RowsPerStrip, height), height) || height;
    offsets = (await nums(TAG.StripOffsets)) ?? [];
    byteCounts = (await nums(TAG.StripByteCounts)) ?? [];
  }

  let icc: Uint8Array | null = null;
  const iccEntry = entries.get(TAG.ICCProfile);
  if (iccEntry && iccEntry.count > 128 && iccEntry.count < 16 * 1024 * 1024) icc = await entryBytes(file, iccEntry);

  const isd = entries.get(TAG.ImageSourceData);

  // DPI: XResolution/YResolution in ResolutionUnit (2 = inch, 3 = cm).
  let dpiX: number | null = null;
  let dpiY: number | null = null;
  if (xres && xres > 0 && resolutionUnit !== 1) {
    const f = resolutionUnit === 3 ? 2.54 : 1;
    dpiX = xres * f;
    dpiY = (yres && yres > 0 ? yres : xres) * f;
  }

  // Color model.
  let colorModel: ColorModel | null = null;
  let colorChannels = 0;
  if (photometric === 0 || photometric === 1) { colorModel = "gray"; colorChannels = 1; }
  else if (photometric === 2) { colorModel = "rgb"; colorChannels = 3; }
  else if (photometric === 5) {
    const inkSet = await num(TAG.InkSet, 1);
    if (inkSet !== 1) errors.push("Separated (non-CMYK ink set) TIFFs are not supported.");
    colorModel = "cmyk"; colorChannels = 4;
  } else if (photometric === 3) errors.push("Indexed (palette) color TIFFs are not supported — convert to RGB in Photoshop (Image → Mode → RGB Color) and re-export.");
  else if (photometric === 6) errors.push("YCbCr TIFFs (usually JPEG-compressed) are not supported — re-save with LZW, ZIP or no compression.");
  else if (photometric === 8 || photometric === 9 || photometric === 10) errors.push("Lab color TIFFs are not supported — convert to RGB or CMYK in Photoshop and re-export.");
  else errors.push(`Unsupported photometric interpretation (${photometric}).`);

  if (colorModel && spp < colorChannels) errors.push(`File has ${spp} samples per pixel but ${colorModel.toUpperCase()} needs ${colorChannels}.`);

  // Extra samples beyond the color channels: 0 = unspecified (extra Photoshop channels),
  // 1 = associated alpha, 2 = unassociated alpha (transparency).
  let hasAlpha = false;
  const nExtra = Math.max(0, spp - colorChannels);
  if (colorModel && nExtra > 0) {
    for (let i = 0; i < nExtra; i++) if ((extraSamples[i] ?? 0) !== 0) hasAlpha = true;
    if (!hasAlpha) warnings.push(`${nExtra} extra channel${nExtra > 1 ? "s" : ""} (e.g. saved alpha/spot channels) will not be included — PDFs only carry the ${colorModel.toUpperCase()} color channels.`);
  }

  if (!SUPPORTED_COMPRESSION.has(compression)) {
    const name = COMPRESSION_NAMES[compression] ?? `code ${compression}`;
    errors.push(`${name} compression is not supported — re-save from Photoshop with LZW, ZIP or None (all lossless).`);
  }
  if (predictor !== 1 && predictor !== 2) errors.push(`Predictor ${predictor} (floating point) is not supported.`);
  if (predictor === 2 && bps !== 8 && bps !== 16) errors.push(`Horizontal predictor with ${bps}-bit samples is not supported.`);
  if (sampleFormat !== 1) errors.push("Floating-point or signed samples (e.g. 32-bit HDR) are not supported — convert to 8 or 16 bits/channel.");
  if (![1, 8, 16].includes(bps)) errors.push(`${bps}-bit samples are not supported (8 and 16 bits/channel are).`);
  if (bps === 1 && (colorModel !== "gray" || spp !== 1 || tiled)) errors.push("1-bit images are only supported as single-channel, stripped bitmaps.");
  if (fillOrder !== 1) errors.push("Reversed bit fill order is not supported.");
  if (planar !== 1 && planar !== 2) errors.push(`Unknown planar configuration ${planar}.`);
  if (!width || !height) errors.push("Missing image dimensions.");
  const segsAcross = Math.ceil(width / (segWidth || 1));
  const segsDown = Math.ceil(height / (segHeight || 1));
  const expectedSegs = segsAcross * segsDown * (planar === 2 ? spp : 1);
  if (!segWidth || !segHeight || offsets.length < expectedSegs || byteCounts.length < expectedSegs) {
    errors.push("Strip/tile tables are missing or truncated — the file may be damaged.");
  }

  if (dpiX === null) warnings.push("No DPI stored in this file — using 96 DPI (img2pdf's default). Use “Retag DPI” to set the real print resolution.");
  else if (Math.abs(dpiX - (dpiY ?? dpiX)) > 1e-6) warnings.push(`Non-square pixels: ${fmtDpi(dpiX)} × ${fmtDpi(dpiY!)} DPI. Both are preserved.`);
  if (orientation !== 1) warnings.push(`Orientation tag is ${orientation}; pixels are placed exactly as stored (no rotation applied).`);
  if (photometric === 0) warnings.push("Stored as “white is zero” grayscale — kept as-is with an inverted /Decode, no pixel changes.");
  if (nextIfd !== 0) warnings.push("File contains more than one image (page/IFD) — only the first is used, like the reference pipeline.");

  return {
    format: "tiff",
    littleEndian: le,
    bigTiff,
    width,
    height,
    bitsPerSample: bps,
    samplesPerPixel: spp,
    photometric,
    colorModel,
    colorChannels,
    extraSamples,
    hasAlpha,
    compression,
    compressionName: COMPRESSION_NAMES[compression] ?? `code ${compression}`,
    predictor,
    planar,
    sampleFormat,
    fillOrder,
    orientation,
    tiled,
    segWidth,
    segHeight,
    offsets,
    byteCounts,
    dpiX,
    dpiY,
    resolutionUnit,
    hasImageSourceData: !!isd,
    imageSourceDataBytes: isd ? isd.count : 0,
    icc,
    software: await str(TAG.Software),
    dateTime: await str(TAG.DateTime),
    multiPage: nextIfd !== 0,
    errors,
    warnings,
  };
}

export function fmtDpi(d: number): string {
  return Number.isInteger(d) ? String(d) : d.toFixed(2);
}

export type ImageInfo = TiffInfo;
