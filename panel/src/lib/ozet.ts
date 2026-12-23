import { hataliMi, iptalEdildi, KULLANICI_IPTAL, type CalistirmaDurumu } from "./tipler";
import type { UretimPlani } from "./uretim-takvimi";

export interface PlanSatiri {
  /** Yerel saat, ör. "14:30". */
  saat: string;
  /** `durduruldu`: kullanıcı yarıda durdurdu (sıradan çıkarılan iş plana hiç girmez). */
  durum: "bitti" | "suruyor" | "hata" | "sirada" | "durduruldu";
  calistirma_id?: string;
}

/**
 * acik: saatler gelince üretilir; saatsiz: takvim açık ama hiç üretim saati yok (otomatik video üretilmez);
 * durdu: takvim açık ama n8n "Zamanlama" akışı tetiklemiyor.
 */
export type ZamanlamaDurumu = "acik" | "saatsiz" | "kapali" | "durdu" | "bilinmiyor";

const TZ = "Europe/Istanbul";
const gun = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });
const saat = (d: Date) => d.toLocaleTimeString("tr-TR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });

/**
 * Bugünün video üretimleri: başlamış olanlar çalıştırmalardan, sıradakiler ve başlatılamayanlar
 * çalıştırıcının üretim planından (GET /uretim-plani). Plan okunamazsa yalnızca başlamış olanlar döner.
 */
export function gununPlani(calistirmalar: CalistirmaDurumu[], plan: UretimPlani | null | undefined, simdi = new Date()): { satirlar: PlanSatiri[]; zamanlama: ZamanlamaDurumu } {
  const baslamis: PlanSatiri[] = calistirmalar
    .filter((c) => c.tur === "icerik" && gun(new Date(c.baslangic)) === gun(simdi) && !iptalEdildi(c))
    .map((c) => ({
      saat: saat(new Date(c.baslangic)),
      durum:
        c.durum === "calisiyor" ? "suruyor" : c.durum === "sirada" ? "sirada" : hataliMi(c) ? "hata" : c.hata?.kod === KULLANICI_IPTAL ? "durduruldu" : "bitti",
      calistirma_id: c.calistirma_id,
    }));
  const kalan: PlanSatiri[] = plan?.etkin
    ? plan.bugun.filter((s) => !s.calistirma_id && (s.hata || !s.gecti)).map((s) => ({ saat: s.saat, durum: s.hata ? "hata" : "sirada" }))
    : [];
  // Sıradaki saat yoksa (çalıştırıcı 8 gün ileriye bakar) ve bugün bekleyen saat de kalmadıysa takvim boştur.
  const saatYok = !!plan?.etkin && !plan.sonraki && !plan.bugun.some((s) => !s.gecti);
  const zamanlama: ZamanlamaDurumu = !plan ? "bilinmiyor" : !plan.etkin ? "kapali" : saatYok ? "saatsiz" : plan.zamanlayici_calisiyor ? "acik" : "durdu";
  return { satirlar: [...baslamis, ...kalan].sort((a, b) => a.saat.localeCompare(b.saat)), zamanlama };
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
