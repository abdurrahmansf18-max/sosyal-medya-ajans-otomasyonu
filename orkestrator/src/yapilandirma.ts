import { join } from "node:path";

export const IZIN_MODLARI = ["dontAsk", "bypassPermissions"] as const;
export type IzinModu = (typeof IZIN_MODLARI)[number];

export interface Yapilandirma {
  port: number;
  /** Claude Code'un çalışma dizini (ajans/ klasörü). */
  ajansKlasoru: string;
  veriKlasoru: string;
  ayarlarDosyasi: string;
  sozlesmeKlasoru: string;
  /** İzin listesi; Claude Code'a --settings ile verilir. */
  izinDosyasi: string;
  claudeKomutu: string;
  claudeModeli: string;
  izinModu: IzinModu;
  zamanlamaIcerik: string;
  zamanlamaAnaliz: string;
  /** Bir çalıştırmanın (ve bir n8n akışının) en uzun süresi; aşılırsa durdurulur. */
  enUzunSureDk: number;
  /** n8n'in Docker ağındaki adresi. */
  n8nAdresi: string;
  /** n8n'e ulaşılamazsa kaç kez, hangi aralıkla yeniden denenir. */
  n8nDenemeSayisi: number;
  n8nDenemeAraligiMs: number;
}

export function yapilandirmaOku(env: NodeJS.ProcessEnv = process.env): Yapilandirma {
  const ajansKlasoru = env.AJANS_KLASORU ?? "/app";
  const izinModu = env.CLAUDE_IZIN_MODU ?? "dontAsk";
  if (!IZIN_MODLARI.includes(izinModu as IzinModu)) {
    throw new Error(`CLAUDE_IZIN_MODU geçersiz: ${izinModu} (seçenekler: ${IZIN_MODLARI.join(", ")})`);
  }
  return {
    port: Number(env.CALISTIRICI_PORT ?? 8000),
    ajansKlasoru,
    veriKlasoru: env.VERI_KLASORU ?? join(ajansKlasoru, "veri"),
    ayarlarDosyasi: env.AYARLAR_DOSYASI ?? join(ajansKlasoru, "ayarlar.json"),
    sozlesmeKlasoru: env.SOZLESME_KLASORU ?? join(ajansKlasoru, "sozlesme"),
    izinDosyasi: env.IZIN_DOSYASI ?? join(ajansKlasoru, ".claude", "settings.json"),
    claudeKomutu: env.CLAUDE_KOMUTU ?? "claude",
    claudeModeli: env.CLAUDE_MODELI ?? "opus",
    izinModu: izinModu as IzinModu,
    zamanlamaIcerik: (env.ZAMANLAMA_ICERIK ?? "").trim(),
    zamanlamaAnaliz: (env.ZAMANLAMA_ANALIZ ?? "").trim(),
    enUzunSureDk: Number(env.CALISTIRMA_EN_UZUN_DK ?? 180),
    n8nAdresi: (env.N8N_ADRESI ?? "http://n8n:5678").replace(/\/$/, ""),
    n8nDenemeSayisi: Number(env.N8N_DENEME_SAYISI ?? 3),
    n8nDenemeAraligiMs: Number(env.N8N_DENEME_ARALIGI_SN ?? 5) * 1000,
  };
}
