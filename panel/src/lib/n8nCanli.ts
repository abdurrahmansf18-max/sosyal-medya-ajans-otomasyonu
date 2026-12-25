import type { DugumDurumu } from "./canli";
import type { Olay } from "./tipler";

/**
 * Canlı gösterimin "n8n" görünümü: n8n akışının gerçek kutuları ve bağları (n8n'in kendi konumlarıyla)
 * ve çalıştırmanın olaylarından o anda hangi kutunun çalıştığı. Tarayıcıda da sunucuda da çalışır.
 */

export interface N8nKutusu {
  ad: string;
  /** n8n düğüm türünün kısa adı (ör. httpRequest, if, executeWorkflow). */
  tur: string;
  x: number;
  y: number;
  kapali?: boolean;
}

export interface N8nBagi {
  kimden: string;
  kime: string;
  /** Kutunun kaçıncı çıkışı (if kutusunda 0: evet, 1: hayır). */
  cikis: number;
}

export interface N8nCizimi {
  id: string;
  ad: string;
  /** Akışın webhook yolu (şefin ve çalıştırıcının kullandığı ad, ör. uretim-ve-kurgu); yoksa null. */
  akis: string | null;
  kutular: N8nKutusu[];
  baglar: N8nBagi[];
}

export interface N8nCizimYaniti {
  cizim: N8nCizimi | null;
  /** n8n: n8n'den canlı okundu; kopya: n8n'e ulaşılamadı, depodaki kopya gösteriliyor. */
  kaynak: "n8n" | "kopya";
  /** n8n editöründe akışın adresi (yalnızca n8n'den okunduysa). */
  baglanti?: string;
  hata?: string;
}

/** n8n akış JSON'undan (API veya n8n/akislar/*.json) çizim: not kutuları atlanır. */
export function cizimiKur(w: any): N8nCizimi {
  const kutular: N8nKutusu[] = (Array.isArray(w?.nodes) ? w.nodes : [])
    .filter((n: any) => n?.type !== "n8n-nodes-base.stickyNote" && typeof n?.name === "string")
    .map((n: any) => ({
      ad: n.name,
      tur: String(n.type ?? "").replace(/^.*\./, ""),
      x: Number(n.position?.[0]) || 0,
      y: Number(n.position?.[1]) || 0,
      ...(n.disabled ? { kapali: true } : {}),
    }));
  const adlar = new Set(kutular.map((k) => k.ad));
  const baglar: N8nBagi[] = [];
  for (const [kimden, c] of Object.entries<any>(w?.connections ?? {})) {
    (c?.main ?? []).forEach((cikislar: any[] | null, cikis: number) => {
      for (const h of cikislar ?? []) if (adlar.has(kimden) && adlar.has(h?.node)) baglar.push({ kimden, kime: h.node, cikis });
    });
  }
  const webhook = (w?.nodes ?? []).find((n: any) => n?.type === "n8n-nodes-base.webhook" && typeof n.parameters?.path === "string");
  return { id: String(w?.id ?? ""), ad: String(w?.name ?? ""), akis: webhook?.parameters.path ?? null, kutular, baglar };
}

/** Çalıştırma türüne göre n8n akışlarının sırası (orkestrator/src/n8n.ts → AKIS_ADLARI). */
export const AKIS_SIRASI: Record<string, string[]> = {
  icerik: ["uretim-ve-kurgu", "onaya-sunma"],
  yayin: ["yayin"],
  analiz: ["istatistik"],
};

/** Kutu türünün ekrandaki adı. */
export const KUTU_TURU: Record<string, string> = {
  webhook: "Tetikleyici",
  respondToWebhook: "Yanıt",
  set: "Veri",
  httpRequest: "HTTP isteği",
  if: "Koşul",
  splitOut: "Listeyi böl",
  splitInBatches: "Döngü",
  executeWorkflow: "Araç işi",
  executeWorkflowTrigger: "Başlangıç",
  wait: "Bekle",
  scheduleTrigger: "Zamanlayıcı",
  errorTrigger: "Hata tetikleyici",
  manualTrigger: "Elle başlat",
  aggregate: "Topla",
};

