import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { atomikJsonYaz } from "./dosya.js";
import { AracHatasi } from "./hatalar.js";
import type { Dogrulayici } from "./sema.js";

/**
 * Bir videonun Instagram'a gönderilen son yayın isteği (`<calistirma_klasoru>/yayin-denemesi.json`,
 * şema `yayin-denemesi`). `media_publish`'ten hemen önce ve sonra yazılır; yeniden denemede aynı
 * videonun ikinci kez paylaşılmasını önler (servis yayının ortasında yeniden başlasa bile).
 */
export interface YayinDenemesi {
  video_id: string;
  konteyner_id: string;
  asama: "yayin_istendi" | "yayinlandi";
  zaman: string;
  medya_id?: string;
}

const DOSYA = "yayin-denemesi.json";

/** Dosya yoksa undefined. Okunamayan kayıt yok sayılmaz: önceki isteğin sonucu bilinmeden yayın yapılmaz. */
export async function denemeOku(klasor: string, dogrulayici: Dogrulayici): Promise<YayinDenemesi | undefined> {
  let veri: unknown;
  try {
    veri = JSON.parse(await readFile(join(klasor, DOSYA), "utf8"));
  } catch (e: any) {
    if (e?.code === "ENOENT") return undefined;
    throw new AracHatasi("DENEME_KAYDI_OKUNAMADI", `${DOSYA} okunamadı; çift paylaşım olmaması için yayınlanmadı: ${e?.code ?? e?.message ?? e}`);
  }
  const hata = dogrulayici.dogrula("yayin-denemesi", veri);
  if (hata) throw new AracHatasi("DENEME_KAYDI_OKUNAMADI", `${DOSYA} şemaya uymuyor; çift paylaşım olmaması için yayınlanmadı: ${hata}`);
  return veri as YayinDenemesi;
}

export async function denemeYaz(klasor: string, deneme: YayinDenemesi): Promise<void> {
  await atomikJsonYaz(join(klasor, DOSYA), deneme);
}
