/**
 * n8n akışları ve son çalışmaları (n8n'in kendi API'si: /api/v1/workflows, /api/v1/executions).
 * Anahtar yalnızca .env'de (N8N_API_KEY). n8n'e ulaşılamazsa veya anahtar yoksa hata fırlatılmaz;
 * ekranda uyarı gösterilir, diğer ekranlar etkilenmez.
 */
import KOPYA from "./n8n-akislari.json";
import { adimlariOzetle, sadeHata, type CalismaAyrintisi } from "./akisOzeti";
import { cizimiKur, type N8nCizimi, type N8nCizimYaniti } from "./n8nCanli";

export function n8nYapilandirma() {
  return {
    /** Panel sunucusunun n8n'e ulaştığı adres (Docker ağı). */
    adres: (process.env.N8N_ADRESI || "http://n8n:5678").replace(/\/$/, ""),
    /** Tarayıcının açacağı editör adresi (yalnızca bu bilgisayar). */
    editor: (process.env.N8N_EDITOR_ADRESI || "http://127.0.0.1:5678").replace(/\/$/, ""),
    anahtar: process.env.N8N_API_KEY || "",
    zamanAsimiMs: Number(process.env.N8N_ZAMAN_ASIMI_MS || 3000),
  };
}

export type CalismaDurumu = "basarili" | "hatali" | "suruyor" | "durduruldu";

export interface AkisCalismasi {
  id: string;
  durum: CalismaDurumu;
  baslangic?: string;
  bitis?: string;
  /** n8n'in başlatma biçimi: webhook (şef/çalıştırıcı), trigger (zamanlama), integrated (alt akış) … */
  nasil: string;
  baglanti: string;
}

export interface Akis {
  id: string;
  ad: string;
  aciklama: string;
  etkin: boolean;
  /** Akışı kim/ne başlatır. */
  tetikleyici: string;
  /** Zamanlama akışlarında okunur zaman ifadeleri (ör. "Her gün 10:00"). */
  zamanlama: string[];
  baglanti: string;
  son_calismalar: AkisCalismasi[];
}

export interface AkislarYaniti {
  n8n: { erisilebilir: boolean; editor: string; hata?: string };
  akislar: Akis[];
}

/** Ekrandaki sıra: ana akışlar, yardımcılar, diğerleri. */
const SIRA = ["UretimVeKurgu", "OnayaSunma", "Yayin", "Istatistik", "Zamanlama", "YayinTakvimi", "AracIsi", "AkisHatasi", "SaglikKontrolu"];
const GUNLER = ["pazar", "pazartesi", "salı", "çarşamba", "perşembe", "cuma", "cumartesi"];

const iki = (n: unknown) => String(n ?? 0).padStart(2, "0");

/** Schedule Trigger kuralını Türkçe okunur hâle getirir. */
export function zamanlamaMetni(kural: any): string {
  const saat = `${iki(kural?.triggerAtHour)}:${iki(kural?.triggerAtMinute)}`;
  switch (kural?.field ?? "days") {
    case "seconds": return `Her ${kural.secondsInterval ?? 30} saniyede`;
    case "minutes": return `Her ${kural.minutesInterval ?? 5} dakikada`;
    case "hours": return `Her ${kural.hoursInterval ?? 1} saatte (dakika ${iki(kural.triggerAtMinute)})`;
    case "days": return (kural.daysInterval ?? 1) === 1 ? `Her gün ${saat}` : `${kural.daysInterval} günde bir ${saat}`;
    case "weeks": {
      const gunler = (kural.triggerAtDay ?? [0]).map((g: number) => GUNLER[g] ?? g).join(", ");
      return `${(kural.weeksInterval ?? 1) === 1 ? "Her" : `${kural.weeksInterval} haftada bir`} ${gunler} ${saat}`;
    }
    case "months": return `Her ayın ${kural.triggerAtDayOfMonth ?? 1}. günü ${saat}`;
    case "cronExpression": return `cron: ${kural.expression}`;
    default: return String(kural?.field);
  }
}

