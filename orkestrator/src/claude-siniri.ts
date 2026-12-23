/**
 * Claude aboneliğinin kullanım sınırı (5 saatlik veya haftalık pencere). Sınır dolunca Claude Code ilk istekte
 * durur: stream-json'da `rate_limit_event` (status "rejected", resetsAt saniye) ve `result` (is_error,
 * api_error "usage_limit_reached", 429, "You've hit your 5-hour limit · resets 2:50pm (Europe/Istanbul)") gelir.
 * Çalıştırıcı bunu tanır, nedeni sade Türkçe yazar ve üretim şeridini sınır açılana kadar bekletir.
 */

export interface ClaudeSiniri {
  /** Sınırın açılacağı an (ISO); bilinmiyorsa yok. */
  acilis?: string;
  /** Pencere: five_hour, seven_day… */
  tur?: string;
}

/** resetsAt: saniye veya milisaniye (sayı) ya da ISO metni. */
export function acilisAni(deger: unknown): string | undefined {
  if (typeof deger === "number" && Number.isFinite(deger) && deger > 0) {
    return new Date(deger < 1e12 ? deger * 1000 : deger).toISOString();
  }
  if (typeof deger === "string" && deger.trim()) {
    if (/^\d+$/.test(deger.trim())) return acilisAni(Number(deger));
    const t = Date.parse(deger);
    if (Number.isFinite(t)) return new Date(t).toISOString();
  }
  return undefined;
}

const SINIR_METNI = /(hit your [\w\s-]*limit|usage limit|limit reached|rate limit)/i;

/**
 * "resets 2:50pm" / "resets 14:50" / "|1798026600" biçimindeki açılış saatini okur. Saat, çalıştırıcının yerel
 * saatidir (TZ); geçmişte kalıyorsa ertesi güne sayılır.
 */
export function metindenAcilis(metin: string, simdi = new Date()): string | undefined {
  const dikey = /\|(\d{9,13})\b/.exec(metin);
  if (dikey) return acilisAni(Number(dikey[1]));
  const m = /resets?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i.exec(metin);
  if (!m) return undefined;
  let saat = Number(m[1]);
  const dakika = Number(m[2] ?? 0);
  const ogle = m[3]?.toLowerCase();
  if (ogle === "pm" && saat < 12) saat += 12;
  if (ogle === "am" && saat === 12) saat = 0;
  if (saat > 23 || dakika > 59) return undefined;
  const d = new Date(simdi);
  d.setHours(saat, dakika, 0, 0);
  if (d.getTime() <= simdi.getTime() - 60_000) d.setDate(d.getDate() + 1);
  return d.toISOString();
}

/** stream-json satırından sınır bilgisi; sınırla ilgisi yoksa null. */
export function sinirOlayi(o: any, simdi = new Date()): ClaudeSiniri | null {
  if (!o || typeof o !== "object") return null;
  if (o.type === "rate_limit_event") {
    const b = o.rate_limit_info ?? {};
    if (b.status !== "rejected") return null;
    const acilis = acilisAni(b.resetsAt);
    return { ...(acilis ? { acilis } : {}), ...(b.rateLimitType ? { tur: String(b.rateLimitType) } : {}) };
  }
  if (o.type === "result" && o.is_error) {
    const metin = String(o.result ?? "");
    if (o.api_error === "usage_limit_reached" || o.api_error_status === 429 || SINIR_METNI.test(metin)) {
      const acilis = metindenAcilis(metin, simdi);
      return acilis ? { acilis } : {};
    }
  }
  return null;
}

/** İki bilgiyi birleştirir: açılış zamanı bilineni yeğler. */
export function sinirBirlestir(a: ClaudeSiniri | undefined, b: ClaudeSiniri): ClaudeSiniri {
  const acilis = a?.acilis ?? b.acilis;
  const tur = a?.tur ?? b.tur;
  return { ...(acilis ? { acilis } : {}), ...(tur ? { tur } : {}) };
}

const TZ = process.env.TZ || "Europe/Istanbul";
const BIRLER = ["sıfır", "bir", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz"];
const ONLAR = ["", "on", "yirmi", "otuz", "kırk", "elli"];
/** Bulunma eki: son okunan sözcüğe göre (on → da, elli → de, üç → te, kırk → ta). */
const EK: Record<string, string> = {
  sıfır: "da", bir: "de", iki: "de", üç: "te", dört: "te", beş: "te", altı: "da", yedi: "de", sekiz: "de", dokuz: "da",
  on: "da", yirmi: "de", otuz: "da", kırk: "ta", elli: "de",
};
const sonSozcuk = (n: number) => (n % 10 ? BIRLER[n % 10] : n === 0 ? "sıfır" : ONLAR[Math.floor(n / 10)]);

/** "14:50'de", "15:00'te", "09:30'da"; bugün değilse önünde gün ("yarın 09:00'da", "25 Aralık 09:00'da"). */
export function saatte(iso: string, simdi = new Date()): string {
  const d = new Date(iso);
  const saat = d.toLocaleTimeString("tr-TR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
  const [hh, mm] = saat.split(":").map(Number);
  const ek = EK[sonSozcuk(mm ? mm : hh)] ?? "de";
  const gun = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: TZ });
  const yarin = new Date(simdi.getTime() + 86_400_000);
  const onek = gun(d) === gun(simdi) ? "" : gun(d) === gun(yarin) ? "yarın " : `${d.toLocaleDateString("tr-TR", { timeZone: TZ, day: "numeric", month: "long" })} `;
  return `${onek}${saat}'${ek}`;
}
