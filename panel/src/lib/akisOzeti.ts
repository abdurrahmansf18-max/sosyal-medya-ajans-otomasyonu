/**
 * n8n Akışları sayfasının hesapları (saf; tarayıcıda da çalışır):
 * akışların gruplanması, özet kartları ve bir çalışmanın adımlarının sade özeti.
 */
import type { Akis, AkisCalismasi } from "./n8n";

export type GrupKimligi = "uretim" | "paylasim" | "analiz" | "arka";

export const GRUPLAR: { id: GrupKimligi; ad: string; aciklama: string }[] = [
  { id: "uretim", ad: "Üretim", aciklama: "Videoyu üretir, kurgular ve onaya sunar." },
  { id: "paylasim", ad: "Paylaşım", aciklama: "Onaylanan videoyu Instagram'a gönderir." },
  { id: "analiz", ad: "Analiz", aciklama: "İzlenmeleri toplar, konu önerilerine katar." },
  { id: "arka", ad: "Arka plan", aciklama: "Araçları çalıştırır, hataları ve sağlığı izler. Kendiliğinden çalışır." },
];

const GRUP: Record<string, GrupKimligi> = {
  UretimVeKurgu: "uretim",
  OnayaSunma: "uretim",
  Zamanlama: "uretim",
  Yayin: "paylasim",
  YayinTakvimi: "paylasim",
  Istatistik: "analiz",
  AracIsi: "arka",
  AkisHatasi: "arka",
  SaglikKontrolu: "arka",
};

/**
 * Ekranda görünen sade tanıtım. n8n'deki notlar geliştirici içindir (komut, hata kodu); burada
 * kullanıcıya akışın ne yaptığı ve neyle başladığı söylenir. Tanınmayan akışta n8n'deki not gösterilir.
 */
export const AKIS_TANITIMI: Record<string, { aciklama: string; baslatan: string }> = {
  UretimVeKurgu: { aciklama: "Metni seslendirir, sahneleri sırayla üretir, altyazıyı ekler ve videoyu kurgular.", baslatan: "Şef, video üretirken başlatır" },
  OnayaSunma: { aciklama: "Bitmiş videoyu onay listesine ekler, konuyu konu geçmişine yazar ve şefin hafızasını günceller.", baslatan: "Şef, video bitince başlatır" },
  Zamanlama: { aciklama: "Seçilen saatlerde video üretimini ve izlenme analizini başlatır; aynı saati iki kez başlatmaz.", baslatan: "Kendiliğinden, seçilen saatlerde" },
  Yayin: { aciklama: "Onaylanmış videoyu Instagram'da paylaşır. Onaylanmamış videoyu paylaşmaz.", baslatan: "Paylaşım başlatılınca (panel veya yayın takvimi)" },
  YayinTakvimi: { aciklama: "Seçilen gün ve saatlerde onaylı videoları paylaşır; yarım kalan paylaşımı yeniden dener.", baslatan: "Kendiliğinden, seçilen saatlerde" },
  Istatistik: { aciklama: "Paylaşılan videoların izlenmelerini Instagram'dan toplar; analiz ajanı bunları yorumlar.", baslatan: "İzlenme analizi çalışınca" },
  AracIsi: { aciklama: "Bir aracı (ses, görüntü, kurgu, paylaşım) çalıştırır ve bitene kadar bekler; hata olursa yeniden dener.", baslatan: "Diğer akışlar çağırır" },
  AkisHatasi: { aciklama: "Bir akış beklenmedik biçimde çökerse bunu bildirir; çalışma yarıda asılı kalmaz.", baslatan: "Bir akış çökünce" },
  SaglikKontrolu: { aciklama: "Araçların ve çalıştırıcının çalışıp çalışmadığını denetler.", baslatan: "n8n'de elle" },
};

/** Tanınmayan (sonradan eklenmiş) akışlar arka plana düşer; ekranda kaybolmaz. */
export const akisGrubu = (id: string): GrupKimligi => GRUP[id] ?? "arka";

export function gruplara(akislar: Akis[]): { id: GrupKimligi; ad: string; aciklama: string; akislar: Akis[] }[] {
  return GRUPLAR.map((g) => ({ ...g, akislar: akislar.filter((a) => akisGrubu(a.id) === g.id) })).filter((g) => g.akislar.length > 0);
}

export interface AkisOzeti {
  acik: number;
  toplam: number;
  /** Son 24 saatte başlayan çalışmalar (her akışın son beş çalışmasından sayılır). */
  gunluk: number;
  gunlukHata: number;
  suren: string[];
  /** Son çalışması hata veren akışların adları. */
  hatali: string[];
}

