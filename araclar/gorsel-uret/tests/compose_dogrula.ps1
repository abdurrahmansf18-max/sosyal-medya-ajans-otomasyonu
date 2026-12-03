$ErrorActionPreference='Stop'
function Oku([string[]]$Files) {
  $arguments=@('compose')
  foreach ($file in $Files) { $arguments+=@('-f',$file) }
  $raw=& docker @arguments config --format json
  if ($LASTEXITCODE -ne 0) { throw 'Compose config başarısız.' }
  return ($raw | ConvertFrom-Json)
}
function Dogrula($Kosul,$Mesaj) { if (-not $Kosul) { throw $Mesaj } }
$base=Oku @('docker-compose.yml')
$gpu=Oku @('docker-compose.yml','araclar/gorsel-uret/compose.gpu.yml')
$normal=$base.services.'gorsel-uret'
$service=$gpu.services.'gorsel-uret'
$root=(Get-Location).Path
Dogrula ($service.build.context -eq (Join-Path $root 'araclar/gorsel-uret')) 'Build context yanlış.'
Dogrula ($service.build.dockerfile -eq 'Dockerfile.gpu') 'Dockerfile yanlış.'
Dogrula (Test-Path -LiteralPath (Join-Path $service.build.context $service.build.dockerfile)) 'GPU Dockerfile context içinde yok.'
Dogrula (-not $service.build.target) 'CPU runtime target GPU imajına taşındı.'
Dogrula ($service.user -eq $normal.user) 'UID/GID değişti.'
Dogrula ($service.working_dir -eq '/app') 'Çalışma dizini yanlış.'
Dogrula ($service.environment.AYARLAR_DOSYASI -eq $normal.environment.AYARLAR_DOSYASI) 'Ayar dosyası değişti.'
Dogrula ($service.ports[0].published -eq '8103' -and $service.ports[0].target -eq 8000) 'Port 8103:8000 değil.'
Dogrula (-not @($gpu.services.kurgu.ports | Where-Object published -eq '8103').Count) 'Kurgu portuyla çakışıyor.'
Dogrula (($service.networks.PSObject.Properties.Name -join ',') -eq ($gpu.services.orkestrator.networks.PSObject.Properties.Name -join ',')) 'Orkestratör ağı farklı.'
Dogrula (($gpu.networks.PSObject.Properties.Name -join ',') -eq ($base.networks.PSObject.Properties.Name -join ',')) 'Ek ağ oluşturuldu.'
Dogrula (($gpu.services.PSObject.Properties.Name -join ',') -eq ($base.services.PSObject.Properties.Name -join ',')) 'Servis listesi değişti.'
foreach ($mount in $normal.volumes) {
  $actual=@($service.volumes | Where-Object target -eq $mount.target)
  Dogrula ($actual.Count -eq 1 -and $actual[0].source -eq $mount.source -and $actual[0].type -eq $mount.type -and $actual[0].read_only -eq $mount.read_only) ('Mount değişti: '+$mount.target)
}
foreach ($target in @('/app/ayarlar.json','/app/sozlesme')) {
  Dogrula (($service.volumes | Where-Object target -eq $target).read_only -eq $true) ('Salt okunur mount eksik: '+$target)
}
Dogrula (($service.volumes | Where-Object target -eq '/modeller').source -eq 'gorsel-modeller') 'Model volume farklı.'
Dogrula ($gpu.volumes.'gorsel-modeller'.name -eq $base.volumes.'gorsel-modeller'.name) 'Fiziksel model birimi farklı.'
Dogrula ($service.environment.YEREL_MODEL_YOLU -eq '/modeller/Z-Image-Turbo') 'Yerel model yolu yanlış.'
Dogrula ($service.environment.HF_HOME -eq '/modeller/hf') 'HF cache başka birimde.'
Dogrula (-not $normal.deploy.resources.reservations.devices) 'CPU modunda GPU zorunlu.'
Dogrula ($service.deploy.resources.reservations.devices[0].capabilities -contains 'gpu') 'GPU tanımı yok.'
Write-Output 'GEÇTİ: tek gorsel-uret, ortak orkestratör ağı/model volume, doğru build/Dockerfile, /app, UID/GID, salt okunur ayar/sözleşme; CPU GPU gerektirmiyor.'
Write-Output ('Model volume: '+$gpu.volumes.'gorsel-modeller'.name+' -> /modeller; port 8103:8000; kurgu çakışması yok.')
