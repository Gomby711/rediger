import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

// The app's name comes from the Rédiger site's single source of names (src/brand.json), so renaming it there
// changes the window, the title and the PDF metadata too.
const NAME: string = JSON.parse(readFileSync(new URL("../../src/brand.json", import.meta.url), "utf8")).imagetopdf.name;

export default defineConfig({
  define: { __APP_NAME__: JSON.stringify(NAME) },
  plugins: [{ name: "app-name", transformIndexHtml: (html) => html.replaceAll("__APP_NAME__", NAME) }],
  worker: { format: "es" },
  build: { target: "es2022" },
});
