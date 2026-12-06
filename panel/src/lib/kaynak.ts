import type { Olay } from "./tipler";

/**
 * Bir olayın veya adımın kaynağı: işi şef mi, hangi alt ajan mı, hangi n8n akışı mı, yoksa
 * çalıştırıcı mı yaptı (sözleşme → "Orkestratör ↔ n8n": n8n olayları ajan "n8n" ve veri.akis taşır).
 */
export type KaynakTuru = "sef" | "alt_ajan" | "n8n" | "calistirici";

export interface Kaynak {
  tur: KaynakTuru;
  ad: string;
}

export const AKIS_ADI: Record<string, string> = {
  "uretim-ve-kurgu": "Üretim ve kurgu",
  "onaya-sunma": "Onaya sunma",
  yayin: "Yayın",
  istatistik: "İstatistik",
};

export const AJAN_ADI: Record<string, string> = {
  konu: "Konu ajanı",
  senaryo: "Senaryo ajanı",
  dogrulama: "Doğrulama ajanı",
  "video-yonetmeni": "Video yönetmeni",
  threejs: "Three.js ajanı",
  yayin: "Yayın ajanı",
  analiz: "Analiz ajanı",
};

export const KAYNAK_TURU_ADI: Record<KaynakTuru, string> = {
  sef: "Şef",
  alt_ajan: "Alt ajanlar",
  n8n: "n8n akışları",
  calistirici: "Çalıştırıcı",
};

/** Kaynak türüne göre rozet rengi (panel renkleriyle uyumlu). */
export const KAYNAK_RENGI: Record<KaynakTuru, string> = {
  sef: "bg-lacivert/10 text-lacivert ring-lacivert/20",
  alt_ajan: "bg-violet-50 text-violet-800 ring-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-500/30",
  n8n: "bg-teal-50 text-teal-800 ring-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:ring-teal-500/30",
  calistirici: "bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700",
};

export function kaynak(o: Pick<Olay, "ajan" | "veri">): Kaynak {
  const ajan = o.ajan;
  if (ajan === "n8n") {
    const akis = typeof o.veri?.akis === "string" ? o.veri.akis : undefined;
    return { tur: "n8n", ad: akis ? `n8n · ${AKIS_ADI[akis] ?? akis}` : "n8n" };
  }
  if (ajan === "orkestrator") return { tur: "sef", ad: "Şef" };
  if (!ajan || ajan === "calistirici") return { tur: "calistirici", ad: "Çalıştırıcı" };
  return { tur: "alt_ajan", ad: AJAN_ADI[ajan] ?? ajan };
}

/**
 * Adımları kimin yürüttüğü: her adımın son `adim` olayının kaynağı. Olay yoksa (ör. n8n'den
 * önceki çalıştırmalar veya henüz başlamamış adım) adım listede yer almaz.
 */
export function adimKaynaklari(olaylar: Olay[]): Record<string, Kaynak> {
  const sonuc: Record<string, Kaynak> = {};
  for (const o of olaylar) {
    if (o.tur === "adim" && o.adim && o.ajan) sonuc[o.adim] = kaynak(o);
  }
  return sonuc;
}
