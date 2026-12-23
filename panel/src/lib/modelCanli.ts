import type { SimgeAdi } from "@/bilesenler/simgeler";
import type { DugumDurumu, Konum } from "./canli";
import type { Olay } from "./tipler";

/**
 * Canlı gösterimin "Model" görünümü: sahneyi üreten modelin parçaları (ComfyUI'deki gibi kutular ve
 * bağlar) ve aracın bildirdiği ilerlemeye (GET /isler/{is_id} → ilerleme, 0..1) göre çalışan parça.
 * İlerleme eşikleri araçların kendi kodundan alınmıştır (araclar/wan-uret, gorsel-uret, threejs-render).
 */

export type ModelTuru = "wan" | "ltx" | "higgsfield" | "zerogpu" | "zimage" | "flux" | "threejs";

export interface ModelKutusu {
  id: string;
  ad: string;
  alt: string;
  simge: SimgeAdi;
  aciklama: string;
  /** Geniş ve dar (dikey) alandaki yeri, sahnenin yüzdesi olarak. */
  yatay: Konum;
  dikey: Konum;
  /** Hangi aşamada iş görür; girdiler (istem, gürültü) o aşama başlayınca hazır sayılır. */
  asama: number;
  girdi?: boolean;
}

export interface ModelAsamasi {
  /** Bu aşama, ilerleme bu değere ulaşana kadar sürer. */
  kadar: number;
  /** Işının geçtiği bağ. */
  isin: [string, string];
  cumle: string;
}

export interface ModelTanimi {
  tur: ModelTuru;
  /** Modelin adı (ör. "FastWan 5B Hızlı"). */
  ad: string;
  /** Ne ürettiği ve nerede çalıştığı. */
  alt: string;
  kutular: ModelKutusu[];
  baglar: [string, string][];
  asamalar: ModelAsamasi[];
  /** Adım adım ilerleyen aşama: [aşama sırası, ilerlemenin başı, sonu, adım sayısı]. */
  adimlar?: { asama: number; bas: number; son: number; sayi: number; kutu: string };
  /** Yüzdeyle ilerleyen aşama (ör. Three.js kareleri). */
  yuzde?: { asama: number; bas: number; son: number; kutu: string };
}

const k = (
  id: string, ad: string, alt: string, simge: SimgeAdi, aciklama: string, asama: number,
  yatay: [number, number], dikey: [number, number], girdi = false,
): ModelKutusu => ({ id, ad, alt, simge, aciklama, asama, yatay: { x: yatay[0], y: yatay[1] }, dikey: { x: dikey[0], y: dikey[1] }, ...(girdi ? { girdi } : {}) });

