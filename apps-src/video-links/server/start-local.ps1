# One-click download server for this PC. Double-click start-local.bat (or run this file).
# It installs what it needs once (Node, yt-dlp, ffmpeg) and then listens on this PC only (127.0.0.1:8787),
# so nothing outside your computer can reach it. Only download videos you own or have permission to download.
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
function Has($c) { [bool](Get-Command $c -ErrorAction SilentlyContinue) }
$need = @{ node = "OpenJS.NodeJS.LTS"; "yt-dlp" = "yt-dlp.yt-dlp"; ffmpeg = "Gyan.FFmpeg" }
foreach ($c in $need.Keys) {
  if (-not (Has $c)) {
    Write-Host "Installing $c ..."
    winget install --id $need[$c] -e --accept-source-agreements --accept-package-agreements
  }
}
# winget puts new programs on the PATH for new windows only; refresh this one.
$env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
foreach ($c in $need.Keys) { if (-not (Has $c)) { Write-Host "$c is installed but not found yet. Close this window and double-click start-local.bat again."; Read-Host "Press Enter"; exit 1 } }
Write-Host "Updating yt-dlp (YouTube changes often) ..."
try { yt-dlp -U } catch { }
$env:LOCAL_ONLY = "1"
Write-Host "`nDownload server running. Leave this window open while you use Video Links.`n"
node server.mjs
