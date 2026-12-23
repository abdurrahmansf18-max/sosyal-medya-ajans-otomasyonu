import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rmdir, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

/** ISO 8601, UTC, saniye hassasiyetinde (ör. 2026-12-04T07:00:00Z). */
export function simdi(tarih: Date = new Date()): string {
  return tarih.toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** Çalıştırma kimliği için yerel tarih (YYYY-AA-GG; saat dilimi TZ ortam değişkeninden). */
export function yerelTarih(tarih: Date = new Date()): string {
  const ay = String(tarih.getMonth() + 1).padStart(2, "0");
  const gun = String(tarih.getDate()).padStart(2, "0");
  return `${tarih.getFullYear()}-${ay}-${gun}`;
}

/** Sözleşmedeki atomik yazma: aynı klasörde geçici dosya, sonra yeniden adlandırma. */
export async function atomikYaz(dosya: string, icerik: string): Promise<void> {
  const gecici = join(dirname(dosya), `.${basename(dosya)}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`);
  await writeFile(gecici, icerik, "utf8");
  await rename(gecici, dosya);
}

export async function jsonYaz(dosya: string, veri: unknown): Promise<void> {
  await atomikYaz(dosya, JSON.stringify(veri, null, 2) + "\n");
}

/** JSON okur; dosya o an başka bir yazıcı tarafından yazılıyorsa kısa aralıklarla yeniden dener. */
export async function jsonOku<T>(dosya: string, deneme = 5): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return JSON.parse(await readFile(dosya, "utf8")) as T;
    } catch (hata) {
      if (i >= deneme || (hata as NodeJS.ErrnoException).code === "ENOENT") throw hata;
      await new Promise((r) => setTimeout(r, 100));
    }
  }
}

/** Sözleşmedeki kilit kuralı: <veri>/<ad>.kilit klasörünü oluşturabilen yazar (süreçler ve servisler arası). */
export async function kilitle<T>(veriKlasoru: string, ad: string, neyin: string, is: () => Promise<T>): Promise<T> {
  const kilit = join(veriKlasoru, `${ad}.kilit`);
  const sinir = Date.now() + 60_000;
  for (;;) {
    try {
      await mkdir(kilit);
      break;
    } catch (hata) {
      if ((hata as NodeJS.ErrnoException).code !== "EEXIST") throw hata;
      const bilgi = await stat(kilit).catch(() => undefined);
      if (bilgi && Date.now() - bilgi.mtimeMs > 30_000) {
        await rmdir(kilit).catch(() => undefined); // bayat kilit
        continue;
      }
      if (Date.now() > sinir) throw new Error(`${neyin} kilidi 60 sn içinde alınamadı.`);
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  try {
    return await is();
  } finally {
    await rmdir(kilit).catch(() => undefined);
  }
}
