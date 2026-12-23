import type { SimgeAdi } from "@/bilesenler/simgeler";
import { kaynak } from "./kaynak";
import { ADIM_ADI, hicBaslamadi, type Adim, type CalistirmaDurumu, type Olay } from "./tipler";

/**
 * Canlı gösterimin veri katmanı: olay akışını ve adımları "kare"lere çevirir. Aynı kareler canlı
 * izlemede (son kare), geri sarmada ve baştan oynatmada kullanılır. Tarayıcıda çalışır, dosya okumaz.
 */
export type DugumId =
  | "sef"
  | "konu" | "senaryo" | "dogrulama" | "video-yonetmeni" | "threejs" | "yayin" | "analiz"
  | "seslendir" | "n8n" | "kurgu" | "medya" | "panel" | "instagram" | "orkestrator";

export interface Dugum {
  id: DugumId;
  ad: string;
  tur: string;
  aciklama: string;
  /** Çalışırken ne yaptığını anlatan, sergide okunacak cümle. */
  cumle: string;
  simge: SimgeAdi;
  /** İşi bu düğüme veren düğüm (ışın buradan gelir). */
  veren: DugumId | null;
  /** Sahnenin yüzdesi olarak konum. */
  x: number;
  y: number;
}

type Tanim = Omit<Dugum, "x" | "y">;
const MERKEZ = { x: 50, y: 48 };

const ajan = (id: DugumId, ad: string, simge: SimgeAdi, aciklama: string, cumle: string, veren: DugumId = "sef"): Tanim => ({ id, ad, tur: "Ajan", simge, aciklama, cumle, veren });
const arac = (id: DugumId, ad: string, tur: string, simge: SimgeAdi, aciklama: string, cumle: string, veren: DugumId | null): Tanim => ({ id, ad, tur, simge, aciklama, cumle, veren });

const IC_HALKA: Tanim[] = [
  ajan("konu", "Konu", "ampul", "Daha önce işlenmemiş bir konu seçer.", "Konu ajanı yeni bir konu seçiyor"),
  ajan("senaryo", "Senaryo", "kalem", "Kısa videonun metnini yazar.", "Senaryo ajanı metni yazıyor"),
  ajan("dogrulama", "Doğrulama", "kalkan", "Bilgilerin bilimsel doğruluğunu denetler.", "Doğrulama ajanı bilgileri denetliyor"),
  ajan("video-yonetmeni", "Yönetmen", "klaket", "Sahneleri ve kullanılacak araçları planlar.", "Yönetmen sahneleri planlıyor"),
  ajan("threejs", "Three.js", "kup", "Animasyon sahnelerini kodlar.", "Three.js ajanı animasyonu kodluyor"),
  ajan("yayin", "Paylaşım metni", "etiket", "Açıklamayı ve etiketleri hazırlar.", "Yayın ajanı açıklamayı ve etiketleri yazıyor"),
  ajan("analiz", "Analiz", "grafik", "İzlenme verisini yorumlar, konu önerir.", "Analiz ajanı izlenmeleri yorumluyor", "orkestrator"),
];

const DIS_HALKA: Tanim[] = [
  arac("seslendir", "Seslendirme", "Araç", "ses", "Metni Türkçe seslendirir.", "Metin Türkçe seslendiriliyor", "n8n"),
  arac("n8n", "n8n", "Sabit işler", "akis", "Araçları sırayla çalıştırır.", "n8n sıradaki işi başlatıyor", "sef"),
  arac("kurgu", "Kurgu", "Araç", "makas", "Görüntüyü, sesi ve altyazıyı birleştirir.", "Görüntü, ses ve altyazı birleşiyor", "n8n"),
  arac("medya", "Sahne üretimi", "Araç", "video", "Video, görsel ve animasyon sahnelerini üretir.", "Sahneler üretiliyor", "n8n"),
  arac("panel", "Kullanıcı onayı", "Panel", "kisi", "Videonun paylaşılıp paylaşılmayacağına kullanıcı karar verir.", "Video kullanıcı onayına sunuluyor", "n8n"),
  arac("instagram", "Instagram", "Yayın", "telefon", "Yalnızca onaylanan videoyu paylaşır; paylaşılanların izlenmelerini getirir.", "Onaylanan video Instagram'da paylaşılıyor", "n8n"),
  arac("orkestrator", "Orkestratör", "Kuyruk", "kenar", "Çalıştırmaları başlatır ve kaydeder.", "Orkestratör çalıştırmayı hazırlıyor", null),
];

