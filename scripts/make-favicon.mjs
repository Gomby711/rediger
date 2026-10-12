// Usage: node scripts/make-favicon.mjs
// The Rédiger mark (bold R with an editing cursor) as the site icon, in every size browsers and phones ask for:
//   public/favicon.svg                 browser tabs (desktop and Android)
//   public/favicon-32.png              tabs in browsers without SVG favicons
//   public/apple-touch-icon.png        iPhone / iPad home screen (180 px, square; iOS rounds the corners itself)
//   public/icon-192.png, icon-512.png  Android home screen / install (web manifest)
import { writeFileSync } from "node:fs";
import sharp from "sharp";

const R = `<path d="M19 13 H35 C43.3 13 49 18.4 49 25.5 C49 31 45.6 35.2 40.6 36.9 L50.5 51 H40.4 L31.8 38.2 H28.5 V51 H19 Z M28.5 21 V30.6 H34.6 C37.8 30.6 39.6 28.8 39.6 25.8 C39.6 22.8 37.8 21 34.6 21 Z" transform="translate(-5 0)" fill="#f2f2f3" fill-rule="evenodd"/><rect x="51.5" y="17" width="4" height="30" rx="2" fill="#8aa0ff"/>`;
const rounded = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="#111214"/>${R}</svg>`;
// Home-screen icons are square: the phone applies its own corner mask.
const square = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#111214"/>${R}</svg>`;

writeFileSync("public/favicon.svg", rounded);
await sharp(Buffer.from(rounded)).resize(32, 32).png().toFile("public/favicon-32.png");
await sharp(Buffer.from(square)).resize(180, 180).png().toFile("public/apple-touch-icon.png");
await sharp(Buffer.from(square)).resize(192, 192).png().toFile("public/icon-192.png");
await sharp(Buffer.from(square)).resize(512, 512).png().toFile("public/icon-512.png");
console.log("favicon: svg, 32, 180, 192, 512");
