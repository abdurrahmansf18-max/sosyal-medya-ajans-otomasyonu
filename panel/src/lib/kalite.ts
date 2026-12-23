import { jsonOku, klasorIcinde } from "./dosya";

/**
 * Bitmiş videonun kalite kontrolü (sözleşme → "Kalite denetimi"): kurgu aracının otomatik denetimi ve şefin incelemesi,
 * çalıştırma klasöründeki `kalite-raporu.json` dosyasından. Panel yalnızca okur; kapıyı çalıştırıcı uygular.
 */
export interface KaliteBulgusu {
  tur: string;
  seviye: "hata" | "uyari";
  mesaj: string;
  sahne_no?: number;
}

export interface KaliteOzeti {
  /** Otomatik denetimin sonucu. */
  sonuc: "gecti" | "kaldi";
  /** Şefin sahne karelerine bakarak verdiği karar; yoksa şef henüz incelememiştir. */
  sef?: { sonuc: "gecti" | "kaldi"; not: string };
  ses: { denetlendi: boolean; dogruluk?: number };
  bulgular: KaliteBulgusu[];
}

const SEVIYE = new Set(["hata", "uyari"]);
const SONUC = new Set(["gecti", "kaldi"]);

/** Raporu ekran için sadeleştirir; dosya yoksa, okunamıyorsa veya beklenen biçimde değilse yok. */
export function kaliteOzetiKur(r: any): KaliteOzeti | undefined {
  if (!r || typeof r !== "object" || !SONUC.has(r.sonuc) || !Array.isArray(r.bulgular)) return undefined;
  const bulgular = r.bulgular
    .filter((b: any) => b && SEVIYE.has(b.seviye) && typeof b.mesaj === "string")
    .map((b: any): KaliteBulgusu => ({
      tur: String(b.tur ?? ""),
      seviye: b.seviye,
      mesaj: b.mesaj,
      ...(Number.isInteger(b.sahne_no) ? { sahne_no: b.sahne_no } : {}),
    }))
    // Önce hatalar, sonra uyarılar; kendi içinde rapordaki sırayla.
    .sort((a: KaliteBulgusu, b: KaliteBulgusu) => Number(a.seviye === "uyari") - Number(b.seviye === "uyari"));
  const s = r.sef_incelemesi;
  return {
    sonuc: r.sonuc,
    ...(s && SONUC.has(s.sonuc) ? { sef: { sonuc: s.sonuc, not: typeof s.not === "string" ? s.not : "" } } : {}),
    ses: {
      denetlendi: r.ses?.denetlendi === true,
      ...(typeof r.ses?.dogruluk === "number" ? { dogruluk: r.ses.dogruluk } : {}),
    },
    bulgular,
  };
}

/** Çalıştırma klasöründeki kalite raporunun özeti; rapor yoksa (ör. kalite kontrolünden önce üretilmiş video) yok. */
export async function kaliteOzeti(klasor: string | null): Promise<KaliteOzeti | undefined> {
  const yol = klasor ? klasorIcinde(klasor, "kalite-raporu.json") : null;
  return yol ? kaliteOzetiKur(await jsonOku(yol).catch(() => null)) : undefined;
}