const TETIKLEYICI = /trigger$|^webhook$/i;
const ARAC_KUTUSU: Record<string, string> = {
  seslendir: "Seslendir",
  "wan-uret": "Sahneyi üret",
  "gorsel-uret": "Sahneyi üret",
  "threejs-render": "Sahneyi üret",
  kurgu: "Kurgula",
  "instagram-yayinla": "Instagram yayını",
  "istatistik-al": "İstatistikleri al",
};
const ADIM_BASI: Record<string, string> = {
  seslendirme: "Seslendirmeyi başlat",
  uretim: "Üretimi başlat",
  kurgu: "Kurguyu başlat",
  yayin: "Yayın adımını başlat",
  analiz: "Analiz adımını başlat",
};
const ADIM_SONU: Record<string, string> = {
  seslendirme: "Seslendirmeyi bitir",
  uretim: "Üretimi bitir",
  kurgu: "Kurguyu bitir",
  yayin: "Yayın adımını bitir",
};
const ISTEK_KUTUSU: Record<string, string> = { yayin: "Yayın isteğini yaz", istatistik: "İstatistik isteğini yaz" };

/** Tetikleyici kutu, adından bağımsız (ör. "Webhook"). */
export const TETIKLEYICI_KUTU = "@tetikleyici";

export interface OlayKutusu {
  akis: string;
  kutu: string;
  hata?: boolean;
  /** Akışın başı veya sonu (çalıştırıcının yazdığı "akış başladı/tamamlandı" olayı). */
  sinir?: "bas" | "son";
}

/**
 * Olayın n8n akışındaki kutusu. Kutu adları n8n/akislar/*.json'daki adlardır; akışta öyle bir kutu
 * yoksa gösterimde atlanır. n8n'in yazmadığı (ör. ajan veya eski biçim araç) olaylar için null.
 */
export function olayKutusu(o: Olay): OlayKutusu | null {
  const v = o.veri ?? {};
  const akis = typeof v.akis === "string" ? v.akis : null;
  if (!akis) return null;
  const arac = String(v.arac ?? "");
  if (arac === "n8n") {
    if (v.durum === "tamamlandi") return { akis, kutu: (v.sonuc as any)?.atlandi ? "Sonucu bildir: atlandı" : "Sonucu bildir", sinir: "son" };
    if (v.durum === "hata") return { akis, kutu: "Hatayı bildir", hata: true, sinir: "son" };
    if (v.hata) return { akis, kutu: TETIKLEYICI_KUTU, hata: true, sinir: "son" };
    return { akis, kutu: TETIKLEYICI_KUTU, sinir: "bas" };
  }
  if (o.tur === "adim") {
    const adim = o.adim ?? "";
    if (v.durum === "calisiyor") return ADIM_BASI[adim] ? { akis, kutu: ADIM_BASI[adim] } : null;
    if (v.durum === "tamamlandi") return ADIM_SONU[adim] ? { akis, kutu: ADIM_SONU[adim] } : null;
    if (v.durum === "atlandi") return { akis, kutu: "Analizi atla" };
    if (v.durum === "hata") return { akis, kutu: "Adımı hata yap", hata: true };
    return null;
  }
  if (arac === "defter") {
    if (v.kelime_sayisi !== undefined) return { akis, kutu: "Altyazıyı aktar" };
    if (v.konu_id !== undefined) return { akis, kutu: "Konu geçmişine ekle" };
    if (v.video_id !== undefined) return { akis, kutu: "Onay listesine ekle" };
    if (v.plan_suresi !== undefined) return { akis, kutu: "Anlatımı denetle" };
    if (v.dosya !== undefined) return ISTEK_KUTUSU[akis] ? { akis, kutu: ISTEK_KUTUSU[akis] } : null;
    return { akis, kutu: "Hafızayı eşitle" };
  }
  if (ARAC_KUTUSU[arac]) {
    if (!v.onceki_cikti) return { akis, kutu: ARAC_KUTUSU[arac] };
    return { akis, kutu: arac === "seslendir" ? "Önceki sesi kullan" : "Önceki çıktıyı kullan" };
  }
  if (o.tur === "ajan_mesaji" && /^Sahne planı/.test(o.mesaj)) return { akis, kutu: "Planı bildir" };
  return null;
}

