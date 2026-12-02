import { Cron } from "croner";
import type { Calistirici } from "./calistirici.js";
import type { CalistirmaTuru } from "./durum.js";
import type { Yapilandirma } from "./yapilandirma.js";

/**
 * ZAMANLAMA_ICERIK ve ZAMANLAMA_ANALIZ (cron biçimi; boşsa kapalı) ile
 * çalıştırmaları kendiliğinden başlatır. Aynı türden bir çalıştırma zaten
 * çalışıyor veya sıradaysa o tetikleme atlanır.
 */
export function zamanlayicilariKur(
  c: Calistirici,
  y: Pick<Yapilandirma, "zamanlamaIcerik" | "zamanlamaAnaliz">,
  gunluk: Pick<Console, "log" | "warn" | "error"> = console,
): Cron[] {
  const tanimlar: [CalistirmaTuru, string, string][] = [
    ["icerik", "ZAMANLAMA_ICERIK", y.zamanlamaIcerik],
    ["analiz", "ZAMANLAMA_ANALIZ", y.zamanlamaAnaliz],
  ];
  const isler: Cron[] = [];
  for (const [tur, degisken, ifade] of tanimlar) {
    if (!ifade) continue;
    let is: Cron;
    try {
      is = new Cron(ifade, { name: `zamanlama-${tur}`, protect: true }, async () => {
        if (c.aktifVeyaSirada(tur)) {
          gunluk.warn(`[zamanlayıcı] ${tur} çalıştırması zaten sürüyor veya sırada; bu tetikleme atlandı.`);
          return;
        }
        try {
          const { calistirma_id } = await c.baslat({ tur, not: `Zamanlayıcı başlattı (${degisken}: ${ifade}).` });
          gunluk.log(`[zamanlayıcı] ${tur} çalıştırması başlatıldı: ${calistirma_id}`);
        } catch (hata) {
          gunluk.error(`[zamanlayıcı] ${tur} çalıştırması başlatılamadı:`, hata);
        }
      });
    } catch (hata) {
      throw new Error(`${degisken} geçersiz cron ifadesi: "${ifade}" (${(hata as Error).message})`);
    }
    gunluk.log(`[zamanlayıcı] ${tur}: "${ifade}", sonraki: ${is.nextRun()?.toISOString() ?? "yok"}`);
    isler.push(is);
  }
  return isler;
}