export function akisOzeti(akislar: Akis[], simdi = Date.now()): AkisOzeti {
  const gun = simdi - 24 * 3600_000;
  const son24 = akislar.flatMap((a) => a.son_calismalar.filter((c) => c.baslangic && Date.parse(c.baslangic) >= gun));
  return {
    acik: akislar.filter((a) => a.etkin).length,
    toplam: akislar.length,
    gunluk: son24.length,
    gunlukHata: son24.filter((c) => c.durum === "hatali").length,
    suren: akislar.filter((a) => a.son_calismalar.some((c) => c.durum === "suruyor")).map((a) => a.ad),
    hatali: akislar.filter((a) => a.son_calismalar[0]?.durum === "hatali").map((a) => a.ad),
  };
}

/** Grubun tek satırlık durumu (kapalı "Arka plan" başlığında görünür). */
export function grupDurumu(akislar: Akis[]): { tur: "hata" | "suruyor" | "tamam" | "bos"; metin: string } {
  const o = akisOzeti(akislar);
  if (o.hatali.length) return { tur: "hata", metin: `${o.hatali.join(", ")}: son çalışma hata verdi` };
  if (o.suren.length) return { tur: "suruyor", metin: `${o.suren.join(", ")} çalışıyor` };
  if (akislar.some((a) => a.son_calismalar.length)) return { tur: "tamam", metin: "Son çalışmalar sorunsuz" };
  return { tur: "bos", metin: "Henüz çalışmadı" };
}

/* ---- Bir çalışmanın ayrıntısı ---- */

export interface CalismaAdimi {
  ad: string;
  /** Milisaniye; adım birden çok kez çalıştıysa (döngü) toplamı. */
  sure: number;
  kez: number;
  durum: "basarili" | "hatali";
}

export interface CalismaAyrintisi {
  id: string;
  durum: AkisCalismasi["durum"];
  baslangic?: string;
  bitis?: string;
  adimlar: CalismaAdimi[];
  /** Kullanıcının anlayacağı hata cümlesi ve hatanın çıktığı adım. */
  hata?: { adim?: string; mesaj: string; teknik?: string };
  baglanti: string;
}

/** n8n'in `resultData.runData` alanından adımların sırası, süresi ve sonucu. */
export function adimlariOzetle(runData: Record<string, any[]> | undefined): CalismaAdimi[] {
  return Object.entries(runData ?? {})
    .map(([ad, calismalar]) => {
      const liste = Array.isArray(calismalar) ? calismalar : [];
      return {
        ad,
        bas: Math.min(...liste.map((c) => Number(c?.startTime) || Infinity)),
        sure: liste.reduce((t, c) => t + (Number(c?.executionTime) || 0), 0),
        kez: liste.length,
        durum: liste.some((c) => c?.error || c?.executionStatus === "error") ? ("hatali" as const) : ("basarili" as const),
      };
    })
    .sort((a, b) => a.bas - b.bas)
    .map(({ bas: _bas, ...adim }) => adim);
}

/** n8n'in İngilizce teknik hata metnini sade Türkçe cümleye çevirir; tanınmazsa metni kısaltıp verir. */
export function sadeHata(mesaj: string): string {
  const m = mesaj.toLowerCase();
  if (/econnrefused|enotfound|eai_again|socket hang up|connect etimedout/.test(m)) return "Çağrılan araca ulaşılamadı; araç kapalı veya yeniden başlıyor olabilir.";
  if (/timeout|timed out|etimedout/.test(m)) return "Araç zamanında yanıt vermedi (zaman aşımı).";
  if (/not able to process|500|502|503|504|bad gateway|service unavailable/.test(m)) return "Araç isteği işleyemedi (sunucu hatası).";
  if (/bad request|400|422|invalid/.test(m)) return "Araca giden bilgi eksik veya hatalı.";
  if (/401|403|unauthorized|forbidden|authorization|credentials/.test(m)) return "Yetki hatası: anahtar veya hesap bağlantısı geçersiz.";
  if (/404|not found/.test(m)) return "İstenen kayıt veya adres bulunamadı.";
  if (/canceled|cancelled|aborted/.test(m)) return "Çalışma durduruldu.";
  return mesaj.length > 220 ? `${mesaj.slice(0, 217)}…` : mesaj;
}

/** Süreyi kısa yazar: 850 ms, 4,2 sn, 3 dk 12 sn. */
export function kisaSure(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const sn = ms / 1000;
  if (sn < 60) return `${sn.toLocaleString("tr-TR", { maximumFractionDigits: 1 })} sn`;
  const dk = Math.floor(sn / 60);
  const kalan = Math.round(sn % 60);
  return kalan ? `${dk} dk ${kalan} sn` : `${dk} dk`;
}
