// Builds the Video Links download helper: one program a person double-clicks (no Node, no setup), packed in a zip.
// It carries the server code; yt-dlp and ffmpeg are fetched by the program itself the first time it runs.
// Usage: node scripts/build-helper.mjs            -> helper-build/video-links-helper-win.zip  (Windows x64)
//        HELPER_TARGET=node22-linux-x64 HELPER_NAME=linux node scripts/build-helper.mjs  (to test on Linux)
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

const target = process.env.HELPER_TARGET ?? "node22-win-x64", name = process.env.HELPER_NAME ?? "win";
const exe = name === "win" ? "Rediger Video Links Helper.exe" : "rediger-video-links-helper";
rmSync("helper-build", { recursive: true, force: true });
mkdirSync("helper-build/tmp", { recursive: true });
// import.meta is empty once bundled to CommonJS; the program path is taken from process.pkg instead (see server.mjs).
await build({ entryPoints: ["apps-src/video-links/server/server.mjs"], bundle: true, platform: "node", format: "cjs", target: "node22", external: ["ffmpeg-static"], outfile: "helper-build/tmp/helper.cjs", logLevel: "warning" });
execFileSync("npx", ["--yes", "@yao-pkg/pkg", "helper-build/tmp/helper.cjs", "--targets", target, "-o", `helper-build/tmp/${exe}`], { stdio: "inherit", shell: process.platform === "win32" });
writeFileSync("helper-build/tmp/README.txt", `Rédiger Video Links helper

1. Double-click "${exe}" and leave its window open.
   (Windows may say "Windows protected your PC": choose More info, then Run anyway. The program is not code-signed.)
2. Go back to Video Links, paste a YouTube link and press Download. The file saves to your Downloads folder.

The first run fetches the download tools (a couple of minutes). It only listens on your own computer.
Only download videos you own or have permission to download.
`);
execFileSync("zip", ["-j", "-q", `helper-build/video-links-helper-${name}.zip`, `helper-build/tmp/${exe}`, "helper-build/tmp/README.txt"], { stdio: "inherit" });
rmSync("helper-build/tmp", { recursive: true, force: true });
console.log(`helper-build/video-links-helper-${name}.zip`);