function halka(tanimlar: Tanim[], ilkAci: number, rx: number, ry: number): Dugum[] {
  return tanimlar.map((t, i) => {
    const aci = ((ilkAci + (i * 360) / tanimlar.length) * Math.PI) / 180;
    return { ...t, x: MERKEZ.x + rx * Math.cos(aci), y: MERKEZ.y + ry * Math.sin(aci) };
  });
}

export const HALKALAR = { ...MERKEZ, ic: { rx: 26, ry: 26 }, dis: { rx: 43, ry: 40 } };

export const DUGUMLER: Dugum[] = [
  {
    id: "sef", ad: "Şef", tur: "Yönetici ajan", simge: "beyin", aciklama: "İşi böler, ajanlara dağıtır ve kararları verir.",
    cumle: "Şef sıradaki adıma karar veriyor", veren: "orkestrator", ...MERKEZ,
  },
  ...halka(IC_HALKA, -90, HALKALAR.ic.rx, HALKALAR.ic.ry),
  ...halka(DIS_HALKA, -90 + 180 / 7, HALKALAR.dis.rx, HALKALAR.dis.ry),
];

export const DUGUM = Object.fromEntries(DUGUMLER.map((d) => [d.id, d])) as Record<DugumId, Dugum>;

/** Sahnenin yüzdesi olarak konum. */
export interface Konum {
  x: number;
  y: number;
}
const sutun = (x: number, yler: [DugumId, number][]) => yler.map(([id, y]): [DugumId, Konum] => [id, { x, y }]);

/** Sahne tasarımının dizilişi: iş soldan sağa akar (sıra, şef, ajanlar, n8n, araçlar). */
export const AKIS_YATAY = Object.fromEntries([
  ...sutun(7, [["orkestrator", 46]]),
  ...sutun(25, [["analiz", 84], ["sef", 46]]),
  ...sutun(47, [["konu", 7], ["senaryo", 21], ["dogrulama", 35], ["video-yonetmeni", 57], ["threejs", 71], ["yayin", 85]]),
  ...sutun(68, [["n8n", 46]]),
  ...sutun(90, [["seslendir", 9], ["medya", 27], ["kurgu", 46], ["panel", 65], ["instagram", 83]]),
]) as Record<DugumId, Konum>;
/** Aynı akışın dar ve uzun ekrandaki hali: yukarıdan aşağı. */
export const AKIS_DIKEY = Object.fromEntries([
  ...sutun(17, [["orkestrator", 5], ["konu", 22], ["dogrulama", 36], ["threejs", 50], ["seslendir", 71], ["panel", 87]]),
  ...sutun(50, [["sef", 10], ["n8n", 61], ["medya", 79]]),
  ...sutun(83, [["analiz", 5], ["senaryo", 22], ["video-yonetmeni", 36], ["yayin", 50], ["kurgu", 71], ["instagram", 87]]),
]) as Record<DugumId, Konum>;

const ARAC_DUGUMU: Record<string, DugumId> = {
  seslendir: "seslendir",
  "wan-uret": "medya",
  "gorsel-uret": "medya",
  "threejs-render": "medya",
  kurgu: "kurgu",
  "instagram-yayinla": "instagram",
  "istatistik-al": "instagram",
};

const AKIS_DUGUMU: Record<string, DugumId> = { "onaya-sunma": "panel", yayin: "instagram", istatistik: "instagram" };

export const ADIM_DUGUMU: Record<string, DugumId> = {
  konu: "konu",
  senaryo: "senaryo",
  dogrulama: "dogrulama",
  sahne_plani: "video-yonetmeni",
  uretim: "medya",
  seslendirme: "seslendir",
  kurgu: "kurgu",
  onaya_sunma: "panel",
  yayin: "instagram",
  analiz: "analiz",
};

