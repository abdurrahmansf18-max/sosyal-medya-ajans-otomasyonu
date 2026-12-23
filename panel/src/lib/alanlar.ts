import { ayarlariKaydet, ayarlariOku } from "./ayarlar";
import { istek } from "./calistirici";
import { jsonOku, veriYolu } from "./dosya";
import { PanelHatasi } from "./hata";
import { yapilandirma } from "./yapilandirma";

/**
 * İçerik alanları (sözleşme → "İçerik alanları"). Kartları ve taslakları çalıştırıcı yazar (`veri/alanlar.json`,
 * Bilim kartı `ajans/alanlar/bilim.json`); panel listeyi ve kararları çalıştırıcının uçlarıyla alır ve iletir.
 * Seçili alan bir ayardır (`icerik_alani`); panel onu ayarlar dosyasına diğer ayarlar gibi kilitle yazar.
 */

export const VARSAYILAN_ALAN = "bilim";

export interface KonuAlani {
  ad: string;
  baslik: string;
  aciklama?: string;
}

export interface YardimciAjan {
  ad: string;
  aciklama: string;
  talimat: string;
}

export interface AlanKarti {
  alan_id: string;
  ad: string;
  surum: number;
  aciklama: string;
  amac: string;
  hedef_kitle?: string;
  konu_alanlari: KonuAlani[];
  kapsam_disi?: string[];
  dogruluk: string;
  gorsel_uslup: string;
  anlatim_uslubu: string;
  kaynak_siteleri?: string[];
  kaynak_kullanimi?: "ikisi" | "kullanici" | "ajanlar";
  hesap?: string;
  ekip?: { kapali?: string[]; ek_talimat?: Record<string, string>; yardimci?: YardimciAjan[] };
}

export interface AlanKaydi {
  kart: AlanKarti;
  durum: "acik" | "kapali";
  onay_zamani: string;
  durum_zamani?: string;
  ekip_yonetir?: boolean;
  onceki_surum?: number;
}

export interface AlanTaslagi {
  taslak_id: string;
  zaman: string;
  kaynak: string;
  gerekce: string;
  kart: AlanKarti;
  durum: "bekliyor" | "onaylandi" | "reddedildi";
  mevcut?: AlanKarti;
}

export interface AlanlarGorunumu {
  varsayilan: string;
  secili: string;
  alanlar: AlanKaydi[];
  taslaklar: AlanTaslagi[];
}

async function calistiriciya<T>(yol: string, govde?: unknown): Promise<T> {
  const y = await istek(yol, govde === undefined ? undefined : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(govde) });
  const g: any = await y.json().catch(() => ({}));
  if (!y.ok) throw new PanelHatasi(g?.kod ?? "CALISTIRICI_HATASI", g?.mesaj ?? `Çalıştırıcı HTTP ${y.status} döndü.`, y.status >= 500 ? 502 : y.status);
  return g as T;
}

const kimlik = (id: string) => encodeURIComponent(id);

/** Kartlar, bekleyen taslaklar ve seçili alan. Seçili alan artık açık değilse Bilim gösterilir (çalıştırıcı da öyle yapar). */
export async function alanlarGorunumu(): Promise<AlanlarGorunumu> {
  const [o, ayarlar] = await Promise.all([calistiriciya<Omit<AlanlarGorunumu, "secili">>("/alanlar"), ayarlariOku()]);
  const istenen = typeof ayarlar?.icerik_alani === "string" ? ayarlar.icerik_alani : VARSAYILAN_ALAN;
  const acik = o.alanlar.some((a) => a.kart.alan_id === istenen && a.durum === "acik");
  return { ...o, secili: acik ? istenen : VARSAYILAN_ALAN };
}

export async function taslakKarari(id: string, karar: unknown): Promise<AlanTaslagi> {
  if (karar !== "onay" && karar !== "ret") throw new PanelHatasi("GECERSIZ_ISTEK", "Karar onay veya ret olmalı.", 422);
  return calistiriciya(`/alanlar/taslaklar/${kimlik(id)}/karar`, { karar });
}

export async function alanDurumu(id: string, durum: unknown): Promise<AlanKaydi & { ayar?: string }> {
  if (durum !== "acik" && durum !== "kapali") throw new PanelHatasi("GECERSIZ_ISTEK", "Durum acik veya kapali olmalı.", 422);
  return calistiriciya(`/alanlar/${kimlik(id)}/durum`, { durum });
}

export async function oncekiSurumeDon(id: string): Promise<AlanKaydi> {
  return calistiriciya(`/alanlar/${kimlik(id)}/geri-al`, {});
}

/** Bundan sonraki videoların alanı. Yalnızca açık alan seçilir; diğer ayarlara dokunulmaz. */
export async function alanSec(id: unknown): Promise<{ secili: string }> {
  if (typeof id !== "string" || !id) throw new PanelHatasi("GECERSIZ_ISTEK", "alan_id gerekli.", 422);
  const { alanlar } = await calistiriciya<{ alanlar: AlanKaydi[] }>("/alanlar");
  const kayit = alanlar.find((a) => a.kart.alan_id === id);
  if (!kayit) throw new PanelHatasi("ALAN_BULUNAMADI", "Bu içerik alanı yok.", 404);
  if (kayit.durum !== "acik") throw new PanelHatasi("ALAN_KAPALI", `${kayit.kart.ad} kapalı; önce açın.`, 409);
  const guncel = await ayarlariOku();
  await ayarlariKaydet({ ...guncel, icerik_alani: id }, guncel);
  return { secili: id };
}

/**
 * Alan kimliği → adı, yalnızca dosyadan (çalıştırıcı kapalıyken de onay ekranı çalışsın diye). Bilim her zaman vardır.
 */
export async function alanAdlari(): Promise<Record<string, string>> {
  const adlar: Record<string, string> = { [VARSAYILAN_ALAN]: "Bilim" };
  try {
    const d = await jsonOku<{ alanlar?: { kart?: { alan_id?: string; ad?: string } }[] }>(veriYolu(yapilandirma().calismaDizini, "veri/alanlar.json")!);
    for (const a of d.alanlar ?? []) if (a.kart?.alan_id && a.kart.ad) adlar[a.kart.alan_id] = a.kart.ad;
  } catch {
    // dosya yok: yalnızca Bilim
  }
  return adlar;
}
