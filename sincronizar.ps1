#requires -Version 5.1
param([switch]$Silencioso)

$ErrorActionPreference = 'Stop'
$rutaCandado = Join-Path $PSScriptRoot '.sincronizando.lock'
$rutaLog = Join-Path $PSScriptRoot 'sincronizar.log'

function Abrir-Candado {
    try {
        $modo = [IO.FileMode]::CreateNew
        if ([IO.File]::Exists($rutaCandado)) {
            $edad = [DateTime]::UtcNow - [IO.File]::GetLastWriteTimeUtc($rutaCandado)
            if ($edad.TotalMinutes -lt 10) { return }
            $modo = [IO.FileMode]::Open
        }
        # La apertura exclusiva protege incluso una ejecución que dure más de 10 minutos.
        # Windows elimina el archivo al cerrar el handle, también si termina el proceso.
        return [IO.FileStream]::new($rutaCandado, $modo, [IO.FileAccess]::ReadWrite,
            [IO.FileShare]::None, 4096, [IO.FileOptions]::DeleteOnClose)
    } catch [IO.IOException] {
        # Otro proceso creó, abrió o retiró el candado entre las dos operaciones.
        if (($_.Exception.GetBaseException().HResult -band 0xffff) -in 2, 32, 80, 183) { return }
        throw
    }
}

function Registrar([string]$resultado) {
    $linea = '{0} | {1} | {2}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $resultado, ($archivos -join ', ')
    $anteriores = if ([IO.File]::Exists($rutaLog)) {
        [IO.File]::ReadAllLines($rutaLog) | Select-Object -Last 199
    }
    [IO.File]::WriteAllLines($rutaLog, [string[]]@($anteriores | Where-Object { $null -ne $_ }) + $linea)
    if (-not $Silencioso) { Write-Host $linea }
}

function Ejecutar([string]$programa, [string[]]$argumentos, [string]$paso) {
    # En Windows PowerShell, stderr nativo también puede generar ErrorRecord.
    # El código del proceso determina el resultado, incluso si Git emite avisos.
    $ejecutable = Get-Command $programa -CommandType Application -ErrorAction Stop | Select-Object -First 1
    $ErrorActionPreference = 'Continue'
    & $ejecutable.Source @argumentos 2>$null
    if ($LASTEXITCODE -ne 0) { throw "$paso (código $LASTEXITCODE)" }
}

function Archivos-EnIndice([string[]]$filtros) {
    $argumentos = @('diff', '--cached', '--name-only', '--no-renames', '-z') + $filtros + '--'
    $nombres = Ejecutar git $argumentos 'Error al leer los archivos preparados'
    $nombres -split '\x00' | Where-Object { $_ }
}

function Motivo-DeBloqueo {
    foreach ($nombre in (Archivos-EnIndice @('--diff-filter=ACMT'))) {
        if ($nombre -match '(?:^|/)(?:\.env(?:[.\-_][^/]*)?|[^/]+\.env|(?:[^/]*[.\-_])?credentials(?:[.\-_][^/]*)?)(?:/|$)') {
            return "archivo sensible ($nombre)"
        }
    }

    $clave = '(?:sk-|ghp_|gho_|github_pat_|xox[bp]-)[A-Za-z0-9_-]+|AKIA[A-Z0-9]{16}'
    $privada = 'BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY'
    $asignacion = '(?i)(?:api[_-]?key|password|token)["'']?\s*[:=]\s*(?:"[^"]{16,}"|''[^'']{16,}''|`[^`]{16,}`|[^\s"''`]{16,})'
    $patron = [regex]"$clave|$privada|$asignacion"
    $argumentos = @('diff', '--cached', '--no-ext-diff', '--no-textconv', '--no-color',
        '--text', '--no-renames', '--unified=0', '--output-indicator-new=>', '--')
    $detectado = $false
    Ejecutar git $argumentos 'Error al revisar el diff preparado' | ForEach-Object {
        if ($_.StartsWith('>') -and $patron.IsMatch($_.Replace([string][char]0, ''))) {
            $detectado = $true
        }
    }
    if ($detectado) { return 'posible secreto en el contenido añadido' }
}

