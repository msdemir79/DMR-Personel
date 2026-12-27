param(
  [switch]$SkipTests,
  [switch]$SkipPortable,
  [switch]$SkipInstaller
)
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$root = (Resolve-Path (Join-Path $here '..')).Path
Set-Location $root

$pkg = Get-Content (Join-Path $root 'package.json') -Raw -Encoding utf8 | ConvertFrom-Json
$ver = [string]$pkg.version
Write-Host "DMR-Personel $ver paketleniyor..." -ForegroundColor Cyan

if (-not $SkipTests) {
  Write-Host 'Testler çalıştırılıyor (npm test)...'
  & npm test
  if ($LASTEXITCODE -ne 0) { throw 'Testler başarısız; paket üretilmedi.' }
}

if (-not (Test-Path (Join-Path $root 'node_modules\express\package.json'))) {
  Write-Host 'Üretim bağımlılıkları kuruluyor (npm ci --omit=dev)...'
  & npm ci --omit=dev --ignore-scripts --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw 'npm ci başarısız.' }
}

$dist = Join-Path $root 'dist'
$stage = Join-Path $dist 'stage'
$app = Join-Path $stage 'app'
if (Test-Path $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
New-Item -ItemType Directory -Force -Path $app | Out-Null

# Uygulama dosyaları (geliştirme/test dosyaları ve gerçek veri klasörü pakete girmez)
$kopyala = @('server.js', 'package.json', 'package-lock.json', 'README.md', 'THIRD_PARTY_NOTICES.md', 'db', 'lib', 'public', 'assets')
foreach ($parca in $kopyala) {
  $kaynak = Join-Path $root $parca
  if (Test-Path $kaynak) { Copy-Item -LiteralPath $kaynak -Destination (Join-Path $app $parca) -Recurse -Force }
}
if (-not (Test-Path (Join-Path $app 'assets\fonts\DejaVuSans.ttf'))) { throw 'PDF yazı tipleri kopyalanamadı.' }

# Yalnızca üretim node_modules içeriği
Write-Host 'node_modules kopyalanıyor...'
& robocopy (Join-Path $root 'node_modules') (Join-Path $app 'node_modules') /E /NFL /NDL /NJH /NJS /NP /R:1 /W:1 | Out-Null
if ($LASTEXITCODE -ge 8) { throw "node_modules kopyalanamadı (robocopy kodu $LASTEXITCODE)." }

# Node.js çalışma zamanı
$nodeCmd = Get-Command node -ErrorAction Stop
Copy-Item -LiteralPath $nodeCmd.Source -Destination (Join-Path $app 'node.exe') -Force
Write-Host "Node çalışma zamanı eklendi: $($nodeCmd.Source)"

# Tepsi/başlatıcı uygulaması (.NET Framework csc)
$cscAday = @(
  (Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'),
  (Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe')
)
$csc = $cscAday | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $csc) { throw '.NET Framework C# derleyicisi (csc.exe) bulunamadı.' }
$launcher = Join-Path $app 'DMR-Personel.exe'
& $csc /nologo /target:winexe /codepage:65001 "/out:$launcher" "/win32icon:$here\DMR-Personel.ico" /r:System.Windows.Forms.dll /r:System.Drawing.dll "$here\DmrLauncher.cs" "$here\UpdateForm.cs" "/resource:$here\DMR-Personel.png,DMR-Personel.Logo.png"
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $launcher)) { throw 'Başlatıcı derlenemedi.' }
Write-Host 'Windows başlatıcı derlendi.'

# Inno Setup kurulum dosyası
if (-not $SkipInstaller) {
  $isccAday = @(
    $env:ISCC,
    (Join-Path $env:LOCALAPPDATA 'Programs\Inno Setup 6\ISCC.exe'),
    "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
    (Join-Path $env:ProgramFiles 'Inno Setup 6\ISCC.exe')
  ) | Where-Object { $_ -and (Test-Path $_) }
  $iscc = $isccAday | Select-Object -First 1
  if (-not $iscc) { throw 'Inno Setup 6 (ISCC.exe) bulunamadı. Kurmak için: winget install JRSoftware.InnoSetup' }
  Write-Host 'Kurulum dosyası oluşturuluyor (Inno Setup)...'
  & $iscc "/DAppVersion=$ver" (Join-Path $here 'Dmr-Personel.iss')
  if ($LASTEXITCODE -ne 0) { throw 'Inno Setup derlemesi başarısız.' }
  $setup = Join-Path $dist "DMR-Personel-Setup-$ver.exe"
  if (-not (Test-Path $setup)) { throw "Kurulum dosyası bulunamadı: $setup" }
  Write-Host ("Kurulum: {0} ({1:N1} MB)" -f $setup, ((Get-Item $setup).Length / 1MB))
}

# Taşınabilir ZIP (aynı klasördeki data klasörünü kullanır)
if (-not $SkipPortable) {
  $portableRoot = Join-Path $dist 'portable'
  if (Test-Path $portableRoot) { Remove-Item -LiteralPath $portableRoot -Recurse -Force }
  $portableDir = Join-Path $portableRoot 'DMR-Personel'
  New-Item -ItemType Directory -Force -Path $portableDir | Out-Null
  Copy-Item -Path (Join-Path $app '*') -Destination $portableDir -Recurse -Force
  New-Item -ItemType File -Path (Join-Path $portableDir 'portable.flag') -Force | Out-Null
  $okuma = @(
    'DMR-Personel — Taşınabilir Sürüm',
    '',
    'Başlatmak için DMR-Personel.exe dosyasına çift tıklayın.',
    'Tarayıcıda http://localhost:1510 adresi açılır.',
    'Bu sürümde veriler bu klasördeki data klasöründe tutulur.',
    'İlk giriş: kullanıcı adı admin, parola admin. İlk girişten sonra parolayı değiştirin.',
    '',
    'Sunucuyu durdurmak için sistem tepsisindeki DMR-Personel simgesine sağ tıklayıp',
    '"Sunucuyu Durdur ve Çık" seçeneğini kullanın.'
  ) -join "`r`n"
  Set-Content -LiteralPath (Join-Path $portableDir 'PORTABLE-OKU.txt') -Value $okuma -Encoding utf8
  $zip = Join-Path $dist "DMR-Personel-Portable-$ver.zip"
  if (Test-Path $zip) { Remove-Item -LiteralPath $zip -Force }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [System.IO.Compression.ZipFile]::CreateFromDirectory($portableRoot, $zip, [System.IO.Compression.CompressionLevel]::Optimal, $true)
  Write-Host ("Taşınabilir ZIP: {0} ({1:N1} MB)" -f $zip, ((Get-Item $zip).Length / 1MB))
}

# SHA-256 özetleri
$dosyalar = Get-ChildItem -LiteralPath $dist -File | Where-Object { $_.Name -match '^DMR-Personel-(Setup|Portable)-' }
$satirlar = foreach ($f in $dosyalar) { '{0}  {1}' -f (Get-FileHash -LiteralPath $f.FullName -Algorithm SHA256).Hash.ToLower(), $f.Name }
Set-Content -LiteralPath (Join-Path $dist 'SHA256SUMS.txt') -Value $satirlar -Encoding ascii
Write-Host 'SHA-256 özetleri dist\SHA256SUMS.txt dosyasına yazıldı.'
Get-ChildItem -LiteralPath $dist -File | Select-Object Name, @{N = 'MB'; E = { [math]::Round($_.Length / 1MB, 1) } } | Format-Table -AutoSize | Out-String | Write-Host
