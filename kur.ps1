<#
.SYNOPSIS
Sosyal Medya Ajans Otomasyonu — Tek Komutla Kurulum Betiği (Windows PowerShell)

.EXAMPLE
.\kur.ps1
.\kur.ps1 -Model LTX-2.5-Fast
.\kur.ps1 -Cpu
#>
param(
  [ValidateSet("", "LTX-2.5-Fast", "FastWan2.2-TI2V-5B", "Wan2.2-TI2V-5B")]
  [string]$Model = "",
  [switch]$Gpu,
  [switch]$Cpu,
  [switch]$ModelAtla,
  [switch]$ClaudeAtla
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

function Bilgi($Metin) { Write-Host "`n==> $Metin" -ForegroundColor Cyan }
function Uyari($Metin) { Write-Host "UYARI: $Metin" -ForegroundColor Yellow }

function EnvOku($Anahtar) {
  if (-not (Test-Path ".env")) { return "" }
  $son = ""
  foreach ($satir in Get-Content ".env") {
    if ($satir -match "^\s*$([regex]::Escape($Anahtar))=(.*)$") {
      $son = $Matches[1].Trim()
    }
  }
  return $son
}

function EnvYaz($Anahtar, $Deger) {
  $satirlar = if (Test-Path ".env") { @(Get-Content ".env") } else { @() }
  $yeni = New-Object System.Collections.Generic.List[string]
  $yazildi = $false
  foreach ($satir in $satirlar) {
    if ($satir -match "^\s*#?\s*$([regex]::Escape($Anahtar))=") {
      if (-not $yazildi) {
        $yeni.Add("$Anahtar=$Deger")
        $yazildi = $true
      }
    } else {
      $yeni.Add($satir)
    }
  }
  if (-not $yazildi) { $yeni.Add("$Anahtar=$Deger") }
  Set-Content -Path ".env" -Value $yeni -Encoding UTF8
}

Bilgi "1/7 — Docker ve donanım denetleniyor"
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw "Docker bulunamadı. Önce Docker Desktop (WSL2 destekli) kurun."
}
docker info *> $null
if ($LASTEXITCODE -ne 0) { throw "Docker çalışmıyor. Docker Desktop uygulamasını başlatın." }
docker compose version *> $null
if ($LASTEXITCODE -ne 0) { throw "Docker Compose v2 (v2.20+) gerekli." }

$gpuModu = "cpu"
if ($Gpu) {
  $gpuModu = "gpu"
} elseif (-not $Cpu) {
  if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
    nvidia-smi -L *> $null
    if ($LASTEXITCODE -eq 0) {
      $gpuModu = "gpu"
      Write-Host "NVIDIA GPU tespit edildi:"
      nvidia-smi --query-gpu=name,memory.total --format=csv,noheader
    }
  }
  if ($gpuModu -eq "cpu") { Uyari "NVIDIA GPU tespit edilmedi; CPU modunda devam ediliyor." }
}

Bilgi "2/7 — Klasörler, .env ve ayarlar.json hazırlanıyor"
New-Item -ItemType Directory -Force -Path "veri" | Out-Null
New-Item -ItemType Directory -Force -Path "gizli/claude" | Out-Null
if (-not (Test-Path ".env")) {
  Copy-Item ".env.example" ".env"
  Write-Host ".env dosyası .env.example üzerinden oluşturuldu."
}

EnvYaz "UID" "1000"
EnvYaz "GID" "1000"
EnvYaz "COMPOSE_PATH_SEPARATOR" ":"
if ($gpuModu -eq "gpu") {
  EnvYaz "COMPOSE_FILE" "docker-compose.yml:araclar/wan-uret/compose.gpu.yml:araclar/gorsel-uret/compose.gpu.yml:araclar/threejs-render/compose.gpu.yml"
  if (-not (EnvOku "LTX_QUANT")) { EnvYaz "LTX_QUANT" "4bit" }
} else {
  EnvYaz "COMPOSE_FILE" "docker-compose.yml"
}

$ayar = Get-Content "ayarlar.json" -Raw | ConvertFrom-Json
if ($Model) {
  $ayar.wan_uret.yerel_model = $Model
  $ayar | ConvertTo-Json -Depth 10 | Set-Content -Path "ayarlar.json" -Encoding UTF8
}
$aktifModel = $ayar.wan_uret.yerel_model
Write-Host "Seçili yerel video modeli: $aktifModel (mod: $gpuModu)"

