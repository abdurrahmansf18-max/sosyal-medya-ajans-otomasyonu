import type { Akis } from "./n8n";
import type { CalistirmaDurumu } from "./tipler";

export interface PlanSatiri {
  /** Yerel saat, ör. "14:30". */
  saat: string;
  durum: "bitti" | "suruyor" | "hata" | "sirada";
  calistirma_id?: string;
}

const TZ = "Europe/Istanbul";
const gun = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });
const saat = (d: Date) => d.toLocaleTimeString("tr-TR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });

/**
 * Bugünün video üretimleri: başlamış olanlar çalıştırmalardan, sıradakiler n8n "Zamanlama" akışının
 * "Her gün SS:DD" saatlerinden. Akış kapalıysa veya n8n okunamıyorsa yalnızca başlamış olanlar döner.
 */
export function gununPlani(calistirmalar: CalistirmaDurumu[], akislar: Akis[], simdi = new Date()): { satirlar: PlanSatiri[]; zamanlamaAcik: boolean } {
  const zamanlama = akislar.find((a) => a.id === "Zamanlama" && a.etkin);
  const baslamis: PlanSatiri[] = calistirmalar
    .filter((c) => c.tur === "icerik" && gun(new Date(c.baslangic)) === gun(simdi))
    .map((c) => ({
      saat: saat(new Date(c.baslangic)),
      durum: c.durum === "calisiyor" ? "suruyor" : c.durum === "hata" ? "hata" : "bitti",
      calistirma_id: c.calistirma_id,
    }));
  const siradaki: PlanSatiri[] = (zamanlama?.zamanlama ?? [])
    .map((z) => /^Her gün (\d{2}:\d{2})$/.exec(z)?.[1])
    .filter((s): s is string => Boolean(s) && s! > saat(simdi))
    .map((s) => ({ saat: s, durum: "sirada" }));
  return { satirlar: [...baslamis, ...siradaki].sort((a, b) => a.saat.localeCompare(b.saat)), zamanlamaAcik: Boolean(zamanlama) };
}

/** Seçili öğenin iki yanında en çok ikişer komşu; liste kısaysa aynı öğe iki kez gösterilmez. */
export function kapakSirasi(adet: number, secili: number): { indeks: number; uzaklik: number }[] {
  const gorulen = new Set<number>();
  const sonuc: { indeks: number; uzaklik: number }[] = [];
  for (const uzaklik of [0, 1, -1, 2, -2]) {
    if (adet === 0) break;
    const indeks = (((secili + uzaklik) % adet) + adet) % adet;
    if (gorulen.has(indeks)) continue;
    gorulen.add(indeks);
    sonuc.push({ indeks, uzaklik });
  }
  return sonuc.sort((a, b) => a.uzaklik - b.uzaklik);
}
