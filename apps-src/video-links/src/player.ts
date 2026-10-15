// Talks to the embedded player through its message channel: the current time, jumping to a moment, speed, play and pause.
// YouTube and Vimeo answer; Dailymotion and SoundCloud do not, so for those the time is typed by hand.
import type { Video } from "./model";
import { embedFor } from "./embed";

export interface Player {
  readonly live: boolean;                 // true when this site's player answers
  destroy(): void;
  time(): number;
  duration(): number;
  playing(): boolean;
  seek(t: number): void;
  play(): void;
  pause(): void;
  setRate(r: number): void;
  onTime(fn: (t: number) => void): void;
}

export function mountPlayer(frame: HTMLIFrameElement, v: Video): Player {
  let t = v.start, dur = v.duration ?? 0, isPlaying = false;
  const subs: ((t: number) => void)[] = [];
  const tick = (x: number) => { t = x; subs.forEach((f) => f(x)); };
  const live = v.provider === "youtube" || v.provider === "vimeo";
  const send = (msg: unknown, target: string) => frame.contentWindow?.postMessage(typeof msg === "string" ? msg : JSON.stringify(msg), target);
  const yt = (func: string, ...args: unknown[]) => send({ event: "command", func, args }, "*");
  const vm = (method: string, value?: unknown) => send({ method, value }, "https://player.vimeo.com");

  frame.src = embedFor(v, { start: v.start, api: true });

  const ac = new AbortController();
  const handler = (e: MessageEvent) => {
    if (e.source !== frame.contentWindow) return;
    try {
      const d = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      if (v.provider === "youtube") {
        if (d?.event === "infoDelivery" && d.info) {
          if (typeof d.info.duration === "number" && d.info.duration) dur = d.info.duration;
          if (typeof d.info.playerState === "number") isPlaying = d.info.playerState === 1;
          if (typeof d.info.currentTime === "number") tick(d.info.currentTime);
        }
      } else if (v.provider === "vimeo") {
        if (d?.event === "timeupdate" || d?.event === "playProgress") { if (d.data?.duration) dur = d.data.duration; tick(d.data?.seconds ?? 0); }
        else if (d?.event === "play") isPlaying = true;
        else if (d?.event === "pause" || d?.event === "ended") isPlaying = false;
      }
    } catch { /* not ours */ }
  };
  addEventListener("message", handler, { signal: ac.signal });
  frame.addEventListener("load", () => {
    if (v.provider === "youtube") send({ event: "listening", id: 1, channel: "widget" }, "*");
    if (v.provider === "vimeo") for (const ev of ["timeupdate", "play", "pause", "ended"]) vm("addEventListener", ev);
  }, { signal: ac.signal });

  return {
    live,
    destroy: () => ac.abort(),
    time: () => t,
    duration: () => dur,
    playing: () => isPlaying,
    seek(x) { x = Math.max(0, dur ? Math.min(x, dur) : x); if (v.provider === "youtube") yt("seekTo", x, true); else if (v.provider === "vimeo") vm("setCurrentTime", x); t = x; },
    play() { if (v.provider === "youtube") yt("playVideo"); else if (v.provider === "vimeo") vm("play"); },
    pause() { if (v.provider === "youtube") yt("pauseVideo"); else if (v.provider === "vimeo") vm("pause"); },
    setRate(r) { if (v.provider === "youtube") yt("setPlaybackRate", r); else if (v.provider === "vimeo") vm("setPlaybackRate", r); },
    onTime(fn) { subs.push(fn); },
  };
}