export const adimSimgesi = (adim: string): SimgeAdi => DUGUM[ADIM_DUGUMU[adim] ?? "sef"].simge;

/** Olayın sahnede hangi düğümü canlandırdığı. */
export function olayDugumu(o: Olay): DugumId {
  const adimin = o.adim ? ADIM_DUGUMU[o.adim] : undefined;
  const k = kaynak(o);
  if (k.tur === "alt_ajan" && o.ajan && o.ajan in DUGUM) return o.ajan as DugumId;
  const aracin = ARAC_DUGUMU[String(o.veri?.arac ?? "")];
  if (aracin) return aracin;
  if (k.tur === "n8n") return AKIS_DUGUMU[String(o.veri?.akis ?? "")] ?? adimin ?? "n8n";
  if (k.tur === "sef" && o.tur !== "adim" && o.tur !== "hata") return "sef";
  return adimin ?? (k.tur === "sef" ? "sef" : "orkestrator");
}

export interface Kare {
  zaman: string;
  dugum: DugumId;
  adim?: string;
  mesaj: string;
  hata: boolean;
  /** Düğümün o anki işi, düğümün genel cümlesinden farklıysa (ör. Instagram: paylaşım değil izlenme okuma). */
  cumle?: string;
  /** Karedeki araç işi (ör. sahne üretimi); her yeni araç işi yeni bir karedir. */
  is?: string;
}

/** İzlenme analizinde n8n "İstatistik" akışının olayı: Instagram'dan sayılar okunur, paylaşım yapılmaz. */
/**
 * Canlı Akış'ın açacağı çalıştırma (liste en yeni başta): seçilen, yoksa yürüyen, yoksa gerçekten yürümüş son iş.
 * Sırada bekleyen veya sıradan çıkarılan (hiç başlamamış) iş kendiliğinden açılmaz.
 */
export function izlenecekCalistirma(liste: CalistirmaDurumu[], secilen?: string | null): CalistirmaDurumu | undefined {
  return (
    (secilen ? liste.find((c) => c.calistirma_id === secilen) : undefined) ??
    liste.find((c) => c.durum === "calisiyor") ??
    liste.find((c) => !hicBaslamadi(c)) ??
    liste[0]
  );
}

export const istatistikOlayiMi = (o: Olay): boolean => o.veri?.akis === "istatistik" || o.veri?.arac === "istatistik-al";

export const ISTATISTIK_CUMLESI = "Paylaşılan videoların izlenmeleri Instagram'dan alınıyor";

/** Düğümün genel cümlesi bu olayda yanlış olacaksa doğrusu. */
export function olayCumlesi(o: Olay, dugum: DugumId): string | undefined {
  if (dugum === "instagram" && istatistikOlayiMi(o)) return ISTATISTIK_CUMLESI;
  return undefined;
}

/**
 * Olayları karelere çevirir: aynı düğümün art arda gelen olayları tek karede toplanır (son mesaj kalır).
 * Olayı hiç yazılmamış adımlar için durum.json'daki başlangıç saatinden kare eklenir, böylece baştan
 * oynatmada hiçbir adım atlanmaz.
 */
