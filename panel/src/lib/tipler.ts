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
  /** Claude kullanım sınırı açılana kadar bekleyen sıradaki iş: bundan önce başlamaz. */
  en_erken_baslama?: string;
  /** Claude kullanım sınırına takılan çalıştırmanın kendiliğinden yeniden denemesi (bir kez). */
  yeniden_deneme?: { onceki: string; neden: "claude_siniri" };
}

/** Claude kullanım sınırına takılıp biten çalıştırmanın hata kodu. */
export const CLAUDE_SINIRI = "CLAUDE_SINIRI";

/** Video kalite kontrolünden geçmedi ve onaya sunulmadı (sozlesme/README.md → "Kalite denetimi"). */
export const KALITE_KONTROLU = "KALITE_KONTROLU";

/** Kullanıcının durdurduğu veya sıradan çıkardığı çalıştırmanın hata kodu (bir arıza değildir). */
export const KULLANICI_IPTAL = "KULLANICI_IPTAL";

/** Kullanıcı sıradan çıkardı (veya hiçbir adım başlamadan durdurdu): iş hiç yürümedi. */
export const iptalEdildi = (c: Pick<CalistirmaDurumu, "durum" | "hata" | "adimlar">): boolean =>
  c.durum === "hata" && c.hata?.kod === KULLANICI_IPTAL && c.adimlar.every((a) => a.durum === "bekliyor");

/** Hiç yürümemiş çalıştırma: sırada bekliyor ya da sıradan çıkarıldı. Canlı Akış ve günün planı bunları atlar. */
export const hicBaslamadi = (c: Pick<CalistirmaDurumu, "durum" | "hata" | "adimlar">): boolean => c.durum === "sirada" || iptalEdildi(c);

/** Gerçek arıza: kullanıcının durdurması veya sıradan çıkarması sayılmaz. */
export const hataliMi = (c: Pick<CalistirmaDurumu, "durum" | "hata">): boolean => c.durum === "hata" && c.hata?.kod !== KULLANICI_IPTAL;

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
  /** Claude kullanım sınırı açılınca başlar (bundan önce başlamaz). */
  en_erken_baslama?: string;
  /** Yeniden deneme ise sınıra takılan önceki çalıştırma. */
  onceki_calistirma?: string;
}

export interface KuyrukDurumu {
  ogeler: KuyrukOgesi[];
  bekletiliyor?: boolean;
  en_fazla_sirada: number;
  /** Claude kullanım sınırı dolu: şerit `acilis` anına kadar yeni iş başlatmaz. */
  bekleme?: { neden: "claude_siniri"; serit: "uretim" | "yayin"; acilis: string };
  /** Panel ekler: çalıştırıcıya ulaşılamadıysa kuyruk çalıştırma kayıtlarından çıkarıldı (ilerlemez). */
  dosyadan?: boolean;
}

/** Claude aboneliğinin bir kullanım penceresi (sözleşme → `claude-kota`). */
export interface ClaudeKotaPenceresi {
  /** Kullanılan pay, 0-100. */
  kullanim_yuzde: number;
  /** Pencerenin yenileneceği an. */
  yenilenme: string;
  durum: "normal" | "yaklasti" | "dolu";
  /** Değerin okunduğu an. */
  okunma: string;
}

/** GET /claude-kota: son okunan 5 saatlik ve haftalık kullanım. Claude çalışmadıkça eskir. */
export interface ClaudeKota {
  pencereler: { bes_saat?: ClaudeKotaPenceresi; haftalik?: ClaudeKotaPenceresi };
  son_okuma?: string;
  /** Claude hesabının panelden en son değiştirildiği an; kayıt o anda sıfırlanır. */
  hesap_degisimi?: string;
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

/** Videolar ekranında elle verilen başlığın en çok uzunluğu (karakter). */
export const BASLIK_EN_UZUN = 120;

/** Elle yazılan başlık: satır sonu ve art arda boşluklar tek boşluk olur, baştaki ve sondaki boşluk atılır. */
export function baslikTemizle(ham: string): string {
  return ham.replace(/\s+/g, " ").trim();
}

/** Karar verenin ekranda görünen adı. 2026-12-23'ten önceki kayıtlarda kullanıcı "hoca" olarak yazılıdır. */
export function kararVerenAdi(kararVeren: string): string {
  return kararVeren === "kullanici" || kararVeren === "hoca" ? "Kullanıcı" : kararVeren;
}

/**
 * Çalıştırmanın ekranda gösterilecek güncel durumu: içerik çalıştırması `onay_bekliyor`
 * olarak bitmiş olsa bile bağlı video onaylandı/yayınlandı/reddedildiyse onu yansıtır.
 */
export function gorunurCalistirmaDurumu(c: Pick<CalistirmaDurumu, "durum" | "video_durumu"> & Partial<Pick<CalistirmaDurumu, "hata" | "adimlar">>): string {
  // Kullanıcının kendi kararı "Hata" görünmez: sıradan çıkarılan "İptal edildi", yarıda durdurulan "Durduruldu".
  if (c.durum === "hata" && c.hata?.kod === KULLANICI_IPTAL) return (c.adimlar ?? []).every((a) => a.durum === "bekliyor") ? "iptal" : "durduruldu";
  if (c.durum === "onay_bekliyor" && c.video_durumu && c.video_durumu !== "bekliyor") {
    return c.video_durumu;
  }
  return c.durum;
}
