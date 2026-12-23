import type { YaziSonucu } from "@/lib/dikte";
import { ekle } from "@/lib/ses";

export interface SesKaynagi {
  readonly sureSn: number;
  wav(saniye?: number): Promise<Blob>;
  kes(saniye: number): void;
  birak(): void;
}

export type Gonder = (ses: Blob, asama: YaziSonucu["asama"], onceki: string, iptal: AbortSignal) => Promise<YaziSonucu>;

/** Yeni taslak istemek için birikmesi gereken ses. */
const YENI_SES_SN = 0.8;
/** Düğmeye basıldığı anda söylenmekte olan son hece de alınsın. */
const SON_SOZ_MS = 250;
const EN_KISA_SES_SN = 0.3;

const bekle = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Tek bir mikrofon konuşması. Konuşurken o ana kadarki ses sürekli taslak olarak yazıya dökülür ve gösterilir.
 * Konuşma uzayınca durakladığı yere kadarki bölüm kesinleştirilir; bitince kalan bölüm de kesinleştirilir.
 * Kesin yazı taslağın düzeltilmişi değildir: aynı ses, modelin daha dikkatli ayarıyla baştan dinlenir.
 */
export class DikteOturumu {
  private kesin = "";
  /** Henüz kesinleşmemiş bölümün son taslağı; kesin çözüm başarısız olursa söylenenler kaybolmasın diye tutulur. */
  private taslak = "";
  private taslakSn = 0;
  private bitiyor = false;
  private readonly taslakIptal = new AbortController();
  private readonly iptal = new AbortController();
  private readonly dongu: Promise<void>;

  constructor(
    private readonly kaynak: SesKaynagi,
    private readonly gonder: Gonder,
    private readonly goster: (yazi: string) => void,
    private readonly araMs = 150,
  ) {
    this.dongu = this.dinle();
  }

  /** Mikrofonu kapatır ve kesin yazıyı döner. `eksik`: son bölüm kesinleşemedi, yerinde taslağı var. */
  async bitir(): Promise<{ metin: string; eksik?: Error }> {
    this.bitiyor = true;
    this.taslakIptal.abort();
    await bekle(SON_SOZ_MS);
    this.kaynak.birak();
    await this.dongu;
    if (this.kaynak.sureSn < EN_KISA_SES_SN) return { metin: this.kesin };
    try {
      await this.kesinlestir().catch(() => (this.iptal.signal.aborted ? undefined : this.kesinlestir()));
      return { metin: this.kesin };
    } catch (e) {
      return { metin: ekle(this.kesin, this.taslak), eksik: e as Error };
    }
  }

  vazgec(): void {
    this.bitiyor = true;
    this.taslakIptal.abort();
    this.iptal.abort();
    this.kaynak.birak();
  }

  private async dinle(): Promise<void> {
    while (!this.bitiyor) {
      if (this.kaynak.sureSn - this.taslakSn < YENI_SES_SN) {
        await bekle(this.araMs);
        continue;
      }
      this.taslakSn = this.kaynak.sureSn;
      try {
        const y = await this.gonder(await this.kaynak.wav(), "taslak", this.kesin, this.taslakIptal.signal);
        if (this.bitiyor) return;
        this.taslak = y.metin;
        this.goster(ekle(this.kesin, y.metin));
        if (y.kesme_sn) await this.kesinlestir(y.kesme_sn);
      } catch {
        // Meşgul veya geçici ağ hatası: kayıt sürer, sıradaki taslak yeniden denenir. Kalıcı hata bitirirken bildirilir.
        if (!this.bitiyor) await bekle(this.araMs * 5);
      }
    }
  }

  /** Ekrana hemen yansıtılmaz: kalan bölümün yeni taslağı gelene kadar eski yazı durur, sözler bir an kaybolmaz. */
  private async kesinlestir(saniye?: number): Promise<void> {
    const y = await this.gonder(await this.kaynak.wav(saniye), "kesin", this.kesin, this.iptal.signal);
    this.kesin = ekle(this.kesin, y.metin);
    this.taslak = "";
    const kesilen = saniye ?? this.kaynak.sureSn;
    this.kaynak.kes(kesilen);
    this.taslakSn = Math.max(0, this.taslakSn - kesilen);
  }
}
