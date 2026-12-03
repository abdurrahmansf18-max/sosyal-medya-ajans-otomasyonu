# B1 — lider denetimi düzeltmeleri, 3 Aralık 2026

## Güncel sonuç

**125 pytest geçti, 0 başarısız**, 1 Starlette/AnyIO deprecation uyarısı.
İlk kontrol eski test imajında **99 geçti / 6,64 sn**; son güncel test imajı
**125 geçti / 6,42 sn**, çıkış 0. Yeni dosya 26 denetim regresyonu içerir;
önceki testlerin sayısı korunmuştur. Eski bağlantı testinin yanlış beklenen kodu
HF_SPACE_KAPALI → HF_BAGLANTI olarak düzeltildi; sunucu hata testleri gerçek
Gradio AppError tipini kullanıyor. Ham hata kaydı testi artık mesajın hiç yazılmamasını arıyor.

Gerçek sahte HTTP smoke **geçti / çıkış 0**. Tek gerçek uzak smoke
**başarısız / çıkış 1**; video yok. **U1/U2 açık**. Dört lider yerel kabulü bekliyor.
Ücretli çağrı, otomatik tekrar, ağır GPU imajı/model indirme yapılmadı.
Servis son CPU imajıyla Healthy, `/saglik` 200 ve mod sahte bırakıldı.

## Ön kontrol

- Yalnızca `B1-Wan-Video` üzerinde çalışıldı; diğer worktree'ler değiştirilmedi.
- Dal `issue-11-wan-uret`; başlangıç/son HEAD `23524659b24cfd682f3ce247025f0ecf46f0be7b`.
  Uzak `issue-11-wan-uret` aynı SHA'da. İlk commit/push daha önce yapılmış.
- `git fetch origin` sonrası main `d4c153cde05497d83d02c24f491eb4729bddd0c0`.
  Dalın yapılandırılmış upstream'i origin/main; main'e göre 1 ileri / 5 geri.
  Merge/rebase/checkout/commit/push/PR yapılmadı.
- Issue #11 ve altı yorumu GitHub bağlantısından yeniden okundu; CLAUDE.md,
  mevcut sözleşme, önceki 99 test raporu ve gerçek teşhis kayıtları incelendi.
- Güncel main'in sözleşme/API/çalışma ortamı farkları okundu. Salt okunur test
  girdisi için `git archive origin/main` kopyası ignored kanıt dizinine açıldı;
  main dosyaları çalışma dalına alınmadı. Aynı B1 Compose dosyaları bu referansa
  kopyalanıp güncel ana yığınla da normalize edildi. Referans `.env` yalnızca
  `.env.example` kopyasıdır; gerçek token taşınmadı.
- Her iki sözleşme kopyasında testler **125/125**; argümansız doğrulama **0**.
  Güncel main referansındaki koşu 7,05 sn sürdü. Ortak şemalar değiştirilmedi.

## Bulgu matrisi

