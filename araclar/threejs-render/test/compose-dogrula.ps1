$ErrorActionPreference='Stop'
function Oku([string[]]$Files) {
  $arguments=@('compose')
  foreach ($file in $Files) { $arguments+=@('-f',$file) }
  $raw=& docker @arguments config --format json
  if ($LASTEXITCODE -ne 0) { throw 'Compose config başarısız.' }
  return ($raw | ConvertFrom-Json)
}
$base=Oku @('docker-compose.yml')
$gpu=Oku @('docker-compose.yml','araclar/threejs-render/compose.gpu.yml')
foreach ($config in @($base,$gpu)) {
  $service=$config.services.'threejs-render'
  if ($service.cpus -or $service.deploy.resources.limits.cpus) { throw 'Varsayılan sabit CPU limiti var.' }
  if ($service.working_dir -ne '/app' -or $service.ports[0].target -ne 8000) { throw 'Servis sözleşmesi değişti.' }
  if (($service.networks.PSObject.Properties.Name -join ',') -ne ($config.services.orkestrator.networks.PSObject.Properties.Name -join ',')) { throw 'Ortak ağ farklı.' }
}
if (($base.services.PSObject.Properties.Name -join ',') -ne ($gpu.services.PSObject.Properties.Name -join ',')) { throw 'GPU ek servisi oluştu.' }
Write-Output 'GEÇTİ: kök Compose ve GPU ek dosyasında sabit CPU limiti yok; servis, port 8000, /app ve ortak ağ korunur.'
