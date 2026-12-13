$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$state = Join-Path $env:LOCALAPPDATA 'MotifStudio'
$node = (Get-Command node).Source
if (!(Test-Path -LiteralPath "$state/relay.key")) { throw '本机缺少渲染凭据' }
function Start-MotifProcess($name,$arguments) {
  Start-Process -WindowStyle Hidden -FilePath $node -WorkingDirectory $root -ArgumentList $arguments -RedirectStandardOutput "$state/$name.log" -RedirectStandardError "$state/$name.err" -PassThru
}
$listener = Get-NetTCPConnection -State Listen -LocalPort 3017 -ErrorAction SilentlyContinue
if ($listener) {
  $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
  if ($proc.CommandLine -notmatch 'tools[\\/]local-studio\.mjs') {throw '端口 3017 被其他服务占用'}
} else {
  Push-Location $root
  try {
    & $node tools/build-contract.mjs
    if ($LASTEXITCODE) { throw '接口编译失败' }
    $studio = Start-MotifProcess 'studio' 'tools/local-studio.mjs'
    for ($i=0; $i -lt 100; $i++) {
      if ($studio.HasExited) {throw '启动失败，请查看 studio.err'}
      if (Get-NetTCPConnection -State Listen -LocalPort 3017 -ErrorAction SilentlyContinue) {break}
      Start-Sleep 1
    }
    if ($i -ge 100) {throw '工作台启动超时'}
  } finally { Pop-Location }
}
if (!(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object CommandLine -Match 'tools[\\/]render-client\.mjs')) {
  $client = Start-MotifProcess 'server' '--use-env-proxy tools/render-client.mjs'
  Start-Sleep 3
  if ($client.HasExited) {throw '连接失败，请查看 server.err'}
}
Get-Content "$state/server.log" -Tail 3
