import { mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";
import { yerelTarih } from "./dosya.js";

export const KIMLIK_DESENI = /^\d{4}-\d{2}-\d{2}-[1-9]\d*$/;

/**
 * Yeni çalıştırma kimliği (YYYY-AA-GG-<sıra>) ve klasörünü atomik olarak ayırır.
 * Kilit, klasörün kendisidir: mkdir atomiktir; aynı anda iki başlatma aynı sırayı
 * denerse biri EEXIST alır ve bir sonraki sırayı dener.
 */
export async function yeniCalistirma(
  calistirmalarKlasoru: string,
  tarih: string = yerelTarih(),
): Promise<{ id: string; klasor: string }> {
  await mkdir(calistirmalarKlasoru, { recursive: true });
  const onek = `${tarih}-`;
  let sira = 1;
  for (const ad of await readdir(calistirmalarKlasoru)) {
    if (ad.startsWith(onek) && KIMLIK_DESENI.test(ad)) sira = Math.max(sira, Number(ad.slice(onek.length)) + 1);
  }
  for (;;) {
    const id = `${tarih}-${sira}`;
    const klasor = join(calistirmalarKlasoru, id);
    try {
      await mkdir(klasor);
      return { id, klasor };
    } catch (hata) {
      if ((hata as NodeJS.ErrnoException).code !== "EEXIST") throw hata;
      sira++;
    }
  }
}