| Bulgu | Kök neden | Düzeltme | Regresyon testi | Gerçek sonuç | Kalan engel |
|---|---|---|---|---|---|
| Çalışan servis b1-kanit yazıyor | `zerogpu.uret` her çağrıda kalıcı klasör/JSONL açıyordu | Varsayılan WAN_TANI=0; açık tanı özel geçici dizinde, 64 KiB/iş, 0600, symlink reddi, iş sonunda temizlik; ham mesaj yok | `test_tani_kapali_alt_surec_kanit_olusturmaz` başarı/hata; `test_tani_boyut_siniri_ve_kisisel_veri_yok`; `test_tani_symlink_hedefini_degistirmez`; `test_acik_tani_is_sonunda_temizlenir` | Geçti. `normal_http.py` gerçek başarı ve hata HTTP işlerinde klasör oluşmadığını ayrıca doğruladı | Yok |
| Kök Compose + GPU yolu yanlış | Override `context: .` ve Dockerfile yolu, ilk -f dosyası kökteyken depo köküne çözülüyordu; config sözdizimsel geçse bile build yanlış konumdaydı | Override context `./araclar/wan-uret`; aynı include servisine uygulanır; kök kullanım komutları | `betikler/compose_dogrula.ps1` normalize model assertionları | Dal ve güncel main referansı geçti; tek wan-uret, aynı default ağ/model birimi, /app, UID/GID, port 8000, doğru Dockerfile; CPU GPU gerektirmiyor | Gerçek yerel model/GPU build liderde; burada yapılmadı |
| Ağ hatası HF_KOTA oluyor | Genel exception metninde quota/exceeded/unavailable aranıyordu | Neden zincirinde somut ağ tipi önce; HTTP durumları ayrı; içerik eşlemesi yalnızca Gradio AppError ve belirli sunucu ifadeleri | `test_ag_ve_saglayici_hatalari_ayri`, `test_http_durumu_mesajdan_once`, mevcut SDK/tek-submit testleri | DNS, ret, kesilme, TLS, timeout, 401/403, 429/kota, GPU kapasitesi, Space ve geçersiz yanıt testleri geçti | Yeni uzak denemenin alttaki istisnası kaydedilmedi; HF_URETIM_HATASI gözlemi korunur |
| U1/U2 gerçek uzak video eksik | Önceki gerçek denemede GPU kapasitesi yoktu; yeni denemede genel sağlayıcı hatası | Ücretsiz hesap/token/kota/Space/API/SSE ön kontrolü; ardından yalnızca bir gerçek submit | Gerçek smoke ve şema doğrulamaları; sentetik test U1/U2 sayılmaz | POST 202 → calisiyor → HF_URETIM_HATASI, 11,275 sn, smoke 1, video yok | U1/U2 açık; son hatanın ayrıntılı dış nedeni bilinmiyor |
| Sağlayıcı araştırması eksik | Önceki karşılaştırma dar ve fal fiyatı doğrulanmamıştı | WaveSpeed, SiliconFlow, Alibaba Model Studio, fal; fiyat/birim/5 sn/kota/hesap/kaynak/tarih tablosu | Resmî kaynak okuması; anlık doğrulanamayan fiyat/ücretsiz hak açıkça belirtilir | Araştırma güncellendi; ücretli entegrasyon yok | SiliconFlow anlık konsol fiyatı ve bazı ücretsiz haklar doğrulanamadı; tahmin edilmedi |
| Kök .env.example eksik | B1'e özgü gizli olmayan seçenekler yalnız Compose'daydı | HF_SPACE, WAN_URET_PORT, WAN_MODEL_VOLUME, WAN_HUB_CACHE, WAN_TANI; açıklamalar ve güvenli varsayılanlar | Normalize Compose ve gerçek sır taraması | Geçti; diğer mevcut değişkenler korunur | Yok |
| Teslim/dokümantasyon güncel değil | 2 Aralık commit öncesi anlatım güncelmiş gibi duruyordu | Güncel durum / tarihsel kanıt ayrımı, ilk push bilgisi, hata/tanı/GPU yönergeleri | Git kapsamı, doküman incelemesi ve gerçek komut çıktıları | README, TEST-SONUCLARI, araştırma ve bu rapor güncel | Bağımsız inceleme, U1/U2 ve lider kabulleri bekliyor |

## HF hata ayrımı

| Durum | Kod | Kanıt/test |
|---|---|---|
| DNS, içte socket.gaierror | HF_DNS | Gerçek httpx ConnectError neden zinciri |
| Bağlantı reddi | HF_BAGLANTI_REDDEDILDI | ConnectionRefusedError zinciri |
| Bağlantı kesilmesi | HF_BAGLANTI_KESILDI | ReadError / RemoteProtocolError |
| TLS/sertifika | HF_TLS | SSLCertVerificationError zinciri |
| HTTP connect/read timeout | HF_ZAMAN_ASIMI | httpx timeout tipleri; mesajında quota olsa bile |
| HTTP 401/403 | HF_YETKI | HTTPStatusError; quota metni önceliği değiştirmez |
| HTTP 429 / sunucunun açık kota aşımı | HF_KOTA | HTTPStatusError / Gradio AppError |
| ZeroGPU tahsis kapasitesi | HF_GPU_MESGUL | Gerçek geçmiş AppError metni; tek submit korunur |
| Space kapalı | HF_SPACE_KAPALI | HTTP 404/503 veya belirli Gradio Space mesajı |
| Geçersiz video/alt süreç yanıtı | HF_YANIT_GECERSIZ | Geçersiz yapı, köken ve alt süreç testleri |
| Diğer ağ hatası | HF_BAGLANTI | ConnectError; mesajında quota/Space unavailable olsa bile |
| Genel sağlayıcı hatası | HF_URETIM_HATASI | Genel RuntimeError, metninde GPU quota exceeded olsa bile |