export function kareleriKur(olaylar: Olay[], c: Pick<CalistirmaDurumu, "adimlar" | "durum">): Kare[] {
  const olayliAdimlar = new Set(olaylar.map((o) => o.adim));
  const eksikler: Olay[] = c.adimlar
    .filter((a) => a.baslangic && !olayliAdimlar.has(a.ad))
    .map((a) => ({ zaman: a.baslangic!, tur: "adim", adim: a.ad, mesaj: `${ADIM_ADI[a.ad] ?? a.ad} adımı başladı.` }));
  const sirali = [...olaylar, ...eksikler]
    .map((o, i) => ({ o, i }))
    .sort((a, b) => Date.parse(a.o.zaman) - Date.parse(b.o.zaman) || a.i - b.i)
    .map(({ o }) => o);

  const kareler: Kare[] = [];
  for (const o of sirali) {
    const dugum = o.tur === "bitis" && c.durum === "onay_bekliyor" ? "panel" : olayDugumu(o);
    const cumle = olayCumlesi(o, dugum);
    const isId = o.tur === "arac_cagrisi" && typeof o.veri?.is_id === "string" ? o.veri.is_id : undefined;
    const kare: Kare = { zaman: o.zaman, dugum, adim: o.adim, mesaj: o.mesaj, hata: o.tur === "hata", ...(cumle ? { cumle } : {}), ...(isId ? { is: isId } : {}) };
    const son = kareler[kareler.length - 1];
    // Yeni bir araç işi (ör. sıradaki sahne) aynı düğümde olsa da yeni karedir: geri sarınca sahne sahne izlenir.
    const yeniIs = isId && son?.is && son.is !== isId;
    if (son && son.dugum === dugum && son.hata === kare.hata && !yeniIs) {
      kareler[kareler.length - 1] = { ...kare, adim: kare.adim ?? son.adim, ...(isId ?? son.is ? { is: isId ?? son.is } : {}) };
    } else kareler.push(kare);
  }
  return kareler;
}

/** Adımların verilen andaki durumu (geri sarma için). */
export function adimlarAni(adimlar: Adim[], an: string): Adim[] {
  const t = Date.parse(an);
  return adimlar.map((a) => {
    if (!a.baslangic) return a.durum === "atlandi" ? a : { ad: a.ad, durum: "bekliyor" };
    if (Date.parse(a.baslangic) > t) return { ad: a.ad, durum: "bekliyor" };
    if (a.bitis && Date.parse(a.bitis) <= t) return a;
    if (!a.bitis && a.durum !== "calisiyor") return a;
    return { ad: a.ad, durum: "calisiyor", baslangic: a.baslangic };
  });
}

export type DugumDurumu = "sirada" | "calisiyor" | "tamam" | "hata";

/**
 * O anda işin başındaki düğüm. Canlı izlerken son olayın adımı bitmiş ama başka bir adım hâlâ sürüyorsa
 * (ör. ses hazır, sahneler üretiliyor) süren adımın düğümü öne geçer.
 */
export function etkinDugum(kareler: Kare[], konum: number, adimlar: Adim[]): DugumId | null {
  const kare = kareler[konum];
  if (!kare) return null;
  const adim = adimlar.find((a) => a.ad === kare.adim);
  if (konum === kareler.length - 1 && adim && adim.durum !== "calisiyor") {
    const suren = adimlar.find((a) => a.durum === "calisiyor");
    if (suren) return ADIM_DUGUMU[suren.ad] ?? kare.dugum;
  }
  return kare.dugum;
}

/**
 * Düğümlerin `konum`daki karede durumu. `bitti`: çalıştırma sona erdi ve son karedeyiz; bu durumda
 * hiçbir düğüm çalışıyor görünmez. İş veren düğümler (n8n, orkestratör) işi alanların durumunu izler.
 */
export function dugumDurumlari(kareler: Kare[], konum: number, adimlar: Adim[], bitti: boolean): Record<DugumId, DugumDurumu> {
  const d = Object.fromEntries(DUGUMLER.map((x) => [x.id, "sirada"])) as Record<DugumId, DugumDurumu>;
  for (const k of kareler.slice(0, konum + 1)) d[k.dugum] = k.hata ? "hata" : "tamam";
  for (const a of adimlar) {
    const id = ADIM_DUGUMU[a.ad];
    if (!id) continue;
    if (a.durum === "tamamlandi" || a.durum === "hata") d[id] = a.durum === "hata" ? "hata" : "tamam";
    if (a.durum === "calisiyor" && !bitti) d[id] = "calisiyor";
  }
  const etkin = etkinDugum(kareler, konum, adimlar);
  if (etkin && !bitti && !kareler[konum].hata) d[etkin] = "calisiyor";

  if (d.n8n === "sirada" || d.n8n === "tamam") {
    const isler = DUGUMLER.filter((x) => x.veren === "n8n").map((x) => d[x.id]);
    if (isler.includes("calisiyor")) d.n8n = "calisiyor";
    else if (isler.some((x) => x !== "sirada")) d.n8n = "tamam";
  }
  if (kareler.length > 0 && d.orkestrator === "sirada") d.orkestrator = "tamam";
  return d;
}

