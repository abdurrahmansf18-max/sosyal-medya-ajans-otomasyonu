# gizli/

Panelde **Ayarlar → Hesap Bağlantıları** ekranından girilen anahtarlar ve **Dışarıdan Erişim** parolasının özeti bu klasördeki `gizli/.env` dosyasına yazılır.

- Dosya yalnızca bu bilgisayarda durur; `.gitignore` bu klasörde `README.md` dışında hiçbir dosyayı depoya almaz.
- Klasör yalnızca üç konteynere bağlanır: `panel` (yazar), `seslendir` ve `wan-uret` (salt okur). Orkestratör, ajanlar ve n8n bu klasörü görmez.
- Dosya her işte yeniden okunur; anahtar değişince konteyneri yeniden başlatmak gerekmez.
- Hesap anahtarları kökteki `.env` dosyasına da yazılabilir (`.env.example`). İkisi de doluysa panelden girilen geçerlidir.

| Ad | Servis |
|---|---|
| `ELEVENLABS_API_KEY` | `seslendir` |
| `HIGGSFIELD_API_KEY_ID`, `HIGGSFIELD_API_KEY_SECRET` | `wan-uret` |
| `PANEL_PAROLA_OZETI` | `dis-erisim`: dış linkin parolasının özeti (parolanın kendisi hiçbir yerde saklanmaz). Dosyayı okumaz; özeti link açılırken panel verir |

Bağlantıyı kaldırmak için paneldeki "Bağlantıyı kaldır" düğmesi kullanılır ya da `gizli/.env` silinir.

**Claude hesabı** ayrı bir alt klasördedir: `gizli/claude/hesap.json` (`gizli/claude/README.md`). Onu orkestratör yazar ve yalnızca orkestratöre bağlanır; `gizli/.env`'deki anahtarlar orkestratöre girmez.