/** Akışın başındaki notun (sticky note) başlıktan sonraki ilk satırı: akışın ne yaptığı. */
export function aciklama(dugumler: any[]): string {
  const not = dugumler.find((d) => d.type === "n8n-nodes-base.stickyNote")?.parameters?.content;
  if (typeof not !== "string") return "";
  const satir = not.split("\n").map((s) => s.trim()).find((s) => s && !s.startsWith("#")) ?? "";
  return satir.replace(/\*\*|`/g, "");
}

/** Ana akışları kimin başlattığı (sözleşme → "Orkestratör ↔ n8n"). */
const BASLATAN: Record<string, string> = {
  UretimVeKurgu: "Şef (ajans akis uretim-ve-kurgu)",
  OnayaSunma: "Şef (ajans akis onaya-sunma)",
  Yayin: "Çalıştırıcı (yayın çalıştırması; Claude çalışmaz)",
  Istatistik: "Çalıştırıcı (analiz çalıştırması)",
};

function tetikleyici(id: string, dugumler: any[]): string {
  if (BASLATAN[id]) return BASLATAN[id];
  const turler = new Set(dugumler.map((d) => String(d.type).replace("n8n-nodes-base.", "")));
  if (turler.has("scheduleTrigger")) return "Zamanlama";
  if (turler.has("webhook") && !turler.has("manualTrigger")) return "Şef veya çalıştırıcı başlatır";
  if (turler.has("executeWorkflowTrigger")) return "Diğer akışlar çağırır (alt akış)";
  if (turler.has("errorTrigger")) return "Bir akış çökerse (hata akışı)";
  return "Elle";
}

function calismaDurumu(s: string): CalismaDurumu {
  if (s === "success") return "basarili";
  if (s === "error" || s === "crashed") return "hatali";
  if (s === "canceled") return "durduruldu";
  return "suruyor";
}

async function istek(yol: string): Promise<any> {
  const y = n8nYapilandirma();
  let yanit: Response;
  try {
    yanit = await fetch(`${y.adres}${yol}`, { headers: { "X-N8N-API-KEY": y.anahtar, accept: "application/json" }, signal: AbortSignal.timeout(y.zamanAsimiMs) });
  } catch (e: any) {
    throw new Error(`n8n'e ulaşılamıyor (${y.adres}): ${e?.cause?.code ?? e?.name ?? "bağlantı hatası"}`);
  }
  if (yanit.status === 401 || yanit.status === 403) throw new Error("n8n API anahtarı geçersiz veya yetkisi yetersiz (N8N_API_KEY).");
  if (!yanit.ok) throw new Error(`n8n HTTP ${yanit.status} döndü.`);
  return yanit.json();
}

export async function akislar(sonCalismaSayisi = 5): Promise<AkislarYaniti> {
  const y = n8nYapilandirma();
  if (!y.anahtar) {
    return {
      n8n: { erisilebilir: false, editor: y.editor, hata: "N8N_API_KEY tanımlı değil. n8n editöründe (Settings → n8n API) okuma yetkili bir anahtar oluşturup .env dosyasına yazın." },
      akislar: [],
    };
  }
  try {
    const { data } = await istek("/api/v1/workflows?limit=100");
    const liste: Akis[] = await Promise.all(
      (data as any[]).filter((w) => !w.isArchived).map(async (w) => {
        const dugumler: any[] = w.nodes ?? [];
        const calismalar = await istek(`/api/v1/executions?workflowId=${encodeURIComponent(w.id)}&limit=${sonCalismaSayisi}`).catch(() => ({ data: [] }));
        return {
          id: w.id,
          ad: w.name,
          aciklama: aciklama(dugumler),
          etkin: Boolean(w.active),
          tetikleyici: tetikleyici(w.id, dugumler),
          zamanlama: dugumler
            .filter((d) => d.type === "n8n-nodes-base.scheduleTrigger")
            .flatMap((d) => (d.parameters?.rule?.interval ?? [{}]).map(zamanlamaMetni)),
          baglanti: `${y.editor}/workflow/${encodeURIComponent(w.id)}`,
          son_calismalar: (calismalar.data as any[]).map((c) => ({
            id: String(c.id),
            durum: calismaDurumu(c.status),
            baslangic: c.startedAt ?? undefined,
            bitis: c.stoppedAt ?? undefined,
            nasil: c.mode,
            baglanti: `${y.editor}/workflow/${encodeURIComponent(w.id)}/executions/${encodeURIComponent(c.id)}`,
          })),
        };
      }),
    );
    const sira = (id: string) => (SIRA.indexOf(id) + 1 || SIRA.length + 1);
    liste.sort((a, b) => sira(a.id) - sira(b.id) || a.ad.localeCompare(b.ad, "tr"));
    return { n8n: { erisilebilir: true, editor: y.editor }, akislar: liste };
  } catch (e: any) {
    return { n8n: { erisilebilir: false, editor: y.editor, hata: e?.message ?? String(e) }, akislar: [] };
  }
}

