param(
    [switch]$SkipAdmin
)

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (-not (Test-Path '..\outputs\ForgeGuide.html')) { throw '缺少 ..\outputs\ForgeGuide.html，请先在 macOS 构建手册 HTML' }
if (-not (Test-Path '..\work\update\sync\spire_catalog.json')) { throw '缺少 spire_catalog.json' }
if (-not (Test-Path '..\work\update\fresh.json')) { throw '缺少 fresh.json' }
if (-not (Test-Path '..\work\update\sync\save_engine.py')) { throw '缺少 save_engine.py' }
python -m pip install --upgrade --user -r requirements.txt
$commonArgs = @(
  '-m', 'PyInstaller',
  '--noconfirm', '--clean', '--onefile', '--windowed',
  '--paths', '..\work\update\sync',
  '--add-data', '..\outputs\ForgeGuide.html;.',
  '--add-data', '..\work\update\sync\spire_catalog.json;.',
  '--add-data', '..\work\update\fresh.json;.',
  '--add-data', '..\work\update\sync\read.cjs;.',
  '--hidden-import', 'save_engine',
  '--hidden-import', 'sync',
  '--hidden-import', 'pck',
  '--hidden-import', 'parse',
  '--hidden-import', 'tr',
  '--hidden-import', 'spire_catalog',
  '--hidden-import', 'spire_rules',
  '--hidden-import', 'compat',
  '--hidden-import', 'game_locate',
  '--hidden-import', 'game_sync',
  '--hidden-import', 'zstandard',
  '--collect-all', 'webview',
  '--collect-all', 'clr_loader',
  '--collect-all', 'pythonnet',
  '--collect-all', 'zstandard',
  '--distpath', 'dist', '--workpath', 'build', '--specpath', '.'
)
python @commonArgs --name ForgeGuide 'forgeguide.py'
if ($LASTEXITCODE -ne 0 -or -not (Test-Path 'dist\ForgeGuide.exe')) {
  throw 'PyInstaller 生成 dist\ForgeGuide.exe 失败'
}
Write-Host '已生成 dist\ForgeGuide.exe'
if (-not $SkipAdmin) {
  python @commonArgs --name ForgeGuide-Admin --uac-admin 'forgeguide.py'
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path 'dist\ForgeGuide-Admin.exe')) {
    throw 'PyInstaller 生成 dist\ForgeGuide-Admin.exe 失败'
  }
  Write-Host '已生成 dist\ForgeGuide-Admin.exe（启动时会申请管理员权限）'
}
