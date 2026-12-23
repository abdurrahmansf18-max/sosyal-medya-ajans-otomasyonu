# gizli/claude/

Panelde **Ayarlar → Hesap Bağlantıları → Claude** kartından girilen Claude abonelik anahtarı bu klasördeki `hesap.json` dosyasına yazılır.

- Anahtarı orkestratör yazar, ancak önce küçük bir Claude isteğiyle dener; çalışmayan anahtar kaydedilmez.
- Klasör yalnızca `orkestrator` konteynerine bağlanır (`/var/lib/claude-hesap`). `gizli/.env`'deki diğer anahtarlar orkestratöre girmez.
- Dosya varsa kökteki `.env` → `CLAUDE_CODE_OAUTH_TOKEN` yerine bu anahtar kullanılır. Her Claude işi başlarken yeniden okunur; konteyneri yeniden başlatmak gerekmez.
- Kurulumdaki (`.env`) anahtara dönmek için `hesap.json` dosyasını silin.
- `.gitignore` bu klasörde `README.md` dışında hiçbir dosyayı depoya almaz.
