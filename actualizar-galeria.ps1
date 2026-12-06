$ErrorActionPreference = 'Stop'
& node (Join-Path $PSScriptRoot 'galeria/generar.mjs')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Start-Process -FilePath (Join-Path $PSScriptRoot 'galeria.html')
