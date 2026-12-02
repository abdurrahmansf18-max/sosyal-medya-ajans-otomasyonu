# orkestrator — Claude Code konteyneri ve çalıştırıcı servisi

Orkestratör (Claude Code), liderin bilgisayarında izole bir Docker konteynerinde, arayüzsüz (`claude -p`) ve müdahalesiz çalışır. Konteynerdeki **çalıştırıcı servisi** (port 8000) çalıştırmaları başlatır, Claude Code'u çağırır, olay akışını üretir ve panele sunar. Sözleşme: `sozlesme/README.md` → "Panel ↔ orkestratör çalıştırıcısı".

## Uç noktalar

| Uç nokta | Açıklama |
|---|---|
| `POST /calistir` | Çalıştırma başlatır (HTTP 202, `calistir-yaniti`). Şemaya uymayan veya okunamayan gövde: HTTP 422 `GECERSIZ_ISTEK` |
| `GET /calistirmalar` | Bütün çalıştırmaların `durum.json` içerikleri (yeniden eskiye) |
| `GET /calistirmalar/{id}` | Bir çalıştırmanın durumu; bilinmeyen kimlik: HTTP 404 `CALISTIRMA_BULUNAMADI` |
| `GET /calistirmalar/{id}/olaylar` | Canlı olay akışı (SSE): her mesaj `data: <olay JSON'u>`; önce geçmiş olaylar, sonra yenileri; `bitis` olayından sonra akış kapanır |
| `GET /saglik` | `{"durum":"ok","arac":"orkestrator",...}` |

## Bir çalıştırma nasıl yürür?

1. Çalıştırıcı `veri/calistirmalar/<calistirma_id>/` klasörünü açar. Kimlik (`YYYY-AA-GG-<sıra>`, saat dilimi `TZ`) klasörün atomik oluşturulmasıyla ayrılır; aynı anda iki başlatma aynı kimliği alamaz.
2. `durum.json`'u oluşturur (`durum: calisiyor`, türe göre adımlar `bekliyor`) ve ilk olayı (`baslangic`; istekteki `not` mesaja eklenir) yazar.
3. Claude Code'u başlatır: `claude -p "<çalıştırma bilgisi>" --model opus --permission-mode dontAsk --settings /app/.claude/settings.json --output-format stream-json --verbose`. Çalışma dizini `/app`'tir (`ajans/` klasörü); `CLAUDE.md` ve `.claude/agents/` buradan yüklenir.
4. `stream-json` çıktısını `olaylar.jsonl`'ye çevirir (tek yazıcı): ajan mesajları, alt ajan çağrıları, komutlar ve araç işleri (`veri.arac`, varsa `veri.is_id`), izin reddi ve kullanım limiti uyarıları. `durum.json`'daki adım değişikliklerini izleyip `adim` olayları yazar.
5. Süreç nasıl biterse bitsin son olayı yazar: Durum hâlâ `calisiyor` ise `durum: hata` (`ORKESTRATOR_DURDU` veya `SURE_ASIMI`), önce `hata` sonra `bitis` olayı. Çalıştırıcı yeniden başlarsa yarım kalmış çalıştırmalar aynı biçimde kapatılır.

Çalıştırmalar **sırayla** yürütülür (abonelik limiti ve tek ekran kartı); aynı anda gelen başlatmalar kimliğini hemen alır ve sırada bekler (olay akışında uyarı görünür). Claude Code'un ham çıktısı hata ayıklama için `claude-akisi.jsonl` dosyasında tutulur (sözleşme dosyası değildir, panel okumaz).

## `ajans` komutları (orkestratörün defter tutması)

Orkestratör (Claude Code) durum, onay listesi ve hafıza dosyalarını bu komutlarla değiştirir. Kararları orkestratör verir; komutlar dosyaları atomik, şemaya uygun ve (onay listesinde) kilit kuralıyla yazar. Çıktı JSON'dur; çıkış kodu 0 başarılı, 1 hata, 3 araç işi sürüyor.