/** n8n'in yürüttüğü adımlar. */
const N8N_ADIMLARI = new Set(["seslendirme", "uretim", "kurgu", "onaya_sunma", "yayin", "analiz"]);

/**
 * Kayıt n8n görünümüne uygun mu: n8n adımı başlamamışsa (henüz sıra gelmedi) evet; başlamışsa
 * olaylardan en az biri bir akışın kutusuna düşmeli. Eski biçim kayıtlarda olaylar akış adı taşımaz.
 */
export function n8nKaydiVar(olaylar: Olay[], adimlar: { ad: string; durum: string }[]): boolean {
  const basladi = adimlar.some((a) => N8N_ADIMLARI.has(a.ad) && a.durum !== "bekliyor" && a.durum !== "atlandi");
  return !basladi || olaylar.some((o) => olayKutusu(o) !== null);
}

/** Olaylarda geçen ve çalıştırma türünün beklediği akışlar, sırasıyla. */
export function calistirmaAkislari(olaylar: Olay[], tur: string): string[] {
  const liste = [...(AKIS_SIRASI[tur] ?? [])];
  for (const o of olaylar) {
    const a = olayKutusu(o)?.akis;
    if (a && !liste.includes(a)) liste.push(a);
  }
  return liste;
}

/** O anda gösterilecek akış: son n8n olayının akışı; henüz yoksa çalıştırmanın ilk akışı. */
export function simdikiAkis(olaylar: Olay[], tur: string): string | null {
  for (let i = olaylar.length - 1; i >= 0; i--) {
    const a = olayKutusu(olaylar[i])?.akis;
    if (a) return a;
  }
  return AKIS_SIRASI[tur]?.[0] ?? null;
}

/** Başlamış ama bitmemiş n8n akışı (sekmedeki "çalışıyor" işareti için). */
export function surenAkis(olaylar: Olay[]): string | null {
  const suren = new Set<string>();
  for (const o of olaylar) {
    const k = olayKutusu(o);
    if (k?.sinir === "bas") suren.add(k.akis);
    if (k?.sinir === "son") suren.delete(k.akis);
  }
  return [...suren].pop() ?? null;
}

const bagAnahtari = (a: string, b: string) => `${a}→${b}`;

/** `kimden`den `kime` en kısa yol (kutu adları, iki uç dahil). kimden === kime ise döngü aranır. */
export function yolBul(baglar: N8nBagi[], kimden: string, kime: string): string[] | null {
  const sonraki = new Map<string, string[]>();
  for (const b of baglar) sonraki.set(b.kimden, [...(sonraki.get(b.kimden) ?? []), b.kime]);
  const onceki = new Map<string, string>();
  const kuyruk: string[] = [];
  for (const s of sonraki.get(kimden) ?? []) {
    if (!onceki.has(s)) {
      onceki.set(s, kimden);
      kuyruk.push(s);
    }
  }
  while (kuyruk.length) {
    const k = kuyruk.shift()!;
    if (k === kime) {
      const yol = [k];
      let p = onceki.get(k)!;
      while (p !== kimden) {
        yol.unshift(p);
        p = onceki.get(p)!;
      }
      return [kimden, ...yol];
    }
    for (const s of sonraki.get(k) ?? []) {
      if (!onceki.has(s) && (s !== kimden || s === kime)) {
        onceki.set(s, k);
        kuyruk.push(s);
      }
    }
  }
  return null;
}

export interface N8nAni {
  /** Çalışan kutu; akış bitmişse veya hiç başlamamışsa null. */
  etkin: string | null;
  durumlar: Record<string, DugumDurumu>;
  /** Akışın geçtiği bağlar ("kimden→kime"). */
  gecilen: Set<string>;
  /** Çalışan kutuya giden bağ (ışın). */
  isin: string | null;
  /** Kutunun yanında yazacak kısa bilgi (ör. "Sahne 2/3"). */
  rozet: Record<string, string>;
  durum: "bekliyor" | "calisiyor" | "bitti" | "hata";
  /** Akış son olarak ne yaptı (son olayın mesajı). */
  mesaj?: string;
}

