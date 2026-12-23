import { PanelHatasi } from "./hata";

/**
 * Mikrofonla yazma: tarayıcının kaydettiği ses yaziya-dok servisine iletilir (sozlesme/README.md → "Mikrofonla yazma").
 * Ses hiçbir yere kaydedilmez ve bu bilgisayarın dışına gönderilmez.
 */
export interface DikteDurumu {
  model: "hazir" | "indiriliyor" | "yok";
  /** Model indirilirken 0–1 */
  ilerleme?: number;
  mesaj?: string;
}

export interface YaziSonucu {
  asama: "taslak" | "kesin";
  metin: string;
  sure_sn: number;
  /** Uzayan taslakta konuşmacının durakladığı yer; buraya kadarı kesin yazıya dökülebilir. */
  kesme_sn?: number;
}

async function servis<T>(yol: string, zamanAsimiMs: number, init?: RequestInit): Promise<T> {
  const adres = (process.env.YAZIYA_DOK_ADRESI || "http://yaziya-dok:8000").replace(/\/$/, "");
  let y: Response;
  try {
    const zaman = AbortSignal.timeout(zamanAsimiMs);
    y = await fetch(adres + yol, { cache: "no-store", ...init, signal: init?.signal ? AbortSignal.any([init.signal, zaman]) : zaman });
  } catch {
    throw new PanelHatasi("SERVIS_ULASILAMIYOR", "Konuşmayı yazıya döken servis (yaziya-dok) yanıt vermiyor.", 503);
  }
  const g: any = await y.json().catch(() => null);
  if (!y.ok || !g) throw new PanelHatasi(g?.kod ?? "SERVIS_HATASI", g?.mesaj ?? `Yazıya dökme servisi HTTP ${y.status} döndü.`, [409, 422, 503].includes(y.status) ? y.status : 502);
  return g as T;
}

/**
 * Yalnızca panelin kendi sayfası kullanır. Tarayıcıda açık başka bir site bu uçlara ses göndererek
 * işlemciyi meşgul edemesin (yanıtı okuyamasa da model çalışırdı).
 */
function ayniKoken(istek: Request): void {
  const site = istek.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") {
    throw new PanelHatasi("KOKEN_REDDEDILDI", "Mikrofon yalnızca panelin kendi sayfasından kullanılabilir.", 403);
  }
}

/** Mikrofon açılırken: model belleğe alınmaya başlar, hiç inmemişse indirilir. */
export async function dikteHazirla(istek: Request): Promise<DikteDurumu> {
  ayniKoken(istek);
  return servis<DikteDurumu>("/hazirla", 10_000, { method: "POST" });
}

export async function yaziyaDok(istek: Request): Promise<YaziSonucu> {
  ayniKoken(istek);
  const form = await istek.formData().catch(() => null);
  if (!form?.get("ses")) throw new PanelHatasi("GECERSIZ_ISTEK", "Ses gönderilmedi.", 422);
  return servis<YaziSonucu>("/cozumle", 180_000, { method: "POST", body: form, signal: istek.signal });
}
