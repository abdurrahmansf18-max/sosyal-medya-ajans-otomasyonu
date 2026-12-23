import { scrypt, timingSafeEqual } from "node:crypto";

/**
 * Parola özeti: `scrypt:<N>:<r>:<p>:<tuz>:<özet>` (tuz ve özet base64url). Özeti panel üretir ve
 * gizli/.env'de saklar (panel/src/lib/dis-erisim.ts); kapı onu yalnızca link açıkken bellekte tutar.
 */
const BICIM = /^scrypt:(\d{4,7}):(\d{1,2}):(\d{1,2}):([\w-]{16,128}):([\w-]{40,128})$/;

export const ozetGecerli = (ozet: unknown): ozet is string => typeof ozet === "string" && BICIM.test(ozet);

export function parolaDogru(parola: string, ozet: string): Promise<boolean> {
  const p = BICIM.exec(ozet);
  if (!p) return Promise.resolve(false);
  const beklenen = Buffer.from(p[5], "base64url");
  const secenek = { N: Number(p[1]), r: Number(p[2]), p: Number(p[3]), maxmem: 256 * 1024 * 1024 };
  return new Promise((tamam, hata) =>
    scrypt(parola.normalize("NFC"), Buffer.from(p[4], "base64url"), beklenen.length, secenek, (e, sonuc) =>
      e ? hata(e) : tamam(timingSafeEqual(sonuc, beklenen)),
    ),
  );
}
