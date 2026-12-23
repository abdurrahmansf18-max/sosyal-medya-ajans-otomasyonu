import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve, sep } from "node:path";
import { PanelHatasi } from "./hata";

export async function jsonOku<T = any>(yol: string): Promise<T> {
  return JSON.parse(await readFile(yol, "utf8"));
}

/** Önce aynı klasörde geçici dosyaya yazar, sonra yeniden adlandırır (sözleşme: atomik yazma). */
export async function atomikJsonYaz(yol: string, veri: unknown): Promise<void> {
  const gecici = join(dirname(yol), `.${basename(yol)}.${randomBytes(6).toString("hex")}.tmp`);
  try {
    await writeFile(gecici, JSON.stringify(veri, null, 2) + "\n", "utf8");
    await rename(gecici, yol);
  } catch (e: any) {
    await rm(gecici, { force: true });
    throw new PanelHatasi("DOSYA_YAZILAMADI", `${basename(yol)} yazılamadı: ${e?.code ?? e}`, 500);
  }
}

/** `veri/` ile başlayan yolu çalışma dizinine göre çözer; veri/ dışına çıkamaz. */
export function veriYolu(calismaDizini: string, goreli: string): string | null {
  const kok = resolve(calismaDizini, "veri");
  const yol = resolve(calismaDizini, goreli);
  return goreli.startsWith("veri/") && yol.startsWith(kok + sep) ? yol : null;
}

/** Klasöre göreli dosya yolu; klasör dışına çıkamaz. */
export function klasorIcinde(klasor: string, goreli: string): string | null {
  const yol = resolve(klasor, goreli);
  return yol.startsWith(resolve(klasor) + sep) ? yol : null;
}

export async function dosyaVarMi(yol: string): Promise<boolean> {
  return stat(yol).then((s) => s.isFile()).catch(() => false);
}

export interface KilitAyari {
  denemeAraligiMs?: number;
  beklemeSuresiMs?: number;
  bayatMs?: number;
}

/**
 * Sözleşmenin kilit kuralı (birden çok yazıcısı olan dosyalar, ör. veri/onay-listesi.json): `<ad>.kilit` klasörü oluşturulur
 * (atomik; varsa kısa aralıklarla yeniden denenir, 30 sn'den eski kilit bayat sayılıp kaldırılır),
 * iş yapılır, kilit klasörü silinir.
 */
export async function kilitle<T>(dosyaYolu: string, is: () => Promise<T>, a: KilitAyari = {}): Promise<T> {
  const kilit = dosyaYolu.replace(/\.json$/, "") + ".kilit";
  const aralik = a.denemeAraligiMs ?? 100;
  const bekleme = a.beklemeSuresiMs ?? 10_000;
  const bayat = a.bayatMs ?? 30_000;
  const baslangic = Date.now();
  await mkdir(dirname(kilit), { recursive: true });
  for (;;) {
    try {
      await mkdir(kilit);
      break;
    } catch (e: any) {
      if (e?.code !== "EEXIST") throw new PanelHatasi("KILIT_ALINAMADI", `Kilit oluşturulamadı: ${e?.code ?? e}`, 500);
    }
    const yas = await stat(kilit).then((s) => Date.now() - s.mtimeMs).catch(() => 0);
    if (yas > bayat) {
      await rm(kilit, { recursive: true, force: true });
      continue;
    }
    if (Date.now() - baslangic > bekleme) {
      throw new PanelHatasi("KILIT_ALINAMADI", "Kayıt şu anda başka bir işlem tarafından yazılıyor; biraz sonra yeniden deneyin.", 503);
    }
    await new Promise((r) => setTimeout(r, aralik));
  }
  try {
    return await is();
  } finally {
    await rm(kilit, { recursive: true, force: true });
  }
}
