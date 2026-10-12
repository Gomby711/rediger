import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Conversion,
  ConversionCanceledError,
  Input,
  Mp4OutputFormat,
  Output,
  Quality,
  canEncodeVideo,
} from "mediabunny";

/**
 * In-browser video compression. The recipe mirrors the one used to shrink the
 * portfolio's project reels with ffmpeg: H.264 at a constant-quality
 * factor (CRF ~24), capped to 720p/1080p, AAC audio at ~128 kbps and the moov
 * atom moved to the front (faststart) so the file plays before it finishes
 * downloading. It runs on WebCodecs, so it is hardware-accelerated and
 * nothing is uploaded.
 */

export type ResolutionCap = "original" | "1080" | "720" | "480";
export type AudioMode = "keep" | "96" | "strip";
export type FpsCap = "original" | "30" | "24";
export type Rotation = 0 | 90 | 180 | 270;
export type CropAspect = "none" | "16:9" | "1:1" | "9:16" | "4:5";
export type EncoderMode = "fast" | "best";

export interface VideoSettings {
  preset: VideoPresetId;
  resolution: ResolutionCap;
  /** constant-quality factor, x264-style: lower = better quality, bigger file */
  crf: number;
  audio: AudioMode;
  fps: FpsCap;
  /** when > 0, ignore CRF and aim for this size in MB (bitrate budget) */
  targetMB: number;
  /** trim window in seconds; trimEnd 0 = until the end */
  trimStart: number;
  trimEnd: number;
  rotate: Rotation;
  crop: CropAspect;
  /** fast = hardware encoder where available; best = software encoder, slower, a bit more efficient */
  encoder: EncoderMode;
}

export const VIDEO_DEFAULTS = { trimStart: 0, trimEnd: 0, rotate: 0 as Rotation, crop: "none" as CropAspect, encoder: "fast" as EncoderMode };

export type VideoPresetId = "web-720" | "web-1080" | "small-480" | "under-25" | "under-10" | "custom";

export interface VideoPreset {
  id: VideoPresetId;
  label: string;
  description: string;
  settings: Omit<VideoSettings, "preset" | keyof typeof VIDEO_DEFAULTS>;
}

export const VIDEO_PRESETS: VideoPreset[] = [
  {
    id: "web-720",
    label: "Web · 720p",
    description: "CRF 24, AAC 128k — the portfolio recipe",
    settings: { resolution: "720", crf: 24, audio: "keep", fps: "original", targetMB: 0 },
  },
  {
    id: "web-1080",
    label: "Web · 1080p",
    description: "Keeps full HD, CRF 24",
    settings: { resolution: "1080", crf: 24, audio: "keep", fps: "original", targetMB: 0 },
  },
  {
    id: "small-480",
    label: "Small · 480p",
    description: "CRF 28 — tiny files for previews",
    settings: { resolution: "480", crf: 28, audio: "96", fps: "30", targetMB: 0 },
  },
  {
    id: "under-25",
    label: "Under 25 MB",
    description: "Fits Cloudflare / most upload caps",
    settings: { resolution: "original", crf: 24, audio: "keep", fps: "original", targetMB: 25 },
  },
  {
    id: "under-10",
    label: "Under 10 MB",
    description: "Email & chat friendly",
    settings: { resolution: "720", crf: 24, audio: "96", fps: "original", targetMB: 10 },
  },
  {
    id: "custom",
    label: "Custom",
    description: "Your own resolution, quality & audio",
    settings: { resolution: "original", crf: 24, audio: "keep", fps: "original", targetMB: 0 },
  },
];

export function settingsFromPreset(id: VideoPresetId): VideoSettings {
  const preset = VIDEO_PRESETS.find((p) => p.id === id)!;
  return { preset: id, ...preset.settings, ...VIDEO_DEFAULTS };
}

export function isVideoFile(file: File): boolean {
  return file.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv)$/i.test(file.name);
}

export interface VideoInfo {
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  codec: string;
  bitrate: number;
}