/* ---- Canlı Akış → n8n görünümü: akışın kutuları ve bağları ---- */

let akisOnbellegi: { zaman: number; veri: any[] } | null = null;

/** n8n'deki akışlar; Canlı Akış her saniye sorabilir, n8n'e en çok 30 saniyede bir gidilir. */
async function akisListesi(): Promise<any[]> {
  if (akisOnbellegi && Date.now() - akisOnbellegi.zaman < 30_000) return akisOnbellegi.veri;
  const { data } = await istek("/api/v1/workflows?limit=100");
  akisOnbellegi = { zaman: Date.now(), veri: (data as any[]).filter((w) => !w.isArchived) };
  return akisOnbellegi.veri;
}

/**
 * Webhook yolu `akis` olan akışın çizimi. n8n'e ulaşılamazsa veya anahtar yoksa depodaki kopya
 * (src/lib/n8n-akislari.json, betikler/n8n-kopyasi.ts) döner; ekranda bu belirtilir.
 */
export async function akisCizimi(akis: string): Promise<N8nCizimYaniti> {
  const kopya = (KOPYA as N8nCizimi[]).find((c) => c.akis === akis) ?? null;
  const y = n8nYapilandirma();
  if (!y.anahtar) return { cizim: kopya, kaynak: "kopya", hata: "N8N_API_KEY tanımlı değil." };
  try {
    const w = (await akisListesi()).find((x) => cizimiKur(x).akis === akis);
    if (!w) return { cizim: kopya, kaynak: "kopya", hata: `n8n'de "${akis}" akışı bulunamadı.` };
    return { cizim: cizimiKur(w), kaynak: "n8n", baglanti: `${y.editor}/workflow/${encodeURIComponent(w.id)}` };
  } catch (e: any) {
    return { cizim: kopya, kaynak: "kopya", hata: e?.message ?? String(e) };
  }
}

/* ---- n8n Akışları sayfası: bir çalışmanın adımları ---- */

/**
 * Tek çalışmanın ayrıntısı (adımlar, süreleri, sade hata). n8n'e ulaşılamazsa `null` döner.
 * Adımların çıktı verisi ekrana gelmez; yalnızca adı, süresi ve sonucu.
 */
export async function calismaAyrintisi(id: string): Promise<CalismaAyrintisi | null> {
  const y = n8nYapilandirma();
  if (!y.anahtar) return null;
  let c: any;
  try {
    c = await istek(`/api/v1/executions/${encodeURIComponent(id)}?includeData=true`);
  } catch {
    return null;
  }
  const sonuc = c?.data?.resultData ?? {};
  const adimlar = adimlariOzetle(sonuc.runData);
  const hataliAdim = [...adimlar].reverse().find((a) => a.durum === "hatali")?.ad;
  const hataKaydi = sonuc.error ?? (hataliAdim ? sonuc.runData?.[hataliAdim]?.at(-1)?.error : undefined);
  const durum = calismaDurumu(String(c?.status ?? ""));
  const teknik = [hataKaydi?.message, hataKaydi?.description].filter((x) => typeof x === "string" && x).join(" · ");
  return {
    id: String(c?.id ?? id),
    durum,
    baslangic: c?.startedAt ?? undefined,
    bitis: c?.stoppedAt ?? undefined,
    adimlar,
    hata:
      durum === "hatali" || hataKaydi
        ? { adim: hataKaydi?.node?.name ?? hataliAdim, mesaj: teknik ? sadeHata(teknik) : "Akış hata verdi; ayrıntısı n8n'de.", teknik: teknik || undefined }
        : undefined,
    baglanti: `${y.editor}/workflow/${encodeURIComponent(String(c?.workflowId ?? ""))}/executions/${encodeURIComponent(String(c?.id ?? id))}`,
  };
}
