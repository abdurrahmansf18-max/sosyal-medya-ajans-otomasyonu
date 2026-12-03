import { simdi } from "./dosya.js";
import type { Hata } from "./durum.js";
import type { OlayGirdisi } from "./olaylar.js";

/** Şefin ve çalıştırıcının başlattığı akışlar (n8n'de webhook yolu). */
export const AKIS_ADLARI: Record<string, string> = {
  "uretim-ve-kurgu": "Üretim ve kurgu",
  "onaya-sunma": "Onaya sunma",
  yayin: "Yayın",
  istatistik: "İstatistik",
};
export const AKIS_DESENI = /^[a-z][a-z0-9-]*$/;

export type AkisDurumu = "calisiyor" | "tamamlandi" | "hata";

/** sozlesme/semalar/akis-durumu.schema.json */
export interface AkisIsi {
  akis_is_id: string;
  akis: string;
  calistirma_id: string;
  durum: AkisDurumu;
  baslangic: string;
  bitis?: string;
  yurutme_id?: string;
  sonuc?: Record<string, unknown>;
  hata?: Hata;
}

/** sozlesme/semalar/akis-sonucu.schema.json */
export interface AkisSonucu {
  akis_is_id?: string;
  yurutme_id?: string;
  durum: "tamamlandi" | "hata";
  sonuc?: Record<string, unknown>;
  hata?: Hata;
}

export class N8nHatasi extends Error {
  constructor(readonly kod: string, mesaj: string) {
    super(mesaj);
  }
}

export interface N8nAyarlari {
  adres: string;
  /** n8n'e ulaşılamazsa kaç kez denenir (aralarında `denemeAraligiMs`). */
  denemeSayisi: number;
  denemeAraligiMs: number;
  /** Bir akış işinin en uzun süresi; aşılırsa iş AKIS_ZAMAN_ASIMI ile biter. */
  enUzunDk: number;
}

type OlayYaz = (calistirmaId: string, olay: OlayGirdisi) => Promise<void>;
interface Kayit extends AkisIsi {
  bekleyenler: (() => void)[];
  sure?: NodeJS.Timeout;
}

const uyu = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const akisAdi = (akis: string) => AKIS_ADLARI[akis] ?? akis;

/**
 * Çalıştırıcı ile n8n arasındaki köprü. Akışı webhook ile başlatır; akış ilerlemesini
 * ve sonucunu çalıştırıcının /n8n uçlarına bildirir (sozlesme/README.md → "Orkestratör ↔ n8n").
 * n8n'e ulaşılamazsa sabit işi başka bir yoldan yapmaz: N8N_ULASILAMIYOR hatası verir.
 */
export class N8nKoprusu {
  private readonly isler = new Map<string, Kayit>();
  private readonly sira = new Map<string, number>();

  constructor(private readonly a: N8nAyarlari, private readonly olayYaz: OlayYaz) {}

  get adres(): string {
    return this.a.adres;
  }

  /** n8n ayakta mı? (GET /healthz; `denemeSayisi` kez denenir) */
  async ulasilabilir(): Promise<boolean> {
    for (let i = 1; i <= this.a.denemeSayisi; i++) {
      try {
        const yanit = await fetch(`${this.a.adres}/healthz`, { signal: AbortSignal.timeout(5000) });
        if (yanit.ok) return true;
      } catch {
        // yeniden denenir
      }
      if (i < this.a.denemeSayisi) await uyu(this.a.denemeAraligiMs);
    }
    return false;
  }