async function probeVideoFallback(file: File): Promise<VideoInfo> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.muted = true;
    v.preload = "metadata";
    (v as HTMLVideoElement & { playsInline: boolean }).playsInline = true;
    const cleanup = () => { try { URL.revokeObjectURL(url); } catch {} document.body.removeChild(v); };
    v.onloadedmetadata = () => {
      const info: VideoInfo = {
        duration: isFinite(v.duration) ? v.duration : 0,
        width: v.videoWidth || 640,
        height: v.videoHeight || 480,
        fps: 30,
        hasAudio: true,
        codec: "VIDEO",
        bitrate: v.duration > 0 ? (file.size * 8) / v.duration : 0,
      };
      cleanup();
      resolve(info);
    };
    v.onerror = () => { cleanup(); reject(new Error("Cannot read video metadata")); };
    v.src = url;
    v.style.cssText = "position:fixed;visibility:hidden;width:1px;height:1px;";
    document.body.appendChild(v);
  });
}

export async function probeVideo(file: File): Promise<VideoInfo> {
  try {
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    try {
      const video = await input.getPrimaryVideoTrack();
      if (!video) throw new Error("No video track found in this file");
      const audio = await input.getPrimaryAudioTrack();
      const duration = await input.computeDuration();
      const stats = await video.computePacketStats(120);
      return {
        duration,
        width: video.displayWidth,
        height: video.displayHeight,
        fps: stats.averagePacketRate || 30,
        hasAudio: !!audio,
        codec: String(video.codec ?? "video").toUpperCase(),
        bitrate: duration > 0 ? (file.size * 8) / duration : 0,
      };
    } finally {
      input.dispose();
    }
  } catch {
    return probeVideoFallback(file);
  }
}

const RES_HEIGHT: Record<Exclude<ResolutionCap, "original">, number> = { "1080": 1080, "720": 720, "480": 480 };
const AUDIO_KBPS = { keep: 128, "96": 96, strip: 0 } as const;

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** Frame size after rotation, in display pixels (the space crop operates in). */
function rotatedSize(info: VideoInfo, rotate: Rotation) {
  return rotate === 90 || rotate === 270 ? { w: info.height, h: info.width } : { w: info.width, h: info.height };
}

/** Center crop rectangle for an aspect ratio, in post-rotation display pixels. null = no crop. */
export function cropRect(info: VideoInfo, rotate: Rotation, aspect: CropAspect) {
  if (aspect === "none") return null;
  const { w, h } = rotatedSize(info, rotate);
  const [aw, ah] = aspect.split(":").map(Number);
  const target = aw / ah;
  let cw = w;
  let ch = h;
  if (w / h > target) cw = h * target;
  else ch = w / target;
  cw = Math.floor(cw / 2) * 2;
  ch = Math.floor(ch / 2) * 2;
  return { left: Math.floor((w - cw) / 4) * 2, top: Math.floor((h - ch) / 4) * 2, width: cw, height: ch };
}

/** Output dimensions after rotate + crop + resolution cap. Never upscales; always even-numbered (H.264 requirement). */
export function outputSize(info: VideoInfo, cap: ResolutionCap, rotate: Rotation = 0, aspect: CropAspect = "none"): { width: number; height: number } {
  const crop = cropRect(info, rotate, aspect);
  const base = crop ? { w: crop.width, h: crop.height } : rotatedSize(info, rotate);
  const short = Math.min(base.w, base.h);
  if (cap === "original" || short <= RES_HEIGHT[cap]) return { width: even(base.w), height: even(base.h) };
  const scale = RES_HEIGHT[cap] / short;
  return { width: even(base.w * scale), height: even(base.h * scale) };
}

/** Length of the section that will actually be encoded. */
export function trimmedDuration(info: VideoInfo, s: Pick<VideoSettings, "trimStart" | "trimEnd">): number {
  const end = s.trimEnd > 0 ? Math.min(s.trimEnd, info.duration) : info.duration;
  return Math.max(0.1, end - s.trimStart);
}