/** Difüzyon modeli: metinden (ve gürültüden) adım adım görüntü çıkarır. */
function difuzyon(o: {
  tur: ModelTuru; ad: string; alt: string; kodlayici: string; ana: string; zamanlayici: string; cozucu: string;
  cikti: "video" | "gorsel"; adimSayisi: number; ornekleme: [number, number]; cozme: number;
}): ModelTanimi {
  const video = o.cikti === "video";
  return {
    tur: o.tur,
    ad: o.ad,
    alt: o.alt,
    kutular: [
      k("istem", "İstem", "Sahnenin İngilizce tarifi", "kalem", "Yönetmenin sahne için yazdığı tarif. Model yalnızca bunu okur.", 0, [10, 27], [22, 7], true),
      k("dosyalar", "Model dosyaları", o.ad, "dosya", "Modelin eğitilmiş ağırlıkları diskten belleğe yüklenir.", 0, [10, 73], [78, 7]),
      k("kodlayici", "Metin kodlayıcı", o.kodlayici, "sohbet", "İstemi modelin anlayacağı sayılara (gömmelere) çevirir.", 0, [30, 27], [22, 30]),
      k("gurultu", "Gürültü", video ? "704×1280, rastgele" : "Rastgele başlangıç", "kivilcim", `Başlangıçta ${video ? "video" : "görsel"} yalnızca rastgele gürültüdür; tohum aynıysa sonuç da aynı olur.`, 1, [30, 73], [78, 30], true),
      k("ana", "Difüzyon modeli", o.ana, "beyin", "Her adımda gürültünün bir kısmını siler; istemdeki sahne yavaş yavaş belirir.", 1, [54, 50], [40, 53]),
      k("zamanlayici", "Zamanlayıcı", o.zamanlayici, "yenile", "Kaç adımda ve ne kadar gürültü silineceğini belirler; ana modeli adım adım yeniden çağırır.", 1, [54, 12], [80, 53]),
      k("cozucu", "VAE çözücü", o.cozucu, "katman", "Modelin sıkıştırılmış (gizli) çıktısını gerçek piksellere açar.", 2, [76, 50], [40, 74]),
      k("cikti", video ? "Video" : "Görsel", video ? "MP4, 24 kare/sn" : "PNG", video ? "video" : "goz", video ? "Kareler videoya yazılır, süresi ve boyutu ölçülür." : "Görsel dosyaya yazılır ve boyutu denetlenir.", 3, [90, 50], [40, 93]),
    ],
    baglar: [
      ["istem", "kodlayici"], ["dosyalar", "kodlayici"], ["dosyalar", "ana"], ["kodlayici", "ana"], ["gurultu", "ana"],
      ["zamanlayici", "ana"], ["ana", "cozucu"], ["cozucu", "cikti"],
    ],
    asamalar: [
      { kadar: o.ornekleme[0], isin: ["istem", "kodlayici"], cumle: "Model yükleniyor, istem sayılara çevriliyor" },
      { kadar: o.ornekleme[1], isin: ["zamanlayici", "ana"], cumle: `Gürültü adım adım ${video ? "videoya" : "görsele"} dönüşüyor` },
      { kadar: o.cozme, isin: ["ana", "cozucu"], cumle: "Çözücü gizli kareleri piksellere açıyor" },
      { kadar: 1, isin: ["cozucu", "cikti"], cumle: video ? "Video dosyası yazılıyor" : "Görsel kaydediliyor" },
    ],
    adimlar: { asama: 1, bas: o.ornekleme[0], son: o.ornekleme[1], sayi: o.adimSayisi, kutu: "zamanlayici" },
  };
}

/** Uzaktaki bir serviste çalışan model: kutular istek, sıra, üretim ve indirmedir. */
function uzak(o: { tur: ModelTuru; ad: string; alt: string; servis: string; servisAlt: string; cikti: "video" | "gorsel"; esikler: [number, number, number, number] }): ModelTanimi {
  const video = o.cikti === "video";
  const kutular = [
    k("istem", "İstem", "Sahnenin İngilizce tarifi", "kalem", "Yönetmenin sahne için yazdığı tarif.", 0, [10, 50], [50, 7], true),
    k("servis", o.servis, o.servisAlt, "sunucu", "İstek kullanıcının kendi hesabıyla uzaktaki servise gönderilir.", 0, [26, 30], [24, 26]),
    k("sira", "Sıra", "Serviste bekleme", "saat", "Servis yoğunsa iş sırasını bekler; bu süre modelin çalışması değildir.", 1, [44, 70], [76, 40]),
    k("ana", "Uzak model", o.ad, "beyin", "Video uzaktaki ekran kartında üretilir; ara adımlar servisten okunamaz.", 2, [62, 30], [24, 56]),
    k("indir", "İndirme", "Video bu bilgisayara alınır", "asagi", "Bitmiş dosya indirilir, süresi ve boyutu sözleşmeye göre düzeltilir.", 3, [80, 70], [76, 72]),
    k("cikti", video ? "Video" : "Görsel", video ? "MP4" : "PNG", video ? "video" : "goz", "Sahnenin dosyası kaydedilir.", 4, [90, 50], [50, 92]),
  ];
  return {
    tur: o.tur,
    ad: o.ad,
    alt: o.alt,
    kutular,
    baglar: [["istem", "servis"], ["servis", "sira"], ["sira", "ana"], ["ana", "indir"], ["indir", "cikti"]],
    asamalar: [
      { kadar: o.esikler[0], isin: ["istem", "servis"], cumle: `İstek ${o.servis} servisine gönderiliyor` },
      { kadar: o.esikler[1], isin: ["servis", "sira"], cumle: "İş serviste sırasını bekliyor" },
      { kadar: o.esikler[2], isin: ["sira", "ana"], cumle: `${video ? "Video" : "Görsel"} uzaktaki modelde üretiliyor` },
      { kadar: o.esikler[3], isin: ["ana", "indir"], cumle: "Dosya indiriliyor ve ölçülüyor" },
      { kadar: 1, isin: ["indir", "cikti"], cumle: "Sahne kaydediliyor" },
    ],
  };
}

