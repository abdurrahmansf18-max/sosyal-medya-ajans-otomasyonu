# Sosyal Medya Ajans Otomasyonu

Matematik, robotik ve bilim konularında Türkçe Instagram Reels videoları üreten, yalnızca onaylanan videoları yayınlayan ve kendi kendini yöneten bir **yapay zekâ ajan ekibi**. Üniversite ajan dersi projesidir.

> Durum: **V1 geliştiriliyor.** Hedef: 2026-12-04.

## Nasıl çalışır?

Sistem dört katmandan oluşur:

| Katman | Ne | Teknoloji |
|---|---|---|
| 1. Arayüz | Çalıştırmayı başlatma, durum ve kayıtlar, videoyu onaylama / reddetme, geçmiş, ayarlar | Next.js + Tailwind CSS + TypeScript (`panel/`) |
| 2. Orkestratör | Ajans ekibinin yöneticisi; işi alt ajanlara dağıtır ve süreci yönetir | Claude Code (`ajans/CLAUDE.md`) |
| 3. Alt ajanlar | Konu, senaryo, doğrulama, video yönetmeni, Three.js, yayın, analiz | Claude Code alt ajanları (`ajans/.claude/agents/*.md`) |
| 4. Araçlar | Claude'un tek başına yapamadığı işler | Docker'da HTTP servisleri (`araclar/`) |
| Sabit işler | Araçları sırayla çağırma, bekleme, kayıt, yayın, istatistik, zamanlama; şefin emri altında, token harcamadan | n8n akışları (`n8n/`) |

Bir çalıştırma: konu → senaryo (5–20 sn, ilk 5 sn dikkat çekici) → doğrulama → sahne üretimi (Three.js, gerçekçi video, yapay zekâ görseli) → Türkçe seslendirme ve kurgu → **onay paneli** → yalnızca onaylananın Instagram'da yayını → istatistik ve analiz.

## Klasör yapısı

```text
ajans/          Orkestratör, alt ajanlar ve ajans hafızası (MD dosyaları)
n8n/            Sabit işlerin akışları (n8n; şefin emri altında, token harcamaz)
araclar/        threejs-render, wan-uret, gorsel-uret, seslendir, kurgu, instagram-yayinla, istatistik-al
panel/          Yönetim ve onay paneli
sozlesme/       Ajanlar ve araçlar arasındaki JSON şemaları ve örnek dosyalar
docs/arastirma/ Araç raporları (ücretsiz ve ücretli seçenekler)
veri/           Çalıştırma kayıtları (depoya girmez)
```

## Ekip

