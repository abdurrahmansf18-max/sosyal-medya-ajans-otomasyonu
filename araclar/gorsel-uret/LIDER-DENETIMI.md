# B4 — 3 Aralık 2026 lider denetimi

Dal `issue-14-gorsel-uret`, ilk teslim/push `b48d829`. Bu tur commit/push/PR yok.
`origin/main`: `d4c153cde05497d83d02c24f491eb4729bddd0c0` (fetch sonrası).
Issue #14 ve altı yorum, ortak sözleşme ve önceki uzak kayıt incelendi.
Üretim Python kodu ve Cloudflare payload'ı değiştirilmedi; önceki gerçek kabul geçerlidir.

| Bulgu | Kök neden | Düzeltme | Regresyon testi | Gerçek sonuç | Kalan engel |
|---|---|---|---|---|---|
| Kök Compose + GPU derlenmiyor | Override `context: .` ilk `-f` dosyasının köküne göre çözülüyor; GPU Dockerfile yanlış dizinde aranıyor | Context `./araclar/gorsel-uret`, Dockerfile `Dockerfile.gpu`; README kök yığın komutları | `tests/compose_dogrula.ps1`: normalize build, dosya varlığı, target, tek servis/ağ, orkestratör ağı, aynı fiziksel volume, UID/GID, /app, readonly mount, port | Dal ve güncel main kopyası çıkış 0; 8103:8000; kurgu çakışması yok; CPU config GPU istemiyor | Ağır GPU build/yerel üretim liderde |
| Sözleşme dışı kanıt yazımı | B4 üretim kodunda böyle bir yazıcı bulunmadı; eski kanıtları açık smoke betiği yazıyor | Üretim mimarisi korundu; ayrı kanıt/çalıştırma dizinleri test betiğine eklendi | Yeni gerçek TCP/HTTP testi: başarı → eksik anahtar hatası → başarı; her aşamada tam dosya listesi | Yalnız istenen PNG/JSON; başka dosya/kanıt dizini yok; ağ kapalı, sır aktarılmadı | Yok |
| Gerçek uzak PNG/JSON adı | Smoke `--real` sahte çıktı korunması için `-uzak` son eki seçiyor; gerçek iş sonucu ve metadata aynı | Ayrı PR kopyası, JSON dosya yolu uyarlandı; özgün JSON aynen korundu | `tests/uzak_kanit.py`: sabit hash/boyut, Pillow verify, job/metadata ve şema; özgün dosyalar değişmez assertionı | 1080×1920 PNG, 9:16, 1.700.136 B, 3,329 sn tarihsel üretim; hash eşit | Yeni üretim yapılmadı; başarılı istek gövdesi ayrı kaydedilmemiş |
| Araştırma eski/BFL eksik | Kimlik yokken yazılmış eski engel ve eksik hizmet koşulu bağlantısı | Tarihli kaynaklar, gerçek kabul, kota/fiyat, lisans ve BFL/Cloudflare şartları ayrı açıklandı | Resmî model kartları, fiyat sayfası, BFL ToS/Usage Policy ve Cloudflare Developer Platform şartları okundu | 3 Aralık kontrolü; kaynaklar araştırma raporunda | Eksik lider cümlesine gereklilik uydurulmadı |
| Commit/push ifadeleri eski | İlk test raporu commit öncesine aitti | `b48d829` ve push bilgisi düzeltildi, tarihsel 400/seed düzeltmesi korundu | Git HEAD/origin dalı ve doküman kontrolü | Bu tur yeni commit/push/PR yok | Bağımsız inceleme bekleniyor |

## Testler ve gerçek komutlar

Komutlar depo kökünde; Python/pytest yalnız Docker içinde. Kanıt kökü
`veri/b4-kanit/lider-denetimi/` ignored dizinidir; dosyaları test betikleri/komutları yazar.