const THREEJS: ModelTanimi = {
  tur: "threejs",
  ad: "Three.js",
  alt: "3B animasyon · kodla çizilir, model yok",
  kutular: [
    k("kod", "Sahne kodu", "Three.js ajanının yazdığı", "kup", "Animasyon bir yapay zekâ modeliyle değil, ajanın yazdığı Three.js koduyla çizilir.", 0, [10, 50], [50, 7], true),
    k("tarayici", "Tarayıcı", "Chromium · WebGL", "panel", "Görünmez bir tarayıcı açılır, kod güvenli bir sayfada çalıştırılır.", 0, [31, 50], [50, 29]),
    k("kareler", "Kareler", "Kare kare çizim", "klaket", "Her kare ayrı ayrı çizilip yakalanır; süre ve kare hızı sabittir.", 1, [53, 50], [50, 51]),
    k("kodlayici", "Video kodlayıcı", "FFmpeg · H.264", "makas", "Yakalanan kareler videoya dönüştürülür.", 2, [75, 50], [50, 72]),
    k("cikti", "Video", "MP4, 24 kare/sn", "video", "Video ölçülür; boyutu veya süresi tutmazsa sahne reddedilir.", 3, [90, 50], [50, 92]),
  ],
  baglar: [["kod", "tarayici"], ["tarayici", "kareler"], ["kareler", "kodlayici"], ["kodlayici", "cikti"]],
  asamalar: [
    { kadar: 0.1, isin: ["kod", "tarayici"], cumle: "Tarayıcı açılıyor, sahne kodu yükleniyor" },
    { kadar: 0.9, isin: ["tarayici", "kareler"], cumle: "Kareler tek tek çiziliyor" },
    { kadar: 0.999, isin: ["kareler", "kodlayici"], cumle: "Kareler videoya dönüştürülüyor" },
    { kadar: 1, isin: ["kodlayici", "cikti"], cumle: "Video ölçülüyor" },
  ],
  yuzde: { asama: 1, bas: 0.1, son: 0.9, kutu: "kareler" },
};

/** Video modelinin ekrandaki adı (Ayarlar'daki adlarla aynı). */
export const VIDEO_MODELI_ADI: Record<string, string> = {
  "FastWan2.2-TI2V-5B": "FastWan 5B Hızlı",
  "Wan2.2-TI2V-5B": "Wan 5B",
  "LTX-2.5-Fast": "LTX 2.5 Hızlı",
  "happy-wan": "Happy Wan",
  "kling-4.5-preview": "Kling 4.5",
  "seedance-2.5": "Seedance 2.5",
};

function wan(yerelModel: string): ModelTanimi {
  if (/LTX/i.test(yerelModel)) {
    return difuzyon({
      tur: "ltx", ad: VIDEO_MODELI_ADI["LTX-2.5-Fast"], alt: "Video modeli · bu bilgisayarın ekran kartı",
      kodlayici: "4 bit, ekran kartında", ana: "LTX dönüştürücü · 4 bit", zamanlayici: "Damıtılmış, 8 adım", cozucu: "LTX VAE",
      cikti: "video", adimSayisi: 8, ornekleme: [0.15, 0.8], cozme: 0.85,
    });
  }
  const hizli = /^FastWan/i.test(yerelModel);
  return difuzyon({
    tur: "wan", ad: VIDEO_MODELI_ADI[hizli ? "FastWan2.2-TI2V-5B" : "Wan2.2-TI2V-5B"], alt: "Video modeli · bu bilgisayarın ekran kartı",
    kodlayici: "T5 (UMT5) · işlemcide", ana: hizli ? "Wan 2.2 · 5 milyar parametre, damıtılmış" : "Wan 2.2 · 5 milyar parametre",
    zamanlayici: hizli ? "UniPC, 4 adım" : "UniPC, 30 adım", cozucu: "Wan 2.2 VAE",
    cikti: "video", adimSayisi: hizli ? 4 : 30, ornekleme: [0.15, 0.7], cozme: 0.85,
  });
}