Bütün kodlar sabit Türkçe mesaj döndürür. Token, Authorization başlığı, ham sağlayıcı
mesajı veya kişisel bilgi yanıt/tanıya kopyalanmaz. Yeni gerçek hatanın metni
saklanmadığından kök nedeni tahmin edilmez ve bu görevde ikinci submit yapılmaz.

## Gerçek komutlar ve çıktılar

Komutlar B1 depo kökünde PowerShell'de çalıştırıldı. Python/testler Docker içindedir.

```powershell
# Başlangıçtaki değişmemiş imaj
docker run --rm --network none --user 1000:1000 -v "${PWD}/sozlesme:/app/sozlesme:ro" b1-wan-test
# 99 passed, 1 warning in 6.64s; çıkış 0

# Son imaj: bağımlılık katmanları CACHED; GPU Dockerfile kullanılmadı
docker build --target test -t b1-wan-test araclar/wan-uret
docker build --target runtime -t b1-wan-wan-uret araclar/wan-uret
docker run --rm --network none --user 1000:1000 -v "${PWD}/sozlesme:/app/sozlesme:ro" b1-wan-test
# 125 passed, 1 warning in 6.42s; çıkış 0

./araclar/wan-uret/betikler/compose_dogrula.ps1
# GEÇTİ: kök Compose + GPU override; tek wan-uret, ortak ağ/model volume,
# build/Dockerfile, UID/GID, /app, port 8000; CPU GPU gerektirmiyor.
docker compose -f docker-compose.yml -f araclar/wan-uret/compose.gpu.yml config --quiet
# çıkış 0; gerçek GPU build/model çalıştırılmadı

$env:AYARLAR_DOSYASI='/app/veri/ayarlar.test.json'
docker compose -p b1-wan -f docker-compose.yml up -d --no-build --wait wan-uret
Get-Content -Raw araclar/wan-uret/tests/smoke.py | docker compose -p b1-wan -f docker-compose.yml exec -T wan-uret python - --kanit-klasoru /app/veri/b1-kanit/lider-denetimi/sahte --calistirma-klasoru veri/calistirmalar/2026-12-03-91
# 200 / 202 / calisiyor / tamamlandi; 422 ve 404 doğru; çıkış 0

docker run --rm --network none --user 1000:1000 -v "${PWD}/sozlesme:/app/sozlesme:ro" -v "${PWD}/araclar/wan-uret/app:/opt/wan-uret/app:ro" -v "${PWD}/araclar/wan-uret/betikler:/betikler:ro" b1-wan-test python /betikler/normal_http.py
# sahte tamamlandi, uzak HF_TOKEN_YOK: ikisinden sonra da b1_kanit_var=false; GEÇTİ

docker run --rm --network none --user 1000:1000 -v "${PWD}/sozlesme:/app/sozlesme:ro" b1-wan-test python sozlesme/dogrula.py
# SONUÇ: geçerli; çıkış 0
```

Güncel main doğrulamasında aynı Docker komutunun sozlesme bind kaynağı
`veri/b1-kanit/lider-denetimi/main-reference/sozlesme` olarak kullanıldı.
Compose assertionı da bu kopyanın kökünde çalıştırıldı. Model hazırlama ve üretim
aynı Compose servisini, `wan-modeller` kaynağını ve HF_HUB_CACHE'i kullanır.
Normalize modelde Dockerfile `Dockerfile.gpu`, context `B1-Wan-Video/araclar/wan-uret`,
model volume `wan-uret-modeller → /modeller`, çalışma dizini `/app`, kullanıcı `1000:1000`.
Env içeren tam Compose JSON'u sır sızdırmamak için dosyaya yazılmadı.

Sahte ffprobe: **H.264 MP4, 704×1280, 24 fps, 5,041667 sn**.
Kaynak ve çıktı SHA-256 aynı:
`20a36c9780529226aeb601a29374921aacec16aa4e96f0665f67fd7e1b2a4fc5`.
Sağlık, başlatma, ara/son durum ve sahte sonuç için resmî `dogrula.py` çağrıları
11 dosyada ayrı ayrı **0** verdi (`sema-kanit.json`). Uzak başarılı video-sonucu yoktur.

## Tek gerçek uzak deneme

