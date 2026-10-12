# Build the hub, assemble .vercel/output (needs apps-build/ and .secrets.json), deploy to production and alias the domains.
$ErrorActionPreference = 'Continue'
Set-Location $PSScriptRoot\..
npx tsc --noEmit; if ($LASTEXITCODE) { throw 'tsc failed' }
npx vite build; if ($LASTEXITCODE) { throw 'vite build failed' }
node scripts/build-image-to-pdf.mjs; if ($LASTEXITCODE) { throw 'image-to-pdf build failed' }
node scripts/assemble.mjs; if ($LASTEXITCODE) { throw 'assemble failed' }
$out = vercel deploy --prebuilt --prod --yes 2>&1 | Out-String
$m = [regex]::Match($out, 'https://therediger-[a-z0-9]+-ev-tl-ee\.vercel\.app')
if (-not $m.Success) { throw "deploy failed: $out" }
foreach ($d in 'therediger.vercel.app', 'rediger-teal.vercel.app') { vercel alias set $m.Value $d 2>&1 | Select-String 'Success|rror' }
Write-Host "Live: https://therediger.vercel.app ($($m.Value))"

