$ErrorActionPreference='Stop'
$root='veri/b2-kanit/lider-denetimi'
New-Item -ItemType Directory -Force $root | Out-Null
# CPU sınırlaması yalnızca bu kabul testinin ek dosyasıdır; üretim varsayılanı değildir.
@'
services:
  threejs-render:
    cpus: 2
'@ | Set-Content -LiteralPath "$root/compose-2cpu.yml" -Encoding utf8
Copy-Item sozlesme/ornekler/ayarlar.json veri/ayarlar.b2-denetim.json
$previous=$env:AYARLAR_DOSYASI
try {
  $env:AYARLAR_DOSYASI='/app/veri/ayarlar.b2-denetim.json'
  & docker compose -p b2-render -f docker-compose.yml -f "$root/compose-2cpu.yml" up -d --no-build --wait threejs-render
  if ($LASTEXITCODE -ne 0) { throw '2 CPU servis başlamadı.' }
  $quota=& docker inspect b2-render-threejs-render-1 --format '{{.HostConfig.NanoCpus}}'
  if ($quota -ne '2000000000') { throw 'Gerçek CPU sınırı 2 değil.' }
  [ordered]@{nano_cpus=$quota;cpu=2;sonuc='GEÇTİ'} | ConvertTo-Json | Set-Content "$root/cpu-2.json" -Encoding utf8
  Get-Content -Raw araclar/threejs-render/test/http-smoke.mjs | & docker compose -p b2-render -f docker-compose.yml exec -T -e B2_KANIT_KLASORU=/app/veri/b2-kanit/lider-denetimi/http threejs-render node --input-type=module - 2>&1 | Tee-Object -FilePath "$root/http-smoke.txt"
  if ($LASTEXITCODE -ne 0) { throw 'Gerçek HTTP smoke başarısız.' }
} finally { $env:AYARLAR_DOSYASI=$previous }