$candado = $null
$archivos = @()
$codigo = 0
$codificacion = [Console]::OutputEncoding
$entorno = @{}
Push-Location -LiteralPath $PSScriptRoot
try {
    $candado = Abrir-Candado
    if ($null -eq $candado) { exit 0 }
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)

    $estado = @(Ejecutar git @('-c', 'core.quotepath=false', 'status', '--porcelain', '--untracked-files=all') 'Error al consultar el estado')
    if ($estado.Count -eq 0) { exit 0 }
    $archivos = @($estado | ForEach-Object { $_.Substring(3) })

    $opciones = @{ GIT_TERMINAL_PROMPT = '0'; GCM_INTERACTIVE = 'Never'; GH_PROMPT_DISABLED = '1'; GIT_EDITOR = 'true' }
    foreach ($nombre in $opciones.Keys) {
        $entorno[$nombre] = [Environment]::GetEnvironmentVariable($nombre)
        [Environment]::SetEnvironmentVariable($nombre, $opciones[$nombre])
    }
    $rama = Ejecutar git @('symbolic-ref', '--short', 'HEAD') 'No se pudo determinar la rama'
    if ($rama -cne 'main') { throw 'La sincronización requiere la rama main' }
    $dirGit = Ejecutar git @('rev-parse', '--absolute-git-dir') 'Error al localizar el directorio Git'
    foreach ($operacion in 'rebase-merge', 'rebase-apply', 'MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'sequencer') {
        if (Test-Path -LiteralPath (Join-Path $dirGit $operacion)) { throw "Operación Git en curso ($operacion)" }
    }

    Ejecutar node @('galeria/generar.mjs') 'Falló la generación de la galería' | Out-Null
    Ejecutar git @('add', '-A') 'Error al preparar los archivos' | Out-Null
    $preparados = @(Archivos-EnIndice @())
    if ($preparados.Count -eq 0) {
        Registrar 'Sin cambios después de generar la galería'
        exit 0
    }
    $archivos = $preparados
    $motivo = Motivo-DeBloqueo
    if ($motivo) {
        Ejecutar git @('reset', '--mixed') "Bloqueado por $motivo. Falló git reset" | Out-Null
        throw "Bloqueado por $motivo"
    }

    $resumen = ($archivos | Select-Object -First 5) -join ', '
    if ($archivos.Count -gt 5) { $resumen += ' +{0} más' -f ($archivos.Count - 5) }
    $mensaje = 'Actualización automática de la skill ({0}): {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm'), $resumen
    Ejecutar git @('commit', '-m', $mensaje) 'Falló git commit' | Out-Null
    try {
        Ejecutar git @('pull', '--rebase', '--autostash', 'origin', 'main') 'Falló git pull' | Out-Null
    } catch {
        if ((Test-Path -LiteralPath (Join-Path $dirGit 'rebase-merge')) -or
            (Test-Path -LiteralPath (Join-Path $dirGit 'rebase-apply'))) {
            Ejecutar git @('rebase', '--abort') 'Fallaron git pull y git rebase --abort' | Out-Null
        }
        throw
    }
    Ejecutar git @('push', 'origin', 'main') 'Falló git push' | Out-Null
    Registrar 'Sincronizado con origin/main'
} catch {
    $codigo = 1
    $errorOriginal = $_.Exception.Message
    if ($candado) {
        try { Registrar "Error: $errorOriginal" }
        catch { if (-not $Silencioso) { [Console]::Error.WriteLine("$errorOriginal. Error de registro: $_") } }
    } elseif (-not $Silencioso) { [Console]::Error.WriteLine($errorOriginal) }
} finally {
    if ($candado) { $candado.Dispose() }
    foreach ($nombre in $entorno.Keys) { [Environment]::SetEnvironmentVariable($nombre, $entorno[$nombre]) }
    [Console]::OutputEncoding = $codificacion
    Pop-Location
}
exit $codigo