| Komut | Ne yapar |
|---|---|
| `ajans adim <id> <adim> <calisiyor\|tamamlandi\|hata\|atlandi> [--cikti <yol>] [--hata-kod K --hata-mesaj M]` | Adım durumunu ve zamanlarını yazar |
| `ajans durum <id> <onay_bekliyor\|tamamlandi\|hata> [--video-id V] [--hata-kod K --hata-mesaj M]` | Çalıştırmayı bitirir |
| `ajans is <arac> <istek_dosyasi> [--bekle-sn N]` | İsteği şemayla doğrular (`mod`/`yayin_modu` varsa reddeder), işi başlatır, bitene veya süre dolana kadar sorgular |
| `ajans is-bekle <arac> <is_id> [--bekle-sn N]` | Süren işi sorgulamaya devam eder |
| `ajans altyazi-aktar <id>` | `ses/anlatim.json` kelimelerini `istekler/kurgu.json` → `altyazi.kelimeler` alanına aktarır |
| `ajans onaya-sun <id>` | Onay listesine `bekliyor` kaydı ekler (açıklama ve etiketler `paylasim-metni.json`'dan) |
| `ajans hafiza-esitle` | `veri/hafiza/konu-gecmisi.json` onay durumlarını onay listesiyle eşitler |
| `ajans konu-ekle <id> [--video-id V]` | Çalıştırmanın konusunu konu geçmişine ekler |

## Sahte araçlarla uçtan uca deneme

Araçlar hazır olmadan orkestratörü baştan sona denemek için `sahte-araclar.mjs`, yedi aracın HTTP API'sini sözleşmedeki sahte mod davranışıyla sunar (örnek dosyaları kopyalar; istekleri şemayla doğrular; Wan işi `SAHTE_WAN_SN` saniye sürer). Test ayar kopyasında (`veri/ayarlar.test.json`) servis adresleri `http://localhost:8101` … `8107` yapılır ve servis şu komutla başlatılır:

```bash
# compose geçersiz kılma dosyasında:
#   environment: { AYARLAR_DOSYASI: /app/veri/ayarlar.test.json }
#   command: ["sh", "-c", "node /opt/calistirici/sahte/sahte-araclar.mjs & exec node /opt/calistirici/dist/index.js"]
docker compose exec orkestrator baslat icerik
```

Portlar: threejs-render 8101, wan-uret 8102, gorsel-uret 8103, seslendir 8104, kurgu 8105, instagram-yayinla 8106, istatistik-al 8107.

## İzinler (kilitli mod)

- Varsayılan izin modu `dontAsk`: Yalnızca `ajans/.claude/settings.json` içindeki izin listesinde olan araçlar çalışır, diğerleri soru sorulmadan reddedilir ve olay akışında `uyari` olarak görünür. Yazma yalnızca `/app/veri/` altına izinlidir. Bash'te izinli komutlar: `ajans`, `python3 sozlesme/dogrula.py`, `node --check`, `curl`, `jq`, `date`, `sleep`; birleşik komutlar (`&&`, `;`, `|`, heredoc) reddedilir.
- Bash kurallarında `Bash(önek:*)` biçimi öneki kelime sınırıyla eşler: `Bash(node --check:*)` çalışır, `Bash(node --check veri/:*)` çalışmaz (2.1.314'te denendi).
- İzin listesi `--settings` ile verilir. Claude Code, proje klasörü "güvenilir" olarak işaretlenmedikçe `.claude/settings.json` içindeki izinleri yok sayıyor (2.1.314'te denendi); `--settings` ile verilen dosya ise uygulanıyor.
- Hocanın gösterdiği izinsiz mod (`--dangerously-skip-permissions`) yalnızca izole konteynerde bir seçenektir: `.env` içine `CLAUDE_IZIN_MODU=bypassPermissions`. Konteynerde Claude anahtarı bulunduğu için varsayılan değildir.
- Alt ajanlar sırayla, ön planda çalışır (`CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1`). Claude Code'un kendi otomatik hafızası kapalıdır (`CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`); ajans hafızası `veri/hafiza/` altındadır. Bash komutlarının zaman aşımı varsayılan 5 dk, en fazla 10 dk; uzun araç işleri (Wan ~25 dk) "iş başlat, durumunu sor" düzeniyle izlenir.
- Konteynere `.env`'den yalnızca `CLAUDE_CODE_OAUTH_TOKEN` verilir; diğer araçların anahtarları bu konteynere girmez. `ANTHROPIC_API_KEY` tanımlanmaz.

## Ortam değişkenleri (`compose.yml`)

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `CLAUDE_CODE_OAUTH_TOKEN` | — | `claude setup-token` ile alınan abonelik anahtarı (kökteki `.env`) |
| `CLAUDE_MODELI` | `opus` | Orkestratörün ana oturumu |
| `CLAUDE_IZIN_MODU` | `dontAsk` | `dontAsk` veya `bypassPermissions` |
| `ZAMANLAMA_ICERIK`, `ZAMANLAMA_ANALIZ` | boş (kapalı) | Cron ifadesi, saat dilimi `TZ` (ör. `0 10 * * *`; 6 alan yazılırsa ilki saniyedir) |
| `CALISTIRMA_EN_UZUN_DK` | `180` | Bu süreyi aşan çalıştırma durdurulur ve `hata` olur |
| `CLAUDE_KOMUTU` | `claude` | Aboneliği kullanmadan deneme: `/opt/calistirici/sahte/sahte-claude.mjs` |
| `AYARLAR_DOSYASI` | `/app/ayarlar.json` | Test kopyası: `/app/veri/ayarlar.test.json` |

## Komutlar (depo kökünden)

```bash
# Servisi başlat
docker compose up -d orkestrator

# Terminalden tek komutla çalıştırma (müdahalesiz ilerler; olaylar ekranda akar,
# Ctrl+C yalnızca izlemeyi bırakır, çalıştırma sürer)
docker compose exec orkestrator baslat icerik
docker compose exec orkestrator baslat yayin --video-id v-2026-12-04-1
docker compose exec orkestrator baslat analiz --not "haftalık analiz"

# Abonelik kullanmadan deneme (sahte Claude komutu)
CLAUDE_KOMUTU=/opt/calistirici/sahte/sahte-claude.mjs docker compose up -d orkestrator

# Testler (Vitest; sahte Claude komutuyla, abonelik kullanmaz)
docker build -f orkestrator/Dockerfile --target test -t orkestrator-test . && docker run --rm orkestrator-test

# Çalışan Claude Code sürecini zorla durdurma denemesi
docker compose exec orkestrator sh -c 'kill -9 $(pgrep -f "^claude -p")'
```

Ana bilgisayara port açılmaz; panel çalıştırıcıya Docker ağında `http://orkestrator:8000` adresinden erişir.
