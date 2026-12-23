import { degisenleriUygula } from "./ayarlar";
import { istek } from "./calistirici";
import { atomikJsonYaz, jsonOku, kilitle, veriYolu } from "./dosya";
import { PanelHatasi } from "./hata";
import { dogrula } from "./sema";
import { yapilandirma } from "./yapilandirma";

/**
 * Otomatik üretim takvimi (veri/uretim-takvimi.json; sözleşme → "Üretim takvimi"). İki yazıcısı
 * vardır: panel ve çalıştırıcı (kullanıcının şefe söylediği değişiklik); ikisi de
 * veri/uretim-takvimi.kilit kilidini alır. Saati gelen üretimi n8n "Zamanlama" akışı ve çalıştırıcı başlatır.
 */
export const URETIM_TAKVIMI = "veri/uretim-takvimi.json";

export interface UretimSaati {
  saat: string;
  /** Yalnızca bu saatteki videoya özel seçimler, ör. {"seslendir.varsayilan_ses": "ava"}. */
  ayarlar?: Record<string, string>;
  not?: string;
}

export interface UretimTakvimi {
  etkin: boolean;
  gunluk: UretimSaati[];
  /** "YYYY-AA-GG" veya haftanın günü → o günün saatleri; boş liste: o gün üretim yok. */
  gunler: Record<string, UretimSaati[]>;
  analiz?: { saat: string; gun_araligi: number };
  /** Takvim hiç kaydedilmediyse yoktur. */
  guncelleme_zamani?: string;
}

/** GET /uretim-plani (sozlesme/semalar/uretim-plani.schema.json) */
export interface UretimPlani {
  etkin: boolean;
  bugun: { saat: string; zaman: string; ayarlar?: Record<string, string>; not?: string; calistirma_id?: string; hata?: string; gecti: boolean }[];
  analiz?: { saat: string; gun_araligi: number; sonraki?: string };
  sonraki?: string;
  zamanlayici_calisiyor: boolean;
  son_tetikleme?: string;
  takvim_hatasi?: string;
}

export interface UretimTakvimiYaniti {
  takvim: UretimTakvimi;
  plan: UretimPlani | null;
  plan_hatasi?: string;
}

/** Dosya yokken geçerli takvim (çalıştırıcıdaki VARSAYILAN_URETIM_TAKVIMI ile aynı). */
export const VARSAYILAN_URETIM_TAKVIMI: UretimTakvimi = {
  etkin: true,
  gunluk: [{ saat: "09:00" }, { saat: "14:30" }, { saat: "20:00" }],
  gunler: {},
  analiz: { saat: "09:30", gun_araligi: 2 },
};

const TARIH = /^\d{4}-\d{2}-\d{2}$/;
const takvimYolu = () => veriYolu(yapilandirma().calismaDizini, URETIM_TAKVIMI)!;
/** İstanbul saatine göre "YYYY-AA-GG" (panel konteynerinin saat dilimi ayarlı değildir). */
export const yerelTarih = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(d);

export async function uretimTakvimiOku(): Promise<UretimTakvimi> {
  let takvim: UretimTakvimi;
  try {
    takvim = await jsonOku<UretimTakvimi>(takvimYolu());
  } catch (e: any) {
    if (e?.code === "ENOENT") return structuredClone(VARSAYILAN_URETIM_TAKVIMI);
    throw new PanelHatasi("TAKVIM_OKUNAMADI", `Üretim takvimi okunamadı: ${e?.code ?? e?.message ?? e}`, 500);
  }
  const hata = dogrula("uretim-takvimi", takvim);
  if (hata) throw new PanelHatasi("TAKVIM_OKUNAMADI", `Üretim takvimi şemaya uymuyor: ${hata}`, 500);
  return takvim;
}

/** Saat sırası; aynı saat bir kez (ilk kaydın ayarı ve notu kalır). Biçim hatasını şema bildirir. */
function duzenle(liste: unknown): unknown {
  if (!Array.isArray(liste)) return liste;
  const tekil = new Map<string, unknown>();
  for (const s of liste) {
    const anahtar = typeof s?.saat === "string" ? s.saat : JSON.stringify(s);
    if (!tekil.has(anahtar)) tekil.set(anahtar, s);
  }
  return [...tekil.values()].sort((a: any, b: any) => String(a?.saat).localeCompare(String(b?.saat)));
}

/**
 * Takvimi kaydeder. `temel`, ekranın yüklendiği andaki takvimdir: o sırada şefe söylenerek değişen
 * kısımlar (ör. yarına özel saatler) korunur, yalnızca ekranda değiştirilenler yazılır.
 */
export async function uretimTakvimiKaydet(yeni: any, temel?: any, simdi = new Date()): Promise<UretimTakvimi> {
  return kilitle(takvimYolu(), async () => {
    const alanlar = (t: any) => ({ etkin: t?.etkin, gunluk: t?.gunluk, gunler: t?.gunler, ...(t?.analiz ? { analiz: t.analiz } : {}) });
    const birlesik = temel === undefined ? alanlar(yeni) : degisenleriUygula(alanlar(await uretimTakvimiOku()), alanlar(temel), alanlar(yeni));
    const gunler = Object.fromEntries(
      Object.entries<unknown>(birlesik.gunler ?? {})
        .filter(([g]) => !TARIH.test(g) || g >= yerelTarih(simdi)) // geçmiş günler tutulmaz
        .map(([g, l]) => [g, duzenle(l)]),
    );
    const takvim = { ...birlesik, gunluk: duzenle(birlesik.gunluk), gunler, guncelleme_zamani: simdi.toISOString().replace(/\.\d{3}Z$/, "Z") };
    const hata = dogrula("uretim-takvimi", takvim);
    if (hata) throw new PanelHatasi("GECERSIZ_TAKVIM", `Üretim takvimi kaydedilmedi: ${hata}`, 422);
    await atomikJsonYaz(takvimYolu(), takvim);
    return takvim as UretimTakvimi;
  });
}

/** Bugünün saatleri ve başlatılanlar (çalıştırıcı hesaplar). */
export async function uretimPlani(): Promise<UretimPlani> {
  const y = await istek("/uretim-plani");
  if (y.status === 404) throw new PanelHatasi("CALISTIRICI_ESKI", "Çalıştırıcı üretim takvimini desteklemiyor; orkestrator servisini güncelleyin.", 502);
  if (!y.ok) throw new PanelHatasi("CALISTIRICI_HATASI", `Çalıştırıcı HTTP ${y.status} döndü.`, 502);
  return (await y.json()) as UretimPlani;
}

export async function uretimTakvimiVePlan(takvim?: UretimTakvimi): Promise<UretimTakvimiYaniti> {
  const okunan = takvim ?? (await uretimTakvimiOku());
  try {
    return { takvim: okunan, plan: await uretimPlani() };
  } catch (e: any) {
    return { takvim: okunan, plan: null, plan_hatasi: e?.mesaj ?? String(e?.message ?? e) };
  }
}
