# Rédiger

A password-protected hub of twenty-two editing apps that run in the browser, each opening in its own window.
Live at https://therediger.vercel.app

## How it works
- `.github/workflows/build-apps.yml` compiles nine of the apps to WebAssembly on GitHub Actions (artifacts `app-<id>`).
- Ten apps are built from source in this repository by `scripts/build-local-apps.mjs` (marked `"local"` in
  `src/brand.json`): `apps-src/image-to-pdf`, `apps-src/compressor` (image and video compression),
  `apps-src/colour-studio` (colour theory and palettes, a static site; its light theme `rediger-light.css` is generated
  by `scripts/make-colour-studio-light.mjs`) `apps-src/idea-board` (boards of images, notes and colours), `apps-src/frame-grabber` (stills from video),
  `apps-src/font-finder`, `apps-src/video-links`, `apps-src/file-converter`, `apps-src/design-guide` and `apps-src/ai-upscaler` (Real-ESRGAN in the browser; its model
  `models/realesr-general-x4v3{,-fp16}.onnx` are converted from the official x4v3 and wdn-x4v3 weights by `scripts/convert-esrgan.py`,
  and `realesrgan-x4plus{,-fp16}.onnx`, Ultra mode, from RealESRGAN_x4plus.pth by `scripts/convert-esrgan-plus.py`, and `photo2-x4{,-fp16}.onnx`, Pro mode, from 4xNomos2_realplksr_dysample (CC BY 4.0) by `scripts/convert-photo2.py`, then made to take any window size by `scripts/photo2-any-size.py` (served from this repository through jsDelivr; the full-precision file also kept as `photo2-x4.onnx.1` and `.2` for it) (`photo-x4{,-fp16}.onnx`, from 4xNomosWebPhoto_esrgan by `scripts/convert-esrgan-safetensors.py`, is Pro's earlier model); Creative mode downloads SD-Turbo from Hugging Face at first use and keeps it in the browser's private file system, and `creative-{realistic,artistic}.bin` are its precomputed style prompts, made by `scripts/make-creative-styles.py`).
- `src/` is the hub (Vite + TypeScript + GSAP). `src/brand.json` holds every app's name and address.
- `scripts/make-icons.mjs` and `scripts/make-favicon.mjs` generate the icons; `scripts/loaders.mjs` the loading screens.
- `gate/gate.js` is an Edge Function in front of every request: password check (PBKDF2), signed HttpOnly session
  cookie, 30-minute inactivity timeout, and escalating lockouts (5 failed attempts, then 5m, 10m, 30m, 1h, 2h, 6h,
  12h, 1d, then doubling) stored in a private Vercel Blob store. Static files are reachable only through the gate.

## Run AI Upscaler on your own computer
Needs Git and Node.js 20 or newer; Creative mode also needs Chrome or Edge with WebGPU.
```
git clone https://github.com/Gomby711/rediger.git
cd rediger/apps-src/ai-upscaler
npm install
npm run dev          # then open http://localhost:5173
```
Everything the app needs is in the repository (the upscaling models are in `models`; the live app downloads the same files from Hugging Face, https://huggingface.co/Gomby711/rediger-upscaler-models, pinned to one commit in `src/engine.ts`, so they don't count against the site's data allowance) except Creative's
SD-Turbo model, which the app downloads by itself from Hugging Face the first time Creative runs (1.9 GB, free, kept by
the browser). To rebuild the files in `models` (then upload them there and update the commit id): `scripts/convert-esrgan.py`, `scripts/convert-esrgan-plus.py`
and `scripts/make-creative-styles.py` (each says how to run it at the top). The app's icon comes from the hub
(`scripts/make-icons.mjs`), so it shows as missing when the app runs on its own.

## Release
Every push to `main` goes live: `.github/workflows/deploy.yml` builds the hub and the three in-repo apps, takes the newest build of
each app from `build-apps.yml`, assembles `.vercel/output`, deploys it to production and aliases the domains. A successful
app build deploys too. Vercel's own Git builds are switched off (`vercel.json`), so deploys come only from that workflow.
1. To rebuild the apps: run the `Build Craft apps (WebAssembly)` workflow (builds are kept 90 days); it deploys when done.
2. Secrets: `RD_PASSWORD=... node scripts/gen-secrets.mjs` (once), then store `PASSWORD_HASH`, `SESSION_SECRET`, `GATE_KEY`
   as Vercel env vars, and a `VERCEL_TOKEN` repository secret on GitHub for the deploy workflow.
3. A local deploy still works: `powershell scripts/deploy.ps1` (needs `apps-build/` and `.secrets.json`).

Licences and credits: see `NOTICE`.
