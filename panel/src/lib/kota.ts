import { saatte } from "./liste";
import type { ClaudeKota, ClaudeKotaPenceresi } from "./tipler";

/** Bundan eski okuma "eski" sayılır: değer o andan beri artmış olabilir. */
export const ESKI_BILGI_DK = 15;

export type PencereHali = "bilinmiyor" | "guncel" | "eski" | "yenilendi" | "dolu";

export interface PencereGorunumu {
  ad: "bes_saat" | "haftalik";
  baslik: string;
  hal: PencereHali;
  /** Kalan pay (0-100, tam sayı); bilinmiyorsa yok. Çubuk bunu gösterir. */
  kalan?: number;
  /** Büyük yazı: "%46 kaldı", "En çok %46 kaldı", "Doldu", "Yenilendi", "Bilinmiyor". */
  ana: string;
  /** Küçük yazı: kullanılan ve yenilenme. */
  ayrinti: string;
  /** Çubuğun rengi. */
  seviye: "bol" | "az" | "bitti" | "soluk";
}

export interface KotaGorunumu {
  pencereler: PencereGorunumu[];
  /** "Son okuma 15:41 (3 dk önce)" ya da henüz okunmadıysa açıklama. */
  okuma: string;
  /** Okuma eski: değerler en az/en çok diye yazılır. */
  eski: boolean;
  bos: boolean;
}

const BASLIK = { bes_saat: "5 saatlik", haftalik: "Haftalık" } as const;

/** "az önce", "12 dk önce", "3 sa önce", "2 gün önce". */
export function gecenSure(iso: string, simdi = new Date()): string {
  const dk = Math.floor((simdi.getTime() - Date.parse(iso)) / 60_000);
  if (dk < 1) return "az önce";
  if (dk < 60) return `${dk} dk önce`;
  const sa = Math.floor(dk / 60);
  return sa < 24 ? `${sa} sa önce` : `${Math.floor(sa / 24)} gün önce`;
}

/** Saat, bugün değilse günüyle: "15:41", "dün 22:10", "20 Aralık 09:00". */
function saatMetni(iso: string, simdi: Date): string {
  const d = new Date(iso);
  const tz = { timeZone: "Europe/Istanbul" } as const;
  const saat = d.toLocaleTimeString("tr-TR", { ...tz, hour: "2-digit", minute: "2-digit" });
  const gun = (x: Date) => x.toLocaleDateString("en-CA", tz);
  if (gun(d) === gun(simdi)) return saat;
  if (gun(d) === gun(new Date(simdi.getTime() - 86_400_000))) return `dün ${saat}`;
  return `${d.toLocaleDateString("tr-TR", { ...tz, day: "numeric", month: "long" })} ${saat}`;
}

function pencere(ad: PencereGorunumu["ad"], p: ClaudeKotaPenceresi | undefined, simdi: Date): PencereGorunumu {
  const baslik = BASLIK[ad];
  if (!p) return { ad, baslik, hal: "bilinmiyor", ana: "Bilinmiyor", ayrinti: "", seviye: "soluk" };
  const yenilenme = Date.parse(p.yenilenme);
  if (yenilenme <= simdi.getTime()) {
    // Pencere yenilendi: eski değer artık geçerli değil, yenisi Claude bir sonraki çalıştığında gelir.
    return { ad, baslik, hal: "yenilendi", ana: "Yenilendi", ayrinti: `${saatte(p.yenilenme, simdi)} yenilendi; yeni kullanım Claude çalışınca okunur.`, seviye: "soluk" };
  }
  const kullanim = Math.min(100, Math.round(p.kullanim_yuzde));
  const kalan = 100 - kullanim;
  const ne = `${saatte(p.yenilenme, simdi)} yenilenir`;
  if (p.durum === "dolu" || kalan <= 0) {
    return { ad, baslik, hal: "dolu", kalan: 0, ana: "Doldu", ayrinti: `${saatte(p.yenilenme, simdi)} açılır.`, seviye: "bitti" };
  }
  const eski = simdi.getTime() - Date.parse(p.okunma) > ESKI_BILGI_DK * 60_000;
  const seviye = kalan <= 20 || p.durum === "yaklasti" ? "az" : "bol";
  // Pencere içinde kullanım yalnızca artar: eski okuma en az bu kadar kullanıldığını söyler.
  return eski
    ? { ad, baslik, hal: "eski", kalan, ana: `En çok %${kalan} kaldı`, ayrinti: `En az %${kullanim} kullanıldı · ${ne}`, seviye }
    : { ad, baslik, hal: "guncel", kalan, ana: `%${kalan} kaldı`, ayrinti: `%${kullanim} kullanıldı · ${ne}`, seviye };
}

/** Panelin "Claude kullanımı" kartı için hazır metinler. */
export function kotaGorunumu(k: ClaudeKota | null | undefined, simdi = new Date()): KotaGorunumu {
  const p = k?.pencereler ?? {};
  const pencereler = [pencere("bes_saat", p.bes_saat, simdi), pencere("haftalik", p.haftalik, simdi)];
  const son = k?.son_okuma ?? [p.bes_saat?.okunma, p.haftalik?.okunma].filter((x): x is string => !!x).sort().at(-1);
  if (!son) {
    const okuma = k?.hesap_degisimi
      ? `Claude hesabı değiştirildi (${saatMetni(k.hesap_degisimi, simdi)}); yeni hesabın kullanımı Claude ilk çalıştığında okunur.`
      : "Henüz okunmadı. Claude bir sonraki üretimde, analizde veya şefle sohbette kullanımı bildirir.";
    return { pencereler, okuma, eski: false, bos: true };
  }
  return {
    pencereler,
    okuma: `Son okuma ${saatMetni(son, simdi)} (${gecenSure(son, simdi)})`,
    eski: pencereler.some((x) => x.hal === "eski"),
    bos: false,
  };
}
