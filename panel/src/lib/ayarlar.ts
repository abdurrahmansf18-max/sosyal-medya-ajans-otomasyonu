import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { etkinAyar, gecerliSecim, type AjanMimarileri, type AjanSecimi } from "./ajan-modelleri";
import { PanelHatasi } from "./hata";
import { dogrula, sema } from "./sema";
import { yapilandirma } from "./yapilandirma";

export async function ayarlariOku(): Promise<any> {
  try {
    return JSON.parse(await readFile(yapilandirma().ayarlarDosyasi, "utf8"));
  } catch (e: any) {
    throw new PanelHatasi("AYARLAR_OKUNAMADI", `Ayarlar dosyası okunamadı: ${e?.code ?? e?.message ?? e}`, 500);
  }
}

/** Ekranın seçenekleri doğrudan şemadan gelir: yalnızca şemanın izin verdiği değerler seçilebilir. */
export function ayarSecenekleri() {
  const p = sema("ayarlar").properties;
  return {
    wan_uret_mod: p.wan_uret.properties.mod.enum as string[],
    wan_uret_yerel_model: p.wan_uret.properties.yerel_model.enum as string[],
    gorsel_uret_mod: p.gorsel_uret.properties.mod.enum as string[],
    seslendir_saglayici: p.seslendir.properties.saglayici.enum as string[],
    seslendir_varsayilan_ses: p.seslendir.properties.varsayilan_ses.enum as string[],
    video_turu: (p.video_turu?.enum ?? ["otomatik", "gercek", "animasyon"]) as string[],
    instagram_yayin_modu: p.instagram.properties.yayin_modu.enum as string[],
    servisler: Object.keys(p.servisler.properties) as string[],
  };
}

/** Hazır ajan modeli mimarileri; orkestratör de aynı dosyayı okur. */
export async function ajanMimarileri(): Promise<AjanMimarileri> {
  return JSON.parse(await readFile(join(yapilandirma().sozlesmeKlasoru, "ajan-mimarileri.json"), "utf8"));
}

/** Şef dahil her ajanın geçerli modeli ve effort'u ("sef", "konu", ...). */
export function ajanModelleri(ayarlar: any, m: AjanMimarileri): Record<string, AjanSecimi> {
  const ayar = etkinAyar(ayarlar.ajan_modelleri, m);
  return Object.fromEntries(Object.keys(m.mimariler[ayar.mimari]).map((a) => [a, gecerliSecim(a, ayar, m)]));
}

/**
 * Ayarları kaydeder. Sözleşme: ayarlar.json tek dosya olarak bağlandığı için atomik (yeniden
 * adlandırma) yazılamaz; tek yazıcısı paneldir, yeni içerik şemaya göre doğrulandıktan sonra
 * dosyanın üzerine tek seferde yazılır. Geçersiz içerik yazılmaz.
 */
export async function ayarlariKaydet(yeni: unknown): Promise<any> {
  const hata = dogrula("ayarlar", yeni);
  if (hata) throw new PanelHatasi("GECERSIZ_AYAR", `Ayarlar kaydedilmedi, şemaya uymuyor: ${hata}`, 422);
  try {
    await writeFile(yapilandirma().ayarlarDosyasi, JSON.stringify(yeni, null, 2) + "\n", "utf8");
  } catch (e: any) {
    throw new PanelHatasi("AYARLAR_YAZILAMADI", `Ayarlar dosyası yazılamadı: ${e?.code ?? e}`, 500);
  }
  return yeni;
}