/** Video bitrate (bps) that lands a file of `duration` near `targetMB`, 6% headroom for muxing overhead. */
function budgetBitrate(duration: number, targetMB: number, audioKbps: number): number {
  const total = (targetMB * 1024 * 1024 * 8 * 0.94) / Math.max(duration, 1);
  return Math.max(120_000, Math.floor(total - audioKbps * 1000));
}

export interface VideoJob {
  promise: Promise<{ blob: Blob; usedFallback: boolean }>;
  cancel: () => Promise<void>;
}

export function compressVideo(
  file: File,
  info: VideoInfo,
  settings: VideoSettings,
  onProgress: (fraction: number) => void,
): VideoJob {
  let conversion: Conversion | null = null;
  let canceled = false;

  const promise = (async () => {
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    const target = new BufferTarget();
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });

    const { width, height } = outputSize(info, settings.resolution, settings.rotate, settings.crop);
    const crop = cropRect(info, settings.rotate, settings.crop);
    const duration = trimmedDuration(info, settings);
    const audioKbps = info.hasAudio ? AUDIO_KBPS[settings.audio] : 0;

    // Rough bitrate the CRF would land near (also the fallback if the
    // browser's encoder can't do quantizer-based rate control).
    const pixelsPerSec = width * height * Math.min(info.fps, settings.fps === "original" ? 999 : Number(settings.fps));
    const crfBitrate = Math.max(200_000, Math.round(pixelsPerSec * 0.09 * Math.pow(2, (24 - settings.crf) / 6)));

    let quality: Quality;
    if (settings.targetMB > 0) {
      quality = new Quality({ bitrate: budgetBitrate(duration, settings.targetMB, audioKbps), bitrateMode: "variable" });
    } else {
      quality = new Quality({ quantizer: settings.crf, bitrate: crfBitrate });
    }

    const hardwareAcceleration = settings.encoder === "best" ? ("prefer-software" as const) : ("no-preference" as const);
    let usedFallback = !(await canEncodeVideo("avc", { width, height, quality, hardwareAcceleration }));
    if (usedFallback && settings.targetMB === 0) {
      quality = new Quality({ bitrate: crfBitrate, bitrateMode: "variable" });
    }

    const rotated = rotatedSize(info, settings.rotate);
    const baseW = crop ? crop.width : rotated.w;
    const baseH = crop ? crop.height : rotated.h;
    const needsResize = width !== even(baseW) || height !== even(baseH);
    const trimmed = settings.trimStart > 0 || (settings.trimEnd > 0 && settings.trimEnd < info.duration - 0.05);
    conversion = await Conversion.init({
      input,
      output,
      ...(trimmed ? { trim: { start: settings.trimStart, ...(settings.trimEnd > 0 ? { end: Math.min(settings.trimEnd, info.duration) } : {}) } } : {}),
      video: {
        codec: "avc",
        quality,
        hardwareAcceleration,
        ...(settings.rotate ? { rotate: settings.rotate } : {}),
        ...(crop ? { crop } : {}),
        ...(needsResize ? { width, height, fit: "contain" as const } : {}),
        ...(settings.fps !== "original" && info.fps > Number(settings.fps) + 0.5 ? { frameRate: Number(settings.fps) } : {}),
        keyFrameInterval: settings.encoder === "best" ? 4 : 2,
        forceTranscode: true,
      },
      audio:
        settings.audio === "strip" || !info.hasAudio
          ? { discard: true }
          : { codec: "aac", bitrate: AUDIO_KBPS[settings.audio] * 1000 },
      showWarnings: false,
    });
    if (!conversion.isValid) throw new Error("This browser can't encode H.264 video for this file");
    if (canceled) throw new ConversionCanceledError();

    conversion.onProgress = (p) => onProgress(Math.min(1, p));
    await conversion.execute();
    if (!target.buffer) throw new Error("Encoder produced no output");
    return { blob: new Blob([target.buffer], { type: "video/mp4" }), usedFallback };
  })();

  return {
    promise,
    cancel: async () => {
      canceled = true;
      await conversion?.cancel();
    },
  };
}

export { ConversionCanceledError };

export function formatDuration(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
