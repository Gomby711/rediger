# Rédiger

A password-protected hub of ten editing apps that run in the browser, each opening in its own window.
Live at https://therediger.vercel.app

## How it works
- `.github/workflows/build-apps.yml` compiles nine of the apps to WebAssembly on GitHub Actions (artifacts `app-<id>`).
- `apps-src/image-to-pdf` is built locally by `scripts/build-image-to-pdf.mjs` into `apps-build/imagetopdf`.
- `src/` is the hub (Vite + TypeScript + GSAP). `src/brand.json` holds every app's name and address.
- `scripts/make-icons.mjs` and `scripts/make-favicon.mjs` generate the icons; `scripts/loaders.mjs` the loading screens.
- `gate/gate.js` is an Edge Function in front of every request: password check (PBKDF2), signed HttpOnly session
  cookie, 30-minute inactivity timeout, and escalating lockouts (5 failed attempts, then 5m, 10m, 30m, 1h, 2h, 6h,
  12h, 1d, then doubling) stored in a private Vercel Blob store. Static files are reachable only through the gate.

## Release
1. `gh workflow run build-apps.yml`, then `gh run download <run-id> --dir apps-build` and rename `app-<id>` folders to `<id>`.
2. `RD_PASSWORD=... node scripts/gen-secrets.mjs` (once), then store `PASSWORD_HASH`, `SESSION_SECRET`, `GATE_KEY` as Vercel env vars.
3. `powershell scripts/deploy.ps1` builds the hub and Image to PDF, assembles `.vercel/output`, deploys to production and aliases the domains.

Licences and credits: see `NOTICE`.
