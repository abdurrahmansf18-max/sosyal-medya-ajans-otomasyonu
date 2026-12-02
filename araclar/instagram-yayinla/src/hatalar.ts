/** Aracın hata kodları. Liste README.md → "Hata kodları" bölümündedir. */

/** Şemaya uymayan istek gövdesi (sozlesme/README.md → "Ortak HTTP hata kuralları"). */
export const GECERSIZ_ISTEK_HTTP = 422;

/** İşi `durum: hata` ile bitiren, kodu ve Türkçe mesajı olan hata. */
export class AracHatasi extends Error {
  constructor(
    readonly kod: string,
    readonly mesaj: string,
  ) {
    super(`${kod}: ${mesaj}`);
  }
}
