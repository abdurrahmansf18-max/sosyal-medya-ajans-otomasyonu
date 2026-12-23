/** Sözleşme şemalarının panelin kullandığı alanları. */
export type VideoDurumu = "bekliyor" | "onaylandi" | "reddedildi" | "yayinlandi" | "yayin_hatasi";

export interface OnayKaydi {
  video_id: string;
  calistirma_klasoru: string;
  video_dosyasi: string;
  kapak_dosyasi?: string;
  baslik: string;
  aciklama_metni: string;
  etiketler: string[];
  durum: VideoDurumu;
  olusturma_zamani: string;
  karar?: { karar_veren: string; zaman: string; not?: string };
  yayin?: { medya_id: string; permalink?: string; zaman: string };
  hata?: { kod: string; mesaj: string };
  /** Videonun içerik alanı; yoksa Bilim. */
  icerik_alani?: string;
  /** Videonun paylaşılabileceği hesap (alan kartından). */
  hesap?: string;
}

/**
 * Kayıt asıl hesapta paylaşılabilir mi? Kayıttaki `hesap`; yoksa eski ve Bilim kayıtları ana hesaba gider, başka içerik
 * alanının kaydı hiçbir hesaba gitmez (sözleşme → "Hesap kuralı"). Çalıştırıcı ve yayın aracı da aynı kuralı uygular.
 */
export function hesapBagliMi(k: Pick<OnayKaydi, "hesap" | "icerik_alani">): boolean {
  return (k.hesap ?? ((k.icerik_alani ?? "bilim") === "bilim" ? "ana" : undefined)) === "ana";
}

export type AdimAdi =
  | "konu" | "senaryo" | "dogrulama" | "sahne_plani" | "uretim" | "seslendirme" | "kurgu" | "onaya_sunma" | "yayin" | "analiz";

export const ADIM_ADI: Record<string, string> = {
  konu: "Konu",
  senaryo: "Senaryo",
  dogrulama: "Doğrulama",
  sahne_plani: "Sahne planı",
  uretim: "Üretim",
  seslendirme: "Seslendirme",
  kurgu: "Kurgu",
  onaya_sunma: "Onaya sunma",
  yayin: "Yayın",
  analiz: "Analiz",
};

export interface Adim {
  ad: AdimAdi;
  durum: "bekliyor" | "calisiyor" | "tamamlandi" | "hata" | "atlandi";
  baslangic?: string;
  bitis?: string;
  cikti?: string;
  hata?: { kod: string; mesaj: string };
}

export interface CalistirmaDurumu {
  calistirma_id: string;
  tur: "icerik" | "yayin" | "analiz";
  /** Yürütmenin başladığı an; sırada beklerken sıraya alındığı an. */
  baslangic: string;
  /** Yalnızca sırada beklemiş çalıştırmada: kuyruğa girdiği an. */
  siraya_alinma?: string;
  bitis?: string;
  /** `sirada`: önceki iş bitene kadar kuyrukta bekliyor (sozlesme/README.md → "Çalıştırma kuyruğu"). */
  durum: "sirada" | "calisiyor" | "onay_bekliyor" | "tamamlandi" | "hata";
  adimlar: Adim[];
  video_id?: string;
  /** Panel görünümü için onay listesinden zenginleştirilen güncel video durumu (durum.json'a yazılmaz). */
  video_durumu?: VideoDurumu;
  /** Panel görünümü için eklenen video başlığı (durum.json'a yazılmaz). */
  video_basligi?: string;
  hata?: { kod: string; mesaj: string };
}

/** Henüz bitmemiş (sırada veya yürüyen) çalıştırma. */
export const bitmedi = (c: Pick<CalistirmaDurumu, "durum">): boolean => c.durum === "calisiyor" || c.durum === "sirada";

/** GET /kuyruk öğesi (şema `kuyruk`). */
export interface KuyrukOgesi {
  calistirma_id: string;
  tur: CalistirmaDurumu["tur"];
  serit: "uretim" | "yayin";
  durum: "calisiyor" | "sirada";
  /** 0: yürüyor; 1: sıradaki ilk iş… */
  sira: number;
  siraya_alinma: string;
  baslangic?: string;
  video_id?: string;
  not?: string;
  ozel_ayar?: string;
  tahmini_baslama?: string;
  tahmini_bitis?: string;
}

export interface KuyrukDurumu {
  ogeler: KuyrukOgesi[];
  bekletiliyor?: boolean;
  en_fazla_sirada: number;
  /** Panel ekler: çalıştırıcıya ulaşılamadıysa kuyruk çalıştırma kayıtlarından çıkarıldı (ilerlemez). */
  dosyadan?: boolean;
}

export interface Olay {
  zaman: string;
  tur: "baslangic" | "adim" | "ajan_mesaji" | "arac_cagrisi" | "arac_sonucu" | "uyari" | "hata" | "bitis";
  adim?: string;
  ajan?: string;
  mesaj: string;
  veri?: Record<string, unknown>;
}

/** Yayın isteği yalnızca bu durumlarda gönderilebilir (sözleşme → "Onay kuralı"). */
export const YAYINLANABILIR: VideoDurumu[] = ["onaylandi", "yayin_hatasi"];
/** Karar veren seçenekleri (varsayılan kullanici; test hesabı için lider-test). */
export const KARAR_VERENLER = ["kullanici", "lider-test"];

/** Karar verenin ekranda görünen adı. 2026-12-23'ten önceki kayıtlarda kullanıcı "hoca" olarak yazılıdır. */
export function kararVerenAdi(kararVeren: string): string {
  return kararVeren === "kullanici" || kararVeren === "hoca" ? "Kullanıcı" : kararVeren;
}

/**
 * Çalıştırmanın ekranda gösterilecek güncel durumu: içerik çalıştırması `onay_bekliyor`
 * olarak bitmiş olsa bile bağlı video onaylandı/yayınlandı/reddedildiyse onu yansıtır.
 */
export function gorunurCalistirmaDurumu(c: Pick<CalistirmaDurumu, "durum" | "video_durumu">): string {
  if (c.durum === "onay_bekliyor" && c.video_durumu && c.video_durumu !== "bekliyor") {
    return c.video_durumu;
  }
  return c.durum;
}