```powershell
Get-Content -Raw araclar/wan-uret/betikler/uzak_teshis.py | docker compose -p b1-wan -f docker-compose.yml exec -T -e WAN_KANIT_KLASORU=/app/veri/b1-kanit/lider-denetimi/on-kontrol wan-uret python -
# ücretsiz hesap/token 200; kota 295.899288/300; overquotaUsed=0;
# RUNNING zero-a10g; API/SSE 200; TEK_DENEMEYE_UYGUN; submit=0
Get-Content -Raw araclar/wan-uret/tests/smoke.py | docker compose -p b1-wan -f docker-compose.yml exec -T wan-uret python - --real --kanit-klasoru /app/veri/b1-kanit/lider-denetimi/uzak --calistirma-klasoru veri/calistirmalar/2026-12-03-92
# POST 202; calisiyor; HF_URETIM_HATASI; smoke çıkış 1
```

İş `is-99b217f60378413093ac8456d2dfed0c`, UTC
`2026-12-03T11:12:04.447626Z` → `11:12:15.722779Z`
(Türkiye 14:12:04–14:12:15), **11,275153 sn**. Yeni uzak video/ffprobe/başarılı
sonuç yok; eski calisiyor ve kapasite hata kanıtları değiştirilmedi.
Tanı kapalıydı: alttaki hata sınıfı/metni kaydedilmedi. Bu deneme için kapasite
yoktu veya kota doldu iddiası yapılamaz. Önceki kapasite bulgusu tarihsel kalır.

Deneme sonrası aynı salt okunur betik farklı `on-kontrol-son` hedefine çalıştırıldı:
14:14:57 Türkiye saati kota **290,946728/300**, overquotaUsed **0**.
Ölçülen fark **4,952560 GPU-sn**; üretim başarısı kanıtı değildir. Ücretli kullanım
yoktur. İlk otomatik onay reddi, ekli kullanıcı talimatındaki açık tek-deneme
yetkisi incelemeye sunulunca giderildi; reddedilen ilk komut çalışmadı. Toplam yeni
gerçek submit **1**. Başka deneme/otomatik takip yapılmadı.

## Değişen dosyalar ve Git kapsamı

Kökte yalnız `.env.example`; ayrıca `docs/arastirma/wan-uret.md`.
`araclar/wan-uret/` altında:

- `app/providers/tani.py`, `app/providers/zerogpu.py`.
- `compose.yml`, `compose.gpu.yml`.
- `betikler/uzak_teshis.py`; yeni `betikler/compose_dogrula.ps1`, `betikler/normal_http.py`.
- `tests/smoke.py`, `tests/test_remote.py`, `tests/test_gradio_sse_regression.py`;
  yeni `tests/test_audit_regression.py`.
- `README.md`, `TEST-SONUCLARI.md`; yeni `LIDER-DENETIMI.md`.

Toplam **16 dosya: 12 tracked değişiklik, 4 untracked yeni dosya**; staged boş.
`git diff --check` **0**. Korunan sozlesme/ajans/ayarlar/kök Compose diff'i boş.
Yeni kaynaklar/dokümanlar ve bu turdaki metin kanıtları mevcut `.env` içindeki gerçek
sır değerlerine karşı tarandı: **0 eşleşme**. `.env` tracked değil, kanıt dizini ignored.
Mevcut diğer worktree'ler ve ana dal değiştirilmedi. Son Git kanıtı
`git-denetimi.json`; LF/CRLF uyarıları içerik hatası değildir.

## PR'a eklenecek gerçek kanıtlar

Depo köküne göre yollar; `veri/` depoya alınmaz. `main-reference` ve ZIP'i PR'a
yüklemek gerekmez. Token veya tam normalize ortam çıktısı eklenmez.

| Kanıt | Yol |
|---|---|
| Son 125 test | `veri/b1-kanit/lider-denetimi/pytest-final.txt` |
| Güncel main ile test/sözleşme | `veri/b1-kanit/lider-denetimi/pytest-origin-main.txt`, `sozlesme-origin-main.txt` |
| Dal sözleşmesi | `veri/b1-kanit/lider-denetimi/sozlesme.txt` |
| Compose assertionları | `veri/b1-kanit/lider-denetimi/compose.txt`, `compose-origin-main.txt` |
| Normal serviste klasör yok | `veri/b1-kanit/lider-denetimi/normal-http.json` |
| Sahte HTTP ve SHA | `veri/b1-kanit/lider-denetimi/sahte-smoke.txt`, `sahte/*.json` |
| Sahte gerçek dosya/sonuç | `veri/calistirmalar/2026-12-03-91/sahneler/sahne-1.mp4`, `sahne-1.mp4.json` |
| Yeni HF ön/son kontrol | `veri/b1-kanit/lider-denetimi/on-kontrol/on-kontrol.jsonl`, `on-kontrol-son/on-kontrol.jsonl` |
| Tek uzak hata/calisiyor | `veri/b1-kanit/lider-denetimi/uzak-smoke.txt`, `uzak/uzak-is-durumu-calisiyor.json`, `uzak/uzak-is-durumu-hata.json` |
| Gerçek HTTP dosyalarının resmî şeması | `veri/b1-kanit/lider-denetimi/sema-kanit.json` |
| Git/sır kontrolü | `veri/b1-kanit/lider-denetimi/git-denetimi.json` |

