# Sosyal Medya Ajans Otomasyonu

Matematik, robotik ve bilim konularında Türkçe Instagram Reels videoları üreten, yalnızca onaylanan videoları yayınlayan ve kendi kendini yöneten bir **yapay zekâ ajan ekibi**. Üniversite ajan dersi projesidir.

> Durum: **Çalışır durumda (8 GB ekran kartında FastWan2.2 ile gerçek üretim yapıyor; tek komutla kurulum hazır).**

## Nasıl çalışır?

Sistem dört katmandan oluşur:

| Katman | Ne | Teknoloji |
|---|---|---|
| 1. Arayüz | Çalıştırmayı başlatma, durum ve kayıtlar, videoyu onaylama / reddetme, geçmiş, ayarlar | Next.js + Tailwind CSS + TypeScript (`panel/`) |
| 2. Orkestratör | Ajans ekibinin yöneticisi; işi alt ajanlara dağıtır ve süreci yönetir | Claude Code (`ajans/CLAUDE.md`) |
| 3. Alt ajanlar | Konu, senaryo, doğrulama, video yönetmeni, Three.js, yayın, analiz | Claude Code alt ajanları (`ajans/.claude/agents/*.md`) |
| 4. Araçlar | Claude'un tek başına yapamadığı işler | Docker'da HTTP servisleri (`araclar/`) |
| Sabit işler | Araçları sırayla çağırma, bekleme, kayıt, yayın, istatistik, zamanlama; şefin emri altında, token harcamadan | n8n akışları (`n8n/`) |

Bir çalıştırma: konu (bilimsel web aramalı) → senaryo (5–25 sn, ilk 5 sn dikkat çekici) → doğrulama → sahne üretimi (**FastWan2.2** gerçekçi video, isteğe bağlı LTX-2.5 Fast, Three.js 3B animasyon, Z-Image-Turbo yapay zekâ görseli) → Türkçe seslendirme ve kurgu → **onay paneli** → onaylananın otomatik Instagram yayını → istatistik ve analiz.

## Klasör yapısı

