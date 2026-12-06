# Crea <nombre-de-la-skill>.zip en el Escritorio para subirlo a claude.ai (Configuración > Capacidades > Skills).
# Usa rutas con "/" dentro del zip (Compress-Archive de PowerShell 5.1 usa "\" y claude.ai puede rechazarlo).
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$origen = $PSScriptRoot
$nombre = Split-Path $origen -Leaf
$destino = Join-Path ([Environment]::GetFolderPath('Desktop')) "$nombre.zip"
if (Test-Path $destino) { Remove-Item $destino -Force }
$zip = [IO.Compression.ZipFile]::Open($destino, 'Create')
try {
    Get-ChildItem $origen -Recurse -File | ForEach-Object {
        $rel = "$nombre/" + $_.FullName.Substring($origen.Length + 1).Replace('\', '/')
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $rel) | Out-Null
    }
} finally { $zip.Dispose() }
Write-Host "Listo: $destino"
