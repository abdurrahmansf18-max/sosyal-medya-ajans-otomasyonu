$ErrorActionPreference = 'Stop'
# Normalize edilmiş model bellekte tutulur; env_file sırları çıktıya yazılmaz.
function Oku-Compose([string[]]$Dosyalar) {
    $argsList = @('compose')
    foreach ($file in $Dosyalar) { $argsList += @('-f', $file) }
    $raw = & docker @argsList config --format json
    if ($LASTEXITCODE -ne 0) { throw 'Compose config başarısız.' }
    return ($raw | ConvertFrom-Json)
}
function Dogrula($Kosul, $Mesaj) { if (-not $Kosul) { throw $Mesaj } }
$base = Oku-Compose @('docker-compose.yml')
$gpu = Oku-Compose @('docker-compose.yml', 'araclar/wan-uret/compose.gpu.yml')
$normal = $base.services.'wan-uret'
$service = $gpu.services.'wan-uret'
$root = (Get-Location).Path
Dogrula ($service.build.context -eq (Join-Path $root 'araclar/wan-uret')) 'Build context yanlış.'
Dogrula ($service.build.dockerfile -eq 'Dockerfile.gpu') 'Dockerfile yanlış.'
Dogrula (Test-Path -LiteralPath (Join-Path $service.build.context $service.build.dockerfile)) 'GPU Dockerfile build context içinde bulunamadı.'
Dogrula (-not $service.build.target) 'CPU runtime target GPU imajına taşındı.'
Dogrula ($service.user -eq $normal.user) 'UID/GID değişti.'
Dogrula ($service.working_dir -eq '/app') 'Çalışma dizini yanlış.'
Dogrula ($service.ports[0].target -eq 8000) 'Konteyner portu değişti.'
Dogrula (($service.networks.PSObject.Properties.Name -join ',') -eq ($gpu.services.orkestrator.networks.PSObject.Properties.Name -join ',')) 'Orkestratör ağı farklı.'
Dogrula (($gpu.networks.PSObject.Properties.Name -join ',') -eq ($base.networks.PSObject.Properties.Name -join ',')) 'Ek ağ oluştu.'
Dogrula (($gpu.services.PSObject.Properties.Name -join ',') -eq ($base.services.PSObject.Properties.Name -join ',')) 'Servis listesi değişti.'
foreach ($mount in $normal.volumes) {
    $actual = @($service.volumes | Where-Object target -eq $mount.target)
    Dogrula ($actual.Count -eq 1 -and $actual[0].source -eq $mount.source -and $actual[0].type -eq $mount.type -and $actual[0].read_only -eq $mount.read_only) ('Volume değişti: '+$mount.target)
}
Dogrula (($service.volumes | Where-Object target -eq '/modeller').source -eq 'wan-modeller') 'Model birimi yanlış.'
Dogrula ($gpu.volumes.'wan-modeller'.name -eq $base.volumes.'wan-modeller'.name) 'Fiziksel model birimi değişti.'
Dogrula ($service.environment.HF_HUB_CACHE -eq $normal.environment.HF_HUB_CACHE) 'Model cache yolu değişti.'
Dogrula (-not $normal.deploy.resources.reservations.devices) 'CPU modunda GPU zorunlu.'
Dogrula ($service.deploy.resources.reservations.devices[0].capabilities -contains 'gpu') 'GPU tanımı eksik.'
Write-Output 'GEÇTİ: kök Compose + GPU override; tek wan-uret, ortak ağ/model volume, build/Dockerfile, UID/GID, /app, port 8000; CPU GPU gerektirmiyor.'
Write-Output ('Build context: '+$service.build.context)
Write-Output ('Model volume: '+$gpu.volumes.'wan-modeller'.name+' -> /modeller; HF_HUB_CACHE='+$service.environment.HF_HUB_CACHE)
