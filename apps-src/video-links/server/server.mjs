// Video Links download server: a small Node service that fetches a video with yt-dlp (and ffmpeg) and hands the file to the
// browser. It must run somewhere that can run those two programs (a VPS, a container, your own computer), not on Vercel.
// Only download videos you own or have the right to download; the site's terms may forbid anything else.
//
//   ALLOW_ORIGIN=https://therediger.vercel.app TOKEN=a-long-random-secret node server.mjs
//
// GET /start?id=<11-char id>&format=mp4|webm|mkv|mp3|m4a&quality=2160|1440|1080|720|480|360|best&token=<secret>  -> {job}
// GET /status?job=...&token=...  -> {state: working|done|error, pct, message, name, size}
// GET /file?job=...&token=...    -> the finished file, as a download
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { createReadStream, existsSync } from "node:fs";
import { chmod, mkdir, mkdtemp, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";

const PORT = +(process.env.PORT ?? 8787);
// The packaged helper (a single program a person double-clicks) always listens on this PC only.
const LOCAL = process.env.LOCAL_ONLY === "1" || !!process.pkg;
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
const HERE = process.pkg ? dirname(process.execPath) : dirname(fileURLToPath(import.meta.url));
// The packaged program keeps what it fetches in the person's own app-data folder; a source checkout keeps it beside server.mjs.
const BIN = process.pkg ? join(process.platform === "win32" ? (process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local")) : join(homedir(), ".local", "share"), "RedigerVideoLinks", "bin") : join(HERE, "bin");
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
  const exe = process.platform === "win32" ? ".exe" : "", mine = join(BIN, `ffmpeg${exe}`);
  try { const m = await import("ffmpeg-static"); if (m.default && existsSync(m.default)) { FFMPEG = m.default; return; } } catch { /* not installed */ }
  if (existsSync(mine)) { FFMPEG = mine; return; }
  if (await works("ffmpeg", ["-version"])) { FFMPEG = "ffmpeg"; return; }
  // Not found anywhere: fetch a build once (Windows and Linux; on a Mac, install ffmpeg with Homebrew).
  const arch = process.arch === "arm64" ? "arm64" : "64";
  const pack = process.platform === "win32" ? { f: `ffmpeg-master-latest-win${arch}-gpl.zip`, x: ["-xf"] } : process.platform === "linux" ? { f: `ffmpeg-master-latest-linux${arch}-gpl.tar.xz`, x: ["-xJf"] } : null;
  if (!pack) { FFMPEG = "ffmpeg"; console.error("ffmpeg was not found. Install it (macOS: brew install ffmpeg) and start this again."); return; }
  try {
    console.log("Fetching ffmpeg (one time, about 100 MB) ...");
    await mkdir(BIN, { recursive: true });
    const tmp = await mkdtemp(join(tmpdir(), "ff-")), file = join(tmp, pack.f);
    const r = await fetch(`https://github.com/yt-dlp/FFmpeg-Builds/releases/latest/download/${pack.f}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    await writeFile(file, Buffer.from(await r.arrayBuffer()));
    await new Promise((ok, bad) => { const p = spawn("tar", [...pack.x, file, "-C", tmp], { stdio: "ignore" }); p.on("error", bad); p.on("close", (c) => (c === 0 ? ok() : bad(new Error("could not unpack")))); });
    const root = join(tmp, pack.f.replace(/\.(zip|tar\.xz)$/, ""), "bin");
    for (const n of ["ffmpeg", "ffprobe"]) await rename(join(root, n + exe), join(BIN, n + exe)).catch(async () => { await writeFile(join(BIN, n + exe), await (await import("node:fs/promises")).readFile(join(root, n + exe))); });
    await chmod(mine, 0o755).catch(() => {});
    await rm(tmp, { recursive: true, force: true });
    FFMPEG = mine;
  } catch (e) { FFMPEG = "ffmpeg"; console.error(`Could not fetch ffmpeg (${e.message}).`); }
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

// A download is a job: it is prepared in the background (the page polls /status), then the browser fetches the finished
// file from /file as an ordinary download, which streams straight to the Downloads folder instead of through page memory.
const JOBS = new Map();
const TTL = 15 * 60 * 1000;
const sweep = setInterval(() => { for (const [k, j] of JOBS) if (Date.now() - j.at > TTL) drop(k); }, 60000); sweep.unref();
function drop(k) { const j = JOBS.get(k); if (!j) return; JOBS.delete(k); j.proc?.kill(); rm(j.dir, { recursive: true, force: true }).catch(() => {}); }

async function startJob(id, format, q) {
  const key = randomBytes(16).toString("hex");
  const dir = await mkdtemp(join(tmpdir(), "vl-"));
  const job = { dir, at: Date.now(), state: "working", pct: 0, message: "", file: "", name: "", size: 0, proc: null };
  JOBS.set(key, job);
  jobs++;
  const finish = () => { jobs--; job.at = Date.now(); job.proc = null; };
  (async () => {
    await ready;
    const args = ["--no-playlist", "--no-warnings", "--newline", "--progress-template", "download:PCT %(progress._percent_str)s", "-o", join(dir, "%(title).150B.%(ext)s"), `https://www.youtube.com/watch?v=${id}`];
    if (FFMPEG && FFMPEG !== "ffmpeg") args.unshift("--ffmpeg-location", FFMPEG);
    if (COOKIES && existsSync(COOKIES)) args.unshift("--cookies", COOKIES);
    args.unshift(...JS, ...EXTRA);
    if (AUDIO.has(format)) args.unshift("-x", "--audio-format", format, "-f", "bestaudio[ext=m4a]/bestaudio");
    else args.unshift("-f", formatSelector(format, q), "--merge-output-format", format);
    const p = spawn(YTDLP, args, { stdio: ["ignore", "pipe", "pipe"] });
    job.proc = p;
    let log = "";
    p.stdout.on("data", (d) => { const m = /PCT\s+([\d.]+)%/.exec(String(d)); if (m) job.pct = Math.max(job.pct, Math.min(99, +m[1])); });
    p.stderr.on("data", (d) => { log = (log + d).slice(-2000); });
    p.on("error", () => { job.state = "error"; job.message = "yt-dlp could not be started on the server"; finish(); });
    p.on("close", async (code) => {
      if (job.state === "error") return;
      try {
        if (code !== 0) throw new Error(`The download failed: ${log.split("\n").filter(Boolean).pop() ?? "unknown error"}`);
        const f = (await readdir(dir)).find((n) => n.endsWith(`.${format}`));
        if (!f) throw new Error("The file could not be made in that format");
        job.file = join(dir, f); job.size = (await stat(job.file)).size;
        job.name = f.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").trim() || `${id}.${format}`;
        job.state = "done"; job.pct = 100;
      } catch (e) { job.state = "error"; job.message = String(e.message).slice(0, 300); }
      finish();
    });
  })().catch((e) => { job.state = "error"; job.message = String(e.message).slice(0, 300); finish(); });
  return key;
}

const server = createServer(async (req, res) => {
  const u = new URL(req.url ?? "/", "http://x");
  const origin = req.headers.origin ?? "";
  if (ALLOW.includes(origin)) { res.setHeader("Access-Control-Allow-Origin", origin); res.setHeader("Vary", "Origin"); }
  const fail = (code, msg) => { res.writeHead(code, { "Content-Type": "text/plain; charset=utf-8" }); res.end(msg); };
  const json = (o) => { res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(o)); };
  // A page on the internet asking to reach a server on this PC needs the browser's permission first (a "preflight").
  if (req.method === "OPTIONS") {
    if (!ALLOW.includes(origin)) return fail(403, "Origin not allowed");
    res.writeHead(204, { "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Private-Network": "true", "Access-Control-Max-Age": "600" });
    return res.end();
  }
  // Any page can make a browser send a request to localhost, so when a request names the page it came from, that page must be on the list.
  if (origin && !ALLOW.includes(origin)) return fail(403, "Origin not allowed");
  if (u.pathname === "/health") return fail(200, "ok");
  if (!["/start", "/status", "/file", "/info"].includes(u.pathname)) return fail(404, "Not found");
  if (TOKEN && u.searchParams.get("token") !== TOKEN) return fail(401, "Wrong or missing token");

  if (u.pathname === "/start") {
    const id = u.searchParams.get("id") ?? "", format = u.searchParams.get("format") ?? "mp4", q = u.searchParams.get("quality") ?? "best";
    if (!/^[\w-]{11}$/.test(id)) return fail(400, "Bad video id");
    if (!(format in TYPES)) return fail(400, "Unsupported format");
    if (!/^(best|\d{3,4})$/.test(q)) return fail(400, "Bad quality");
    if (jobs >= MAX_JOBS) return fail(503, "Busy; try again in a minute");
    return json({ job: await startJob(id, format, q) });
  }
  if (u.pathname === "/info") {
    // What this video offers: each height that exists, with a rough size, so the page can list real choices.
    const id = u.searchParams.get("id") ?? "";
    if (!/^[\w-]{11}$/.test(id)) return fail(400, "Bad video id");
    await ready;
    const args = [...JS, ...EXTRA, "--no-playlist", "--no-warnings", "-J", `https://www.youtube.com/watch?v=${id}`];
    if (COOKIES && existsSync(COOKIES)) args.unshift("--cookies", COOKIES);
    const p = spawn(YTDLP, args, { stdio: ["ignore", "pipe", "ignore"] });
    let out = "";
    const timer = setTimeout(() => p.kill(), 40000);
    p.stdout.on("data", (d) => { if (out.length < 20e6) out += d; });
    p.on("error", () => { clearTimeout(timer); fail(500, "yt-dlp could not be started on the server"); });
    p.on("close", () => {
      clearTimeout(timer);
      try {
        const j = JSON.parse(out), fm = j.formats ?? [], dur = +j.duration || 0;
        const size = (f) => f.filesize || f.filesize_approx || (f.tbr && dur ? f.tbr * 125 * dur : 0);
        const audio = Math.max(0, ...fm.filter((f) => f.vcodec === "none" && f.acodec !== "none").map(size));
        const best = new Map();
        for (const f of fm) if (f.vcodec && f.vcodec !== "none" && f.height) best.set(f.height, Math.max(best.get(f.height) ?? 0, size(f)));
        const heights = [...best].map(([h, v]) => ({ h, size: v ? v + audio : 0 })).sort((a, b) => b.h - a.h);
        json({ heights, audio, duration: dur });
      } catch { fail(502, "Could not read the video's formats"); }
    });
    return;
  }
  const job = JOBS.get(u.searchParams.get("job") ?? "");
  if (!job) return fail(404, "That download has expired; start it again");
  job.at = Date.now();
  if (u.pathname === "/status") return json({ state: job.state, pct: Math.round(job.pct), message: job.message, name: job.name, size: job.size });
  if (job.state !== "done") return fail(409, "Not ready yet");
  // The finished file, sent as an attachment so the browser saves it to the Downloads folder as it arrives.
  const ext = job.file.split(".").pop();
  res.writeHead(200, { "Content-Type": TYPES[ext] ?? "application/octet-stream", "Content-Length": job.size, "Content-Disposition": `attachment; filename="video.${ext}"; filename*=UTF-8''${encodeURIComponent(job.name)}`, "Cache-Control": "no-store" });
  createReadStream(job.file).pipe(res).on("close", () => drop(u.searchParams.get("job")));
});
server.on("error", (e) => {
  console.error(e.code === "EADDRINUSE" ? `\nPort ${PORT} is already in use. The download helper is probably already running; you can close this window.` : `\n${e.message}`);
  setTimeout(() => process.exit(1), 30000);
});
server.listen(PORT, LOCAL ? "127.0.0.1" : "0.0.0.0", () => {
  console.log(`\nRédiger Video Links helper is running.\nLeave this window open, go back to Video Links and press Download. Close the window to stop.\n(listening on this PC only, port ${PORT})`);
});
