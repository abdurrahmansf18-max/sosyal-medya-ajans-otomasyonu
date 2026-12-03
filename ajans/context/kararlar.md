# Ajans kararları

| Konu | Karar |
|---|---|
| Orkestratör | Claude Code, Opus modeli; kilitli izin modu (yalnızca izin listesindeki araçlar, yalnızca `veri/` altına yazma) |
| Alt ajan modelleri | Doğrulama: Opus (bilimsel denetim). Konu, senaryo, video yönetmeni, Three.js, yayın, analiz: Sonnet |
| Doğrulama | Senaryo en fazla 3 tur yeniden yazılır; üçüncü ret sonrası çalıştırma `hata` olur |
| Araçlar | threejs-render, wan-uret, gorsel-uret, seslendir, kurgu, instagram-yayinla, istatistik-al; adresleri ve modları `ayarlar.json`'da. Ajanlar isteklere `mod` veya `yayin_modu` yazmaz |
| Sabit işler | n8n akışlarıyla yapılır ("Üretim ve kurgu", "Onaya sunma", "Yayın", "İstatistik"); orkestratör araç işi başlatmaz. n8n'e ulaşılamazsa sabit iş başka yoldan yapılmaz, çalıştırma `N8N_ULASILAMIYOR` ile biter. Yayın çalıştırmasında Claude çalışmaz; analizde yalnızca analiz ajanı çalışır |
| Ekran kartı | Yerel modda `wan-uret` ve `gorsel-uret` aynı anda çalıştırılmaz |
| Onay | Yalnızca onay listesinde `onaylandi` (veya yeniden deneme için `yayin_hatasi`) olan video yayınlanır. Test hesabındaki test yayınlarında onayı ekip lideri verir (`karar_veren: "lider-test"`); hocanın asıl hesabında yalnızca hocanın onayı geçerlidir |
| Veri biçimi | Bütün dosyalar `sozlesme/` şemalarına uyar ve `python3 sozlesme/dogrula.py <şema> <dosya>` ile doğrulanır |
