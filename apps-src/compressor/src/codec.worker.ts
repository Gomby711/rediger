/// <reference lib="webworker" />
// Runs the image encoders off the main thread (see compress() in codecs.ts).
import { encodeHere, type AdvancedOptions, type CodecId } from "./codecs";

type Msg = { id: number; data: ImageData; codecId: CodecId; quality: number; advanced: AdvancedOptions };

self.onmessage = async (e: MessageEvent<Msg>) => {
  const { id, data, codecId, quality, advanced } = e.data;
  try {
    const { buffer, mimeType } = await encodeHere(data, codecId, quality, advanced);
    (self as unknown as Worker).postMessage({ id, ok: true, buffer, mimeType }, [buffer]);
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
