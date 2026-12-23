import { simdi } from "./dosya.js";

export type CalistirmaTuru = "icerik" | "yayin" | "analiz";
export type AdimAdi =
  | "konu" | "senaryo" | "dogrulama" | "sahne_plani" | "uretim"
  | "seslendirme" | "kurgu" | "onaya_sunma" | "yayin" | "analiz";
export type AdimDurumu = "bekliyor" | "calisiyor" | "tamamlandi" | "hata" | "atlandi";

export interface Hata {
  kod: string;
  mesaj: string;
}

export interface Adim {
  ad: AdimAdi;
  durum: AdimDurumu;
  baslangic?: string;
  bitis?: string;
  cikti?: string;
  hata?: Hata;
}

export interface CalistirmaDurumu {
  calistirma_id: string;
  tur: CalistirmaTuru;
  /** İçerik çalıştırmasının içerik alanı (yoksa bilim); çalıştırıcı yürütme başlarken yazar. */
  icerik_alani?: string;
  /** Yürütmenin başladığı an; sırada beklerken sıraya alındığı an (başlayınca güncellenir). */
  baslangic: string;
  /** Yalnızca sırada beklemiş çalıştırmada: kuyruğa girdiği an. */
  siraya_alinma?: string;
  /** Yalnızca sıradaki iş: bu andan önce başlamaz (Claude kullanım sınırının açılması). */
  en_erken_baslama?: string;
  /** Claude kullanım sınırına takılan çalıştırmanın kendiliğinden (bir kez) yeniden denemesi. */
  yeniden_deneme?: { onceki: string; neden: "claude_siniri" };
  bitis?: string;
  /** `sirada`: önceki çalıştırma bitene kadar kuyrukta bekliyor (sozlesme/README.md → "Çalıştırma kuyruğu"). */
  durum: "sirada" | "calisiyor" | "onay_bekliyor" | "tamamlandi" | "hata";
  adimlar: Adim[];
  video_id?: string;
  hata?: Hata;
}

/** sozlesme/README.md → "Başlangıç adımları" */
export const BASLANGIC_ADIMLARI: Record<CalistirmaTuru, AdimAdi[]> = {
  icerik: ["konu", "senaryo", "dogrulama", "sahne_plani", "seslendirme", "uretim", "kurgu", "onaya_sunma"],
  yayin: ["yayin"],
  analiz: ["analiz"],
};

export const ADIM_ADLARI: Record<AdimAdi, string> = {
  konu: "Konu",
  senaryo: "Senaryo",
  dogrulama: "Doğrulama",
  sahne_plani: "Sahne planı",
  uretim: "Üretim",
  seslendirme: "Seslendirme",
  kurgu: "Kurgu",
  onaya_sunma: "Onaya sunma",
  yayin: "Yayın",
  analiz: "Analiz",
};

export const TUR_ADLARI: Record<CalistirmaTuru, string> = {
  icerik: "İçerik",
  yayin: "Yayın",
  analiz: "Analiz",
};

/** Henüz bitmemiş (sırada veya yürüyen) çalıştırma. */
export const bitmedi = (d: Pick<CalistirmaDurumu, "durum">): boolean => d.durum === "calisiyor" || d.durum === "sirada";

export function ilkDurum(calistirmaId: string, tur: CalistirmaTuru, videoId?: string): CalistirmaDurumu {
  const durum: CalistirmaDurumu = {
    calistirma_id: calistirmaId,
    tur,
    baslangic: simdi(),
    durum: "calisiyor",
    adimlar: BASLANGIC_ADIMLARI[tur].map((ad) => ({ ad, durum: "bekliyor" })),
  };
  if (videoId) durum.video_id = videoId;
  return durum;
}