| Komut | Sonuç | Kayıt |
|---|---|---|
| `docker run --rm --network none --cpus 2 --user 1000:1000 -v "${PWD}/sozlesme:/app/sozlesme:ro" b4-gorsel-test` (ilk imaj) | 56 passed, 1 warning, 1,54 sn, çıkış 0 | `baslangic-pytest.txt` |
| `docker build --target test -t b4-gorsel-test araclar/gorsel-uret` | Çıkış 0; bağımlılık katmanları cache, model/GPU imajı indirilmedi | Araç build çıktısı |
| `docker run --rm --network none --cpus 2 --user 1000:1000 -v "${PWD}/sozlesme:/app/sozlesme:ro" b4-gorsel-test pytest -q -s -p no:cacheprovider /opt/gorsel-uret/tests` | 57 passed, 1 warning, 2,27 sn, çıkış 0 | `pytest.txt` |
| Aynı test komutu, salt okunur mount `.../lider-denetimi/main/sozlesme:/app/sozlesme:ro` | 57 passed, 1 warning, 2,27 sn, çıkış 0 | `main-pytest.txt` |
| `& araclar/gorsel-uret/tests/compose_dogrula.ps1` | GEÇTİ, çıkış 0 | `compose.txt` |
| Aynı betik, `git archive origin/main` anlık kopyasında yalnız B4 Compose/GPU Dockerfile dosyaları eklenerek | GEÇTİ, çıkış 0; n8n dahil güncel servis listesi korunur | `main-compose.txt` |
| README'deki `python /denetim/uzak_kanit.py` Docker komutu | Boyut/hash/PNG/job/sonuç şeması ve orijinal koruma geçti, çıkış 0 | `uzak-butunluk.txt`, `uzak-pr/butunluk.json` |
| Çalışan ağsız `b4-denetim` konteynerinde `python - < tests/smoke.py`, yeni iki dizin ortam değişkeniyle | Sağlık 200, iş 202→tamamlandi; 422/404 doğru; 1080×1920 PNG; 0,025 sn, çıkış 0 | `smoke.txt`, `http/*.json` |
| `python sozlesme/dogrula.py` (Docker) | SONUÇ: geçerli, çıkış 0; dal ve main | `sozlesme.txt`, `main-sozlesme.txt` |

Yeni regresyon bir pytest testidir; içinde üç gerçek HTTP işi ve her iş sonrasında tam
dosya/dizin assertionları vardır. Önceki 56 testin hiçbiri silinmedi. Cloudflare request
regresyonu payload'ın yalnız `prompt`, `steps` olmasını hâlâ doğrular.
Tek uyarı Starlette/AnyIO BlockingPortal deprecation'ıdır.
Tam dizin listesi assertionı ve readonly mount assertionları güçlendirildikten sonra
son paket tekrar geçti: dalda **57/57, 2,33 sn** (`pytest-son.txt`), main sözleşmesiyle
**57/57, 2,26 sn** (`main-pytest-son.txt`). Son Compose kayıtları `compose-son.txt` ve
`main-compose-son.txt`. Main'in resmî doğrulayıcısıyla yedi yeni/özgün PNG sonucu ve
API kaydı ayrıca çıkış 0: `kanit-semalari.txt`. Kapsam/sır/korunan dosya kontrolü
`git-denetimi.json` içinde: 9 dosya, gizli değer eşleşmesi 0, korunan yol değişimi 0.

Sahte SHA-256: `66245172d82340cd50a2b6561ea42f95a4504cedbed7ed6ad833b0510253c5d4`;
resmî örnekle eşittir, gerçek uzak görselin hash'inden farklıdır.
Smoke ilk denemesi servis hazır olmadan bağlantı reddi aldı; kayıt
`smoke-ilk-baslangic-hatasi.txt` silinmedi. Sağlık 200 görüldükten sonra smoke geçti.
Yalnız bu tur açılan B4 konteyneri durdurulup kaldırıldı; diğer worktree/konteynerlere dokunulmadı.

## Gerçek uzak kanıtın kökeni ve incelemesi

Özgün PNG/JSON: `veri/calistirmalar/2026-12-04-1/sahneler/sahne-3-uzak.png[.json]`.
İş kaydı: `veri/b4-kanit/uzak-is-durumu.json`,
`is-ed6af0676eb649e1acbbd10d800edba8`, 2 Aralık 17:44:27–17:44:30 UTC.
Çalıştırma klasöründeki tarih işin gerçekleşme tarihi değildir.
`tests/smoke.py` gerçek modda istek çıktı alanını `-uzak` yapar; başarılı işin `sonuc.dosya`
ve metadata bunu doğrular. Kaydedilmemiş bir istek gövdesi varmış gibi gösterilmez.

