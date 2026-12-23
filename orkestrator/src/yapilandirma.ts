import { join } from "node:path";
import { kayitliHesap } from "./claude-hesabi.js";

export const IZIN_MODLARI = ["dontAsk", "bypassPermissions"] as const;
export type IzinModu = (typeof IZIN_MODLARI)[number];

export const KIMLIK_MODLARI = ["abonelik", "api"] as const;
export type KimlikModu = (typeof KIMLIK_MODLARI)[number];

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
  /** Abonelik (CLAUDE_CODE_OAUTH_TOKEN) veya API anahtarı (ANTHROPIC_API_KEY) seçimi. */
  claudeKimlikModu?: KimlikModu;
  /** Panelden girilen Claude abonelik anahtarının klasörü (gizli/claude); varsa .env'dekinin yerine geçer. */
  claudeHesapKlasoru?: string;
  izinModu: IzinModu;
  /** Bir çalıştırmanın (ve bir n8n akışının) en uzun süresi; aşılırsa durdurulur. */
  enUzunSureDk: number;
  /** Yeniden başlatmada sıraya geri alınan işler için n8n'in açılmasını en çok bu kadar bekle (ACILIS_BEKLEMESI_SN). */
  acilisBeklemesiMs?: number;
  /** Claude kullanım sınırı açıldıktan sonra üretim şeridinin yeniden başlaması için pay (ms). */
  sinirPayiMs?: number;
  /** Claude Code --max-turns sınırları (0 = sınırsız). */
  sefAzamiTur?: number;
  analizAzamiTur?: number;
  sohbetAzamiTur?: number;
  /** n8n'in Docker ağındaki adresi. */
  n8nAdresi: string;
  /** n8n'e ulaşılamazsa kaç kez, hangi aralıkla yeniden denenir. */
  n8nDenemeSayisi: number;
  n8nDenemeAraligiMs: number;
}

function turSayisi(ham: string | undefined, varsayilan: number): number {
  if (ham === undefined || ham === "") return varsayilan;
  const n = Number(ham);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : varsayilan;
}

export function yapilandirmaOku(env: NodeJS.ProcessEnv = process.env): Yapilandirma {
  const ajansKlasoru = env.AJANS_KLASORU ?? "/app";
  const izinModu = env.CLAUDE_IZIN_MODU ?? "dontAsk";
  if (!IZIN_MODLARI.includes(izinModu as IzinModu)) {
    throw new Error(`CLAUDE_IZIN_MODU geçersiz: ${izinModu} (seçenekler: ${IZIN_MODLARI.join(", ")})`);
  }
  const claudeKimlikModu = env.CLAUDE_KIMLIK_MODU ?? "abonelik";
  if (!KIMLIK_MODLARI.includes(claudeKimlikModu as KimlikModu)) {
    throw new Error(`CLAUDE_KIMLIK_MODU geçersiz: ${claudeKimlikModu} (seçenekler: ${KIMLIK_MODLARI.join(", ")})`);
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
    claudeKimlikModu: claudeKimlikModu as KimlikModu,
    claudeHesapKlasoru: env.CLAUDE_HESAP_KLASORU || "/var/lib/claude-hesap",
    izinModu: izinModu as IzinModu,
    enUzunSureDk: Number(env.CALISTIRMA_EN_UZUN_DK ?? 180),
    acilisBeklemesiMs: Number(env.ACILIS_BEKLEMESI_SN ?? 600) * 1000,
    sinirPayiMs: Number(env.CLAUDE_SINIR_PAYI_SN ?? 120) * 1000,
    sefAzamiTur: turSayisi(env.CLAUDE_SEF_AZAMI_TUR, 90),
    analizAzamiTur: turSayisi(env.CLAUDE_ANALIZ_AZAMI_TUR, 25),
    sohbetAzamiTur: turSayisi(env.CLAUDE_SOHBET_AZAMI_TUR, 30),
    n8nAdresi: (env.N8N_ADRESI ?? "http://n8n:5678").replace(/\/$/, ""),
    n8nDenemeSayisi: Number(env.N8N_DENEME_SAYISI ?? 3),
    n8nDenemeAraligiMs: Number(env.N8N_DENEME_ARALIGI_SN ?? 5) * 1000,
  };
}

/**
 * Claude Code alt süreci için ortam değişkenlerini kimlik moduna göre hazırlar. Abonelikte panelden girilmiş anahtar
 * varsa (gizli/claude/hesap.json) o kullanılır; her süreç başlarken yeniden okunur, yeniden başlatma gerekmez.
 */
export function claudeOrtam(
  y: Pick<Yapilandirma, "claudeKimlikModu" | "claudeHesapKlasoru">,
  ek: NodeJS.ProcessEnv = {},
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, ...ek, CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: "1" };
  if ((y.claudeKimlikModu ?? "abonelik") === "api") {
    delete env.CLAUDE_CODE_OAUTH_TOKEN;
  } else {
    delete env.ANTHROPIC_API_KEY;
    const panelden = kayitliHesap(y.claudeHesapKlasoru);
    if (panelden) env.CLAUDE_CODE_OAUTH_TOKEN = panelden.anahtar;
  }
  return env;
}
