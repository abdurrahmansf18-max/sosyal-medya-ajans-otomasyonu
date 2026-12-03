$ErrorActionPreference='Stop'
$root='veri/b3-kanit/lider-denetimi'
New-Item -ItemType Directory -Force $root | Out-Null
@'
services:
  kurgu:
    cpus: 2
'@ | Set-Content -LiteralPath "$root/compose-2cpu.yml" -Encoding utf8
Copy-Item sozlesme/ornekler/ayarlar.json veri/ayarlar.b3-denetim.json
$previous=$env:AYARLAR_DOSYASI
try {
  $env:AYARLAR_DOSYASI='/app/veri/ayarlar.b3-denetim.json'
  & docker compose -p b3-kurgu -f docker-compose.yml -f "$root/compose-2cpu.yml" up -d --no-build --wait kurgu
  if ($LASTEXITCODE -ne 0) { throw '2 CPU servis başlamadı.' }
  $quota=& docker inspect b3-kurgu-kurgu-1 --format '{{.HostConfig.NanoCpus}}'
  if ($quota -ne '2000000000') { throw 'Gerçek CPU kotası 2 değil.' }
  [ordered]@{nano_cpus=$quota;cpu=2;sonuc='GEÇTİ'} | ConvertTo-Json | Set-Content "$root/cpu-2.json" -Encoding utf8
  Get-Content -Raw araclar/kurgu/test/http-smoke.mjs | & docker compose -p b3-kurgu -f docker-compose.yml exec -T -e B3_KANIT_KLASORU=/app/veri/b3-kanit/lider-denetimi/http -e B3_CALISTIRMA_KLASORU=veri/calistirmalar/2026-12-03-93 kurgu node --input-type=module - 2>&1 | Tee-Object -FilePath "$root/http-smoke.txt"
  if ($LASTEXITCODE -ne 0) { throw 'HTTP kabul başarısız.' }
  Get-Content -Raw araclar/kurgu/test/kanit.py | & docker compose -p b3-kurgu -f docker-compose.yml exec -T -e B3_KANIT_KLASORU=/app/veri/b3-kanit/lider-denetimi/http -e B3_REFERANS_SES=veri/calistirmalar/2026-12-03-93/ses/anlatim.mp3 kurgu python3 - official veri/calistirmalar/2026-12-03-93/son-video.mp4 2>&1 | Tee-Object -FilePath "$root/kare-ses.txt"
  if ($LASTEXITCODE -ne 0) { throw 'Görsel/ses ölçümü başarısız.' }
  Get-Content -Raw araclar/kurgu/test/ses_48k.py | & docker compose -p b3-kurgu -f docker-compose.yml exec -T -e B3_KANIT_KLASORU=/app/veri/b3-kanit/lider-denetimi/http kurgu python3 - veri/calistirmalar/2026-12-03-93/ses/anlatim.mp3 veri/calistirmalar/2026-12-03-93/son-video.mp4 2>&1 | Tee-Object -FilePath "$root/ses-48k.txt"
  if ($LASTEXITCODE -ne 0) { throw '48 kHz PCM karşılaştırması başarısız.' }
}finally{$env:AYARLAR_DOSYASI=$previous}
