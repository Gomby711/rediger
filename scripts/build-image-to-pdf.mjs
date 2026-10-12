// Usage: node scripts/build-image-to-pdf.mjs
// Builds apps-src/image-to-pdf (a Vite + TypeScript app) and places the result in apps-build/imagetopdf,
// where scripts/assemble.mjs picks it up like every other app. Relative asset paths (--base=./) let it live at any address.
import { execSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";

const dir = "apps-src/image-to-pdf";
const run = (cmd) => execSync(cmd, { cwd: dir, stdio: "inherit", shell: true });

if (!existsSync(`${dir}/node_modules`)) run("npm ci --no-audit --no-fund");
run("npx tsc");
run("npx vite build --base=./");

const dst = "apps-build/imagetopdf";
rmSync(dst, { recursive: true, force: true });
mkdirSync("apps-build", { recursive: true });
cpSync(`${dir}/dist`, dst, { recursive: true });
console.log("image-to-pdf: built into", dst);
