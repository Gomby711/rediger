/// <reference lib="webworker" />
import { Cancelled, taskAssemble, taskHeic, taskCrop, taskInspect, taskJpegEncode, taskJpegStats, taskLossless, taskThumb, taskVerify, type TaskCtx } from "./engine/tasks";
import { removeScratch } from "./engine/storage";

const cancelled = new Set<number>();

type Msg = { id: number; type: string; args: any[] } | { id: number; type: "cancel" };

self.onmessage = async (e: MessageEvent<Msg>) => {
  const msg = e.data;
  if (msg.type === "cancel") { cancelled.add(msg.id); return; }
  const { id, type, args } = msg as { id: number; type: string; args: any[] };
  const ctx: TaskCtx = {
    progress: (p) => self.postMessage({ id, progress: p }),
    cancelled: () => cancelled.has(id),
  };
  try {
    let result: unknown;
    switch (type) {
      case "heic": result = await taskHeic(args[0], args[1], ctx); break;
      case "inspect": result = await taskInspect(args[0]); break;
      case "thumb": result = await taskThumb(args[0], args[1], args[2], ctx); break;
      case "crop": result = await taskCrop(args[0], args[1], args[2], args[3], args[4], args[5]); break;
      case "lossless": result = await taskLossless(args[0], args[1], args[2], args[3], ctx); break;
      case "jpegStats": result = await taskJpegStats(args[0], args[1], args[2], args[3], ctx); break;
      case "jpegEncode": result = await taskJpegEncode(args[0], args[1], args[2], args[3], args[4], ctx); break;
      case "assemble": result = await taskAssemble(args[0], args[1], args[2], ctx); break;
      case "verify": result = await taskVerify(args[0], args[1], ctx); break;
      case "remove": await removeScratch(args[0]); result = true; break;
      default: throw new Error(`Unknown task ${type}`);
    }
    const transfer: Transferable[] = [];
    const r = result as { rgba?: Uint8ClampedArray };
    if (r && r.rgba) transfer.push(r.rgba.buffer as ArrayBuffer);
    self.postMessage({ id, ok: true, result }, { transfer });
  } catch (err) {
    self.postMessage({ id, ok: false, cancelled: err instanceof Cancelled, error: err instanceof Error ? err.message : String(err) });
  } finally {
    cancelled.delete(id);
  }
};
