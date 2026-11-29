# tools/real-env.ps1 —— 用本机 Edge 的真实登录态起一个隔离测试浏览器（含我的扩展）
# 前提：Edge 已完全退出（Cookies 被独占锁，无法复制）
# 用法: pwsh -File tools/real-env.ps1 [-Port 9334] [-Start "https://item.jd.com/100012043978.html"]

param(
  [int]$Port = 9334,
  [string]$Start = "about:blank"
)

$ErrorActionPreference = "Stop"
$root = "F:\program\webcut\dts-clone"
$edgeData = "C:\Users\mo\AppData\Local\Microsoft\Edge\User Data"
$dst = Join-Path $root ".edge-real"

$running = Get-Process msedge -ErrorAction SilentlyContinue
if ($running) {
  Write-Host "[!] Edge 还在运行（$($running.Count) 个进程），先关掉它再跑这个脚本。" -ForegroundColor Yellow
  exit 2
}

Write-Host "[1/4] 复制登录态（Local State + Profile 1 关键文件）..."
Remove-Item $dst -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Path "$dst\Profile 1\Network" -Force | Out-Null
Copy-Item "$edgeData\Local State" "$dst\Local State" -Force
foreach ($f in @('Preferences','Secure Preferences','Web Data','Login Data')) {
  Copy-Item "$edgeData\Profile 1\$f" "$dst\Profile 1\$f" -Force -ErrorAction SilentlyContinue
}
Copy-Item "$edgeData\Profile 1\Network\Cookies" "$dst\Profile 1\Network\Cookies" -Force
foreach ($d in @('Local Storage','Session Storage','Local Extension Settings')) {
  if (Test-Path "$edgeData\Profile 1\$d") {
    Copy-Item "$edgeData\Profile 1\$d" "$dst\Profile 1\$d" -Recurse -Force -ErrorAction SilentlyContinue
  }
}
$sz = (Get-ChildItem $dst -Recurse -File | Measure-Object -Property Length -Sum)
Write-Host ("      {0:N0} 个文件 / {1:N1} MB" -f $sz.Count, ($sz.Sum / 1MB))

Write-Host "[2/4] 启动 Edge（隔离 profile，调试端口 $Port）..."
$edge = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if (-not (Test-Path $edge)) { $edge = "C:\Program Files\Microsoft\Edge\Application\msedge.exe" }
Start-Process -FilePath $edge -ArgumentList @(
  "--user-data-dir=$dst",
  "--profile-directory=Profile 1",
  "--remote-debugging-port=$Port",
  "--remote-allow-origins=*",
  "--no-first-run", "--no-default-browser-check",
  "--window-size=1600,1000",
  $Start
)
Start-Sleep -Seconds 6

Write-Host "[3/4] 通过 CDP 加载扩展..."
Push-Location $root
node tools\load-ext.js $root $Port
Pop-Location

Write-Host "[4/4] 就绪：Edge 已用你的登录态 + 我的扩展打开。"
Write-Host "      调试端口 http://127.0.0.1:$Port"
Write-Host "      驱动测试： node tools/drive.js ""<url>"" tools/steps-*.json"
