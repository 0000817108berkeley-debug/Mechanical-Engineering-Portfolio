$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$viteEntry = Join-Path $projectRoot 'node_modules\vite\bin\vite.js'
$fixture = Join-Path $projectRoot ('.local\launcher-identity-test-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $fixture -Force | Out-Null
$processRecordPath = Join-Path $fixture 'dev-server.json'

# Load only the pure identity predicate; never execute launcher start/stop code.
$tokens = $null
$parseErrors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'start-dev.ps1'), [ref]$tokens, [ref]$parseErrors)
if ($parseErrors.Count) { throw 'The development launcher has a syntax error.' }
$predicate = $ast.Find({ param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Test-PortfolioServerProcess' }, $true)
if (-not $predicate) { throw 'Launcher ownership predicate was not found.' }
. ([scriptblock]::Create($predicate.Extent.Text))

$mockExecutable = Join-Path $projectRoot '.local\node-v22.24.0-win-x64\node.exe'
$mockProcess = [PSCustomObject]@{
  ProcessId = 12345
  ExecutablePath = $mockExecutable
  CommandLine = '"' + $mockExecutable + '" node_modules/vite/bin/vite.js --host 127.0.0.1'
  CreationDate = [datetime]'2026-12-16T00:00:00Z'
}
$checks = 0
function Assert-Ownership($ProcessInfo, [bool]$Expected, [string]$Label) {
  if ((Test-PortfolioServerProcess $ProcessInfo) -ne $Expected) { throw "Ownership check failed: $Label" }
  $script:checks++
}
Assert-Ownership $mockProcess $false 'portable Node plus relative Vite without a record'

$record = @{
  pid = $mockProcess.ProcessId
  projectRoot = $projectRoot
  executable = $mockProcess.ExecutablePath
  createdAt = $mockProcess.CreationDate.ToUniversalTime().ToString('o')
  commandLine = $mockProcess.CommandLine
}
function Write-MockRecord { $record | ConvertTo-Json | Set-Content -Encoding UTF8 -LiteralPath $processRecordPath }
Write-MockRecord
Assert-Ownership $mockProcess $true 'complete matching process record'
foreach ($field in @('pid','projectRoot','executable','createdAt','commandLine')) {
  $original = $record[$field]
  $record[$field] = if ($field -eq 'pid') { 99999 } else { 'mismatched value' }
  Write-MockRecord
  Assert-Ownership $mockProcess $false "mismatched recorded $field"
  $record[$field] = $original
}
$record.commandLine = 'mismatched command'
Write-MockRecord
$mockProcess.CommandLine = '"' + $mockExecutable + '" "' + $viteEntry + '" "' + $projectRoot + '" --host 127.0.0.1'
Assert-Ownership $mockProcess $true 'explicit exact project root argument'
$mockProcess.CommandLine = '"' + $mockExecutable + '" "' + $viteEntry + '" "' + $projectRoot + '-other" --host 127.0.0.1'
Assert-Ownership $mockProcess $false 'a different project root argument'
Write-Output "$checks launcher identity checks passed. No real process was inspected or stopped."
