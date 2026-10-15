# One-click download server for this PC. Double-click start-local.bat (or run this file).
# The only thing it needs is Node.js (installed with winget if missing). yt-dlp is fetched on the first run and updated
# on every start, and ffmpeg comes with the npm package, so there is nothing else to set up.
# It listens on this PC only (127.0.0.1:8787). Only download videos you own or have permission to download.
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host "Installing Node.js ..."
  winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements
  $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Write-Host "Node.js is installed. Close this window and double-click start-local.bat again."; Read-Host "Press Enter"; exit 1 }
}
if (-not (Test-Path node_modules)) { Write-Host "Setting up (one time) ..."; npm install --omit=dev --no-fund --no-audit }
$env:LOCAL_ONLY = "1"
Write-Host "`nDownload server running. Leave this window open while you use Video Links.`n"
node server.mjs
