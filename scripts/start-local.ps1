$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path -LiteralPath "$root\node_modules")) {
    throw 'Primero ejecuta npm install dentro de la carpeta AgroCamp.'
}
if (-not (Test-Path -LiteralPath "$root\dist\index.html")) {
    throw 'Primero ejecuta npm run build dentro de la carpeta AgroCamp.'
}
$url = 'http://localhost:4173'
$running = $false
try {
    $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
    $running = $response.Content.Contains('AgroCamp')
    if (-not $running) { throw 'El puerto 4173 pertenece a otra aplicación.' }
} catch {
    if ($_.Exception.Message -eq 'El puerto 4173 pertenece a otra aplicación.') { throw }
}
if (-not $running) {
    Start-Process -FilePath (Get-Command node).Source -ArgumentList 'node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4173 --strictPort' -WorkingDirectory $root -WindowStyle Hidden
    Start-Sleep -Seconds 2
}
Start-Process $url
Write-Host 'AgroCamp abierto. Para instalar: Chrome/Edge -> Instalar AgroCamp.'
Write-Host 'Esta vista local usa un servidor en segundo plano; la versión Cloudflare no lo necesita.'
