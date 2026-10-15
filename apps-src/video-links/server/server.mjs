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
import { mkdtemp, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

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
  const h = q === "best" ? "" : `[height<=${q}]`;
  const args = ["--no-playlist", "--no-progress", "-o", join(dir, "video.%(ext)s"), `https://www.youtube.com/watch?v=${id}`];
  if (COOKIES && existsSync(COOKIES)) args.unshift("--cookies", COOKIES);
  args.unshift(...EXTRA);
  if (AUDIO.has(format)) args.unshift("-x", "--audio-format", format, "-f", "ba/b");
  else args.unshift("-f", `bv*${h}+ba/b${h}`, "--merge-output-format", format);
  const p = spawn("yt-dlp", args, { stdio: ["ignore", "ignore", "pipe"] });
  let log = "";
  p.stderr.on("data", (d) => { log = (log + d).slice(-2000); });
  req.on("close", () => p.kill());
  p.on("error", async () => { fail(500, "yt-dlp is not installed on the server"); await done(); });
  p.on("close", async (code) => {
    try {
      if (code !== 0) return fail(502, `The download failed: ${log.split("\n").filter(Boolean).pop() ?? "unknown error"}`);
      const file = (await readdir(dir)).find((f) => f.endsWith(`.${format}`));
      if (!file) return fail(502, "The file could not be made in that format");
      const size = (await stat(join(dir, file))).size;
      res.writeHead(200, { "Content-Type": TYPES[format], "Content-Length": size, "Content-Disposition": `attachment; filename="${id}.${format}"` });
      await new Promise((ok) => createReadStream(join(dir, file)).pipe(res).on("close", ok));
    } catch { if (!res.headersSent) fail(500, "Server error"); } finally { await done(); }
  });
});
server.listen(PORT, LOCAL ? "127.0.0.1" : "0.0.0.0", () => console.log(`Video Links download server on :${PORT}`));