const higgsfield = (model: string) =>
  uzak({
    tur: "higgsfield", ad: VIDEO_MODELI_ADI[model] ?? model, alt: "Video modeli · Higgsfield (kendi hesabınız)",
    servis: "Higgsfield", servisAlt: "Kendi API hesabınız", cikti: "video", esikler: [0.2, 0.3, 0.7, 0.95],
  });

const ZEROGPU = uzak({
  tur: "zerogpu", ad: "Wan (uzak)", alt: "Video modeli · bulut yedeği",
  servis: "ZeroGPU", servisAlt: "Hugging Face Space", cikti: "video", esikler: [0.15, 0.2, 0.8, 0.95],
});

const ZIMAGE = difuzyon({
  tur: "zimage", ad: "Z-Image Turbo", alt: "Görsel modeli · bu bilgisayarın ekran kartı",
  kodlayici: "Dil modeli tabanlı", ana: "Z-Image · 6 milyar parametre", zamanlayici: "Akış eşleme, 9 adım", cozucu: "VAE",
  cikti: "gorsel", adimSayisi: 9, ornekleme: [0.15, 0.75], cozme: 0.9,
});

const FLUX = uzak({
  tur: "flux", ad: "FLUX.1 schnell", alt: "Görsel modeli · Cloudflare (bulut yedeği)",
  servis: "Cloudflare", servisAlt: "Workers AI", cikti: "gorsel", esikler: [0.05, 0.1, 0.75, 0.9],
});

/** Sahneyi üreten araçlar. */
export const SAHNE_ARACLARI = ["wan-uret", "gorsel-uret", "threejs-render"];

/**
 * Sahnenin modeli: bitmiş sahnede aracın yazdığı üretici (ör. Higgsfield yerine yerel modele dönüldüyse
 * yereldir), yoksa ayarlar. Araç bilinmiyorsa ayarlardaki video modeli gösterilir.
 */
export function modelTanimi(arac: string | null | undefined, ayarlar: any, uretici?: string): ModelTanimi {
  if (arac === "threejs-render") return THREEJS;
  if (arac === "gorsel-uret") {
    if (uretici) return /cloudflare|flux/i.test(uretici) ? FLUX : ZIMAGE;
    return ayarlar?.gorsel_uret?.mod === "uzak" ? FLUX : ZIMAGE;
  }
  if (uretici) {
    if (/^higgsfield/i.test(uretici)) return higgsfield(uretici.split("/")[1] ?? "");
    if (/zerogpu/i.test(uretici)) return ZEROGPU;
    if (/LTX|Wan/i.test(uretici)) return wan(uretici);
  }
  const w = ayarlar?.wan_uret ?? {};
  if (w.mod === "higgsfield") return higgsfield(w.higgsfield?.model ?? "happy-wan");
  if (w.mod === "uzak") return ZEROGPU;
  return wan(String(w.yerel_model ?? "FastWan2.2-TI2V-5B"));
}

export type IsDurumu = "bekliyor" | "calisiyor" | "tamamlandi" | "hata";

export interface ModelAni {
  durumlar: Record<string, DugumDurumu>;
  isin: [string, string] | null;
  rozet: Record<string, string>;
  /** Şu anki aşama (-1: başlamadı; asamalar.length: bitti). */
  asama: number;
  cumle: string;
}

