import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { ayarlariOku } from "./ayarlar";
import { PanelHatasi } from "./hata";
import { yapilandirma } from "./yapilandirma";

/**
 * Kullanıcının kendi ElevenLabs / Higgsfield hesabını bağlaması. Anahtarlar yalnızca gizli/.env dosyasına
 * yazılır (depoya girmez; gizli/README.md) ve hiçbir yanıtta geri döndürülmez. Anahtarı kullanan servis
 * dosyayı kendisi okur; panel servise anahtar göndermez.
 */
export const SAGLAYICILAR = {
  elevenlabs: { servis: "seslendir", alanlar: { anahtar: "ELEVENLABS_API_KEY" } },
  higgsfield: {
    servis: "wan_uret",
    alanlar: { anahtar_id: "HIGGSFIELD_API_KEY_ID", anahtar_gizli: "HIGGSFIELD_API_KEY_SECRET" },
  },
} as const;
export type Saglayici = keyof typeof SAGLAYICILAR;

export interface BaglantiDurumu {
  saglayici: Saglayici;
  bagli: boolean;
  kaynak: "panel" | "env" | null;
  ipucu: string | null;
  /** Servise ulaşılamadıysa dolu; bağlantı durumu bilinmiyor demektir. */
  hata?: string;
}

/** Başlığa yazılabilir ASCII (servislerdeki gizli.py ile aynı kural); satır sonu .env dosyasını bozamaz. */
const GECERLI = /^[!-~]{8,256}$/;

export function saglayiciDogrula(ad: unknown): Saglayici {
  if (typeof ad === "string" && Object.hasOwn(SAGLAYICILAR, ad)) return ad as Saglayici;
  throw new PanelHatasi("GECERSIZ_SAGLAYICI", "Bilinmeyen hesap türü.", 422);
}

/**
 * Anahtar değiştiren istekler yalnızca panelin kendi sayfasından kabul edilir. Panelde oturum yoktur;
 * bu denetim, tarayıcıda açık başka bir sitenin anahtarı değiştirmesini veya silmesini engeller.
 */
export function ayniKokenZorunlu(istek: Request): void {
  const json = (istek.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json");
  const site = istek.headers.get("sec-fetch-site");
  if (!json || (site !== null && site !== "same-origin")) {
    throw new PanelHatasi("KOKEN_REDDEDILDI", "Bu işlem yalnızca panelin kendi sayfasından yapılabilir.", 403);
  }
}

let sira: Promise<unknown> = Promise.resolve();

/** gizli/.env içinde verilen adları yazar (null: siler); diğer satırlara dokunmaz. Atomik, izin 0600. */
function gizliYaz(degerler: Record<string, string | null>): Promise<void> {
  const is = sira.then(async () => {
    const yol = yapilandirma().gizliDosyasi;
    const eski = await readFile(yol, "utf8").catch((e: any) => {
      if (e?.code === "ENOENT") return "";
      throw new PanelHatasi("ANAHTAR_YAZILAMADI", `Anahtar dosyası okunamadı: ${e?.code ?? "hata"}`, 500);
    });
    const satirlar = eski.split("\n").filter((s) => s !== "" && !Object.hasOwn(degerler, s.split("=", 1)[0].trim()));
    for (const [ad, deger] of Object.entries(degerler)) if (deger !== null) satirlar.push(`${ad}=${deger}`);
    const gecici = join(dirname(yol), `${basename(yol)}.${randomBytes(6).toString("hex")}.tmp`);
    try {
      await mkdir(dirname(yol), { recursive: true });
      await writeFile(gecici, satirlar.length ? satirlar.join("\n") + "\n" : "", { encoding: "utf8", mode: 0o600 });
      await rename(gecici, yol);
    } catch (e: any) {
      await rm(gecici, { force: true }).catch(() => {});
      throw new PanelHatasi("ANAHTAR_YAZILAMADI", `Anahtar kaydedilemedi: ${e?.code ?? "hata"} (gizli/ klasörünün yazma iznini kontrol edin).`, 500);
    }
  });
  sira = is.catch(() => {});
  return is;
}

export async function anahtarKaydet(saglayici: Saglayici, girilen: Record<string, unknown>): Promise<void> {
  const degerler: Record<string, string> = {};
  for (const [alan, ad] of Object.entries(SAGLAYICILAR[saglayici].alanlar)) {
    const deger = typeof girilen[alan] === "string" ? (girilen[alan] as string).trim() : "";
    if (!GECERLI.test(deger) || (alan === "anahtar_id" && deger.includes(":"))) {
      throw new PanelHatasi("GECERSIZ_ANAHTAR", "Anahtar eksik veya biçimi geçersiz. Boşluk olmadan, eksiksiz yapıştırın.", 422);
    }
    degerler[ad] = deger;
  }
  await gizliYaz(degerler);
}

export async function anahtarSil(saglayici: Saglayici): Promise<void> {
  await gizliYaz(Object.fromEntries(Object.values(SAGLAYICILAR[saglayici].alanlar).map((ad) => [ad, null])));
}

async function servisIste(saglayici: Saglayici, yol: string, init: RequestInit, zamanAsimiMs: number): Promise<any> {
  const adres = String((await ayarlariOku())?.servisler?.[SAGLAYICILAR[saglayici].servis] ?? "").replace(/\/$/, "");
  let yanit: Response;
  try {
    yanit = await fetch(`${adres}${yol}`, { ...init, cache: "no-store", signal: AbortSignal.timeout(zamanAsimiMs) });
  } catch {
    throw new PanelHatasi("SERVIS_ULASILAMIYOR", "Servise ulaşılamadı; konteynerin çalıştığını kontrol edin.", 503);
  }
  const govde: any = await yanit.json().catch(() => null);
  if (!yanit.ok || !govde) {
    throw new PanelHatasi(govde?.kod ?? "SERVIS_HATASI", govde?.mesaj ?? "Servis bu isteği tanımıyor; imajı yeniden derleyin.", 502);
  }
  return govde;
}

export async function baglantiDurumu(saglayici: Saglayici): Promise<BaglantiDurumu> {
  try {
    return await servisIste(saglayici, "/baglanti", {}, 3000);
  } catch (e) {
    if (!(e instanceof PanelHatasi)) throw e;
    return { saglayici, bagli: false, kaynak: null, ipucu: null, hata: e.mesaj };
  }
}

/** Kayıtlı anahtarı ilgili servis dener; üretim yapılmaz. */
export async function baglantiTesti(saglayici: Saglayici): Promise<any> {
  return servisIste(saglayici, "/baglanti/test", { method: "POST" }, 60_000);
}
