# Geliştirici Talimatları

Bu dosya, bu depoda **geliştirme yapan** ekip üyelerinin yapay zekâ ajanları (Claude Code vb.) içindir. Ürünün kendi orkestratörünün talimatı ayrıdır: `ajans/CLAUDE.md`.

## Görev

- Yalnızca sana atanan issue üzerinde çalış. Issue'daki **istenen**, **girdiler**, **beklenen çıktılar** ve **kabul ölçütleri** esastır.
- Issue nasıl yapılacağını yazmaz; yöntemi sen seç, ama kabul ölçütlerini ve kuralları karşıla.
- Belirsizlik varsa tahmin etme; issue üzerinden sor.

## Kurallar

- Ücretli araç, servis veya API kullanma.
- Her şey Docker içinde çalışır; bilgisayara doğrudan paket kurma.
- Gizli bilgileri (anahtar, token, parola) yalnızca `.env` içinde tut; `.env` depoya girmez. Yeni bir anahtar gerekiyorsa adını `.env.example`'a ekle.
- Kişisel veri ve kullanıcının görsellerini depoya ekleme.
- Ajanlar ve araçlar arasındaki veri `sozlesme/` içindeki şemalara uyar; şemayı değiştirmen gerekiyorsa issue üzerinden ekip liderine sor.
- Yalnızca görevinin klasöründe çalış. `ajans/` klasörü ekip liderinindir; orada değişiklik yapma.
- Ağır modelleri (Wan, yerel görsel modeli) kendi bilgisayarında çalıştırma; bunları uzak yedek veya sahte model moduyla test et. Gerçek çalıştırma ekip liderinin bilgisayarında yapılır.
- Türkçe metin gösteren her yerde Türkçe harfleri (ç, ğ, ı, İ, ö, ş, ü) destekleyen font kullan.

## Teknoloji

- TypeScript servisleri: Node.js + Fastify, testler Vitest.
- Python servisleri: FastAPI, testler pytest.
- Panel: Next.js + Tailwind CSS + TypeScript.
- Uzun süren işler "iş başlat, durumunu sor, sonucu al" düzeninde yapılır.

## Dal, commit ve PR

- Dal adı: `issue-<numara>-<kisa-ad>`.
- PR açıklaması `.github/pull_request_template.md` biçimine uyar ve `Closes #<numara>` içerir.
- Teslim kanıtla yapılır: çıktı dosyaları, çalıştırılan test komutu ve sonucu, kabul ölçütleri listesi. Kanıtsız PR kabul edilmez.
