import { randomBytes } from "node:crypto";
import { AracHatasi } from "./hatalar.js";
import { type Ortam, type YayinIstegi, utcSimdi, yayinla } from "./yayin.js";

export interface IsKaydi {
  is_id: string;
  arac: "instagram-yayinla";
  durum: "bekliyor" | "calisiyor" | "tamamlandi" | "hata";
  ilerleme: number;
  baslangic?: string;
  bitis?: string;
  sonuc?: unknown;
  hata?: { kod: string; mesaj: string };
}

/** İş başlat → durumunu sor → sonucu al. İşler bellekte tutulur (servis yeniden başlarsa silinir). */
export class IsDeposu {
  private readonly isler = new Map<string, IsKaydi>();

  constructor(private readonly ortam: () => Ortam) {}

  baslat(istek: YayinIstegi): { is_id: string; durum: "bekliyor" } {
    const is_id = "is-" + randomBytes(6).toString("hex");
    const kayit: IsKaydi = { is_id, arac: "instagram-yayinla", durum: "bekliyor", ilerleme: 0 };
    this.isler.set(is_id, kayit);
    setImmediate(() => void this.calistir(kayit, istek));
    return { is_id, durum: "bekliyor" };
  }

  getir(is_id: string): IsKaydi | undefined {
    const k = this.isler.get(is_id);
    return k ? structuredClone(k) : undefined;
  }

  private async calistir(k: IsKaydi, istek: YayinIstegi): Promise<void> {
    const o = this.ortam();
    Object.assign(k, { durum: "calisiyor", baslangic: utcSimdi(o.simdi()), ilerleme: 0.05 });
    try {
      k.sonuc = await yayinla(istek, o, (oran) => (k.ilerleme = Math.min(0.95, Math.max(k.ilerleme, oran))));
      Object.assign(k, { durum: "tamamlandi", ilerleme: 1, bitis: utcSimdi(o.simdi()) });
      o.kayit({ is_id: k.is_id, video_id: istek.video_id }, "iş tamamlandı");
    } catch (e: any) {
      const hata =
        e instanceof AracHatasi ? { kod: e.kod, mesaj: e.mesaj } : { kod: "BEKLENMEYEN_HATA", mesaj: String(e?.message ?? e) };
      o.kayit({ is_id: k.is_id, video_id: istek.video_id, kod: hata.kod }, "iş hata ile bitti");
      Object.assign(k, { durum: "hata", hata, bitis: utcSimdi(o.simdi()) });
    }
  }
}
