$ErrorActionPreference='Stop'
$raw=& docker compose -f docker-compose.yml config --format json
if ($LASTEXITCODE -ne 0) { throw 'Compose config başarısız.' }
$config=$raw | ConvertFrom-Json
$service=$config.services.kurgu
if ($service.cpus -or $service.deploy.resources.limits.cpus) { throw 'Sabit CPU sınırı var.' }
if ($service.ports[0].published -ne '8105' -or $service.ports[0].target -ne 8000) { throw 'Kurgu portu 8105:8000 değil.' }
if ($service.working_dir -ne '/app') { throw 'Çalışma dizini farklı.' }
if (($service.networks.PSObject.Properties.Name -join ',') -ne ($config.services.orkestrator.networks.PSObject.Properties.Name -join ',')) { throw 'Ortak ağ farklı.' }
if (@($config.services.'gorsel-uret'.ports | Where-Object published -eq '8105').Count) { throw 'gorsel-uret port çakışması var.' }
Write-Output 'GEÇTİ: sabit CPU limiti yok; kurgu 8105:8000, /app, ortak ağ; gorsel-uret port çakışması yok.'
