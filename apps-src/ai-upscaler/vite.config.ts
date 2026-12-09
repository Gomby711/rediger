import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { defineConfig } from "vite";

// The app's name comes from the Rédiger site's single source of names (src/brand.json), so renaming it there
// changes the window, the title and every label in the app.
const NAME: string = JSON.parse(readFileSync(new URL("../../src/brand.json", import.meta.url), "utf8")).upscaler.name;

// Each model's address carries a fingerprint of its contents (?v=…), so a browser that kept yesterday's copy of a file
// with the same name fetches the new one instead of feeding it inputs it doesn't have. The site's gate also caches
// files with such a fingerprint for good.
const MODELS = new URL("./public/models/", import.meta.url);
const VERSIONS = Object.fromEntries(readdirSync(MODELS).filter((f) => f.endsWith(".onnx") || f.endsWith(".bin"))
  .map((f) => [f, createHash("sha256").update(readFileSync(new URL(f, MODELS))).digest("hex").slice(0, 16)]));

export default defineConfig({
  define: { __APP_NAME__: JSON.stringify(NAME), __MODEL_VERSIONS__: JSON.stringify(VERSIONS) },
  plugins: [{ name: "app-name", transformIndexHtml: (html) => html.replaceAll("__APP_NAME__", NAME) }],
  // ONNX Runtime ships its WebAssembly beside its script; leaving it out of pre-bundling keeps that link intact in dev.
  optimizeDeps: { exclude: ["onnxruntime-web"] },
  build: { target: "es2022" },
});
