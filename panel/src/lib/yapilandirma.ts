/**
 * Panelin yapılandırması (sözleşme → "Çalışma ortamı"). Değerler her çağrıda ortamdan okunur;
 * testlerde ortam değişkenleriyle değiştirilir.
 */
export function yapilandirma() {
  const calismaDizini = process.env.CALISMA_DIZINI || process.cwd();
  return {
    /** Çalışma dizini (/app): `veri/...` yolları buna görelidir. */
    calismaDizini,
    /** Varsayılan /app/ayarlar.json; test: /app/veri/ayarlar.test.json */
    ayarlarDosyasi: process.env.AYARLAR_DOSYASI || "/app/ayarlar.json",
    /** Şemalar için salt okunur sözleşme klasörü */
    sozlesmeKlasoru: process.env.SOZLESME_KLASORU || "/app/sozlesme",
    /** Panelden girilen hesap anahtarları (gizli/README.md); veri/ dışında, orkestratöre bağlanmaz */
    gizliDosyasi: process.env.GIZLI_DOSYASI || "/app/gizli/.env",
    /** Çalıştırıcıya istek zaman aşımı (ms) */
    calistiriciZamanAsimiMs: Number(process.env.CALISTIRICI_ZAMAN_ASIMI_MS || 2500),
  };
}

export const ONAY_LISTESI = "veri/onay-listesi.json";
export const CALISTIRMALAR = "veri/calistirmalar";
export const ANALIZ_KLASORU = "veri/analiz";
export const ISTATISTIK_KLASORU = "veri/istatistik";
export const KONU_GECMISI = "veri/hafiza/konu-gecmisi.json";
/** calistirma_id biçimi: YYYY-AA-GG-<sıra> */
export const KIMLIK_DESENI = /^\d{4}-\d{2}-\d{2}-\d+$/;
