import { type Kapi, kapiAc } from "./kapi.js";
import type { AcikTunel, TunelAcici } from "./tunel.js";
import { TunelHatasi } from "./tunel.js";

/** GET /durum yanıtı (sozlesme/semalar/dis-erisim-durumu.schema.json). */
export interface ErisimDurumu {
  durum: "kapali" | "aciliyor" | "acik";
  adres?: string;
  acilis?: string;
  /** Kendiliğinden kapanacağı zaman; yoksa kullanıcı kapatana kadar açıktır. */
  kapanis?: string;
  /** Son açma denemesi başarısızsa veya link kendiliğinden kapandıysa nedeni. */
  hata?: string;
}

const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

/** Linkin tek durumu. Bellektedir: servis yeniden başlarsa link kapalıdır, kendiliğinden açılmaz. */
export class DisErisim {
  private simdiki: ErisimDurumu = { durum: "kapali" };
  private iptal: AbortController | null = null;
  private birak: (() => Promise<void>) | null = null;

  constructor(
    private readonly a: { panelAdresi: string; tunel: TunelAcici; kayit: (bilgi: object, mesaj: string) => void },
  ) {}

  durum(): ErisimDurumu {
    return this.simdiki;
  }

  /** Linki açmaya başlar; sonucu durum() verir. Zaten açık veya açılıyorsa false döner. */
  ac(parolaOzeti: string, sureSaat: number | null): boolean {
    if (this.simdiki.durum !== "kapali") return false;
    this.simdiki = { durum: "aciliyor" };
    const iptal = (this.iptal = new AbortController());
    void this.baslat(parolaOzeti, sureSaat, iptal);
    return true;
  }

  async kapat(hata?: string): Promise<void> {
    this.iptal?.abort();
    this.iptal = null;
    const birak = this.birak;
    this.birak = null;
    this.simdiki = { durum: "kapali", ...(hata ? { hata } : {}) };
    await birak?.();
  }

  private async baslat(parolaOzeti: string, sureSaat: number | null, iptal: AbortController): Promise<void> {
    let kapi: Kapi | null = null;
    let tunel: AcikTunel | null = null;
    try {
      kapi = await kapiAc({ panelAdresi: this.a.panelAdresi, parolaOzeti, kayit: this.a.kayit });
      tunel = await this.a.tunel.ac(kapi.port, kapi.yoklama, iptal.signal);
      iptal.signal.throwIfAborted();
    } catch (e) {
      await Promise.all([kapi?.kapat(), tunel?.kapat()]);
      if (iptal.signal.aborted) return; // kullanıcı vazgeçti; durum zaten kapalı
      this.a.kayit({ hata: String(e) }, "link açılamadı");
      this.iptal = null;
      this.simdiki = { durum: "kapali", hata: e instanceof TunelHatasi ? e.message : "Link açılamadı. Birkaç dakika sonra yeniden deneyin." };
      return;
    }
    const [k, t] = [kapi, tunel];
    const acilis = Date.now();
    const kapanis = sureSaat === null ? null : acilis + sureSaat * 3600_000;
    const zaman = kapanis === null ? undefined : setTimeout(() => void this.kapat("Seçtiğiniz süre dolduğu için link kapandı."), kapanis - acilis);
    zaman?.unref();
    // Önce kapı kapanır: tünel bir an daha açık kalsa bile panele istek geçmez.
    this.birak = async () => {
      clearTimeout(zaman);
      await k.kapat();
      await t.kapat();
      this.a.kayit({}, "link kapatıldı");
    };
    this.simdiki = { durum: "acik", adres: t.adres, acilis: iso(acilis), ...(kapanis === null ? {} : { kapanis: iso(kapanis) }) };
    this.a.kayit({ adres: t.adres }, "link açıldı");
    void t.koptu.then(() => {
      if (this.iptal === iptal) void this.kapat("Cloudflare bağlantısı koptuğu için link kapandı. Yeniden açarsanız adres değişir.");
    });
  }
}
