# n8n — sabit işlerin akışları

n8n, ajansın **sabit işlerini** (her seferinde aynı biçimde yapılan, düşünme gerektirmeyen işler: araçları sırayla çağırmak, bitmelerini beklemek, kayıt tutmak, yayın, istatistik, zamanlama) **token harcamadan** yürüten akış aracıdır. Akışlar editörde kutular hâlinde görünür ve kod bilmeden değiştirilebilir.

n8n ana orkestratör değildir. Ekibi şef (orkestratör, Claude Code) yönetir; n8n şefin emri altındaki bir araçtır. Düşünme gerektiren işler (konu, senaryo, doğrulama, sahne planı, Three.js kodu, paylaşım metni, analiz yorumu) şefte ve alt ajanlarda kalır.

- Sürüm: **n8n Community 3.4.2** (ücretsiz; kendi bilgisayarımızda Docker'da çalışır; lisansı iç kullanıma izin verir).
- n8n içinde **yapay zekâ kutucuğu ve Anthropic/OpenAI kimlik bilgisi kullanılmaz.** Claude aboneliği yalnızca Claude Code'da kullanılır; abonelik anahtarı n8n'e verilmez.
- Kullanım verisi dışarıya gönderilmez (telemetri, sürüm bildirimi ve şablon galerisi kapalı). Saat dilimi `Europe/Istanbul`.
- Konteyner, kalıptaki root olmayan `node` kullanıcısıyla çalışır.

## Başlatma

```bash
docker compose up -d n8n
curl -s http://127.0.0.1:5678/healthz      # {"status":"ok"}
```

- Editör ve API yalnızca bu bilgisayardan açılır: **http://127.0.0.1:5678** (port yalnızca `127.0.0.1`'e bağlıdır; başka bir bilgisayardan erişilemez). Portu değiştirmek için `.env` içine `N8N_PORT=<port>` yazın.
- Diğer servisler n8n'e Docker ağından `http://n8n:5678` adresiyle ulaşır; n8n de araçlara ve çalıştırıcıya Docker ağındaki adlarıyla (`http://orkestrator:8000`, `http://seslendir:8000` …) ulaşır.
- n8n'in verisi (akışlar, çalışma geçmişi, sahip hesabı, şifreleme anahtarı) `n8n-verisi` Docker biriminde tutulur. Konteyner silinip yeniden kurulsa da korunur; yalnızca `docker compose down -v` birimi siler.

## İlk açılış: sahip hesabı

İlk açılışta editör bir **sahip hesabı** (e-posta, ad, parola) oluşturmanızı ister. Hesap yalnızca bu bilgisayardaki n8n'de tutulur; bilgileri depoya, issue'ya veya `.env.example`'a yazılmaz. Parolayı unutursanız: `docker compose exec n8n n8n user-management:reset` (akışlar silinmez, hesap yeniden oluşturulur).

## Akışlar depoda

Akış tanımları `n8n/akislar/*.json` dosyalarında tutulur; **asıl kaynak depodaki dosyalardır.**

| Komut (depo kökünden, n8n çalışırken) | Ne yapar |
|---|---|
| `sh n8n/akis.sh ice-aktar` | `n8n/akislar/*.json` dosyalarını n8n'e yükler (aynı kimlikli akışın üzerine yazar). Dosyasında `"active": true` olan akışlar yayınlanır (etkinleşir) |
| `sh n8n/akis.sh disa-aktar` | n8n'deki bütün akışları `n8n/akislar/` altına yazar. Tarih, sürüm ve paylaşım bilgisi gibi her seferinde değişen alanlar atılır; dosya adı akış kimliğinden gelir (`SaglikKontrolu` → `saglik-kontrolu.json`) |
| `sh n8n/akis.sh yedekle` | n8n verisinin tamamını `n8n/yedek/<zaman>/` altına kopyalar (n8n birkaç saniye durur) |

Editörde yapılan bir değişikliği depoya kaydetmek için: editörde **Save**, gerekiyorsa **Publish**; sonra `sh n8n/akis.sh disa-aktar`, `git diff n8n/akislar/` ile kontrol, commit ve PR.

Yeni kurulan bir bilgisayarda: `docker compose up -d n8n`, sahip hesabını oluşturun, sonra `sh n8n/akis.sh ice-aktar`.

## Akışlar

| Akış | Dosya | Ne yapar | Nasıl başlar |
|---|---|---|---|
| Sağlık kontrolü | `saglik-kontrolu.json` | Araçların ve çalıştırıcının `/saglik` uçlarını sorgular; hangisinin ayakta olduğunu ve modunu gösterir | Editörde elle (**Execute**) veya `GET http://n8n:5678/webhook/saglik-kontrolu` |

Editördeki görünüşleri: `n8n/ekran/` (ör. `saglik-kontrolu.png`).

## Yedekleme

- Yedek: `sh n8n/akis.sh yedekle` → `n8n/yedek/<zaman>/` (`database.sqlite` ve şifreleme anahtarını içeren `config`). Klasör depoya girmez (`n8n/.gitignore`); **gizli bilgi içerir, paylaşmayın.**
- Geri yükleme:
  ```bash
  docker compose stop n8n
  docker compose cp -a n8n/yedek/<zaman>/. n8n:/home/node/.n8n/
  docker compose start n8n
  ```
- Yalnızca akışlar gerekiyorsa yedeğe gerek yoktur: Depodaki dosyalar `sh n8n/akis.sh ice-aktar` ile yeniden yüklenir.

## Sürüm

Sürüm `n8n/compose.yml` içinde sabittir (`n8nio/n8n:3.4.2`). Yükseltme: önce `sh n8n/akis.sh yedekle`, sonra `compose.yml`'deki sürümü değiştirip `docker compose up -d n8n`; akışların çalıştığını Sağlık kontrolü ve sahte araçlı bir çalıştırmayla doğrulayın, sonra PR açın. Sürüm notları: https://github.com/n8n-io/n8n/releases
