import { mkdir, readFile, rm, stat } from "node:fs/promises";
import { atomikJsonYaz } from "./dosya.js";
import { AracHatasi } from "./hatalar.js";
import type { Dogrulayici } from "./sema.js";

/** onay-listesi şemasındaki bir kayıt (yalnızca aracın kullandığı alanlar tiplenmiştir). */
export interface OnayKaydi {
  video_id: string;
  calistirma_klasoru: string;
  video_dosyasi: string;
  aciklama_metni: string;
  etiketler: string[];
  durum: "bekliyor" | "onaylandi" | "reddedildi" | "yayinlandi" | "yayin_hatasi";
  olusturma_zamani: string;
  yayin?: { medya_id: string; permalink?: string; zaman: string };
  hata?: { kod: string; mesaj: string };
  /** Videonun içerik alanı (yoksa Bilim). */
  icerik_alani?: string;
  /** Videonun paylaşılabileceği hesap (alan kartından). */
  hesap?: string;
  [alan: string]: unknown;
}

export interface OnayListesi {
  videolar: OnayKaydi[];
}

/** Yayınlanabilir durumlar: onaylandi ve yayin_hatasi (daha önce onaylanmış, yeniden deneme). */
export const YAYINLANABILIR = new Set(["onaylandi", "yayin_hatasi"]);

/** Bu aracın paylaştığı tek hesap (`INSTAGRAM_USER_ID`). */
export const ANA_HESAP = "ana";

/**
 * Kaydın paylaşılacağı hesap: kayıttaki `hesap`; yoksa eski (alansız) ve Bilim kayıtları ana hesaba gider, başka içerik
 * alanının kaydı hiçbir hesaba gitmez (sozlesme/README.md → "Hesap kuralı").
 */
export function kayitHesabi(kayit: Pick<OnayKaydi, "hesap" | "icerik_alani">): string | undefined {
  if (kayit.hesap) return kayit.hesap;
  return (kayit.icerik_alani ?? "bilim") === "bilim" ? ANA_HESAP : undefined;
}

export interface KilitAyari {
  /** Kilit varsa yeniden deneme aralığı */
  denemeAraligiMs: number;
  /** Bu süre içinde kilit alınamazsa hata */
  beklemeSuresiMs: number;
  /** Bu süreden eski kilit bayat sayılır ve kaldırılır (sözleşme: 30 sn) */
  bayatMs: number;
  simdi: () => number;
  bekle: (ms: number) => Promise<void>;
}

/** Listeyi okur ve şemaya göre doğrular. Okunamayan veya geçersiz listeden yayın yapılmaz. */
export async function onayListesiOku(yol: string, dogrulayici: Dogrulayici): Promise<OnayListesi> {
  let liste: unknown;
  try {
    liste = JSON.parse(await readFile(yol, "utf8"));
  } catch (e: any) {
    throw new AracHatasi("ONAY_LISTESI_OKUNAMADI", `Onay listesi okunamadı: ${e?.code ?? e?.message ?? e}`);
  }
  const hata = dogrulayici.dogrula("onay-listesi", liste);
  if (hata) throw new AracHatasi("ONAY_LISTESI_OKUNAMADI", `Onay listesi onay-listesi şemasına uymuyor: ${hata}`);
  return liste as OnayListesi;
}

/** `veri/onay-listesi.json` → `veri/onay-listesi.kilit` (sözleşme → "Ortak kurallar"). */
export function kilitYolu(listeYolu: string): string {
  return listeYolu.replace(/\.json$/, "") + ".kilit";
}

/**
 * Sözleşmedeki kilit kuralıyla tek kaydı günceller:
 * kilit klasörü oluşturulur (atomik; varsa beklenir, 30 sn'den eskisi bayat sayılıp kaldırılır),
 * dosya kilit altında YENİDEN okunur, yalnızca ilgili kaydın alanları değiştirilir,
 * atomik yazılır ve kilit klasörü silinir.
 */
export async function kaydiGuncelle(
  listeYolu: string,
  videoId: string,
  degistir: (kayit: OnayKaydi) => void,
  dogrulayici: Dogrulayici,
  k: KilitAyari,
): Promise<void> {
  const kilit = kilitYolu(listeYolu);
  const baslangic = k.simdi();
  for (;;) {
    try {
      await mkdir(kilit);
      break;
    } catch (e: any) {
      if (e?.code !== "EEXIST") {
        throw new AracHatasi("KILIT_ALINAMADI", `Onay listesi kilidi oluşturulamadı: ${e?.code ?? e}`);
      }
    }
    const yas = await stat(kilit).then((s) => k.simdi() - s.mtimeMs).catch(() => 0);
    if (yas > k.bayatMs) {
      await rm(kilit, { recursive: true, force: true });
      continue;
    }
    if (k.simdi() - baslangic > k.beklemeSuresiMs) {
      throw new AracHatasi("KILIT_ALINAMADI", "Onay listesi başka bir yazıcı tarafından kilitli; süre doldu.");
    }
    await k.bekle(k.denemeAraligiMs);
  }
  try {
    const liste = await onayListesiOku(listeYolu, dogrulayici);
    const kayit = liste.videolar.find((v) => v.video_id === videoId);
    if (!kayit) {
      throw new AracHatasi("ONAY_LISTESI_YAZILAMADI", `${videoId} kaydı onay listesinde artık yok; liste değiştirilmedi.`);
    }
    degistir(kayit);
    const hata = dogrulayici.dogrula("onay-listesi", liste);
    if (hata) throw new AracHatasi("ONAY_LISTESI_YAZILAMADI", `Güncellenen liste şemaya uymuyor: ${hata}`);
    await atomikJsonYaz(listeYolu, liste);
  } finally {
    await rm(kilit, { recursive: true, force: true });
  }
}
