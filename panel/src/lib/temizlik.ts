import { readdir, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import { klasorIcinde, veriYolu } from "./dosya";
import { onayListesiOku } from "./onay";
import { KIMLIK_DESENI, yapilandirma } from "./yapilandirma";

/**
 * Ayarlar → Disk temizliği seçeneğinin şu an silebileceği dosyalar (yalnızca hesaplar; silmez). Kural
 * orkestrator/src/temizlik.ts ile aynıdır: paylaşılmış veya reddedilmiş, kararı 30 günden eski videoların
 * sahneler/ altındaki video ve görselleri; son video ve kapak kalır. Silme işini çalıştırıcı yapar.
 */
export const ARA_DOSYA_GUN = 30;
const MEDYA = /\.(mp4|mov|webm|mkv|png|jpe?g|webp)$/i;
const BITMIS = new Set(["yayinlandi", "reddedildi"]);

export interface TemizlikOzeti {
  gun: number;
  video: number;
  bayt: number;
}

export async function temizlikOzeti(an = new Date()): Promise<TemizlikOzeti> {
  const { videolar } = await onayListesiOku();
  const sinir = an.getTime() - ARA_DOSYA_GUN * 86_400_000;
  let video = 0;
  let bayt = 0;
  for (const v of videolar as any[]) {
    const zamanlar = [v?.karar?.zaman, v?.yayin?.zaman].map((z) => Date.parse(String(z ?? ""))).filter((z) => !Number.isNaN(z));
    if (!BITMIS.has(v?.durum) || !zamanlar.length || Math.max(...zamanlar) > sinir) continue;
    const klasor = veriYolu(yapilandirma().calismaDizini, String(v.calistirma_klasoru ?? ""));
    if (!klasor || !KIMLIK_DESENI.test(basename(klasor))) continue;
    const korunan = new Set([v.video_dosyasi, v.kapak_dosyasi].filter(Boolean).map((d: string) => klasorIcinde(klasor, d)));
    const adlar = await readdir(join(klasor, "sahneler")).catch(() => [] as string[]);
    let buVideo = 0;
    for (const ad of adlar) {
      const yol = join(klasor, "sahneler", ad);
      if (!MEDYA.test(ad) || korunan.has(yol)) continue;
      const s = await stat(yol).catch(() => undefined);
      if (s?.isFile()) buVideo += s.size;
    }
    if (buVideo) {
      video++;
      bayt += buVideo;
    }
  }
  return { gun: ARA_DOSYA_GUN, video, bayt };
}