## Hazır Issue #11 durum metni — gönderilmedi

> B1 lider denetimi düzeltildi: servis varsayılan b1-kanit üretmiyor; açık tanı
> geçici/sınırlı ve ham metinsiz. Kök Compose + GPU override aynı servis/ağ/model
> volume ile doğrulandı. Ağ/kota/kapasite hata ayrımı için regresyonlar eklendi.
> Docker testleri 125/125; gerçek sahte HTTP, SHA-256 ve ortak sözleşme geçti.
> 3 Aralık 14:12 Türkiye saatindeki tek kontrollü uzak iş
> is-99b217f60378413093ac8456d2dfed0c, 11,275 sn sonra HF_URETIM_HATASI ile bitti.
> Token/API/SSE/kota ön kontrolü geçmişti; alttaki hata metni kaydedilmediğinden
> bu sonucun kapasite/kota olduğu iddia edilmiyor. Gerçek MP4 yok, U1/U2 açık.
> Ölçülen ücretsiz kota farkı 4,952560 GPU-sn; ödeme ve retry yok. Önceki gerçek
> calisiyor kanıtları korunuyor. Dört yerel kabul lideri bekliyor. Değişiklikler
> bağımsız inceleme için hazır; bu turda commit/push/PR yapılmadı.

## PR açıklaması taslağı — gönderilmedi

### İlgili issue

Closes #11

### Ne yapıldı

Wan servisi normal çalışmada kalıcı tanı dosyası yazmıyor; açık tanı iş ömrü ve
64 KiB ile sınırlı. Ana Compose GPU build yolu düzeltildi; ağ ve model volume
ortaklığı assertionlarla doğrulandı. HF ağ/HTTP/Gradio hata ayrımı ve 26 yeni
regresyon eklendi; .env.example, kullanım belgeleri ve dört sağlayıcının resmî
fiyat/kota araştırması güncellendi.

### Kabul ölçütleri

- [x] API/FIFO/mod/medya/sahte SHA regresyonları; gerçek sahte HTTP smoke.
- [x] Normal başarı/hata işlerinde b1-kanit oluşmaz; açık tanı güvenli ve sınırlı.
- [x] Kök Compose + GPU override, CPU GPU bağımsızlığı, ortak ağ/model volume.
- [x] Docker 125 test ve güncel main sözleşmesi doğrulaması.
- [x] U3 gerçek calisiyor; önceki kayıtlar ve bu turun kaydı korunur.
- [ ] U1/U2 gerçek uzak klip ve ffprobe: son tek denemede HF_URETIM_HATASI, video yok.
- [ ] Lider L1/L2/L3/L4: yerel kurulum, FastWan/T9, Wan yedeği ve I2V.

### Kanıtlar

- Çıktı dosyaları: yukarıdaki gerçek kanıt tablosu; sahte MP4 ile sonuç JSON'u.
- Çalıştırılan test komutu: yukarıdaki Docker/Compose/HTTP komutları.
- Test sonucu: 125 geçti/0 başarısız; gerçek sahte smoke 0, gerçek uzak smoke 1;
  ortak doğrulama 0; kaynak/kopya SHA-256 eşit. Uzak başarılı video eklenemedi.

### Kontrol listesi

- [x] Gizli bilgi veya kişisel veri eklenmedi.
- [x] Ücretli araç kullanılmadı.
- [x] Mevcut API ve sahte çıktılar sozlesme/ şemalarına uyuyor.
- [ ] Gerçek uzak çıktı şeması: başarılı çıktı yok; U1/U2 kapanmadı.

Bu taslak açık kabulleri gizlemez. Bağımsız inceleme öncesinde PR açılmadı.
