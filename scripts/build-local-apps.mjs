// Usage: node scripts/build-local-apps.mjs [slug ...]
// Builds the apps whose source lives in this repository (marked "local" in src/brand.json) from apps-src/<route> into
// apps-build/<slug>, where scripts/assemble.mjs picks them up like every other app. With no arguments, builds them all.
//   Vite apps (a package.json): type-checked, then built with relative asset paths (--base=./) so they work at any address.
//   Static apps (no package.json): copied as they are, with the hub's fonts (Geist, Geist Mono, Fraunces) placed beside them in fonts/.
import { execSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";

const BRAND = JSON.parse(readFileSync("src/brand.json", "utf8"));
const local = Object.entries(BRAND).filter(([, b]) => b.local).map(([slug]) => slug);
const only = process.argv.slice(2);
for (const slug of only) if (!local.includes(slug)) throw new Error(`${slug} is not a local app (${local.join(", ")})`);

for (const slug of only.length ? only : local) {
  const dir = `apps-src/${BRAND[slug].route}`;
  const dst = `apps-build/${slug}`;
  rmSync(dst, { recursive: true, force: true });
  mkdirSync("apps-build", { recursive: true });
  if (existsSync(`${dir}/package.json`)) {
    const run = (cmd) => execSync(cmd, { cwd: dir, stdio: "inherit", shell: true });
    if (!existsSync(`${dir}/node_modules`)) run("npm ci --no-audit --no-fund");
    run("npx tsc");
    run("npx vite build --base=./");
    cpSync(`${dir}/dist`, dst, { recursive: true });
  } else {
    cpSync(dir, dst, { recursive: true, filter: (p) => !/(^|\/)(\.[^/]+|README\.md)$/.test(p) });
    mkdirSync(`${dst}/fonts`, { recursive: true });
    cpSync("node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2", `${dst}/fonts/geist.woff2`);
    cpSync("node_modules/@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2", `${dst}/fonts/geist-mono.woff2`);
    cpSync("node_modules/@fontsource-variable/fraunces/files/fraunces-latin-opsz-normal.woff2", `${dst}/fonts/fraunces.woff2`);
  }
  // Colour Studio's Library page runs the same swatch component as the hub, bundled into one plain script (its pages allow no inline code).
  if (BRAND[slug].route === "colour-studio") {
    const { buildSync } = await import("esbuild");
    buildSync({ entryPoints: ["src/swatchlab.ts"], bundle: true, format: "iife", globalName: "RdSwatch", minify: true, target: "es2020", outfile: `${dst}/swatch-lab.js`, logLevel: "error" });
  }
  console.log(`${slug}: built into ${dst}`);
}