Bilgi "3/7 — Kimlik bilgileri kontrol ediliyor"
if (-not $ClaudeAtla -and -not (EnvOku "CLAUDE_CODE_OAUTH_TOKEN") -and -not (EnvOku "ANTHROPIC_API_KEY")) {
  $yanit = Read-Host "Claude Code anahtarı boş. Şimdi tarayıcıdan giriş yapmak ister misiniz? [E/h]"
  if ($yanit -notmatch "^[Hh]") {
    docker compose build orkestrator
    docker compose run --rm -it orkestrator claude setup-token
    $sec = Read-Host "Çıkan CLAUDE_CODE_OAUTH_TOKEN değerini yapıştırın (geçmek için Enter)" -AsSecureString
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
    try { $token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
    if ($token) {
      EnvYaz "CLAUDE_CODE_OAUTH_TOKEN" $token
      Write-Host "CLAUDE_CODE_OAUTH_TOKEN .env içine kaydedildi."
    }
  }
}

if ($gpuModu -eq "gpu" -and -not $ModelAtla -and $aktifModel -eq "LTX-2.5-Fast" -and -not (EnvOku "HF_TOKEN")) {
  Write-Host "LTX-2.5-Fast modelini indirmek için ücretsiz Hugging Face hesabı, model sayfasında lisans onayı ve okuma yetkili bir HF_TOKEN gerekir: https://huggingface.co/Lightricks/LTX-2.5-Diffusers"
  $sec = Read-Host "HF_TOKEN değerini yapıştırın (boş bırakılırsa model indirilemez)" -AsSecureString
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  try { $hf = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
  if ($hf) {
    EnvYaz "HF_TOKEN" $hf
    Write-Host "HF_TOKEN .env içine kaydedildi."
  } else {
    Uyari "HF_TOKEN boş; LTX-2.5-Fast indirilemezse kurulum 5/7 adımında durur. .env içine ekleyip yeniden çalıştırın."
  }
}

Bilgi "4/7 — Docker imajları derleniyor"
docker compose build
if ($LASTEXITCODE -ne 0) { throw "Docker build başarısız." }

if ($gpuModu -eq "gpu" -and -not $ModelAtla) {
  Bilgi "5/7 — Yerel yapay zekâ modelleri hazırlanıyor ($aktifModel + Z-Image-Turbo)"
  docker compose run --rm --no-deps --user 0 --entrypoint sh wan-uret -c "mkdir -p /modeller/hub && chown -R 1000:1000 /modeller"
  docker compose run --rm --no-deps --entrypoint python wan-uret /opt/wan-uret/betikler/model_hazirla.py --model $aktifModel --indir
  if ($LASTEXITCODE -ne 0) { throw "Video modeli indirilemedi ($aktifModel)." }

  docker compose run --rm --no-deps --user 0 --entrypoint sh gorsel-uret -c "mkdir -p /modeller/Z-Image-Turbo /modeller/hf && chown -R 1000:1000 /modeller"
  docker compose run --rm --no-deps --entrypoint python gorsel-uret -c 'from pathlib import Path; from huggingface_hub import snapshot_download; h = Path("/modeller/Z-Image-Turbo"); print("Z-Image-Turbo zaten hazır:", h) if (h / "model_index.json").is_file() else snapshot_download("Tongyi-MAI/Z-Image-Turbo", revision="8baca7f", local_dir=str(h), allow_patterns=["model_index.json","transformer/*","text_encoder/*","vae/*","tokenizer/*","scheduler/*","LICENSE*","README.md"])'
  if ($LASTEXITCODE -ne 0) { throw "Z-Image-Turbo indirilemedi." }
} else {
  Bilgi "5/7 — Yerel model indirme adımı atlandı"
}

Bilgi "6/7 — Tüm servisler başlatılıyor"
docker compose up -d --wait
if ($LASTEXITCODE -ne 0) { throw "Servisler başlatılamadı." }

Bilgi "7/7 — n8n akışları yüklenip etkinleştiriliyor"
$hazir = $false
for ($i = 0; $i -lt 30; $i++) {
  docker compose exec -T n8n node -e 'fetch("http://127.0.0.1:5678/healthz").then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))' *> $null
  if ($LASTEXITCODE -eq 0) { $hazir = $true; break }
  Start-Sleep -Seconds 2
}
if ($hazir) {
  docker compose exec -T n8n node /n8n-betikler/akislar.mjs denetle /akislar
  docker compose exec -T n8n sh -c "n8n import:workflow --separate --input=/akislar"
  $etkinler = docker compose exec -T n8n node /n8n-betikler/akislar.mjs etkinler /akislar
  foreach ($id in ($etkinler -split "\s+" | Where-Object { $_ })) {
    docker compose exec -T n8n sh -c "n8n publish:workflow --id=$id"
  }
  Start-Sleep -Seconds 15
} else {
  Uyari "n8n 60 sn içinde hazır olmadı; hazır olunca akışları içe aktarın."
}

$n8nPort = EnvOku "N8N_PORT"; if (-not $n8nPort) { $n8nPort = "5678" }
$ltxQ = EnvOku "LTX_QUANT"; if (-not $ltxQ) { $ltxQ = "4bit" }

Write-Host "`n============================================================" -ForegroundColor Green
Write-Host "Kurulum tamamlandı!" -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Green
Write-Host "Panel            : http://127.0.0.1:3000"
Write-Host "n8n Editörü      : http://127.0.0.1:$n8nPort (ilk açılışta sahip hesabı oluşturun)"
Write-Host "Video Modeli     : $aktifModel (LTX_QUANT=$ltxQ)"
Write-Host "İlk Video Testi  : docker compose exec orkestrator baslat icerik"
Write-Host "Durum Özeti      : docker compose ps"
Write-Host "============================================================" -ForegroundColor Green
