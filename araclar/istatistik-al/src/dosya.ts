import { randomBytes } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve, sep } from "node:path";
import { AracHatasi } from "./hatalar.js";

/**
 * Sözleşmenin yol kuralı: `veri/` ile başlayan yollar çalışma dizinine (/app) görelidir.
 * Araç veri/ klasörünün dışına yazmaz.
 */
export function veriYolu(calismaDizini: string, goreli: string): string {
  const kok = resolve(calismaDizini, "veri");
  const yol = resolve(calismaDizini, goreli);
  if (!yol.startsWith(kok + sep)) {
    throw new AracHatasi("GECERSIZ_YOL", `cikti_dosyasi veri/ klasörünün içinde olmalı: ${goreli}`);
  }
  return yol;
}

/** Önce aynı klasörde geçici dosyaya yazar, sonra yeniden adlandırır; okuyan yarım dosya görmez. */
export async function atomikJsonYaz(yol: string, veri: unknown): Promise<void> {
  const gecici = join(dirname(yol), `.${basename(yol)}.${randomBytes(6).toString("hex")}.tmp`);
  try {
    await mkdir(dirname(yol), { recursive: true });
    await writeFile(gecici, JSON.stringify(veri, null, 2) + "\n", "utf8");
    await rename(gecici, yol);
  } catch (e: any) {
    await rm(gecici, { force: true });
    throw new AracHatasi("DOSYA_YAZILAMADI", `${basename(yol)} yazılamadı: ${e?.code ?? e?.message ?? e}`);
  }
}
