import { istek } from "./calistirici";
import { jsonOku, veriYolu } from "./dosya";
import { PanelHatasi } from "./hata";
import { yapilandirma } from "./yapilandirma";

/**
 * Şefin ayar önerileri (veri/oneriler.json; tek yazıcısı çalıştırıcı). Kullanıcının kararı
 * çalıştırıcıya iletilir; onaylanan öneriyi ayarlara o uygular (sözleşme → "Şefin ayar değiştirmesi").
 */
export interface Oneri {
  oneri_id: string;
  zaman: string;
  gerekce: string;
  ozet: { anahtar: string; ad: string; eski: string; yeni: string }[];
  durum: "bekliyor" | "onaylandi" | "reddedildi";
}

/** Kullanıcının kararını bekleyen öneriler, yeniden eskiye. */
export async function bekleyenOneriler(): Promise<Oneri[]> {
  try {
    const { oneriler } = await jsonOku<{ oneriler: Oneri[] }>(veriYolu(yapilandirma().calismaDizini, "veri/oneriler.json")!);
    return oneriler.filter((o) => o.durum === "bekliyor").reverse();
  } catch (e: any) {
    if (e?.code === "ENOENT") return [];
    throw new PanelHatasi("ONERILER_OKUNAMADI", `Şefin önerileri okunamadı: ${e?.code ?? e?.message ?? e}`, 500);
  }
}

export async function oneriKarari(id: string, karar: unknown): Promise<Oneri> {
  if (karar !== "onay" && karar !== "ret") throw new PanelHatasi("GECERSIZ_ISTEK", "Karar onay veya ret olmalı.", 422);
  const y = await istek(`/oneriler/${encodeURIComponent(id)}/karar`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ karar }),
  });
  const g: any = await y.json().catch(() => ({}));
  if (!y.ok) throw new PanelHatasi(g?.kod ?? "CALISTIRICI_HATASI", g?.mesaj ?? `Çalıştırıcı HTTP ${y.status} döndü.`, y.status >= 500 ? 502 : y.status);
  return g;
}