PNG gerçekten açılıp incelendi: dişli dişleri, mekanik eklem/dairesel kutu, açık renk
gövde görünür; okunabilir metin veya belirgin filigran görülmedi, görünür gerilme yok.
Bu gözlem görüntüdeki metin yokluğunun otomatik/OCR garantisi değildir.

PR paketi (bu tur yeni üretim değildir):

- PNG: `veri/b4-kanit/lider-denetimi/uzak-pr/sahneler/sahne-3.png`
- Uyumlu sonuç JSON: `veri/b4-kanit/lider-denetimi/uzak-pr/sahneler/sahne-3.png.json`
- Değişmeyen özgün JSON: `veri/b4-kanit/lider-denetimi/uzak-pr/ozgun/sahne-3-uzak.png.json`
- Köken/bütünlük: `veri/b4-kanit/lider-denetimi/uzak-pr/butunluk.json`

SHA-256: `455db302998e3b7cae85842aed8102d6a45d401c469e4a86f820f4e3a9d8b71f`.
JSON'da yalnız `dosya` değişti; üretici ve 3,329 saniye tarihsel ölçümü korundu.
Eski HTTP 400 ve seed çıkarıldıktan sonraki gerçek başarı TEST-SONUCLARI.md içinde duruyor.
Bu tur uzak istek/retry/ücretli çağrı ve ağır model/GPU imajı indirme sayısı sıfırdır.

## Değişen dosyalar

`araclar/gorsel-uret/compose.gpu.yml`, `README.md`, `TEST-SONUCLARI.md`,
`LIDER-DENETIMI.md`, `tests/smoke.py`, `tests/compose_dogrula.ps1`,
`tests/test_denetim.py`, `tests/uzak_kanit.py`; ayrıca `docs/arastirma/gorsel-uret.md`.
Üretim app kodu, ortak sözleşme, kök ayarlar, resmî örnekler ve diğer bileşenler değişmedi.

## PR taslağı

### İlgili issue

Closes #14

### Ne yapıldı

Kök Compose ile GPU override yanlış build dizinini çözüyordu. Override mevcut
gorsel-uret servisini doğru context ile genişletir; orkestratör ağı ve model birimi korunur.
Gerçek HTTP dosya regresyonu ve önceki uzak görselin değiştirilmeden PR paketlenmesi
eklendi. Araştırmada güncel fiyat/lisans/BFL şartları ve geçmiş commit/push bilgileri düzeltildi.

### Kabul ölçütleri

- [x] Önceki 56 ve yeni 1 pytest regresyonu; dal/main sözleşmesiyle 57/57.
- [x] Kök Compose + GPU assertionları; port 8103, kurgu ile çakışma yok.
- [x] Ağsız gerçek HTTP başarı/hata/sonraki başarı; sözleşme dışı dosya yok.
- [x] Sahte SHA eşitliği ve gerçek uzak PNG/JSON bütünlüğü, şema çıkış 0.
- [x] Tarihsel 400 ve seed düzeltmesi korunuyor; yeni uzak çağrı yok.
- [ ] L1: Liderin ana yığın/model hazırlama yönergesini bağımsız uygulaması.
- [ ] L2/T10: Gerçek yerel üretim, OOM, süre, tepe VRAM/RAM ölçümü.
- [ ] L3: Aynı tohumla iki gerçek yerel üretimin hash eşitliği.

### Kanıtlar

Yukarıdaki PR PNG/JSON ve `veri/b4-kanit/lider-denetimi/` test logları.
Ölçülen sonuçlar komut tablosunda; 3,329 sn önceki uzak üretimdir, kopyalama süresi değildir.
Araştırma bağlantıları: `docs/arastirma/gorsel-uret.md` (3 Aralık resmî kaynak kontrolü).

### Kontrol listesi

- [x] Gizli bilgi/kişisel veri eklenmedi; üretilen medya ignored veri altında.
- [x] Ücretli araç ve yeni API çağrısı kullanılmadı.
- [x] Çıktılar ortak şemalara uyuyor; sözleşme değişmedi.

Taslak dosyadadır; PR açılmadı.
