$ErrorActionPreference = 'Continue'

$projectRoot = Split-Path -Parent $PSScriptRoot
$nodePath = 'C:\Program Files\nodejs\node.exe'
$serverPath = Join-Path $projectRoot 'src\server.js'
$logPath = Join-Path $projectRoot 'data\techplay-scheduled.log'

New-Item -ItemType Directory -Force -Path (Split-Path -Parent $logPath) | Out-Null

while ($true) {
  Add-Content -LiteralPath $logPath -Value "[$(Get-Date -Format s)] [TechPlay supervisor] iniciando servidor"
  & $nodePath $serverPath *>> $logPath
  $exitCode = $LASTEXITCODE
  Add-Content -LiteralPath $logPath -Value "[$(Get-Date -Format s)] [TechPlay supervisor] node encerrou com código $exitCode; reiniciando em 5s"
  Start-Sleep -Seconds 5
}
