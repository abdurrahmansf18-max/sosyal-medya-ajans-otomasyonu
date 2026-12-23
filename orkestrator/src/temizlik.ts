import { readdir, readFile, rm, stat } from "node:fs/promises";
import { basename, join, relative, resolve, sep } from "node:path";
import { KIMLIK_DESENI } from "./kimlik.js";

/**
 * Eski ara dosyaların temizliği (ayarlar.json → temizlik.ara_dosyalar; sozlesme/README.md → "Disk
 * temizliği"). Kullanıcı panelde "sil" seçmedikçe hiçbir şey silinmez. Silinen: paylaşılmış veya
 * reddedilmiş, kararı ARA_DOSYA_GUN günden eski videoların `sahneler/` altındaki video ve görselleri.
 * Kalan: son video, kapak, sahne kodu ve sonuç dosyaları, metin, ses, kayıtlar. Bekleyen, onaylanmış ama
 * paylaşılmamış ya da yayını hata almış videolara dokunulmaz.
 */
export const ARA_DOSYA_GUN = 30;
const MEDYA = /\.(mp4|mov|webm|mkv|png|jpe?g|webp)$/i;
const BITMIS = new Set(["yayinlandi", "reddedildi"]);

export interface SilinecekDosya {
  yol: string;
  bayt: number;
  video_id: string;
}

export interface TemizlikSonucu {
  video: number;
  dosya: number;
  bayt: number;
}

interface Yollar {
  kok: string;
  veri: string;
  ayarlar: string;
}

/** Kararın (yayınlandıysa yayının) zamanı; ikisi de yoksa undefined. */
function bitisZamani(v: any): number | undefined {
  const zamanlar = [v?.karar?.zaman, v?.yayin?.zaman].map((z) => Date.parse(String(z ?? ""))).filter((z) => !Number.isNaN(z));
  return zamanlar.length ? Math.max(...zamanlar) : undefined;
}

/** Silinebilecek dosyalar; hiçbir şey silmez. */
export async function silinebilecekler(y: Yollar, an = new Date()): Promise<SilinecekDosya[]> {
  let videolar: any[] = [];
  try {
    videolar = JSON.parse(await readFile(join(y.veri, "onay-listesi.json"), "utf8")).videolar ?? [];
  } catch (hata) {
    if ((hata as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw hata;
  }
  const sinir = an.getTime() - ARA_DOSYA_GUN * 86_400_000;
  const calistirmalar = resolve(y.veri, "calistirmalar");
  const sonuc: SilinecekDosya[] = [];
  for (const v of videolar) {
    const bitis = bitisZamani(v);
    if (!BITMIS.has(v?.durum) || bitis === undefined || bitis > sinir || typeof v?.calistirma_klasoru !== "string") continue;
    // Yol kuralı: veri/ ile başlayan yollar çalışma dizinine görelidir; klasör veri/calistirmalar/<kimlik> olmalı.
    const klasor = resolve(y.kok, v.calistirma_klasoru);
    if (relative(calistirmalar, klasor) !== basename(klasor) || !KIMLIK_DESENI.test(basename(klasor))) continue;
    const korunan = new Set([v.video_dosyasi, v.kapak_dosyasi].filter(Boolean).map((d: string) => resolve(klasor, d)));
    let adlar: string[] = [];
    try {
      adlar = await readdir(join(klasor, "sahneler"));
    } catch {
      continue;
    }
    for (const ad of adlar.sort()) {
      const yol = join(klasor, "sahneler", ad);
      if (!MEDYA.test(ad) || korunan.has(yol) || !yol.startsWith(klasor + sep)) continue;
      const s = await stat(yol).catch(() => undefined);
      if (s?.isFile()) sonuc.push({ yol, bayt: s.size, video_id: String(v.video_id) });
    }
  }
  return sonuc;
}

/** Kullanıcının seçimi: yalnızca ayarlar.json → temizlik.ara_dosyalar = "sil" ise true. */
export async function temizlikAcik(y: Yollar): Promise<boolean> {
  try {
    return JSON.parse(await readFile(y.ayarlar, "utf8"))?.temizlik?.ara_dosyalar === "sil";
  } catch {
    return false;
  }
}

/** Seçim açıksa silinebilecek dosyaları siler; kapalıysa undefined döner ve hiçbir şeye dokunmaz. */
export async function araDosyalariTemizle(y: Yollar, an = new Date()): Promise<TemizlikSonucu | undefined> {
  if (!(await temizlikAcik(y))) return undefined;
  const dosyalar = await silinebilecekler(y, an);
  const videolar = new Set<string>();
  let bayt = 0;
  let dosya = 0;
  for (const d of dosyalar) {
    await rm(d.yol);
    videolar.add(d.video_id);
    bayt += d.bayt;
    dosya++;
  }
  return { video: videolar.size, dosya, bayt };
}

/** 1536 → "1,5 KB"; ekranda ve olayda. */
export function boyutMetni(bayt: number): string {
  const birimler = ["bayt", "KB", "MB", "GB"];
  let d = bayt;
  let i = 0;
  while (d >= 1024 && i < birimler.length - 1) {
    d /= 1024;
    i++;
  }
  return `${i === 0 ? d : d.toLocaleString("tr-TR", { maximumFractionDigits: 1 })} ${birimler[i]}`;
}
