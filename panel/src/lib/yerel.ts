import { PanelHatasi } from "./hata";

/**
 * İstek panelin kurulu olduğu bilgisayardan mı geliyor? Panel yalnızca bu bilgisayara açılır (compose: 127.0.0.1:3000).
 * Önüne bir tünel veya geçici paylaşım linki konursa istek ya yerel olmayan bir adla (Host, vekilin eklediği
 * X-Forwarded-Host) ya da yalnızca vekillerin eklediği bir başlıkla gelir; o zaman dışarıdan sayılır. Yanlış "dışarıdan"
 * sonucu yalnızca kısıtlar, hiçbir yetki vermez.
 *
 * Next.js X-Forwarded-For ve X-Forwarded-Host'u kendisi de doldurur (yoksa Host ile); bu yüzden bu başlıkların varlığına
 * değil, taşıdıkları ada bakılır. Host'u da "localhost" yapan bir vekil bu denetimden kaçabilir.
 */
const VEKIL_BASLIKLARI = ["forwarded", "cf-connecting-ip", "x-real-ip"];

/** localhost, 127.x, ::1, Docker servis adı gibi noktasız adlar ve yerel ağ adresleri (10/8, 172.16/12, 192.168/16) yereldir. */
export function yerelAdMi(ad: string): boolean {
  const a = ad.trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (a === "" || a === "localhost" || a.endsWith(".localhost") || a === "::1") return true;
  const ip = a.match(/^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (ip) {
    const [x, y] = [Number(ip[1]), Number(ip[2])];
    return x === 127 || x === 10 || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168);
  }
  return !a.includes(".") && !a.includes(":");
}

/** "ornek.com:3000", "[::1]:3000" → yalnızca ad. Çözülemeyen değer yerel sayılmaz. */
function adiAl(host: string): string | null {
  try {
    return new URL(`http://${host.split(",")[0].trim()}`).hostname;
  } catch {
    return null;
  }
}

export function disaridanMi(basliklar: Headers): boolean {
  if (VEKIL_BASLIKLARI.some((b) => basliklar.has(b))) return true;
  return ["host", "x-forwarded-host"].some((b) => {
    const deger = basliklar.get(b);
    if (!deger) return false;
    const ad = adiAl(deger);
    return ad === null || !yerelAdMi(ad);
  });
}

/** Linki eline geçiren biri hesap anahtarını değiştiremesin: bu işlemler yalnızca bu bilgisayardan yapılır. */
export function yerelZorunlu(istek: Request): void {
  if (disaridanMi(istek.headers)) {
    throw new PanelHatasi("YALNIZCA_YEREL", "Bu işlem yalnızca panelin kurulu olduğu bilgisayardan yapılabilir.", 403);
  }
}
