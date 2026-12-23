import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { PanelHatasi } from "./hata";
import { yapilandirma } from "./yapilandirma";

/** gizli/.env: panelden girilen gizli değerler (gizli/README.md). Depoya girmez, tek yazıcısı paneldir. */
async function dosyaOku(): Promise<string> {
  return readFile(yapilandirma().gizliDosyasi, "utf8").catch((e: any) => {
    if (e?.code === "ENOENT") return "";
    throw new PanelHatasi("ANAHTAR_YAZILAMADI", `Anahtar dosyası okunamadı: ${e?.code ?? "hata"}`, 500);
  });
}

export async function gizliOku(ad: string): Promise<string | null> {
  const satir = (await dosyaOku()).split("\n").findLast((s) => s.split("=", 1)[0].trim() === ad);
  return satir?.slice(satir.indexOf("=") + 1).trim() || null;
}

let sira: Promise<unknown> = Promise.resolve();

/** gizli/.env içinde verilen adları yazar (null: siler); diğer satırlara dokunmaz. Atomik, izin 0600. */
export function gizliYaz(degerler: Record<string, string | null>): Promise<void> {
  const is = sira.then(async () => {
    const yol = yapilandirma().gizliDosyasi;
    const eski = await dosyaOku();
    const satirlar = eski.split("\n").filter((s) => s !== "" && !Object.hasOwn(degerler, s.split("=", 1)[0].trim()));
    for (const [ad, deger] of Object.entries(degerler)) if (deger !== null) satirlar.push(`${ad}=${deger}`);
    const gecici = join(dirname(yol), `${basename(yol)}.${randomBytes(6).toString("hex")}.tmp`);
    try {
      await mkdir(dirname(yol), { recursive: true });
      await writeFile(gecici, satirlar.length ? satirlar.join("\n") + "\n" : "", { encoding: "utf8", mode: 0o600 });
      await rename(gecici, yol);
    } catch (e: any) {
      await rm(gecici, { force: true }).catch(() => {});
      throw new PanelHatasi("ANAHTAR_YAZILAMADI", `Anahtar kaydedilemedi: ${e?.code ?? "hata"} (gizli/ klasörünün yazma iznini kontrol edin).`, 500);
    }
  });
  sira = is.catch(() => {});
  return is;
}
