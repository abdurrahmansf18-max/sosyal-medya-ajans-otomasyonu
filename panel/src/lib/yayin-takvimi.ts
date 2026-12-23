import { istek } from "./calistirici";
import { degisenleriUygula } from "./ayarlar";
import { atomikJsonYaz, jsonOku, kilitle, veriYolu } from "./dosya";
import { PanelHatasi } from "./hata";
import { dogrula } from "./sema";
import { yapilandirma } from "./yapilandirma";

/**
 * Otomatik paylaşım takvimi (veri/yayin-takvimi.json). İki yazıcısı vardır: panel ve çalıştırıcı
 * (kullanıcının şefe söylediği değişiklik); ikisi de veri/yayin-takvimi.kilit kilidini alır. Saati gelen
 * paylaşımı n8n "Yayın takvimi" akışı ve çalıştırıcı yürütür.
 */
export const YAYIN_TAKVIMI = "veri/yayin-takvimi.json";

export type Gun = "pazartesi" | "sali" | "carsamba" | "persembe" | "cuma" | "cumartesi" | "pazar";
export type GunSaatleri = Record<Gun, string[]>;
const GUNLER: Gun[] = ["pazartesi", "sali", "carsamba", "persembe", "cuma", "cumartesi", "pazar"];

export interface YayinTakvimi {
  etkin: boolean;
  gunler: GunSaatleri;
  /** Takvim hiç kaydedilmediyse yoktur. */
  guncelleme_zamani?: string;
}

/** GET /yayin-plani (sozlesme/semalar/yayin-plani.schema.json) */
export interface YayinPlani {
  etkin: boolean;
  sonraki_saat?: string;
  sira: { video_id: string; baslik: string; zaman?: string }[];
  sorunlar: {
    video_id: string;
    baslik: string;
    calistirma_id: string;
    kod: string;
    mesaj: string;
    zaman: string;
    deneme: number;
    azami_deneme: number;
    sonraki_deneme?: string;
  }[];
  zamanlayici_calisiyor: boolean;
  son_tetikleme?: string;
  takvim_hatasi?: string;
}

export interface YayinTakvimiYaniti {
  takvim: YayinTakvimi;
  plan: YayinPlani | null;
  plan_hatasi?: string;
}

const takvimYolu = () => veriYolu(yapilandirma().calismaDizini, YAYIN_TAKVIMI)!;
const bosGunler = () => Object.fromEntries(GUNLER.map((g) => [g, []])) as unknown as GunSaatleri;

/** Dosya yoksa takvim hiç kurulmamıştır: kapalı ve boş. */
export async function takvimOku(): Promise<YayinTakvimi> {
  let takvim: YayinTakvimi;
  try {
    takvim = await jsonOku<YayinTakvimi>(takvimYolu());
  } catch (e: any) {
    if (e?.code === "ENOENT") return { etkin: false, gunler: bosGunler() };
    throw new PanelHatasi("TAKVIM_OKUNAMADI", `Paylaşım takvimi okunamadı: ${e?.code ?? e?.message ?? e}`, 500);
  }
  const hata = dogrula("yayin-takvimi", takvim);
  if (hata) throw new PanelHatasi("TAKVIM_OKUNAMADI", `Paylaşım takvimi şemaya uymuyor: ${hata}`, 500);
  return takvim;
}

/**
 * Takvimi yazar. Saatler sıralanır, yinelenenler atılır; saatsiz takvim açılamaz. `temel` (ekranın
 * yüklendiği andaki takvim) verilirse o sırada şefe söylenerek değişen günler korunur.
 */
export async function takvimKaydet(govde: any, simdi = new Date()): Promise<YayinTakvimi> {
  return kilitle(takvimYolu(), async () => {
    const alanlar = (t: any) => ({ etkin: t?.etkin, gunler: t?.gunler });
    const kaynak = govde?.temel === undefined ? alanlar(govde) : degisenleriUygula(alanlar(await takvimOku()), alanlar(govde.temel), alanlar(govde));
    const gunler = bosGunler();
    for (const g of GUNLER) {
      const saatler = kaynak?.gunler?.[g] ?? [];
      gunler[g] = Array.isArray(saatler) ? [...new Set(saatler)].sort() : saatler;
    }
    const takvim = { etkin: kaynak?.etkin, gunler, guncelleme_zamani: simdi.toISOString().replace(/\.\d{3}Z$/, "Z") };
    const hata = dogrula("yayin-takvimi", takvim);
    if (hata) throw new PanelHatasi("GECERSIZ_TAKVIM", `Paylaşım takvimi kaydedilmedi: ${hata}`, 422);
    if (takvim.etkin && !GUNLER.some((g) => gunler[g].length)) {
      throw new PanelHatasi("GECERSIZ_TAKVIM", "Otomatik paylaşımı açmak için en az bir gün ve saat ekleyin.", 422);
    }
    await atomikJsonYaz(takvimYolu(), takvim);
    return takvim;
  });
}

/** Sıradaki paylaşımlar ve paylaşılamayan videolar (çalıştırıcı hesaplar). */
export async function yayinPlani(): Promise<YayinPlani> {
  const y = await istek("/yayin-plani");
  if (y.status === 404) throw new PanelHatasi("CALISTIRICI_ESKI", "Çalıştırıcı paylaşım takvimini desteklemiyor; orkestrator servisini güncelleyin.", 502);
  if (!y.ok) throw new PanelHatasi("CALISTIRICI_HATASI", `Çalıştırıcı HTTP ${y.status} döndü.`, 502);
  return (await y.json()) as YayinPlani;
}

export async function takvimVePlan(takvim?: YayinTakvimi): Promise<YayinTakvimiYaniti> {
  const okunan = takvim ?? (await takvimOku());
  try {
    return { takvim: okunan, plan: await yayinPlani() };
  } catch (e: any) {
    return { takvim: okunan, plan: null, plan_hatasi: e?.mesaj ?? String(e?.message ?? e) };
  }
}