/**
 * Akışın verilen andaki hali. `olaylar` o ana kadarki olaylardır; `devam` çalıştırma hâlâ sürüyor mu
 * (bitmiş kayıtta hiçbir kutu çalışıyor görünmez). Aynı akış birden çok kez çalıştıysa sonuncusu alınır.
 */
export function n8nAni(cizim: N8nCizimi, olaylar: Olay[], devam: boolean, sahneSayisi?: number): N8nAni {
  const adlar = new Set(cizim.kutular.map((k) => k.ad));
  const tetikleyici = cizim.kutular.find((k) => TETIKLEYICI.test(k.tur) && !k.kapali)?.ad ?? null;
  const cozul = (kutu: string) => (kutu === TETIKLEYICI_KUTU ? tetikleyici : adlar.has(kutu) ? kutu : null);

  let isaretler = olaylar.map((o) => ({ o, k: cizim.akis ? olayKutusu(o) : null })).filter((x) => x.k?.akis === cizim.akis);
  const sonBas = isaretler.findLastIndex((x) => x.k!.sinir === "bas");
  if (sonBas > 0) isaretler = isaretler.slice(sonBas);

  const durumlar = Object.fromEntries(cizim.kutular.map((k) => [k.ad, "sirada"])) as Record<string, DugumDurumu>;
  const gecilen = new Set<string>();
  const rozet: Record<string, string> = {};
  const ziyaret: string[] = [];
  let etkin: string | null = null;
  let isin: string | null = null;
  let bitti = false;
  let hata = false;
  let toplam = sahneSayisi;

  const git = (hedef: string) => {
    // Hedefe, son geçilen kutulardan ulaşan ilk yol izlenir (paralel dallar: ör. "Planı bildir").
    for (let i = ziyaret.length - 1; i >= 0; i--) {
      const yol = yolBul(cizim.baglar, ziyaret[i], hedef);
      if (!yol) continue;
      for (let j = 0; j < yol.length - 1; j++) {
        gecilen.add(bagAnahtari(yol[j], yol[j + 1]));
        if (durumlar[yol[j]] !== "hata") durumlar[yol[j]] = "tamam";
      }
      isin = bagAnahtari(yol[yol.length - 2], hedef);
      break;
    }
    ziyaret.push(hedef);
    if (durumlar[hedef] !== "hata") durumlar[hedef] = "tamam";
    etkin = hedef;
  };

  for (const { o, k } of isaretler) {
    const kutu = cozul(k!.kutu);
    if (!kutu) continue;
    if (!ziyaret.length && tetikleyici && kutu !== tetikleyici) git(tetikleyici);
    git(kutu);
    if (k!.hata) {
      durumlar[kutu] = "hata";
      hata = true;
    }
    if (k!.sinir === "son") bitti = true;
    const plan = o.tur === "ajan_mesaji" ? /^Sahne planı: (\d+) sahne/.exec(o.mesaj) : null;
    if (plan) toplam = Number(plan[1]);
    const no = Number(o.veri?.sahne_no);
    if (Number.isInteger(no) && no > 0) rozet[kutu] = toplam ? `Sahne ${no}/${toplam}` : `Sahne ${no}`;
  }

  const mesaj = isaretler.at(-1)?.o.mesaj;
  if (bitti || !devam) {
    etkin = null;
    isin = null;
  } else if (etkin && durumlar[etkin] !== "hata") durumlar[etkin] = "calisiyor";
  const durum = hata ? "hata" : bitti ? "bitti" : ziyaret.length ? (devam ? "calisiyor" : "bitti") : "bekliyor";
  return { etkin, durumlar, gecilen, isin, rozet, durum, mesaj };
}

export const bagKimligi = bagAnahtari;

