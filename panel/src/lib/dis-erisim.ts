import { randomBytes, scrypt } from "node:crypto";
import { gizliOku, gizliYaz } from "./gizli";
import { PanelHatasi } from "./hata";

/**
 * Panelin internetten parolalı linkle açılması. Linki, parola kapısını ve oturumları dis-erisim servisi
 * yürütür (dis-erisim/README.md); panel parolanın yalnızca özetini gizli/.env'de saklar ve servisi yönetir.
 */
const OZET_ADI = "PANEL_PAROLA_OZETI";
export const EN_KISA_PAROLA = 10;
const EN_UZUN_PAROLA = 128;

export interface DisErisimDurumu {
  durum: "kapali" | "aciliyor" | "acik";
  adres?: string;
  acilis?: string;
  kapanis?: string;
  hata?: string;
}

export interface DisErisimYaniti extends DisErisimDurumu {
  parola_var: boolean;
  /** Bu istek dış linkten mi geldi (o zaman link açılamaz, parola değiştirilemez). */
  disaridan: boolean;
}

/** Başlığı yalnızca kapı ekler; dışarıdan uydurulan aynı adlı başlığı kapı siler. */
export const disaridanMi = (basliklar: Headers) => basliklar.has("x-dis-erisim");

/** Parolayı bilen biri linki elinde tutmak için parolayı değiştiremesin: bu işlemler yalnızca bu bilgisayardan yapılır. */
export function yerelZorunlu(istek: Request): void {
  if (disaridanMi(istek.headers)) {
    throw new PanelHatasi("YALNIZCA_YEREL", "Bu işlem yalnızca panelin kurulu olduğu bilgisayardan yapılabilir.", 403);
  }
}

async function servis(yol: string, govde?: unknown): Promise<DisErisimDurumu> {
  const adres = (process.env.DIS_ERISIM_ADRESI || "http://dis-erisim:8000").replace(/\/$/, "");
  let y: Response;
  try {
    y = await fetch(adres + yol, {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
      ...(govde === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(govde) }),
    });
  } catch {
    throw new PanelHatasi("SERVIS_ULASILAMIYOR", "Dışarıdan erişim servisi (dis-erisim) çalışmıyor.", 503);
  }
  const g: any = await y.json().catch(() => null);
  if (!y.ok || !g) throw new PanelHatasi(g?.kod ?? "SERVIS_HATASI", g?.mesaj ?? `Dışarıdan erişim servisi HTTP ${y.status} döndü.`, y.status === 409 ? 409 : 502);
  return g;
}

async function yanit(istek: Request, durum: DisErisimDurumu): Promise<DisErisimYaniti> {
  return { ...durum, parola_var: (await gizliOku(OZET_ADI)) !== null, disaridan: disaridanMi(istek.headers) };
}

export const disErisimOku = async (istek: Request) => yanit(istek, await servis("/durum"));
export const linkiKapat = async (istek: Request) => yanit(istek, await servis("/kapat", {}));

export async function linkiAc(istek: Request, sureSaat: unknown): Promise<DisErisimYaniti> {
  const ozet = await gizliOku(OZET_ADI);
  if (!ozet) throw new PanelHatasi("PAROLA_YOK", "Önce bir parola belirleyin; parolasız link açılmaz.", 422);
  return yanit(istek, await servis("/ac", { parola_ozeti: ozet, sure_saat: sureSaat ?? null }));
}

/** Özet biçimi: dis-erisim/src/parola.ts */
export function parolaOzetle(parola: string): Promise<string> {
  const [N, r, p] = [32768, 8, 1];
  const tuz = randomBytes(16);
  return new Promise((tamam, hata) =>
    scrypt(parola.normalize("NFC"), tuz, 32, { N, r, p, maxmem: 128 * 1024 * 1024 }, (e, ozet) =>
      e ? hata(e) : tamam(["scrypt", N, r, p, tuz.toString("base64url"), ozet.toString("base64url")].join(":")),
    ),
  );
}

/** Parolayı değiştirir. Eski parolayla açılmış link ve oturumlar kalmasın diye açık link kapatılır. */
export async function parolaKaydet(istek: Request, parola: unknown): Promise<DisErisimYaniti> {
  if (typeof parola !== "string" || parola.trim().length < EN_KISA_PAROLA || parola.length > EN_UZUN_PAROLA) {
    throw new PanelHatasi("GECERSIZ_PAROLA", `Parola en az ${EN_KISA_PAROLA} karakter olmalı.`, 422);
  }
  const durum = await servis("/kapat", {});
  await gizliYaz({ [OZET_ADI]: await parolaOzetle(parola) });
  return yanit(istek, durum);
}