  async baslat(akis: string, calistirmaId: string, orkestrator: string, videoId?: string): Promise<AkisIsi> {
    if (!AKIS_DESENI.test(akis)) throw new N8nHatasi("GECERSIZ_ISTEK", `Geçersiz akış adı: ${akis}`);
    const anahtar = `${calistirmaId}-${akis}`;
    const sira = (this.sira.get(anahtar) ?? 0) + 1;
    this.sira.set(anahtar, sira);
    const akisIsId = `${anahtar}-${sira}`;
    const govde: Record<string, string> = { akis_is_id: akisIsId, akis, calistirma_id: calistirmaId, orkestrator };
    if (videoId) govde.video_id = videoId;

    let yanit: Response | undefined;
    let sonHata = "";
    for (let i = 1; i <= this.a.denemeSayisi && !yanit; i++) {
      try {
        yanit = await fetch(`${this.a.adres}/webhook/${akis}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(govde),
          signal: AbortSignal.timeout(30_000),
        });
      } catch (hata) {
        const e = hata as Error & { cause?: { code?: string } };
        sonHata = e.cause?.code ?? e.message;
        if (i < this.a.denemeSayisi) await uyu(this.a.denemeAraligiMs);
      }
    }
    if (!yanit) {
      throw new N8nHatasi("N8N_ULASILAMIYOR", `n8n'e ulaşılamadı (${this.a.adres}, ${this.a.denemeSayisi} deneme: ${sonHata}); "${akisAdi(akis)}" akışı başlatılamadı.`);
    }
    const yanitGovdesi: any = await yanit.json().catch(() => ({}));
    if (yanit.status === 404) {
      throw new N8nHatasi("N8N_AKIS_YOK", `n8n'de "${akisAdi(akis)}" akışı yüklü veya etkin değil (webhook/${akis} kayıtlı değil). Bkz. n8n/README.md → ice-aktar.`);
    }
    if (!yanit.ok) {
      throw new N8nHatasi("N8N_AKIS_HATASI", `"${akisAdi(akis)}" akışı başlatılamadı (HTTP ${yanit.status}): ${JSON.stringify(yanitGovdesi).slice(0, 300)}`);
    }

    const is: Kayit = {
      akis_is_id: akisIsId,
      akis,
      calistirma_id: calistirmaId,
      durum: "calisiyor",
      baslangic: simdi(),
      bekleyenler: [],
    };
    if (yanitGovdesi.yurutme_id !== undefined) is.yurutme_id = String(yanitGovdesi.yurutme_id);
    is.sure = setTimeout(() => {
      void this.bitir(is, {
        durum: "hata",
        hata: { kod: "AKIS_ZAMAN_ASIMI", mesaj: `"${akisAdi(akis)}" akışı ${this.a.enUzunDk} dakikada bitmedi.` },
      });
    }, this.a.enUzunDk * 60_000);
    is.sure.unref();
    this.isler.set(akisIsId, is);
    await this.olayYaz(calistirmaId, {
      tur: "arac_cagrisi",
      ajan: "n8n",
      mesaj: `n8n "${akisAdi(akis)}" akışı başladı${is.yurutme_id ? ` (yürütme ${is.yurutme_id})` : ""}.`,
      veri: { arac: "n8n", akis, akis_is_id: akisIsId, ...(is.yurutme_id ? { yurutme_id: is.yurutme_id } : {}) },
    });
    return disari(is);
  }

  /** n8n'in bildirdiği sonuç. Bilinmeyen iş için undefined döner; yalnızca ilk sonuç geçerlidir. */
  async sonucAl(s: AkisSonucu): Promise<AkisIsi | undefined> {
    const is = s.akis_is_id
      ? this.isler.get(s.akis_is_id)
      : [...this.isler.values()].find((i) => i.yurutme_id !== undefined && i.yurutme_id === s.yurutme_id);
    if (!is) return undefined;
    if (is.durum === "calisiyor") await this.bitir(is, s);
    return disari(is);
  }

  private async bitir(is: Kayit, s: AkisSonucu): Promise<void> {
    if (is.durum !== "calisiyor") return;
    clearTimeout(is.sure);
    is.durum = s.durum;
    is.bitis = simdi();
    if (s.sonuc) is.sonuc = s.sonuc;
    if (s.durum === "hata") is.hata = s.hata ?? { kod: "N8N_AKIS_HATASI", mesaj: `"${akisAdi(is.akis)}" akışı hata verdi.` };
    const veri: Record<string, unknown> = { arac: "n8n", akis: is.akis, akis_is_id: is.akis_is_id, durum: is.durum };
    if (is.sonuc) veri.sonuc = is.sonuc;
    if (is.hata) veri.hata = is.hata;
    await this.olayYaz(is.calistirma_id, is.durum === "tamamlandi"
      ? { tur: "arac_sonucu", ajan: "n8n", mesaj: `n8n "${akisAdi(is.akis)}" akışı tamamlandı.`, veri }
      : { tur: "uyari", ajan: "n8n", mesaj: `n8n "${akisAdi(is.akis)}" akışı hata verdi: ${is.hata!.kod} — ${is.hata!.mesaj}`, veri });
    for (const uyandir of is.bekleyenler.splice(0)) uyandir();
  }

  /** Akış bitene ya da `sn` saniye dolana kadar bekler; işin o anki durumunu döner. */
  async bekle(akisIsId: string, sn: number, iptal?: AbortSignal): Promise<AkisIsi> {
    const is = this.isler.get(akisIsId);
    if (!is) throw new N8nHatasi("AKIS_BULUNAMADI", `Akış işi bulunamadı: ${akisIsId}`);
    if (is.durum === "calisiyor" && sn > 0 && !iptal?.aborted) {
      await new Promise<void>((coz) => {
        const bitti = () => {
          clearTimeout(t);
          iptal?.removeEventListener("abort", bitti);
          coz();
        };
        const t = setTimeout(bitti, sn * 1000);
        is.bekleyenler.push(bitti);
        iptal?.addEventListener("abort", bitti);
      });
    }
    return disari(is);
  }

  durum(akisIsId: string): AkisIsi | undefined {
    const is = this.isler.get(akisIsId);
    return is && disari(is);
  }
}

function disari(is: Kayit): AkisIsi {
  const { bekleyenler: _b, sure: _s, ...geri } = is;
  return { ...geri };
}
