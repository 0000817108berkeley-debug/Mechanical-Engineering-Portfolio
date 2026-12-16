[CmdletBinding(SupportsShouldProcess = $true)]
param([switch]$Install, [switch]$Restart, [switch]$Background, [switch]$Stop)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
$localDirectory = Join-Path $projectRoot '.local'
$viteEntry = Join-Path $projectRoot 'node_modules\vite\bin\vite.js'
$processRecordPath = Join-Path $localDirectory 'dev-server.json'

if ($Stop -and ($Restart -or $Background -or $Install)) {
  throw 'Use -Stop by itself, or use -Restart to stop and start the portfolio server.'
}

# A portable Node executable can also run other repositories. Ownership requires
# either this exact launcher's positional root or a complete matching PID record.
function Test-PortfolioServerProcess($ProcessInfo) {
  if (-not $ProcessInfo -or -not $ProcessInfo.ExecutablePath -or -not $ProcessInfo.CommandLine) { return $false }
  if ([IO.Path]::GetFileName($ProcessInfo.ExecutablePath) -ine 'node.exe') { return $false }
  $arguments = @([regex]::Matches($ProcessInfo.CommandLine, '"([^\"]*)"|(\S+)') | ForEach-Object {
    if ($_.Groups[1].Success) { $_.Groups[1].Value } else { $_.Groups[2].Value }
  })
  if ($arguments.Count -ge 3 -and $arguments[0] -eq $ProcessInfo.ExecutablePath -and
      $arguments[1] -eq $viteEntry -and $arguments[2] -eq $projectRoot) { return $true }
  if (Test-Path -LiteralPath $processRecordPath) {
    try {
      $record = Get-Content -Raw -LiteralPath $processRecordPath | ConvertFrom-Json
      return $record.pid -eq $ProcessInfo.ProcessId -and
        $record.projectRoot -eq $projectRoot -and $record.executable -eq $ProcessInfo.ExecutablePath -and
        $record.createdAt -eq $ProcessInfo.CreationDate.ToUniversalTime().ToString('o') -and
        [String]::Equals($record.commandLine, $ProcessInfo.CommandLine, [StringComparison]::Ordinal)
    } catch { return $false }
  }
  return $false
}

$listeners = @(Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue)
$listenerIds = @($listeners | Select-Object -ExpandProperty OwningProcess -Unique)
if ($listenerIds.Count -gt 0) {
  if ($listenerIds.Count -ne 1) { throw 'Port 5173 has multiple listeners. No process was stopped; inspect the port manually.' }
  $serverProcess = Get-CimInstance Win32_Process -Filter "ProcessId = $($listenerIds[0])"
  if (-not (Test-PortfolioServerProcess $serverProcess)) {
    throw "Port 5173 belongs to an unverified process (PID $($listenerIds[0])). No process was stopped. Close that application or inspect it manually."
  }
  if (-not ($Restart -or $Stop)) {
    Write-Host 'This portfolio is already running at http://127.0.0.1:5173/'
    Write-Host 'Use -Restart to restart it, or -Stop to stop it.'
    return
  }
  if (-not $PSCmdlet.ShouldProcess("Verified portfolio server PID $($serverProcess.ProcessId)", 'Stop')) { return }
  Stop-Process -Id $serverProcess.ProcessId -ErrorAction Stop
  Wait-Process -Id $serverProcess.ProcessId -Timeout 10 -ErrorAction SilentlyContinue
  if (Test-Path -LiteralPath $processRecordPath) { Remove-Item -LiteralPath $processRecordPath -Force }
  Write-Host 'Stopped the portfolio development server.'
} elseif ($Stop) {
  Write-Host 'No server is listening on port 5173.'
}
if ($Stop) { return }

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
  if (-not $PSCmdlet.ShouldProcess((Join-Path $projectRoot 'node_modules'), 'Install locked npm dependencies')) { return }
  & npm.cmd ci
  if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
}
$nodeExecutable = (Get-Command node -CommandType Application).Source
if (-not $PSCmdlet.ShouldProcess('http://127.0.0.1:5173/', 'Start portfolio development server')) { return }
if ($Background) {
  New-Item -ItemType Directory -Path $localDirectory -Force | Out-Null
  $arguments = '"' + $viteEntry + '" "' + $projectRoot + '" --host 127.0.0.1 --port 5173'
  $launched = Start-Process -FilePath $nodeExecutable -ArgumentList $arguments -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $localDirectory 'dev-server.stdout.log') -RedirectStandardError (Join-Path $localDirectory 'dev-server.stderr.log')
  $identity = Get-CimInstance Win32_Process -Filter "ProcessId = $($launched.Id)"
  if (-not $identity) { throw 'The server exited during startup. Check .local/dev-server.stderr.log.' }
  @{ pid = $launched.Id; projectRoot = $projectRoot; executable = $identity.ExecutablePath; createdAt = $identity.CreationDate.ToUniversalTime().ToString('o'); commandLine = $identity.CommandLine } |
    ConvertTo-Json | Set-Content -Encoding UTF8 -LiteralPath $processRecordPath
  Write-Host 'Started the portfolio server in the background: http://127.0.0.1:5173/'
  Write-Host 'Use this script with -Restart -Background to restart, or -Stop to stop.'
} else {
  Write-Host 'Starting the portfolio server. Press Ctrl+C in this terminal to stop it.'
  & $nodeExecutable $viteEntry $projectRoot --host 127.0.0.1 --port 5173
  exit $LASTEXITCODE
}
