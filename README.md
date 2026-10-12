# Rédiger

Password-protected hub that launches nine open-source [storytold](https://github.com/storytold) Craft apps
(PhotoCraft, LightCraft, DesignCraft, FilmCraft, SoundCraft, WordCraft, GridCraft, DeckCraft, PDFCraft), compiled to
WebAssembly, plus Image to PDF (`apps-src/image-to-pdf`, a Vite + TypeScript app). Each opens in its own window.
Live at https://therediger.vercel.app

## How it works
- `.github/workflows/build-apps.yml` compiles each upstream app to wasm on GitHub Actions (artifacts `app-<slug>`).
- `apps-src/image-to-pdf` is built locally by `scripts/build-image-to-pdf.mjs` into `apps-build/imagetopdf`.
- `src/` is the hub (Vite + TypeScript + GSAP). `scripts/make-icons.mjs` generates the original app icons.
- `gate/gate.js` is an Edge Function in front of every request: password check (PBKDF2), signed HttpOnly session
  cookie, 30-minute inactivity timeout, and escalating lockouts (5 failed attempts, then 5m, 10m, 30m, 1h, 2h, 6h,
  12h, 1d, then doubling) stored in a private Vercel Blob store. Static files live under `/_s/` and are reachable only by the gate.
- A reload keeps you signed in; typing the address into a new visit asks for the password again.

## Release
1. `gh workflow run build-apps.yml`, then `gh run download <run-id> --dir apps-build` and rename `app-<slug>` folders to `<slug>`.
2. `RD_PASSWORD=... node scripts/gen-secrets.mjs` (once), then store `PASSWORD_HASH`, `SESSION_SECRET`, `GATE_KEY` as Vercel env vars.
3. `powershell scripts/deploy.ps1` builds the hub and Image to PDF, assembles `.vercel/output`, deploys to production and aliases the domains.
