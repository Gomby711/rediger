// Video Links download server: a small Node service that fetches a video with yt-dlp (and ffmpeg) and hands the file to the
// browser. It must run somewhere that can run those two programs (a VPS, a container, your own computer), not on Vercel.
// Only download videos you own or have the right to download; the site's terms may forbid anything else.
//
//   ALLOW_ORIGIN=https://therediger.vercel.app TOKEN=a-long-random-secret node server.mjs
//
// GET /download?id=<11-char id>&format=mp4|webm|mkv|mp3|m4a&quality=2160|1440|1080|720|480|360|best&token=<secret>
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { createReadStream, existsSync } from "node:fs";
import { chmod, mkdir, mkdtemp, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = +(process.env.PORT ?? 8787);
const LOCAL = process.env.LOCAL_ONLY === "1";
// On your own PC the default is the live site plus the local dev addresses; set ALLOW_ORIGIN to change it.
const ALLOW = (process.env.ALLOW_ORIGIN ?? (LOCAL ? "https://therediger.vercel.app,http://localhost:5173,http://localhost:4173" : "")).split(",").map((s) => s.trim()).filter(Boolean);
const TOKEN = process.env.TOKEN ?? "";
const MAX_JOBS = +(process.env.MAX_JOBS ?? 2);
const COOKIES = process.env.COOKIES_FILE ?? "";
const EXTRA = (process.env.YTDLP_EXTRA_ARGS ?? "").split(/\s+/).filter(Boolean);
const VIDEO = new Set(["mp4", "webm", "mkv"]), AUDIO = new Set(["mp3", "m4a"]);
const TYPES = { mp4: "video/mp4", webm: "video/webm", mkv: "video/x-matroska", mp3: "audio/mpeg", m4a: "audio/mp4" };
if (!TOKEN && !LOCAL) { console.error("Set TOKEN to a long random secret (the server is reachable from the internet). For testing on one machine only: LOCAL_ONLY=1."); process.exit(1); }
let jobs = 0;

// ---- yt-dlp and ffmpeg set themselves up, the way Proxima Studio does: nothing to install by hand. ----
// yt-dlp: YTDLP env, else a copy in ./bin (downloaded from GitHub the first time), else one already on the PATH.
// ffmpeg: FFMPEG env, else the copy that `npm install` brought (ffmpeg-static), else one on the PATH.
const HERE = dirname(fileURLToPath(import.meta.url));
const BIN = join(HERE, "bin");
const asset = process.platform === "win32" ? "yt-dlp.exe" : process.platform === "darwin" ? "yt-dlp_macos" : "yt-dlp";
const local = join(BIN, process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp");
const works = (cmd, args = ["--version"]) => new Promise((ok) => { const p = spawn(cmd, args, { stdio: "ignore" }); p.on("error", () => ok(false)); p.on("close", (c) => ok(c === 0)); });
let YTDLP = process.env.YTDLP ?? "yt-dlp", FFMPEG = process.env.FFMPEG ?? "";
async function getYtDlp() {
  const get = async () => {
    console.log("Fetching yt-dlp (one time) ...");
    await mkdir(BIN, { recursive: true });
    const r = await fetch(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${asset}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    await writeFile(local + ".part", Buffer.from(await r.arrayBuffer()));
    await rename(local + ".part", local);
    await chmod(local, 0o755);
  };
  if (process.env.YTDLP) return;
  if (!existsSync(local)) {
    if (await works("yt-dlp")) { YTDLP = "yt-dlp"; return; }
    try { await get(); } catch (e) { console.error(`Could not fetch yt-dlp (${e.message}). Install it yourself or set YTDLP=path.`); return; }
  }
  YTDLP = local;
  // YouTube changes often; the standalone program can update itself, so do it on every start.
  spawn(local, ["-U"], { stdio: "ignore" }).on("error", () => {});
}
async function getFfmpeg() {
  if (FFMPEG) return;
  try { const m = await import("ffmpeg-static"); if (m.default && existsSync(m.default)) { FFMPEG = m.default; return; } } catch { /* not installed */ }
  FFMPEG = "ffmpeg";
}
// YouTube now needs a JavaScript runtime for yt-dlp to read its pages; Node is already here, so hand it that one.
let JS = [];
async function getJs() { const help = await new Promise((ok) => { let o = ""; const p = spawn(YTDLP, ["--help"]); p.stdout.on("data", (d) => { o += d; }); p.on("error", () => ok("")); p.on("close", () => ok(o)); }); if (help.includes("--js-runtimes")) JS = ["--js-runtimes", `node:${process.execPath}`]; }
const ready = Promise.all([getYtDlp(), getFfmpeg()]).then(getJs);

// Picks streams that mux cleanly (the same rules Proxima Studio uses): MP4 wants AAC audio, WebM keeps VP9 + Opus,
// and Shorts are vertical so a height cap written for landscape would wrongly drop them.
function formatSelector(format, q) {
  const hf = q === "best" ? "" : `[height<=${q}]`;
  if (format === "webm") return [`bestvideo${hf}[ext=webm]+bestaudio[ext=webm]`, `bestvideo${hf}+bestaudio`, `best${hf}`, "best"].join("/");
  return [`bestvideo${hf}[ext=mp4]+bestaudio[ext=m4a]`, `bestvideo${hf}+bestaudio[ext=m4a]`, `best${hf}[ext=mp4]`, `bestvideo${hf}+bestaudio`, `best${hf}`, "best"].join("/");
}

const server = createServer(async (req, res) => {
  const u = new URL(req.url ?? "/", "http://x");
  const origin = req.headers.origin ?? "";
  if (ALLOW.includes(origin)) { res.setHeader("Access-Control-Allow-Origin", origin); res.setHeader("Vary", "Origin"); }
  const fail = (code, msg) => { res.writeHead(code, { "Content-Type": "text/plain; charset=utf-8" }); res.end(msg); };
  // A page on the internet asking to reach a server on this PC needs the browser's permission first (a "preflight").
  if (req.method === "OPTIONS") {
    if (!ALLOW.includes(origin)) return fail(403, "Origin not allowed");
    res.writeHead(204, { "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Private-Network": "true", "Access-Control-Max-Age": "600" });
    return res.end();
  }
  // Any page can make a browser send a request to localhost, so when a request names the page it came from, that page must be on the list.
  if (origin && !ALLOW.includes(origin)) return fail(403, "Origin not allowed");
  if (u.pathname === "/health") return fail(200, "ok");
  if (u.pathname !== "/download") return fail(404, "Not found");
  if (TOKEN && u.searchParams.get("token") !== TOKEN) return fail(401, "Wrong or missing token");
  const id = u.searchParams.get("id") ?? "", format = u.searchParams.get("format") ?? "mp4", q = u.searchParams.get("quality") ?? "best";
  if (!/^[\w-]{11}$/.test(id)) return fail(400, "Bad video id");
  if (!(format in TYPES)) return fail(400, "Unsupported format");
  if (!/^(best|\d{3,4})$/.test(q)) return fail(400, "Bad quality");
  if (jobs >= MAX_JOBS) return fail(503, "Busy; try again in a minute");
  jobs++;
  const dir = await mkdtemp(join(tmpdir(), "vl-"));
  const done = async () => { jobs--; await rm(dir, { recursive: true, force: true }); };
  await ready;
  const args = ["--no-playlist", "--no-progress", "--no-warnings", "-o", join(dir, "%(title).150B.%(ext)s"), `https://www.youtube.com/watch?v=${id}`];
  if (FFMPEG && FFMPEG !== "ffmpeg") args.unshift("--ffmpeg-location", FFMPEG);
  if (COOKIES && existsSync(COOKIES)) args.unshift("--cookies", COOKIES);
  args.unshift(...JS, ...EXTRA);
  if (AUDIO.has(format)) args.unshift("-x", "--audio-format", format, "-f", "bestaudio[ext=m4a]/bestaudio");
  else args.unshift("-f", formatSelector(format, q), "--merge-output-format", format);
  const p = spawn(YTDLP, args, { stdio: ["ignore", "ignore", "pipe"] });
  let log = "";
  p.stderr.on("data", (d) => { log = (log + d).slice(-2000); });
  req.on("close", () => p.kill());
  p.on("error", async () => { fail(500, "yt-dlp could not be started on the server"); await done(); });
  p.on("close", async (code) => {
    try {
      if (code !== 0) return fail(502, `The download failed: ${log.split("\n").filter(Boolean).pop() ?? "unknown error"}`);
      const file = (await readdir(dir)).find((f) => f.endsWith(`.${format}`));
      if (!file) return fail(502, "The file could not be made in that format");
      const size = (await stat(join(dir, file))).size;
      const clean = file.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").trim() || `${id}.${format}`;
      res.writeHead(200, { "Content-Type": TYPES[format], "Content-Length": size, "Content-Disposition": `attachment; filename="${id}.${format}"; filename*=UTF-8''${encodeURIComponent(clean)}`, "Access-Control-Expose-Headers": "Content-Disposition" });
      await new Promise((ok) => createReadStream(join(dir, file)).pipe(res).on("close", ok));
    } catch { if (!res.headersSent) fail(500, "Server error"); } finally { await done(); }
  });
});
server.listen(PORT, LOCAL ? "127.0.0.1" : "0.0.0.0", () => console.log(`Video Links download server on :${PORT}`));
