# Starts the download server on this PC. Usage: .\start.ps1 -Token "your-secret"
param([Parameter(Mandatory = $true)][string]$Token, [string]$Origin = "https://therediger.vercel.app")
$env:TOKEN = $Token; $env:ALLOW_ORIGIN = $Origin
Set-Location $PSScriptRoot
node server.mjs
