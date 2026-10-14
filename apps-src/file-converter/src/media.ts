// Sound and video: read and re-encoded with the browser's own media encoders (WebCodecs), muxed into the chosen
// container. Video can also become an animated GIF, and any video's sound can be saved on its own.
import {
  ALL_FORMATS, BlobSource, BufferTarget, CanvasSink, Conversion, FlacOutputFormat, Input, MkvOutputFormat, MovOutputFormat,
  Mp3OutputFormat, Mp4OutputFormat, OggOutputFormat, Output, QUALITY_HIGH, QUALITY_LOW, QUALITY_MEDIUM, WavOutputFormat, WebMOutputFormat,
  canEncodeAudio, canEncodeVideo, type AudioCodec, type VideoCodec,
} from "mediabunny";
import { registerMp3Encoder } from "@mediabunny/mp3-encoder";
import { GIFEncoder, applyPalette, quantize } from "gifenc";

registerMp3Encoder();

export type AudioFormat = "mp3" | "wav" | "m4a" | "ogg" | "flac";
export type VideoFormat = "mp4" | "webm" | "mov" | "mkv" | "gif";
export type Level = "low" | "medium" | "high";
const Q = { low: QUALITY_LOW, medium: QUALITY_MEDIUM, high: QUALITY_HIGH };

export const AUDIO_FORMATS: { id: AudioFormat; label: string; note: string; ext: string; codec: AudioCodec }[] = [
  { id: "mp3", label: "MP3", note: "Plays everywhere", ext: "mp3", codec: "mp3" },
  { id: "m4a", label: "M4A", note: "AAC, Apple devices", ext: "m4a", codec: "aac" },
  { id: "wav", label: "WAV", note: "Uncompressed", ext: "wav", codec: "pcm-s16" },
  { id: "flac", label: "FLAC", note: "Lossless, smaller", ext: "flac", codec: "flac" },
  { id: "ogg", label: "OGG", note: "Opus, open", ext: "ogg", codec: "opus" },
];
export const VIDEO_FORMATS: { id: VideoFormat; label: string; note: string; ext: string; video?: VideoCodec; audio?: AudioCodec }[] = [
  { id: "mp4", label: "MP4", note: "H.264, plays everywhere", ext: "mp4", video: "avc", audio: "aac" },
  { id: "webm", label: "WebM", note: "VP9, for the web", ext: "webm", video: "vp9", audio: "opus" },
  { id: "mov", label: "MOV", note: "H.264, for Apple apps", ext: "mov", video: "avc", audio: "aac" },
  { id: "mkv", label: "MKV", note: "H.264 in Matroska", ext: "mkv", video: "avc", audio: "aac" },
  { id: "gif", label: "GIF", note: "Animated, no sound", ext: "gif" },
];

/** Which formats this browser can write: some codecs (AAC, H.264) depend on the system. */
export async function supportedMedia() {
  const audio = new Set<AudioFormat>(), video = new Set<VideoFormat>(["gif"]);
  for (const f of AUDIO_FORMATS) if (f.codec === "pcm-s16" || f.codec === "mp3" || await canEncodeAudio(f.codec).catch(() => false)) audio.add(f.id);
  for (const f of VIDEO_FORMATS) if (f.video && await canEncodeVideo(f.video, { width: 1280, height: 720 }).catch(() => false)) {
    if (!f.audio || await canEncodeAudio(f.audio).catch(() => false)) video.add(f.id);
  }
  return { audio, video };
}

const outputFor = (f: AudioFormat | VideoFormat) => ({
  mp3: () => new Mp3OutputFormat(), wav: () => new WavOutputFormat(), m4a: () => new Mp4OutputFormat(), ogg: () => new OggOutputFormat(),
  flac: () => new FlacOutputFormat(), mp4: () => new Mp4OutputFormat(), webm: () => new WebMOutputFormat(), mov: () => new MovOutputFormat(),
  mkv: () => new MkvOutputFormat(), gif: () => { throw new Error("GIF is written separately"); },
})[f]();

export interface Probe { duration: number; width: number; height: number; hasVideo: boolean; hasAudio: boolean }
export async function probe(file: Blob): Promise<Probe> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack();
  return { duration: await input.computeDuration(), width: v?.displayWidth ?? 0, height: v?.displayHeight ?? 0, hasVideo: !!v, hasAudio: !!a };
}

