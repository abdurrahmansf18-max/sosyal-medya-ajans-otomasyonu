# dis-erisim — paneli dışarıdan parolalı linkle açma

Panel yalnızca kurulu olduğu bilgisayardan açılır (`http://127.0.0.1:3000`). Bu servis, kullanıcı istediğinde paneli telefondan veya başka bir yerden açmak için bir internet linki oluşturur. Ücretsizdir; hesap, alan adı veya modem ayarı gerekmez.

## Kullanım

1. Panelde **Ayarlar → Dışarıdan Erişim** kartında bir parola belirleyin (en az 10 karakter).
2. Linkin ne kadar açık kalacağını seçip **Linki aç**'a basın. Link hazır olunca kare kodu telefonla okutun veya linki kopyalayın.
3. Linki açan kişi önce parolayı girer. İşiniz bitince **Linki kapat**.

Görünüşleri: `panel/ekran/dis-erisim.png`, `panel/ekran/dis-erisim-giris.png` (örnek linkle).

Bilinmesi gerekenler:

- Link her açılışta değişir. Bilgisayar kapanırsa veya servis yeniden başlarsa link kapanır ve kendiliğinden açılmaz.
- Bilgisayar uyku modundayken link çalışmaz.
- Parolayı bilen kişi panelde her şeyi yapabilir: video onaylar, paylaşır, ayar değiştirir. Yapamadığı iki şey vardır: dış linkin parolasını değiştirmek ve yeni link açmak.

## Nasıl çalışır?

```text
telefon ──https──► Cloudflare ──tünel──► cloudflared ──► kapı (127.0.0.1) ──► panel:3000
                                         └────────── dis-erisim konteyneri ─────────┘
```

- **Tünel:** Cloudflare Quick Tunnel (`cloudflared`, resmî imajdan). Bilgisayarda dışarıya port açılmaz; bağlantıyı içeriden `cloudflared` kurar. Servis, linkin dışarıdan gerçekten bu kapıya ulaştığını görmeden linki göstermez; ulaşmıyorsa en çok üç ayrı link dener.
- **Kapı** (`src/kapi.ts`): İnternete açılan tek parçadır. Oturumu olmayan hiçbir istek panele gitmez; giriş sayfası dışında bir şey sunulmaz.

| Koruma | Ayrıntı |
|---|---|
| Parola | Yalnızca scrypt özeti `gizli/.env`'de saklanır (`PANEL_PAROLA_OZETI`); kapı özeti link açıkken bellekte tutar |
| Deneme sınırı | 15 dakikada aynı adresten 5, toplam 40 yanlış deneme |
| Oturum | 7 gün; `HttpOnly`, `Secure`, `SameSite=Lax` çerez. Link kapanınca bütün oturumlar biter |
| Başka siteler | Veri değiştiren istekler yalnızca panelin kendi sayfasından kabul edilir |
| Önbellek ve arama | Yanıtlar aradaki sunucularda saklanmaz (`private`); arama motorlarına kapalıdır |
| Konteyner | Hiçbir klasör, anahtar veya port bağlanmaz; dosya sistemi salt okunurdur |

## Sınırlar

- Quick Tunnel için Cloudflare çalışma garantisi vermez ve aynı anda en çok 200 isteğe izin verir ([belge](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)). 2026-12-16'da Cloudflare, denenen linklerin hiçbirine DNS kaydı açmadı (`docs/arastirma/instagram-yayinla.md`). Böyle bir durumda kart "link dışarıdan açılmadı" der; daha sonra yeniden denenir.
- Quick Tunnel canlı akışı (SSE) taşımaz. Panel, linkten açıldığında canlı ekranı ve sohbeti kendiliğinden başka bir yolla günceller (`panel/src/lib/akis.ts`).
- n8n editörü linkten açılmaz; panelde ona giden bağlantılar dışarıdan bakınca gizlenir.

Değerlendirilen diğer yollar: **ngrok** ücretsiz planı ayda 1 GB ve 20.000 istekle sınırlıdır ([belge](https://ngrok.com/docs/pricing-limits/free-plan-limits)); panel birkaç saniyede bir yenilendiği için yetmez. **Tailscale Funnel** ücretsizdir ve linki hiç değişmez, ama hesap açmak ve bir kez giriş yapmak gerekir ([belge](https://tailscale.com/docs/features/tailscale-funnel)). Kalıcı link gerekirse `src/tunel.ts`'teki `TunelAcici` arayüzüne eklenebilir.

## Başlatma ve test

Servis `docker compose up -d` ile diğerleriyle birlikte başlar. Uçları: `sozlesme/README.md` → "Panel ↔ dış erişim".

```bash
docker compose up -d --build dis-erisim panel

# Testler (Vitest; internet gerekmez, cloudflared taklit edilir)
docker run --rm -w /opt/dis-erisim -v "$PWD/sozlesme:/app/sozlesme:ro" sosyal-medya-ajans/dis-erisim:yerel npm test
```

| Ortam değişkeni | Varsayılan | Açıklama |
|---|---|---|
| `PANEL_ADRESI` | `http://panel:3000` | Girişten sonra isteklerin gittiği panel |
| `TUNEL_PROTOKOLU` | `http2` | `cloudflared` bağlantısı: `http2` (TCP) veya `quic` (UDP) |