/** Zaman çubuğunda adıma tıklanınca gidilecek kare. */
export function adimKaresi(kareler: Kare[], adim: Adim): number {
  const adiyla = kareler.findIndex((k) => k.adim === adim.ad);
  if (adiyla >= 0) return adiyla;
  if (!adim.baslangic) return -1;
  const t = Date.parse(adim.baslangic);
  return kareler.findIndex((k) => Date.parse(k.zaman) >= t);
}

/** Baştan oynatmada bir karenin ekranda kalma süresi: uzun kayıtlar da yaklaşık bir dakikada biter. */
export function kareSuresiMs(kareSayisi: number, hiz: number): number {
  return Math.max(120, Math.min(1600, 60_000 / Math.max(1, kareSayisi))) / hiz;
}

/* ---- Örnek akış: hiç kayıt yokken veya sergide gösterim için ---- */

const ORNEK_BASLANGIC = Date.parse("2026-01-01T09:00:00Z");
const an = (sn: number) => new Date(ORNEK_BASLANGIC + sn * 1000).toISOString().replace(".000Z", "Z");
const ORNEK_ADIMLAR: [Adim["ad"], number, number][] = [
  ["konu", 2, 30], ["senaryo", 34, 82], ["dogrulama", 84, 112], ["sahne_plani", 114, 152],
  ["seslendirme", 157, 172], ["uretim", 173, 772], ["kurgu", 774, 848], ["onaya_sunma", 860, 864],
];
/** n8n olayları gerçek akıştaki gibidir (n8n/akislar/uretim-ve-kurgu.json): n8n ve Model görünümleri de oynar. */
const UK = { akis: "uretim-ve-kurgu", akis_is_id: "ornek-akis-1" };
const OS = { akis: "onaya-sunma", akis_is_id: "ornek-akis-2" };
const sahne = (no: number, arac: string, bas: number, son: number): typeof ORNEK_OLAY => [
  [bas, "arac_cagrisi", "n8n", "uretim", `Sahne ${no}: ${arac} işi başladı`, { ...UK, arac, is_id: `ornek-sahne-${no}`, sahne_no: no }],
  [son, "arac_sonucu", "n8n", "uretim", `Sahne ${no} hazır (${arac}).`, { ...UK, arac, is_id: `ornek-sahne-${no}`, sahne_no: no, durum: "tamamlandi" }],
];
const ORNEK_OLAY: [number, Olay["tur"], string, string | undefined, string, Record<string, unknown>?][] = [
  [0, "baslangic", "calistirici", undefined, "Yeni içerik çalıştırması başladı."],
  [1, "ajan_mesaji", "orkestrator", undefined, "Şef hafızayı okudu, işi planlıyor."],
  [2, "ajan_mesaji", "konu", "konu", "Konu ajanı daha önce işlenmemiş bir konu arıyor."],
  [34, "ajan_mesaji", "senaryo", "senaryo", "Senaryo ajanı Reels metnini yazıyor."],
  [84, "ajan_mesaji", "dogrulama", "dogrulama", "Doğrulama ajanı bilgileri tek tek denetliyor."],
  [114, "ajan_mesaji", "video-yonetmeni", "sahne_plani", "Yönetmen üç sahneyi planlıyor."],
  [154, "ajan_mesaji", "threejs", "sahne_plani", "Three.js ajanı animasyon sahnesinin kodunu yazıyor."],
  [156, "arac_cagrisi", "n8n", undefined, 'n8n "Üretim ve kurgu" akışı başladı.', { ...UK, arac: "n8n" }],
  [157, "adim", "n8n", "seslendirme", "Seslendirme adımı başladı.", { ...UK, durum: "calisiyor" }],
  [158, "arac_cagrisi", "n8n", "seslendirme", "Seslendirme: seslendir işi başladı", { ...UK, arac: "seslendir", is_id: "ornek-ses" }],
  [169, "arac_sonucu", "n8n", "seslendirme", "Seslendirme hazır (seslendir).", { ...UK, arac: "seslendir", is_id: "ornek-ses", durum: "tamamlandi" }],
  [170, "arac_sonucu", "n8n", "seslendirme", "Anlatım 21,4 sn; 24 sn'lik sahne planına sığıyor.", { ...UK, arac: "defter", sure: 21.4, plan_suresi: 24 }],
  [172, "adim", "n8n", "seslendirme", "Seslendirme adımı tamamlandı.", { ...UK, durum: "tamamlandi" }],
  [173, "adim", "n8n", "uretim", "Üretim adımı başladı.", { ...UK, durum: "calisiyor" }],
  [174, "ajan_mesaji", "n8n", "uretim", "Sahne planı: 3 sahne (wan-uret, threejs-render, wan-uret).", UK],
  ...sahne(1, "wan-uret", 176, 420),
  ...sahne(2, "threejs-render", 422, 520),
  ...sahne(3, "wan-uret", 522, 770),
  [772, "adim", "n8n", "uretim", "Üretim adımı tamamlandı.", { ...UK, durum: "tamamlandi" }],
  [774, "adim", "n8n", "kurgu", "Kurgu adımı başladı.", { ...UK, durum: "calisiyor" }],
  [775, "arac_sonucu", "n8n", "kurgu", "Altyazı aktarıldı: 52 kelime.", { ...UK, arac: "defter", kelime_sayisi: 52 }],
  [778, "arac_cagrisi", "n8n", "kurgu", "Kurgu: kurgu işi başladı", { ...UK, arac: "kurgu", is_id: "ornek-kurgu" }],
  [846, "arac_sonucu", "n8n", "kurgu", "Kurgu hazır (kurgu).", { ...UK, arac: "kurgu", is_id: "ornek-kurgu", durum: "tamamlandi" }],
  [848, "adim", "n8n", "kurgu", "Kurgu adımı tamamlandı.", { ...UK, durum: "tamamlandi" }],
  [849, "arac_sonucu", "n8n", undefined, 'n8n "Üretim ve kurgu" akışı tamamlandı.', { ...UK, arac: "n8n", durum: "tamamlandi" }],
  [852, "ajan_mesaji", "yayin", undefined, "Yayın ajanı açıklamayı ve etiketleri yazıyor."],
  [860, "arac_cagrisi", "n8n", undefined, 'n8n "Onaya sunma" akışı başladı.', { ...OS, arac: "n8n" }],
  [861, "arac_sonucu", "n8n", "onaya_sunma", "Onay listesine eklendi (bekliyor).", { ...OS, arac: "defter", video_id: "v-ornek" }],
  [862, "arac_sonucu", "n8n", "onaya_sunma", "Konu geçmişine eklendi.", { ...OS, arac: "defter", konu_id: "k-ornek" }],
  [863, "arac_sonucu", "n8n", "onaya_sunma", "Ajans hafızası onay listesiyle eşitlendi.", { ...OS, arac: "defter" }],
  [863, "arac_sonucu", "n8n", undefined, 'n8n "Onaya sunma" akışı tamamlandı.', { ...OS, arac: "n8n", durum: "tamamlandi" }],
  [864, "bitis", "calistirici", undefined, "Video onay bekliyor."],
];

export const ORNEK_KIMLIK = "ornek";
export const ORNEK_CALISTIRMA: CalistirmaDurumu = {
  calistirma_id: ORNEK_KIMLIK,
  tur: "icerik",
  baslangic: an(0),
  bitis: an(864),
  durum: "onay_bekliyor",
  adimlar: ORNEK_ADIMLAR.map(([ad, b, s]) => ({ ad, durum: "tamamlandi", baslangic: an(b), bitis: an(s) })),
};
export const ORNEK_OLAYLAR: Olay[] = ORNEK_OLAY.map(([sn, tur, ajanAdi, adim, mesaj, veri]) => ({
  zaman: an(sn),
  tur,
  ajan: ajanAdi,
  ...(adim ? { adim } : {}),
  mesaj,
  ...(veri ? { veri } : {}),
}));