/** Akışın ne yaptığı (n8n/akislar/*.json → description, kısaltılmış). */
export const AKIS_ACIKLAMASI: Record<string, string> = {
  "uretim-ve-kurgu": "Metni seslendirir, sahneleri sırayla üretir, altyazıyı aktarır ve videoyu kurgular.",
  "onaya-sunma": "Bitmiş videoyu kullanıcı onayı listesine ekler; konu geçmişini ve hafızayı günceller.",
  yayin: "Onaylanmış videoyu Instagram'da paylaşır. Onay yoksa paylaşmaz.",
  istatistik: "Paylaşılan videoların izlenmelerini Instagram'dan toplar; analiz ajanı bunları yorumlar.",
};

/** Önemli kutuların görevi; diğerleri için kutu türünün görevi gösterilir. */
const KUTU_ACIKLAMASI: Record<string, string> = {
  "Sahneyi üret": "Sahneyi üretecek aracı (video modeli, görsel modeli ya da Three.js) Araç işi alt akışıyla çalıştırır. Modelin içi Model görünümünde izlenir.",
  Seslendir: "Anlatım metnini seslendirme aracına gönderir ve ses dosyasının bitmesini bekler.",
  Kurgula: "Sahneleri, sesi ve altyazıyı kurgu aracında tek videoda birleştirir.",
  "Anlatımı denetle": "Anlatımın süresi sahne planına sığıyor mu bakar; sığmazsa görüntü üretilmeden durur.",
  "Sahne hazır mı?": "Sahne önceki denemeden hazırsa ve değişmediyse yeniden üretilmez.",
  "Önceki çıktıyı kullan": "Değişmeyen sahnenin önceki dosyası kullanılır; zaman kazanılır.",
  "Ses hazır mı?": "Anlatım önceki denemeden hazırsa ve metni ya da ses ayarı değişmediyse yeniden seslendirilmez.",
  "Önceki sesi kullan": "Değişmeyen anlatımın önceki ses dosyası kullanılır; zaman kazanılır.",
  "Planı bildir": "Kaç sahne üretileceğini ve hangi araçların kullanılacağını kayda yazar.",
  "Sahne sahne": "Sahneleri sırayla, birer birer üretir; hepsi bitince kurguya geçer.",
  "Onay listesine ekle": "Bitmiş videoyu kullanıcı onayı listesine ekler. Onaylanmadan paylaşılmaz.",
  "Instagram yayını": "Onaylanmış videoyu Instagram'a gönderir.",
  "İstatistikleri al": "Paylaşılan videoların izlenme sayılarını Instagram'dan alır.",
  "Sonucu bildir": "Akışın bittiğini ve sonucunu şefe bildirir.",
  "Hatayı bildir": "Akış hata verdiyse hatayı şefe bildirir; şef ne yapacağına karar verir.",
  "Adımı hata yap": "Hata veren adımı kayıtta hata olarak işaretler.",
};
const TUR_ACIKLAMASI: Record<string, string> = {
  webhook: "Akışın kapısı: şef veya çalıştırıcı akışı bu adrese istek göndererek başlatır.",
  respondToWebhook: "Akışı başlatana hemen \"başladım\" yanıtı verir; iş arka planda sürer.",
  set: "Sonraki kutular için veriyi hazırlar (ör. hangi araç, hangi sahne).",
  httpRequest: "Orkestratöre istek gönderir: adımı kayda yazar, dosyayı hazırlar ya da sonucu bildirir.",
  if: "Koşula göre yolu seçer: hata varsa hata yoluna, yoksa devam yoluna gider.",
  splitOut: "Listeyi tek tek öğelere böler (ör. sahne planındaki sahneler).",
  splitInBatches: "Öğeleri sırayla işler; hepsi bitince sonraki kutuya geçer.",
  executeWorkflow: "Araç işi alt akışını çağırır: aracı başlatır, 10 saniyede bir durumunu sorar, bitince sonucu döndürür; hata olursa yeniden dener.",
  wait: "Belirli bir süre bekler.",
  scheduleTrigger: "Belirlenen saatlerde akışı kendiliğinden başlatır.",
  errorTrigger: "Başka bir akış çökerse çalışır ve durumu bildirir.",
  aggregate: "Sonuçları tek bir özette toplar.",
};

export const kutuAciklamasi = (k: N8nKutusu): string => KUTU_ACIKLAMASI[k.ad] ?? TUR_ACIKLAMASI[k.tur] ?? "n8n kutusu.";
