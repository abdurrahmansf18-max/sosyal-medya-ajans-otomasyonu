# istatistik-al — araç raporu

Issue #9. Yayınlanan gönderilerin Instagram istatistikleri. Deneme tarihi: 2026-12-02.

## Kullanılan ücretsiz yol

- **Instagram Graph API** (Meta), ücretsiz. Ekibin test hesabı `@bilim.ajansi` (İçerik Üretici / Creator, herkese açık) ve Meta uygulaması `Bilim Ajansi Yayin` (geliştirme modunda, yayınlanmamış).
- **Erişim anahtarı:** Meta iş portföyü `Bilim Ajansı` içindeki **sistem kullanıcısının** anahtarı; süresi **"hiçbir zaman dolmaz"** seçildi. Gerekirse aynı ekrandan (İş Ayarları → Sistem kullanıcıları) iptal edilip yenisi üretilir. Anahtar yalnızca `.env` içinde durur.
- **Adres:** `https://graph.facebook.com/v27.0/…`. Bu anahtar `graph.instagram.com` adresinde çalışmaz (`401 Invalid OAuth access token - Cannot parse access token`); bu yüzden adres `INSTAGRAM_GRAPH_URL` ile ayarlanabilir, varsayılanı `graph.facebook.com`'dur.

### Issue metninden sapma: "Instagram Login" yolu

Issue, Facebook sayfası gerektirmeyen "Instagram API with Instagram Login" yolunu öngörüyordu. 2026-12-02 tarihinde Meta uygulama panelinde bu yol ayrı seçenek olarak görünmedi; "Instagram API" kullanım durumunda yalnızca **"API setup with Unified login"** (iş portföyü zorunlu) ve **Facebook ile giriş** (Facebook sayfası zorunlu) seçenekleri vardı. Kullanılan yol:

1. Kullanım durumu "Instagram'da mesajlaşmayı ve içeriği yönet" ile uygulama oluşturuldu (iş portföyü bağlanmadan).
2. Ücretsiz bir iş portföyü (`Bilim Ajansı`) açıldı; **iş doğrulaması yapılmadı** ("sonra doğrula").
3. Instagram hesabı portföye eklendi; bir **sistem kullanıcısı** (Admin) oluşturulup uygulamaya ve Instagram hesabına tam erişim verildi; anahtar bu kullanıcıdan üretildi.

Facebook sayfası **gerekmedi**. Bu bilgi `instagram-yayinla` (#8) için de geçerlidir.

## Gereken izinler

| İzin | Neden |
|---|---|
| `instagram_basic` | Medya alanları (`permalink`, `timestamp`, `like_count`, `comments_count`) |
| `instagram_manage_insights` | Insights metrikleri (`views`, `reach`, `saved`, `shares`) |
| `instagram_content_publish` | Bu araç kullanmaz; aynı anahtar #8'de yayın için kullanılır |

`GET /me/permissions` ile doğrulandı: üç izin `granted`. **App Review gerekmedi**: Uygulama geliştirme modunda ve yalnızca kendi iş portföyümüzdeki hesaba erişiyor (Meta'nın "yalnızca sahip olduğum işletme için" senaryosu, Standart Erişim).

## Instagram'ın verdiği ve vermediği değerler

| Şema alanı | Kaynak | Not |
|---|---|---|
| `begeni` | `like_count` | Hesap beğeni sayısını gizlerse gelmez → alan yazılmaz |
| `yorum` | `comments_count` | |
| `izlenme` | insights `views` | 2025'ten beri izlenme ölçüsü budur |
| `erisim` | insights `reach` | Meta'ya göre tahmini bir ölçümdür |
| `kaydetme` | insights `saved` | |
| `paylasim` | insights `shares` | |
| `permalink`, `yayin_zamani` | `permalink`, `timestamp` | |

**Artık verilmeyen ölçüler:** `impressions` (v22.0'dan beri: *"the impressions metric is no longer supported"*) ve Reels'e özel eski `plays`. Araç bunları istemez. Reels için ek olarak `ig_reels_avg_watch_time`, `ig_reels_video_view_total_time`, `total_interactions` gibi metrikler de var; sözleşmenin `istatistik` şemasında karşılıkları olmadığı için okunmaz (şema değişikliği liderin kararıdır).

**Uydurma değer yok:** Bir metrik medya türü için desteklenmiyorsa Instagram hata (kod 100) döner ve araç o alanı yazmaz. Instagram'ın kendisi `0` döndürdüğünde ise değer `0` yazılır; bu Instagram'ın verdiği değerdir (ham yanıtlar kanıtlarda).

## Deneme sonuçları

Test hesabına elle atılmış bir gönderi (görsel, `17942301246123623`, 2026-12-02 12:08 UTC):

| Değer | Instagram uygulaması (12:11 civarı) | Araç (12:11:44Z) |
|---|---|---|
| Beğeni | 1 | 1 |
| Yorum | 0 | 0 |
| Kaydetme | 0 | 0 |
| Paylaşım | 0 | 0 |
| Görüntülemeler | `--` (henüz hesaplanmadı) | 2 |
| Görüntüleyenler (erişim) | `--` (henüz hesaplanmadı) | 0 |

- Beğeni, yorum, kaydetme ve paylaşım **aynı**.
- Görüntüleme ve erişim, uygulamada yeni gönderi için `--` olarak görünürken API ilk dakikalarda `0` döndürdü, birkaç dakika sonra görüntüleme `2` oldu. **Sonuç:** Insights değerleri **gecikmeli** gelir; yeni bir gönderi için ilk dakikalarda eksik veya düşük görünür. Analiz çalıştırmasının (haftalık) gönderiden en az bir gün sonra yapılması anlamlıdır.
- Var olmayan medya kimliği → `MEDYA_BULUNAMADI` (Instagram: kod 100, alt kod 33).

## Sınırlar

- İstek sınırı: Meta, iş kullanım durumu başına saatlik çağrı sınırı uygular; araç her gönderi için 5 çağrı yapar (1 medya + 4 metrik). Analiz çalıştırmasındaki birkaç gönderi için sınırdan çok uzaktır. Sınır aşılırsa Instagram'ın hata kodu `INSTAGRAM_HATASI` mesajında görünür.
- Hesap düzeyinde istatistikler (takipçi demografisi vb.) bu aracın kapsamı dışında.

## Alternatifler ve ücretli seçenekler (yalnızca bilgi)

- **Instagram Login yolu (graph.instagram.com):** Meta panelinde yeniden ayrı seçenek olarak sunulursa yalnızca `INSTAGRAM_GRAPH_URL=https://graph.instagram.com` ve o yolun anahtarıyla çalışır; kod değişmez.
- **Facebook Login for Business:** Instagram hesabının bir Facebook sayfasına bağlanmasını gerektirir; bu projede gerekmedi.
- **Ücretli üçüncü taraf analiz araçları** (Sprout Social, Hootsuite, Iconosquare vb.): Aynı Graph API verisini panelde gösterir; proje kuralı gereği kullanılmadı.
