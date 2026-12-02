import { randomBytes } from "node:crypto";
import { AracHatasi } from "./hatalar.js";
import { type IstatistikIstegi, type Ortam, istatistikTopla, utcSimdi } from "./istatistik.js";

export interface IsKaydi {
  is_id: string;
  arac: "istatistik-al";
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

  constructor(
    private readonly ortam: () => Ortam,
    private readonly kayit: (mesaj: string) => void = () => {},
  ) {}

  baslat(istek: IstatistikIstegi): { is_id: string; durum: "bekliyor" } {
    const is_id = "is-" + randomBytes(6).toString("hex");
    const kayit: IsKaydi = { is_id, arac: "istatistik-al", durum: "bekliyor", ilerleme: 0 };
    this.isler.set(is_id, kayit);
    setImmediate(() => void this.calistir(kayit, istek));
    return { is_id, durum: "bekliyor" };
  }

  getir(is_id: string): IsKaydi | undefined {
    const k = this.isler.get(is_id);
    return k ? structuredClone(k) : undefined;
  }

  private async calistir(k: IsKaydi, istek: IstatistikIstegi): Promise<void> {
    const o = this.ortam();
    Object.assign(k, { durum: "calisiyor", baslangic: utcSimdi(o.simdi()), ilerleme: 0.1 });
    try {
      k.sonuc = await istatistikTopla(istek, o, (oran) => (k.ilerleme = Math.min(0.95, oran)));
      Object.assign(k, { durum: "tamamlandi", ilerleme: 1, bitis: utcSimdi(o.simdi()) });
    } catch (e: any) {
      const hata =
        e instanceof AracHatasi ? { kod: e.kod, mesaj: e.mesaj } : { kod: "BEKLENMEYEN_HATA", mesaj: String(e?.message ?? e) };
      this.kayit(`iş ${k.is_id} hata: ${hata.kod}`); // yalnızca kod; mesajlar anahtar içermez ama kayıt kısa tutulur
      Object.assign(k, { durum: "hata", hata, bitis: utcSimdi(o.simdi()) });
    }
  }
}