/** Sound only: from a sound file, or the sound of a video. */
export async function convertAudio(file: Blob, format: AudioFormat, level: Level, onProgress: (p: number) => void, signal: AbortSignal) {
  const f = AUDIO_FORMATS.find((x) => x.id === format)!;
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const output = new Output({ format: outputFor(format), target: new BufferTarget() });
  const conv = await Conversion.init({
    input, output,
    video: { discard: true },
    audio: { codec: f.codec, ...(f.codec === "pcm-s16" || f.codec === "flac" ? {} : { bitrate: Q[level] }), forceTranscode: true },
    showWarnings: false,
  });
  if (!conv.isValid) throw new Error(reason(conv.discardedTracks));
  return run(conv, output, onProgress, signal, `audio/${format === "m4a" ? "mp4" : format}`);
}

/** Video into another container and codec, optionally smaller. */
export async function convertVideo(file: Blob, format: Exclude<VideoFormat, "gif">, level: Level, maxHeight: number, onProgress: (p: number) => void, signal: AbortSignal) {
  const f = VIDEO_FORMATS.find((x) => x.id === format)!;
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  const shrink = maxHeight && track && track.displayHeight > maxHeight;
  const output = new Output({ format: outputFor(format), target: new BufferTarget() });
  const conv = await Conversion.init({
    input, output,
    video: { codec: f.video, bitrate: Q[level], forceTranscode: true, ...(shrink ? { height: maxHeight } : {}) },
    audio: { codec: f.audio, bitrate: Q[level] },
    showWarnings: false,
  });
  if (!conv.isValid) throw new Error(reason(conv.discardedTracks));
  const mime = { mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", mkv: "video/x-matroska" }[format];
  return run(conv, output, onProgress, signal, mime);
}

async function run(conv: Conversion, output: Output, onProgress: (p: number) => void, signal: AbortSignal, mime: string) {
  conv.onProgress = (p) => onProgress(p);
  const stop = () => void conv.cancel();
  signal.addEventListener("abort", stop, { once: true });
  try { await conv.execute(); } finally { signal.removeEventListener("abort", stop); }
  const buf = (output.target as BufferTarget).buffer;
  if (!buf) throw new Error("empty");
  return new Blob([buf], { type: mime });
}

function reason(d: { reason: string }[]) {
  const r = d[0]?.reason ?? "";
  if (r.includes("no_encodable")) return "This browser can't encode that format";
  if (r.includes("undecodable")) return "This browser can't read that file's codec";
  return "That file can't be converted to this format";
}

/** An animated GIF from a video: frames taken at an even rate, each with its own 256-colour palette. */
export async function videoToGif(file: Blob, width: number, fps: number, onProgress: (p: number) => void, signal: AbortSignal) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error("This file has no picture");
  const duration = Math.min(await input.computeDuration(), 60);
  const w = Math.min(width, track.displayWidth), h = Math.round((w * track.displayHeight) / track.displayWidth / 2) * 2;
  const sink = new CanvasSink(track, { width: w, height: h, fit: "fill", poolSize: 2 });
  const times: number[] = [];
  const start = await track.getFirstTimestamp();
  for (let t = start; t < start + duration; t += 1 / fps) times.push(t);
  const gif = GIFEncoder();
  const delay = Math.round(1000 / fps);
  let i = 0;
  for await (const wrapped of sink.canvasesAtTimestamps(times)) {
    if (signal.aborted) throw new DOMException("cancelled", "AbortError");
    if (wrapped) {
      const ctx = (wrapped.canvas as HTMLCanvasElement | OffscreenCanvas).getContext("2d") as CanvasRenderingContext2D;
      const px = ctx.getImageData(0, 0, w, h).data;
      const palette = quantize(px, 256);
      gif.writeFrame(applyPalette(px, palette), w, h, { palette, delay, repeat: 0 });
    }
    onProgress(++i / times.length);
  }
  gif.finish();
  return new Blob([gif.bytes() as Uint8Array<ArrayBuffer>], { type: "image/gif" });
}
