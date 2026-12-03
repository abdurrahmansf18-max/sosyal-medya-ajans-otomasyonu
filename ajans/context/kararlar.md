# Ajans kararları

Bu dosya ajansın çalışma biçimini belirleyen kesinleşmiş sistem kararlarını kaydeder. Ekip yönetir; yeni karar PR ile eklenir. Eski karar silinmez: Durumu `değiştirildi (<tarih>: ...)` veya `kaldırıldı` olarak güncellenir.

| Tarih | Karar | Gerekçe | Durum | Etkilediği alanlar |
|---|---|---|---|---|
| 2026-11-30 | Ajan ana yapısı: şef (orkestratör) ve konu, senaryo, doğrulama, video, yayın, analiz ajanları | Hocaya sunuldu ve onaylandı | aktif (video ajanı, video yönetmeni ve Three.js ajanı olarak ikiye ayrıldı) | Ekip, görev haritası |
| 2026-12-01 | Şef Claude Code (Opus) ile çalışır; çalıştırma başladıktan sonra müdahale edilmeden kendi kendine ilerler | Hocanın tarif ettiği çalışma biçimi; Claude aboneliği yalnızca Claude Code'da kullanılır | aktif | Şef, çalıştırıcı |
| 2026-12-01 | Kilitli izin modu: yalnızca izin listesindeki araçlar, yalnızca `veri/` altına yazma | İzole konteynerde bile şefin ana yapıyı ve ayarları değiştirememesi | aktif | Şef, alt ajanlar, hafıza |
| 2026-12-02 | Alt ajan modelleri: doğrulama Opus (bilimsel denetim); konu, senaryo, video yönetmeni, Three.js, yayın, analiz Sonnet | Doğrulama hatası yayına giden bilimsel yanlışa yol açar; diğer işler için Sonnet yeterli ve daha az kullanım harcar | aktif | Alt ajanlar |
| 2026-12-02 | Senaryo en fazla 3 tur yeniden yazılır; üçüncü ret sonrası çalıştırma `DOGRULAMA_RED` ile biter | Sonsuz düzeltme döngüsünü önlemek | aktif | Şef, senaryo ve doğrulama ajanları |
| 2026-12-02 | Araçlar: threejs-render, wan-uret, gorsel-uret, seslendir, kurgu, instagram-yayinla, istatistik-al; adresleri ve modları `ayarlar.json`'da. Ajanlar isteklere `mod` veya `yayin_modu` yazmaz | Model ve yayın modu seçimi ajanların kararı değildir; panelden ayarlanır | aktif | Araç istekleri |
| 2026-12-02 | Yerel modda `wan-uret` ve `gorsel-uret` aynı anda çalıştırılmaz | Tek ekran kartının belleği iki modele yetmez | aktif | n8n "Üretim ve kurgu" akışı |
| 2026-12-02 | Yalnızca onay listesinde `onaylandi` (veya yeniden deneme için `yayin_hatasi`) olan video yayınlanır. Test hesabındaki test yayınlarında onayı ekip lideri verir (`karar_veren: "lider-test"`); hocanın asıl hesabında yalnızca hocanın onayı geçerlidir | Hocanın onayı olmadan hiçbir şey paylaşılmaz | aktif | Yayın, onay listesi |
| 2026-12-02 | Bütün dosyalar `sozlesme/` şemalarına uyar ve `python3 sozlesme/dogrula.py <şema> <dosya>` ile doğrulanır | Ajanlar, araçlar ve panel aynı biçimde konuşur | aktif | Bütün dosyalar |
| 2026-12-03 | Sabit işler n8n akışlarıyla yapılır ("Üretim ve kurgu", "Onaya sunma", "Yayın", "İstatistik", "Zamanlama"); şef araç işi başlatmaz. n8n'e ulaşılamazsa sabit iş başka yoldan yapılmaz, çalıştırma `N8N_ULASILAMIYOR` ile biter. Yayın çalıştırmasında Claude çalışmaz; analizde yalnızca analiz ajanı çalışır | Sabit işlerde token harcanmaz; şef düşünme gerektiren işlere odaklanır | aktif | Şef, yayın ve analiz çalıştırmaları |
| 2026-12-03 | İki katmanlı hafıza: temel hafıza `context/` (ekip yönetir, şef salt okur), yaşayan hafıza `veri/hafiza/` (şef yönetir). Hocanın ana yapıyla ilgili istekleri uygulanmaz, ekip taleplerine yazılır | Sistem hocaya olduğu gibi verilir; hoca içerik ayrıntılarını yönetir, ana yapıyı ekip değiştirir | aktif | Hafıza, şef, alt ajanlar |
