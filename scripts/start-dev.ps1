param([switch]$Install)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot

# Prefer a normal Node installation; use this workspace's portable runtime if present.
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  $portableNode = Get-ChildItem -LiteralPath (Join-Path $projectRoot '.local') -Directory -Filter 'node-*-win-x64' -ErrorAction SilentlyContinue |
    Sort-Object Name -Descending | Select-Object -First 1
  if (-not $portableNode) {
    throw 'Install Node.js 22.13+ or 24 LTS from https://nodejs.org, reopen PowerShell, then run this script again.'
  }
  $env:Path = "$($portableNode.FullName);$env:Path"
}
if ($Install -or -not (Test-Path -LiteralPath (Join-Path $projectRoot 'node_modules'))) {
  & npm.cmd ci
  if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
}
& npm.cmd run dev
exit $LASTEXITCODE
