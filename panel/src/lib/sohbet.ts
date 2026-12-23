import { calistiriciAdresi } from "./calistirici";
import { PanelHatasi } from "./hata";
import { yapilandirma } from "./yapilandirma";

/**
 * Şefle konuşma: çalıştırıcının /sohbetler uçlarına aracılık eder (sözleşme → "Şefle konuşma").
 * Konuşmanın kaydı ve şefin yanıtları çalıştırıcıdadır; panel yalnızca iletir ve gösterir.
 */
export interface Sohbet {
  sohbet_id: string;
  olusturma_zamani: string;
  baslik?: string;
  durum: "hazir" | "yanit_yaziliyor";
  son_mesaj_zamani?: string;
  mesaj_sayisi: number;
  /** Konuşma sessiz kalınca şefin yazdığı kısa özet (kayıt turu). */
  ozet?: string;
  ozet_zamani?: string;
}

export interface SohbetMesaji {
  zaman: string;
  tur: "kullanici" | "sef" | "arac" | "islem" | "uyari" | "bitti";
  metin: string;
  veri?: Record<string, unknown>;
}

export const SOHBET_DESENI = /^s-\d{4}-\d{2}-\d{2}-[1-9]\d*$/;

function kimlik(id: string): string {
  if (!SOHBET_DESENI.test(id)) throw new PanelHatasi("SOHBET_BULUNAMADI", `Sohbet bulunamadı: ${id}`, 404);
  return encodeURIComponent(id);
}

async function istek<T>(yol: string, init?: RequestInit): Promise<T> {
  const adres = await calistiriciAdresi();
  let y: Response;
  try {
    // Gövdesiz isteğe JSON içerik türü konmaz; çalıştırıcı (Fastify) boş JSON gövdesini reddeder.
    const basliklar = { ...(init?.body ? { "content-type": "application/json" } : {}), ...(init?.headers ?? {}) };
    y = await fetch(adres + yol, { ...init, headers: basliklar, signal: init?.signal ?? AbortSignal.timeout(yapilandirma().calistiriciZamanAsimiMs) });
  } catch (e: any) {
    throw new PanelHatasi("CALISTIRICI_ERISILEMIYOR", `Çalıştırıcıya ulaşılamıyor (${adres}); şefle konuşmak için çalıştırıcı çalışıyor olmalı.`, 502);
  }
  const g: any = await y.json().catch(() => ({}));
  if (!y.ok) throw new PanelHatasi(g?.kod ?? "CALISTIRICI_HATASI", g?.mesaj ?? `Çalıştırıcı HTTP ${y.status} döndü.`, y.status >= 500 ? 502 : y.status);
  return g as T;
}

export const sohbetler = () => istek<Sohbet[]>("/sohbetler");
export const yeniSohbet = () => istek<Sohbet>("/sohbetler", { method: "POST" });
export const sohbetOku = (id: string) => istek<{ sohbet: Sohbet; mesajlar: SohbetMesaji[] }>(`/sohbetler/${kimlik(id)}`);

export function mesajGonder(id: string, metin: unknown): Promise<{ sohbet_id: string; sira: number }> {
  if (typeof metin !== "string" || !metin.trim()) throw new PanelHatasi("GECERSIZ_ISTEK", "Mesaj boş olamaz.", 422);
  return istek(`/sohbetler/${kimlik(id)}/mesajlar`, { method: "POST", body: JSON.stringify({ metin }) });
}

/** Canlı akış (SSE): çalıştırıcının akışı olduğu gibi aktarılır. */
export async function sohbetAkisi(id: string, sira: number, iptal: AbortSignal): Promise<ReadableStream<Uint8Array>> {
  const adres = await calistiriciAdresi();
  let y: Response;
  try {
    y = await fetch(`${adres}/sohbetler/${kimlik(id)}/akis?sira=${Math.max(0, Math.floor(sira) || 0)}`, {
      signal: AbortSignal.any([iptal, AbortSignal.timeout(24 * 3600_000)]),
      headers: { accept: "text/event-stream" },
    });
  } catch {
    throw new PanelHatasi("CALISTIRICI_ERISILEMIYOR", `Çalıştırıcıya ulaşılamıyor (${adres}).`, 502);
  }
  if (y.status === 404) throw new PanelHatasi("SOHBET_BULUNAMADI", `Sohbet bulunamadı: ${id}`, 404);
  if (!y.ok || !y.body) throw new PanelHatasi("CALISTIRICI_HATASI", `Çalıştırıcı HTTP ${y.status} döndü.`, 502);
  return y.body;
}
