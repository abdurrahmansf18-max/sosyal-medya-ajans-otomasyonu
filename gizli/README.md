# gizli/

Panelde **Ayarlar → Hesap Bağlantıları** ekranından girilen anahtarlar bu klasördeki `gizli/.env` dosyasına yazılır.

- Dosya yalnızca bu bilgisayarda durur; `.gitignore` bu klasörde `README.md` dışında hiçbir dosyayı depoya almaz.
- Klasör yalnızca üç konteynere bağlanır: `panel` (yazar), `seslendir` ve `wan-uret` (salt okur). Orkestratör, ajanlar ve n8n bu klasörü görmez.
- Dosya her işte yeniden okunur; anahtar değişince konteyneri yeniden başlatmak gerekmez.
- Aynı adlar kökteki `.env` dosyasına da yazılabilir (`.env.example`). İkisi de doluysa panelden girilen geçerlidir.

| Ad | Servis |
|---|---|
| `ELEVENLABS_API_KEY` | `seslendir` |
| `HIGGSFIELD_API_KEY_ID`, `HIGGSFIELD_API_KEY_SECRET` | `wan-uret` |

Bağlantıyı kaldırmak için paneldeki "Bağlantıyı kaldır" düğmesi kullanılır ya da `gizli/.env` silinir.