| Kişi | Rol |
|---|---|
| [@abdurrahmansf18-max](https://github.com/abdurrahmansf18-max) | Ekip lideri: ajan tasarımı (MD dosyaları), orkestrasyon, entegrasyon |
| [@Asif-Taash](https://github.com/Asif-Taash) | Arayüz ve yayın: panel, Instagram yayını, istatistik, seslendirme |
| [@MuhammedR21](https://github.com/MuhammedR21) | Medya üretimi: gerçekçi video, Three.js render, kurgu, görsel üretimi |

## Çalışma düzeni

1. Her iş bir **issue**'dur. Issue; amaç, istenen, girdiler, beklenen çıktılar, kabul ölçütleri ve testler, kurallar, teslim tarihi ve istenen kanıtları içerir.
2. Her issue için ayrı dal açılır: `issue-<numara>-<kisa-ad>` (ör. `issue-12-threejs-render`).
3. İş bitince **kanıtlı PR** açılır (çıktı dosyaları, test komutu ve sonucu, kabul listesi) ve açıklamada `Closes #<numara>` yazılır.
4. PR'ları ekip lideri inceler ve `main`'e birleştirir. `main`'e doğrudan gönderim yapılmaz.

## Kurallar

- Ücretli araç, servis veya API kullanılmaz.
- Her şey Docker içinde çalışır; bilgisayara doğrudan paket kurulmaz.
- Depoya gizli bilgi (anahtar, token, parola, `.env`) ve kişisel veri girmez. Anahtar adları yalnızca `.env.example` içindedir.
- Ajanlar ve araçlar arasındaki bütün veri `sozlesme/` içindeki şemalara uyar.

## Kurulum

Gerekenler: Docker ve Docker Compose (v2.20 veya üstü; `include` için). Yerel Wan ve görsel modeli için NVIDIA ekran kartı ve NVIDIA Container Toolkit. Bilgisayara başka bir şey kurulmaz; her şey Docker içinde çalışır.

1. Depoyu klonlayın ve kökte veri klasörünü oluşturun: `mkdir -p veri`
2. `.env.example` dosyasını `.env` olarak kopyalayın. `UID` ve `GID` değerlerini `id -u` ve `id -g` komutlarının çıktısıyla doldurun.
3. Claude aboneliği anahtarını alın (tarayıcıyla bir kez giriş gerekir):
   `docker compose run --rm -it orkestrator claude setup-token`
   Çıkan anahtarı `.env` içinde `CLAUDE_CODE_OAUTH_TOKEN=` satırına yazın.
4. Orkestratörü başlatın: `docker compose up -d orkestrator`
5. n8n'i başlatın: `docker compose up -d n8n`; http://127.0.0.1:5678 adresinde sahip hesabını oluşturun ve akışları yükleyin: `sh n8n/akis.sh ice-aktar` (ayrıntılar: `n8n/README.md`).

6. Yerel modelleri bir kez indirin (ekran kartlı bilgisayarda; Wan ~22 GB, Z-Image ~31 GB): `araclar/wan-uret/README.md` ve `araclar/gorsel-uret/README.md` → "Liderin bilgisayarında yerel çalıştırma". Modellerin indirildiği Docker birimleri `.env` içinde `WAN_MODEL_VOLUME`, `WAN_HUB_CACHE` ve `GORSEL_MODEL_VOLUME` ile seçilir.
7. Bütün sistemi ekran kartıyla başlatın:
   `docker compose -f docker-compose.yml -f araclar/wan-uret/compose.gpu.yml -f araclar/gorsel-uret/compose.gpu.yml up -d`
   Panel: http://127.0.0.1:3000. Instagram anahtarları ve test hesabı: `araclar/instagram-yayinla/README.md`.

Ekran kartı olmayan bilgisayarda `docker compose up -d` yeterlidir; o durumda `ayarlar.json` içinde `wan_uret.mod` ve `gorsel_uret.mod` için `uzak` (anahtar gerekir) veya `sahte` seçilir.

Bu bilgisayarda ölçülen (RTX 4060 Laptop 8 GB, 30 GB RAM): FastWan 5 sn klip ~6,5 dk, Wan2.2 yedeği adım başına ~56 sn (30 adım), Z-Image görsel ~50 sn; üç sahneli bir videonun bütün üretimi (Wan + Three.js + görsel + ses + kurgu) ~8 dk.

## Çalıştırma

- **Panelden:** "Çalıştır" düğmesi.
- **Terminalden tek komutla:** `docker compose exec orkestrator baslat icerik`. Komut çalıştırmayı başlatır ve olayları ekranda gösterir; sonrasında müdahale gerekmez. Yayın: `baslat yayin --video-id <video_id>`. Analiz: `baslat analiz`.
- **Şefle konuşarak:** Panelde "Sohbet" ekranı ya da terminalden `docker compose exec -it orkestrator sohbet`. Durum sorulur, içerik istekleri söylenir (şef hafızaya işler), "şimdi bir video üret" denebilir. Onay ve yayın panelde kalır.
- **Zamanlamayla:** n8n editöründe "Zamanlama" akışı (varsayılan kapalı): saatleri kutularda değiştirilir, akış yayınlanınca (Publish) çalıştırmalar kendiliğinden başlar. Ayrıntılar: `n8n/README.md`.

Orkestratör varsayılan olarak **kilitli izin moduyla** çalışır: Yalnızca `ajans/.claude/settings.json` içindeki izin listesinde olan araçları kullanabilir ve yalnızca `veri/` klasörüne yazabilir. Hocanın gösterdiği izinsiz mod (`--dangerously-skip-permissions`) yalnızca izole konteynerde bir seçenektir (`CLAUDE_IZIN_MODU=bypassPermissions`). Ayrıntılar: `orkestrator/README.md`.
