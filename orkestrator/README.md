# orkestrator — Claude Code konteyneri ve çalıştırıcı servisi

Orkestratör (Claude Code), liderin bilgisayarında izole bir Docker konteynerinde, arayüzsüz (`claude -p`) ve müdahalesiz çalışır. Konteynerdeki **çalıştırıcı servisi** (port 8000) çalıştırmaları başlatır, çalıştırmanın türüne göre Claude Code'u (şef) ve n8n akışlarını yürütür, olay akışını üretir ve panele sunar. Sözleşme: `sozlesme/README.md` → "Panel ↔ orkestratör çalıştırıcısı" ve "Orkestratör ↔ n8n".

## Uç noktalar

| Uç nokta | Açıklama |
|---|---|
| `POST /calistir` | Çalıştırma başlatır veya sıraya alır (HTTP 202, `calistir-yaniti`; `sira`: önündeki iş sayısı, 0 = hemen başladı). Şemaya uymayan veya okunamayan gövde: HTTP 422 `GECERSIZ_ISTEK`; şeritte zaten 10 iş sıradaysa HTTP 409 `KUYRUK_DOLU` |
| `GET /kuyruk` | Yürüyen ve sıradaki işler, sırasıyla; tahmini başlama ve bitiş (`kuyruk` şeması; `sozlesme/README.md` → "Çalıştırma kuyruğu") |
| `GET /claude-kota` | Claude aboneliğinin son okunan 5 saatlik ve haftalık kullanımı, yenilenme anları ve okunma anı (`claude-kota` şeması; `sozlesme/README.md` → "Claude kullanım kotası") |
| `GET /calistirmalar` | Bütün çalıştırmaların `durum.json` içerikleri (yeniden eskiye) |
| `GET /calistirmalar/{id}` | Bir çalıştırmanın durumu; bilinmeyen kimlik: HTTP 404 `CALISTIRMA_BULUNAMADI` |
| `GET /calistirmalar/{id}/olaylar` | Canlı olay akışı (SSE): her mesaj `data: <olay JSON'u>`; önce geçmiş olaylar, sonra yenileri; `bitis` olayından sonra akış kapanır |
| `POST /calistirmalar/{id}/iptal` | Çalışan veya sıradaki çalıştırmayı `KULLANICI_IPTAL` koduyla durdurur; olay akışı `bitis` ile kapanır |
| `POST /sohbetler`, `GET /sohbetler`, `GET /sohbetler/{id}`, `POST /sohbetler/{id}/mesajlar`, `GET /sohbetler/{id}/akis` | Şefle konuşma (`sozlesme/README.md` → "Şefle konuşma"): konuşmalar `veri/sohbetler/` altında, her yanıt aynı Claude Code oturumunu `--resume` ile sürdürür. Yeni konuşmaya hafıza özeti verilir, oturum kaydı kaybolursa konuşma özetinden sürer, hafızadaki değişiklik konuşmaya `islem` satırıyla yazılır (`src/sohbet.ts`) |
| `POST /n8n/sohbet-kaydi/tetikle` | Kayıt turu: 30 dakikadır sessiz konuşmada şef atlanan istekleri hafızaya işler ve konuşmanın özetini yazar; n8n "Zamanlama" her dakika çağırır, uç hemen döner |
| `/sef/...`, `POST /oneriler/{id}/karar` | Şefin `ajans ayarlar`, `ajans ayar-degistir`, `ajans calistir` ve `ajans kalite` komutları; kullanıcının şefin önerisine kararı (`sozlesme/README.md` → "Şefin ayar değiştirmesi"; `src/ayar-yonetimi.ts`, `src/sef-uclari.ts`) |
| `GET /yayin-plani` | Paylaşım takviminin sırası ve paylaşılamayan videolar (`sozlesme/README.md` → "Yayın takvimi"; `src/yayin-takvimi.ts`) |
| `GET /uretim-plani` | Bugünün üretim saatleri, başlatılanlar ve sıradaki saat (`sozlesme/README.md` → "Üretim takvimi"; `src/uretim-takvimi.ts`). n8n "Zamanlama" akışı her dakika `POST /n8n/uretim-takvimi/tetikle` çağırır |
| `GET /saglik` | `{"durum":"ok","arac":"orkestrator",...}` |
| `/n8n/...` | n8n köprüsü: akış başlatma ve bekleme (`ajans akis`), n8n'in ilerleme bildirimi, akış sonucu, defter ve hazırlık uçları, yayın takviminin dakikalık tetiklemesi (`sozlesme/README.md` → "Orkestratör ↔ n8n") |