/** Modelin verilen ilerlemedeki hali. İlerleme bilinmiyorsa (null) ana aşama çalışıyor gösterilir. */
export function modelAni(t: ModelTanimi, durum: IsDurumu, ilerleme: number | null): ModelAni {
  const durumlar = Object.fromEntries(t.kutular.map((x) => [x.id, "sirada"])) as Record<string, DugumDurumu>;
  const rozet: Record<string, string> = {};
  if (durum === "bekliyor") return { durumlar, isin: null, rozet, asama: -1, cumle: "Model sıradaki sahneyi bekliyor" };
  if (durum === "tamamlandi") {
    for (const x of t.kutular) durumlar[x.id] = "tamam";
    return { durumlar, isin: null, rozet, asama: t.asamalar.length, cumle: "Sahne hazır" };
  }
  const anaAsama = t.adimlar?.asama ?? t.yuzde?.asama ?? 1;
  const p = ilerleme;
  let asama = anaAsama;
  if (p !== null) {
    const i = t.asamalar.findIndex((a) => p < a.kadar);
    asama = i === -1 ? t.asamalar.length - 1 : i;
  }
  for (const x of t.kutular) {
    if (x.asama < asama || (x.girdi && x.asama <= asama)) durumlar[x.id] = "tamam";
    else if (x.asama === asama) durumlar[x.id] = durum === "hata" ? "hata" : "calisiyor";
  }
  if (p !== null && t.adimlar && asama === t.adimlar.asama) {
    const { bas, son, sayi, kutu } = t.adimlar;
    const n = Math.min(sayi, Math.max(1, Math.floor(((p - bas) / (son - bas)) * sayi + 1e-9) + 1));
    rozet[kutu] = `Adım ${n}/${sayi}`;
  }
  if (p !== null && t.yuzde && asama === t.yuzde.asama) {
    const { bas, son, kutu } = t.yuzde;
    rozet[kutu] = `%${Math.round(Math.min(1, Math.max(0, (p - bas) / (son - bas))) * 100)}`;
  }
  const a = t.asamalar[asama];
  return { durumlar, isin: durum === "hata" ? null : a.isin, rozet, asama, cumle: durum === "hata" ? "Sahne üretilirken hata oluştu" : a.cumle };
}

export interface SahneIsi {
  arac: string;
  is_id?: string;
  sahne_no?: number;
  baslangic: string;
  bitis?: string;
  durum: IsDurumu;
}

const sahneNo = (o: Olay): number | undefined => {
  const n = Number(o.veri?.sahne_no ?? /sahne (\d+)/i.exec(o.mesaj)?.[1]);
  return Number.isInteger(n) && n > 0 ? n : undefined;
};

/** Olaylardaki sahne işleri (her biri bir araç çağrısı), sırasıyla. Önceki çıktısı kullanılan sahne iş sayılmaz. */
export function sahneIsleri(olaylar: Olay[]): SahneIsi[] {
  const isler: SahneIsi[] = [];
  for (const o of olaylar) {
    const arac = String(o.veri?.arac ?? "");
    const isId = typeof o.veri?.is_id === "string" ? o.veri.is_id : undefined;
    const no = sahneNo(o);
    const bul = () => isler.findLast((i) => i.arac === arac && (isId ? i.is_id === isId : no === undefined || i.sahne_no === no));
    if (SAHNE_ARACLARI.includes(arac) && !o.veri?.onceki_cikti) {
      if (o.tur === "arac_cagrisi") {
        isler.push({ arac, ...(isId ? { is_id: isId } : {}), ...(no ? { sahne_no: no } : {}), baslangic: o.zaman, durum: "calisiyor" });
      } else if (o.tur === "arac_sonucu") {
        const is = bul();
        if (is) Object.assign(is, { bitis: o.zaman, durum: o.veri?.durum === "hata" ? "hata" : "tamamlandi" });
      } else if (o.tur === "hata") {
        const is = bul();
        if (is && is.durum === "calisiyor") Object.assign(is, { bitis: o.zaman, durum: "hata" });
      }
    } else if ((o.tur === "hata" || (o.tur === "adim" && o.veri?.durum === "hata")) && o.adim === "uretim") {
      const is = isler.at(-1);
      if (is?.durum === "calisiyor") Object.assign(is, { bitis: o.zaman, durum: "hata" });
    }
  }
  return isler;
}

/** "Sahne planı: 3 sahne (...)" olayından sahne sayısı. */
export function planliSahneSayisi(olaylar: Olay[]): number | undefined {
  for (let i = olaylar.length - 1; i >= 0; i--) {
    const m = /^Sahne planı: (\d+) sahne/.exec(olaylar[i].mesaj);
    if (m) return Number(m[1]);
  }
  return undefined;
}

/** Model görünümünde kutunun durumuna göre yerini seç: dar alanda dikey yerleşim. */
export const kutuKonumu = (x: ModelKutusu, dar: boolean): Konum => (dar ? x.dikey : x.yatay);
