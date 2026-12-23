import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { etkinAyar, gecerliSecim, type AjanMimarileri, type AjanSecimi } from "./ajan-modelleri";
import { kilitle } from "./dosya";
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

/**
 * Şemada geçerli olup ekranda sunulmayan değerler: `sahte` testler içindir (sözleşme → "Sahte mod"),
 * `cevrimdisi` seslendirme aracında desteklenmez. Dosyada kayıtlıysa geçerli kalır ve korunur.
 */
const EKRANDA_YOK = ["sahte", "cevrimdisi"];

/** Ekranın seçenekleri doğrudan şemadan gelir: şemanın izin verdiği değerlerden EKRANDA_YOK dışındakiler. */
export function ayarSecenekleri() {
  const p = sema("ayarlar").properties;
  const sunulan = (degerler: string[]) => degerler.filter((d) => !EKRANDA_YOK.includes(d));
  return {
    wan_uret_mod: sunulan(p.wan_uret.properties.mod.enum),
    wan_uret_yerel_model: p.wan_uret.properties.yerel_model.enum as string[],
    gorsel_uret_mod: sunulan(p.gorsel_uret.properties.mod.enum),
    seslendir_saglayici: sunulan(p.seslendir.properties.saglayici.enum),
    seslendir_varsayilan_ses: p.seslendir.properties.varsayilan_ses.enum as string[],
    kurgu_fon_muzigi: p.kurgu.properties.fon_muzigi.enum as string[],
    kurgu_ses_efektleri: p.kurgu.properties.ses_efektleri.enum as string[],
    temizlik_ara_dosyalar: p.temizlik.properties.ara_dosyalar.enum as string[],
    video_turu: (p.video_turu?.enum ?? ["otomatik", "gercek", "animasyon"]) as string[],
    instagram_yayin_modu: sunulan(p.instagram.properties.yayin_modu.enum),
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

const nesneMi = (d: unknown): d is Record<string, unknown> => typeof d === "object" && d !== null && !Array.isArray(d);

/** Ekranda değiştirilen alanlar `yeni`den, dokunulmayanlar dosyanın şimdiki hâlinden gelir. */
export function degisenleriUygula(guncel: any, temel: any, yeni: any): any {
  if (!nesneMi(guncel) || !nesneMi(temel) || !nesneMi(yeni)) return JSON.stringify(yeni) === JSON.stringify(temel) ? guncel : yeni;
  const alanlar = new Set([...Object.keys(guncel), ...Object.keys(yeni)]);
  return Object.fromEntries([...alanlar].map((a) => [a, degisenleriUygula(guncel[a], temel[a], yeni[a])]).filter(([, d]) => d !== undefined));
}

/**
 * Ayarları kaydeder. Sözleşme: ayarlar.json tek dosya olarak bağlandığı için atomik (yeniden
 * adlandırma) yazılamaz; şemaya göre doğrulandıktan sonra üzerine tek seferde yazılır. Diğer yazıcısı
 * çalıştırıcıdır (kullanıcının şeften istediği değişiklik); ikisi de veri/ayarlar.kilit kilidini alır.
 * `temel`, ekranın yüklendiği andaki ayarlardır: o sırada başka yerden değişen alanlar korunur.
 */
export async function ayarlariKaydet(yeni: unknown, temel?: unknown): Promise<any> {
  return kilitle(join(yapilandirma().calismaDizini, "veri", "ayarlar.json"), async () => {
    const sonuc = temel === undefined ? yeni : degisenleriUygula(await ayarlariOku(), temel, yeni);
    const hata = dogrula("ayarlar", sonuc);
    if (hata) throw new PanelHatasi("GECERSIZ_AYAR", `Ayarlar kaydedilmedi, şemaya uymuyor: ${hata}`, 422);
    try {
      await writeFile(yapilandirma().ayarlarDosyasi, JSON.stringify(sonuc, null, 2) + "\n", "utf8");
    } catch (e: any) {
      throw new PanelHatasi("AYARLAR_YAZILAMADI", `Ayarlar dosyası yazılamadı: ${e?.code ?? e}`, 500);
    }
    return sonuc;
  });
}