## Bir çalıştırma nasıl yürür?

1. Çalıştırıcı `veri/calistirmalar/<calistirma_id>/` klasörünü açar. Kimlik (`YYYY-AA-GG-<sıra>`, saat dilimi `TZ`) klasörün atomik oluşturulmasıyla ayrılır; aynı anda iki başlatma aynı kimliği alamaz.
2. İsteği `calistir-istegi.json` olarak saklar, `durum.json`'u oluşturur (türe göre adımlar `bekliyor`) ve ilk olayı (`baslangic`; istekteki `not` mesaja eklenir) yazar. Şeritte başka iş yürüyorsa durum `sirada` olur (`siraya_alinma` ile) ve olay akışına "sırada bekliyor (önünde N iş var)" uyarısı düşer; sıra gelince durum `calisiyor`, `baslangic` gerçek başlama zamanı olur ve "Sıra geldi" mesajı yazılır. Şerit boşsa doğrudan `calisiyor` başlar.
3. n8n'e ulaşılabildiğini denetler (`GET /healthz`, `N8N_DENEME_SAYISI` deneme). Ulaşılamazsa çalıştırma Claude başlatılmadan `N8N_ULASILAMIYOR` ile biter: Sabit işler n8n olmadan yapılmaz. Sonra türe göre yürütür:
   - `icerik`: Yaşayan hafızayı hazırlar (eksik dosyaları `hafiza-sablonu/`'ndan oluşturur, eski biçimi taşır) ve konu geçmişini onay listesiyle eşitler, şefi başlatır: `claude -p "<çalıştırma bilgisi>" --model <şefin modeli> --effort <şefin effort'u> --agents <alt ajan tanımları> --append-system-prompt-file /app/CLAUDE.md --permission-mode dontAsk --settings /app/.claude/settings.json --output-format stream-json --verbose`. Çalışma dizini `/app`'tir (`ajans/` klasörü); `.claude/agents/` ve şefin `hafiza` becerisi (`.claude/skills/hafiza/`) buradan yüklenir. `CLAUDE.md` yalnızca şefe sistem istemi olarak verilir; `settings.json`'daki `claudeMdExcludes` onun proje hafızası olarak alt ajanlara da eklenmesini önler. Şef sabit işleri `ajans akis` ile n8n'e verir.
   - `yayin`: **Claude'u başlatmaz**; n8n "Yayın" akışını başlatır ve sonucunu bekler.
   - `analiz`: n8n "İstatistik" akışını başlatır; uygun kayıt yoksa adım `atlandi` olur ve Claude başlatılmaz. Varsa **yalnızca analiz ajanını** başlatır: `claude -p ... --agent analiz --agents <analiz.md'den> --setting-sources user --settings ...` (şefin talimatı yüklenmez; model ve effort ayarlardan). Ajan bitince raporu (`veri/analiz/<tarih>.json`) şemayla denetler ve adımı bitirir.
4. `stream-json` çıktısını ve n8n bildirimlerini `olaylar.jsonl`'ye yazar (tek yazıcı): ajan mesajları, alt ajan çağrıları, komutlar, n8n akışları ve araç işleri (`ajan: "n8n"`, `veri.akis`, varsa `veri.is_id`), izin reddi ve kullanım limiti uyarıları. `durum.json`'daki adım değişikliklerini izleyip `adim` olayları yazar; olayın `ajan` alanı adımı kimin yürüttüğünü gösterir (`orkestrator`, `n8n`, `calistirici`).
5. Süreç nasıl biterse bitsin son olayı yazar: Durum hâlâ `calisiyor` ise `durum: hata` (`ORKESTRATOR_DURDU` veya `SURE_ASIMI`), önce `hata` sonra `bitis` olayı. Çalıştırıcı yeniden başlarsa yarım kalmış (`calisiyor`) çalıştırmalar aynı biçimde kapatılır; `sirada` olanlar ise `calistir-istegi.json`'dan eski sıralarıyla yeniden sıraya alınır ve n8n hazır olunca (en çok `ACILIS_BEKLEMESI_SN`) sırayla başlar.
6. Claude kullanım sınırına takılan çalıştırma `CLAUDE_SINIRI` ile ve sade bir nedenle biter ("Claude kullanım sınırı doldu; 14:50'de açılıyor…"). Üretim şeridi sınır açılana kadar (artı `CLAUDE_SINIR_PAYI_SN`) bekler; iş aynı istekle **bir kez** yeniden denenir ve sıranın başına girer. Kullanıcının durdurduğu iş, zaten yeniden deneme olan iş, videosu çıkmış iş ve yayın yeniden denenmez (aynı video iki kez üretilmez). Ayrıntı: `sozlesme/README.md` → "Çalıştırma kuyruğu".
7. Her Claude oturumunun (üretim, analiz, şefle sohbet ve kayıt turu) akışındaki `rate_limit_event` satırlarından aboneliğin kullanımını okur ve `veri/claude-kota.json`'a yazar (`GET /claude-kota`). Claude Code bu satırı sınır dolmadan da, oturum başında ve yüzde değiştikçe yazar; Claude çalışmıyorsa bilgi eskir. Kayıt yoksa (ilk kurulum) son 10 akış dosyasına bir kez bakar. Hesap kimliği ve e-posta yazılmaz.

İçerik ve analiz çalıştırmaları **sırayla** yürütülür (üretim şeridi; abonelik limiti ve tek ekran kartı). Yayınlar kendi şeritlerinde sıralıdır ve üretimi beklemez. Aynı anda gelen başlatmalar kimliğini hemen alır ve `sirada` bekler; her şeritte en çok 10 iş sırada durabilir. Sıradaki iş `POST /calistirmalar/{id}/iptal` ile sıradan çıkarılır, arkasındakiler bir öne geçer. Tahmini başlama, aynı türden son 10 başarılı çalıştırmanın ortanca süresinden hesaplanır (geçmiş yoksa verilmez). Claude Code'un ham çıktısı hata ayıklama için `claude-akisi.jsonl` dosyasında tutulur (sözleşme dosyası değildir, panel okumaz).

## `ajans` komutları (şefin defter tutması ve n8n akışları)

Şef (Claude Code) durum dosyasını bu komutlarla değiştirir ve sabit işleri n8n akışlarına verir. Kararları şef verir; komutlar dosyaları atomik, şemaya uygun ve (onay listesinde) kilit kuralıyla yazar. Çıktı JSON'dur; çıkış kodu 0 başarılı, 1 hata, 3 akış sürüyor. Şefin izin listesinde yalnızca `adim`, `durum`, `akis`, `akis-bekle` vardır; diğer komutlar n8n'in defter uçlarıyla aynı işi yapar ve elle onarım içindir. Şef araç işi başlatamaz.

| Komut | Ne yapar |
|---|---|
| `ajans adim <id> <adim> <calisiyor\|tamamlandi\|hata\|atlandi> [--cikti <yol>] [--hata-kod K --hata-mesaj M]` | Adım durumunu ve zamanlarını yazar |
| `ajans durum <id> <onay_bekliyor\|tamamlandi\|hata> [--video-id V] [--hata-kod K --hata-mesaj M]` | Çalıştırmayı bitirir |
| `ajans akis <akis> <id> [--bekle-sn N]` | n8n akışını çalıştırıcı üzerinden başlatır (`POST /n8n/akis-baslat`), bitene veya süre dolana kadar (varsayılan 540 sn) bekler. n8n'e ulaşılamazsa `{"tamam": false, "kod": "N8N_ULASILAMIYOR"}` |
| `ajans akis-bekle <akis_is_id> [--bekle-sn N]` | Süren akışı beklemeye devam eder |
| `ajans altyazi-aktar <id>` | `ses/anlatim.json` kelimelerini `istekler/kurgu.json` → `altyazi.kelimeler` alanına aktarır |
| `ajans kalite <id> <gecti\|kaldi> --not "<ne gördün>"` | Şefin kalite incelemesini `kalite-raporu.json` → `sef_incelemesi` alanına yazar (`POST /sef/kalite`). Otomatik denetimde `hata` bulgusu varken `gecti` reddedilir; rapor yoksa `KALITE_RAPORU_YOK`, video sonradan değiştiyse `KALITE_RAPORU_ESKI` |
| `ajans onaya-sun <id>` | Onay listesine `bekliyor` kaydı ekler (açıklama ve etiketler `paylasim-metni.json`'dan). Önce kalite kapısı: rapor güncel değilse, `hata` bulgusu varsa veya şef geçirmediyse `KALITE_KONTROLU` ile reddeder (sahte üretim muaf; `sozlesme/README.md` → "Kalite denetimi") |
| `ajans karar <id> <tur> "<gerekçe>" [--kimden <ajan>] [--kime <ajan>]` | Şefin kararını denetler (çalıştırma var mı, tür geçerli mi: `yeniden-dene`, `geri-gonder`, `talep-kabul`, `talep-red`, `atla`, `bitir`). Dosyaya yazmaz; çalıştırıcı komutu olay akışına `ajan_mesaji` + `veri.karar` olarak yazar |
| `ajans calistir <icerik\|analiz> [--not <metin>]` | Yalnızca konuşmada (şef, kullanıcının isteğiyle): çalıştırıcıya `POST /calistir`; çalıştırma sıraya girer |
| `ajans kuyruk` | Yürüyen ve sıradaki işler (`GET /kuyruk`); şef "sırada ne var?" sorusunu bununla yanıtlar |
| `ajans hafiza-hazirla` | Yaşayan hafızanın (`veri/hafiza/`) eksik dosyalarını `hafiza-sablonu/`'ndan oluşturur, eski biçimdeki tercihleri kayıpsız tabloya, 2026-12-23 öncesinin `hoca-tercihleri.md` dosyasını kayıtlarıyla `kullanici-tercihleri.md`'ye taşır (öncesinin kopyası `veri/hafiza/eski/`); şablona sonradan eklenen açıklama satırlarını ekler; eski kurala göre `aktif` yazılmış notsuz onay satırlarını (Dayanak yalnızca `onay · <video_id>`) `bilgi` yapar; kapanmış (değiştirildi, kaldırıldı, süresi doldu, bilgi, ekip talebi, uygulandı, reddedildi) ve 90 günden eski kayıtları `veri/hafiza/arsiv/`'e taşır. Açık kayıtlara dokunmaz. Çalıştırıcı bunu açılışta ve her içerik çalıştırmasının başında da yapar |
| `ajans hafiza-esitle` | `veri/hafiza/konu-gecmisi.json` onay durumlarını onay listesiyle eşitler |
| `ajans konu-ekle <id> [--video-id V]` | Çalıştırmanın konusunu konu geçmişine ekler |

## Sahte araçlarla uçtan uca deneme

Araçlar hazır olmadan orkestratörü baştan sona denemek için `sahte-araclar.mjs`, yedi aracın HTTP API'sini sözleşmedeki sahte mod davranışıyla sunar (örnek dosyaları kopyalar; istekleri şemayla doğrular; Wan işi `SAHTE_WAN_SN` saniye sürer). Sahte araçlar orkestratör konteynerinde çalışır; n8n akışlarının da ulaşabilmesi için test ayar kopyasında (`veri/ayarlar.test.json`) servis adresleri `http://orkestrator:8101` … `8107` yapılır ve servis şu komutla başlatılır:

```bash
# compose geçersiz kılma dosyasında:
#   environment: { AYARLAR_DOSYASI: /app/veri/ayarlar.test.json }
#   command: ["sh", "-c", "node /opt/calistirici/sahte/sahte-araclar.mjs & exec node /opt/calistirici/dist/index.js"]
docker compose exec orkestrator baslat icerik
```

Portlar: threejs-render 8101, wan-uret 8102, gorsel-uret 8103, seslendir 8104, kurgu 8105, instagram-yayinla 8106, istatistik-al 8107. Hata denemesi: `veri/sahte-hata.json` → `{"arac": "kurgu", "kalan": 2}` o aracın sonraki iki işini `SAHTE_HATA` ile bitirir (her işte yeniden okunur). `{"arac": "seslendir", "tur": "uyusmaz", "kalan": 2}` ise işi tamamlar ama sonucu gerçek mod gibi gösterir (`saglayici: edge-tts`) ve kelimeleri istekteki metinle uyuşmaz; şefin gerçek moddaki içerik denetimini sınamak içindir.

## Ajan modelleri ve effort

Şefin ve alt ajanların modeli ile effort'u `ayarlar.json` → `ajan_modelleri`'nden gelir (panelin Ayarlar ekranı veya konuşmada şefe söyleyerek; kurallar: `sozlesme/README.md` → "Ajan modelleri"). Tek bir videoya özel seçim varsa o çalıştırmada `<K>/ayarlar.json` geçerlidir. Her içerik/analiz çalıştırması ve her sohbet yanıtı başlarken yeniden okunur; sürmekte olanı değiştirmez.

- Alt ajan tanımları `.claude/agents/*.md`'den okunur, seçilen `model` ve `effort` eklenip `--agents` ile verilir. Claude Code'da `--agents` tanımı aynı adlı proje dosyasının yerine geçer; dosyadaki `model` satırı yalnızca ayarda karşılığı olmayan ajan için geçerlidir (2.1.314'te denendi).
- Geçerli seçim çalıştırmanın başında olay akışına yazılır: `Ajan modelleri (Karma): sef opus/high, konu sonnet/medium, ...`. `ayarlar.json` okunamaz veya şemaya uymazsa uyarı yazılır ve varsayılan kullanılır.
- `CLAUDE_CODE_EFFORT_LEVEL` ortam değişkeni bu seçimlerin hepsini ezer; `compose.yml`'da bu yüzden tanımlı değildir.

## İzinler (kilitli mod)

- Varsayılan izin modu `dontAsk`: Yalnızca `ajans/.claude/settings.json` içindeki izin listesinde olan araçlar çalışır, diğerleri soru sorulmadan reddedilir ve olay akışında `uyari` olarak görünür. Yazma yalnızca `/app/veri/` altına izinlidir. Dış kaynak araştırması için `WebSearch` ve güvenilir bilimsel alan adlarıyla kısıtlı `WebFetch(domain:...)` yalnızca `konu` ve `dogrulama` alt ajanlarına tanımlıdır; medya/dosya indirme yasaktır. Bash'te izinli komutlar: `ajans adim|durum|akis|akis-bekle`, `python3 sozlesme/dogrula.py`, `node --check`, `jq`, `date`, `sleep`; birleşik komutlar (`&&`, `;`, `|`, heredoc) reddedilir. Araç servislerine doğrudan istek (`curl`) izinli değildir: Sabit işler n8n akışlarındadır.
- Bash kurallarında `Bash(önek:*)` biçimi öneki kelime sınırıyla eşler: `Bash(node --check:*)` çalışır, `Bash(node --check veri/:*)` çalışmaz (2.1.314'te denendi).
- İzin listesi `--settings` ile verilir. Claude Code, proje klasörü "güvenilir" olarak işaretlenmedikçe `.claude/settings.json` içindeki izinleri yok sayıyor (2.1.314'te denendi); `--settings` ile verilen dosya ise uygulanıyor.
- İzinsiz mod (`--dangerously-skip-permissions`) yalnızca izole konteynerde bir seçenektir: `.env` içine `CLAUDE_IZIN_MODU=bypassPermissions`. Konteynerde Claude anahtarı bulunduğu için varsayılan değildir.
- Alt ajanlar sırayla, ön planda çalışır (`CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1`). Claude Code'un kendi otomatik hafızası kapalıdır (`CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`); ajans hafızası `veri/hafiza/` altındadır. Bash komutlarının zaman aşımı varsayılan 5 dk, en fazla 10 dk; uzun akışlar (Wan ~25 dk) `ajans akis` / `ajans akis-bekle` ile parça parça beklenir.
- Konteynere `.env`'den yalnızca `CLAUDE_CODE_OAUTH_TOKEN` verilir; diğer araçların anahtarları bu konteynere girmez. `ANTHROPIC_API_KEY` tanımlanmaz.
- **Claude hesabını panelden değiştirme** (`GET`/`PUT /claude-hesap`, sözleşme → "Claude hesabı"): Panelden girilen abonelik anahtarı önce küçük bir istekle denenir (Haiku, araçsız, tek tur, boş klasörde, oturum saklanmadan; en çok 90 sn). Çalışırsa `gizli/claude/hesap.json`'a (konteynerde `/var/lib/claude-hesap`, 0600) yazılır ve `.env`'dekinin yerine geçer; her Claude süreci başlarken dosyayı yeniden okur, yeniden başlatma gerekmez. Süren süreç eski anahtarla biter. Çalışmayan anahtar kaydedilmez. Ajanların `Read` izni `/app/**` ile sınırlı olduğu için dosyayı okuyamazlar. Kurulumdaki anahtara dönmek için `gizli/claude/hesap.json` silinir.

## Ortam değişkenleri (`compose.yml`)

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `CLAUDE_CODE_OAUTH_TOKEN` | — | `claude setup-token` ile alınan abonelik anahtarı (`CLAUDE_KIMLIK_MODU=abonelik`) |
| `ANTHROPIC_API_KEY` | — | Kalıcı kullanımda API anahtarı (`CLAUDE_KIMLIK_MODU=api`) |
| `CLAUDE_KIMLIK_MODU` | `abonelik` | `abonelik` (OAuth) veya `api` (`ANTHROPIC_API_KEY`) |
| `CLAUDE_HESAP_KLASORU` | `/var/lib/claude-hesap` | Panelden girilen abonelik anahtarının klasörü (`gizli/claude/` bağlanır); `hesap.json` varsa `CLAUDE_CODE_OAUTH_TOKEN` yerine kullanılır |
| `CLAUDE_MODELI` | `opus` | Şefin modeli; yalnızca `ayarlar.json`'da `ajan_modelleri` yoksa kullanılır |
| `CLAUDE_IZIN_MODU` | `dontAsk` | `dontAsk` veya `bypassPermissions` |
| `CALISTIRMA_EN_UZUN_DK` | `180` | Bu süreyi aşan çalıştırma (ve n8n akışı) durdurulur ve `hata` olur |
| `CLAUDE_SEF_AZAMI_TUR`, `CLAUDE_ANALIZ_AZAMI_TUR`, `CLAUDE_SOHBET_AZAMI_TUR` | `90`, `25`, `30` | Token tasarruflu, güvenli `--max-turns` sınırı (`0` = sınırsız) |
| `N8N_ADRESI` | `http://n8n:5678` | n8n'in Docker ağındaki adresi |
| `N8N_DENEME_SAYISI`, `N8N_DENEME_ARALIGI_SN` | `3`, `5` | n8n'e ulaşılamazsa yeniden deneme; sonra `N8N_ULASILAMIYOR` |
| `ACILIS_BEKLEMESI_SN` | `600` | Yeniden başlarken sıradaki işler n8n'i en çok bu kadar bekler; sonra yine sırayla başlar (n8n yoksa her biri kendi denemesinden sonra `N8N_ULASILAMIYOR` ile biter) |
| `CLAUDE_SINIR_PAYI_SN` | `120` | Claude kullanım sınırı dolunca üretim şeridi, sınırın açılışından bu kadar saniye sonrasına kadar yeni iş başlatmaz (saat farkı ve gecikmeli açılış için) |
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