```text
ajans/          Orkestratör, alt ajanlar ve ajans hafızası (MD dosyaları)
n8n/            Sabit işlerin akışları (n8n; şefin emri altında, token harcamaz)
araclar/        threejs-render, wan-uret, gorsel-uret, seslendir, kurgu, instagram-yayinla, istatistik-al, yaziya-dok
panel/          Yönetim ve onay paneli
dis-erisim/     Panelin dışarıdan parolalı linkle açılması (varsayılan kapalı)
sozlesme/       Ajanlar ve araçlar arasındaki JSON şemaları ve örnek dosyalar
docs/arastirma/ Araç raporları (ücretsiz ve ücretli seçenekler)
veri/           Çalıştırma kayıtları (depoya girmez)
gizli/          Panelden bağlanan hesapların anahtarları (depoya girmez)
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

- Ücretli araç, servis veya API kullanılmaz. İstisna: sistemi kullanan kişi kendi ElevenLabs veya Higgsfield hesabını isteğe bağlı olarak bağlayabilir; bağlamazsa her şey ücretsiz seçeneklerle çalışır.
- Her şey Docker içinde çalışır; bilgisayara doğrudan paket kurulmaz.
- Depoya gizli bilgi (anahtar, token, parola, `.env`) ve kişisel veri girmez. Anahtar adları yalnızca `.env.example` içindedir.
- Ajanlar ve araçlar arasındaki bütün veri `sozlesme/` içindeki şemalara uyar.

## Tek Komutla Kurulum (Önerilen)

Gerekenler: **Docker** ve **Docker Compose (v2.20+)**. Yerel **FastWan2.2** (varsayılan) ve **Z-Image-Turbo** için **8 GB VRAM'li NVIDIA ekran kartı** (RTX 4060 Laptop ve 32 GB RAM ile denendi) ve **NVIDIA Container Toolkit**. Bilgisayara başka hiçbir paket kurulmaz; her şey Docker içinde çalışır.

**Linux / WSL2 / macOS:**

```bash
git clone https://github.com/abdurrahmansf18-max/sosyal-medya-ajans-otomasyonu.git && cd sosyal-medya-ajans-otomasyonu && ./kur.sh
```

**Windows (PowerShell):**

```powershell
git clone https://github.com/abdurrahmansf18-max/sosyal-medya-ajans-otomasyonu.git; cd sosyal-medya-ajans-otomasyonu; .\kur.ps1
```

Kurulum betiği sırasıyla şunları kendisi yapar:
1. NVIDIA GPU'yu algılar ve `.env` içine GPU Compose katmanlarını (`COMPOSE_FILE`) kalıcı olarak yazar.
2. `veri/` klasörünü ve `.env` dosyasını oluşturur (`UID`/`GID` otomatik dolar).
3. Claude Code aboneliği girişini (`claude setup-token`) ister. `LTX-2.5-Fast` seçildiyse ücretsiz Hugging Face `HF_TOKEN` girişini de ister (model sayfasında lisans onayı da gerekir).
4. Tüm Docker imajlarını derler.
5. Seçili yerel video modelini (varsayılan **`FastWan2.2-TI2V-5B`**, 4 adımlı) ve **`Z-Image-Turbo`** görsel modelini indirir (zaten önbellekteyse atlar).
6. 12 servisi ayağa kaldırır ve **n8n** akışlarını otomatik yükleyip etkinleştirir.

> **Notlar:**
> - **24 GB ekran kartı için (RTX 3090 gibi):** daha büyük `LTX-2.5-Fast` modeli seçilebilir: Linux/WSL2/macOS'ta `./kur.sh --model LTX-2.5-Fast`, Windows'ta `.\kur.ps1 -Model LTX-2.5-Fast`. En az 32–64 GB RAM, ~90 GB boş disk, ücretsiz `HF_TOKEN` ve [model sayfasında](https://huggingface.co/Lightricks/LTX-2.5-Diffusers) lisans onayı gerekir. Kurulumdan sonra **Ayarlar → Yerel Video Modeli** menüsünden de seçilir; model önce indirilmiş olmalıdır (aşağıda, elle kurulum 4. adım). LTX ile gerçek üretim henüz denenmedi.
> - **Ekran kartsız bilgisayar için:** `./kur.sh --cpu` (ardından panelde **Ayarlar → Video Üretimi** ve **Görsel Üretimi** için `uzak` seçilir). Testlerde kullanılan `sahte` mod panelde yer almaz; test ayar dosyasıyla verilir (`sozlesme/README.md` → "Test ayarları").
> - **Panel:** http://127.0.0.1:3000 · **n8n:** http://127.0.0.1:5678
> - **Şefe sesle yazma:** Sohbet ekranındaki mikrofona basıp konuşulur, söylenenler yazıya dökülür. Ücretsizdir, ekran kartını kullanmaz; ilk kullanımdan önce model bir kez indirilir (yaklaşık 3,1 GB, `araclar/yaziya-dok/README.md`).
> - **Telefondan veya başka yerden açma (isteğe bağlı):** panelde **Ayarlar → Dışarıdan Erişim** ile parola belirlenir ve link açılır; ücretsizdir, hesap gerekmez (`dis-erisim/README.md`).
> - **Instagram yayını (isteğe bağlı):** `.env` içinde `INSTAGRAM_USER_ID` ve `INSTAGRAM_ACCESS_TOKEN` doldurulur (`araclar/instagram-yayinla/README.md`).
> - **Claude hesabını değiştirme:** panelde **Ayarlar → Hesap Bağlantıları → Claude**. Proje klasöründe `docker compose run --rm -it orkestrator claude setup-token` ile yeni hesabın anahtarı alınır ve karta yapıştırılır; anahtar önce denenir, çalışmazsa kaydedilmez ve şimdiki hesap çalışmaya devam eder. Aynı anda tek hesap çalışır; yeniden başlatma gerekmez, süren iş eski hesapla biter. Güvenlik için yalnızca panelin kurulu olduğu bilgisayardan değiştirilir.
> - **Kendi hesabınız (isteğe bağlı):** ElevenLabs sesi veya Higgsfield videosu için panelde **Ayarlar → Hesap Bağlantıları**. Higgsfield API'si web aboneliğinden ayrı bakiye ister. Hesap yoksa veya hata verirse ücretsiz ses ve yerel model kullanılır.

### Güncelleme

Üretim veya paylaşım sürerken yapmayın; sırayla:

```bash
git pull --autostash
docker compose up -d --build --wait
docker compose restart
```

`--autostash`, panelden değiştirdiğiniz ayarları korur. Son adım gereklidir: `git pull` `ayarlar.json` dosyasını yeniden yazdığında çalışan servisler dosyanın eski kopyasına bağlı kalır, panelden yapılan değişiklikler onlara ulaşmaz. `docker compose restart` hepsini güncel dosyaya bağlar.

<details>
<summary>Elle adım adım kurulum (gelişmiş)</summary>

1. `mkdir -p veri && cp .env.example .env` (`UID`/`GID`, `CLAUDE_CODE_OAUTH_TOKEN`, gerekirse `HF_TOKEN` doldurun).
2. Claude aboneliği anahtarı: `docker compose run --rm -it orkestrator claude setup-token`
3. GPU ek dosyalarını `.env` içine yazın: `COMPOSE_FILE=docker-compose.yml:araclar/wan-uret/compose.gpu.yml:araclar/gorsel-uret/compose.gpu.yml:araclar/threejs-render/compose.gpu.yml`
4. Modelleri indirin:
   `docker compose run --rm --no-deps --entrypoint python wan-uret /opt/wan-uret/betikler/model_hazirla.py --model FastWan2.2-TI2V-5B --indir` (LTX için `--model LTX-2.5-Fast`)
   (Z-Image-Turbo için `araclar/gorsel-uret/README.md` → "Liderin bilgisayarında yerel çalıştırma").
5. Tüm sistemi başlatın: `docker compose up -d --build --wait`
6. n8n akışlarını yükleyin: `sh n8n/akis.sh ice-aktar`

</details>

## Çalıştırma

- **Panelden:** "Çalıştır" düğmesi.
- **Terminalden tek komutla:** `docker compose exec orkestrator baslat icerik`. Komut çalıştırmayı başlatır ve olayları ekranda gösterir; sonrasında müdahale gerekmez. Yayın: `baslat yayin --video-id <video_id>`. Analiz: `baslat analiz`.
- **Şefle konuşarak:** Panelde "Sohbet" ekranı ya da terminalden `docker compose exec -it orkestrator sohbet`. Durum sorulur, içerik istekleri söylenir (şef hafızaya işler), "şimdi bir video üret" denebilir. Onay ve yayın panelde kalır.
- **Zamanlamayla:** Panelde Ayarlar → Üretim Zamanlaması: her günün video saatleri, bir güne özel saatler ve otomatik analiz; aynısı şefe söylenerek de yapılır ("yarın 4 video olsun: 10, 13, 16, 20"). Saatleri n8n "Zamanlama" akışı her dakika denetler; akış yayınlı (Publish) olmalıdır. Ayrıntılar: `sozlesme/README.md` → "Üretim takvimi".

Orkestratör varsayılan olarak **kilitli izin moduyla** çalışır: Yalnızca `ajans/.claude/settings.json` içindeki izin listesinde olan araçları kullanabilir ve yalnızca `veri/` klasörüne yazabilir. İzinsiz mod (`--dangerously-skip-permissions`) yalnızca izole konteynerde bir seçenektir (`CLAUDE_IZIN_MODU=bypassPermissions`). Ayrıntılar: `orkestrator/README.md`.
