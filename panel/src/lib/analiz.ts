import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { calistirmalar } from "./calistirici";
import { jsonOku, veriYolu } from "./dosya";
import { onayListesiOku } from "./onay";
import { ANALIZ_KLASORU, ISTATISTIK_KLASORU, KONU_GECMISI, yapilandirma } from "./yapilandirma";

/** Konu alanı: Bilim'de matematik, robotik, bilim; başka içerik alanlarında kartın konu alanları (kısa ad). */
export type AlanAdi = string;

export interface AnalizGonderi {
  medya_id: string;
  video_id?: string;
  baslik: string;
  alan?: AlanAdi;
  permalink?: string;
  yayin_zamani?: string;
  izlenme: number;
  erisim: number;
  begeni: number;
  yorum: number;
  kaydetme: number;
  paylasim: number;
  etkilesim: number;
  /** Yüzde olarak etkileşim oranı (ör. 0.61 -> %0,61). */
  etkilesim_orani: number;
  one_cikan?: string;
}

export interface AlanPerformansi {
  alan: AlanAdi;
  gonderi_sayisi: number;
  toplam_izlenme: number;
  ort_izlenme: number;
  toplam_erisim: number;
  toplam_etkilesim: number;
  etkilesim_orani: number;
}

export interface OneCikanKayit {
  medya_id: string;
  neden: string;
  baslik?: string;
  alan?: AlanAdi;
  permalink?: string;
  izlenme?: number;
}

export interface KonuOnerisi {
  /** İçerik alanı (yoksa Bilim). */
  icerik_alani?: string;
  alan: AlanAdi;
  oneri: string;
  gerekce: string;
}

export interface AnalizRaporuDetay {
  dosya: string;
  tarih: string;
  rapor_zamani: string;
  donem: string;
  ozet: string;
  one_cikanlar: OneCikanKayit[];
  konu_onerileri: KonuOnerisi[];
}

export interface AnalizRaporOzeti {
  dosya: string;
  tarih: string;
  rapor_zamani: string;
  donem: string;
  ozet: string;
  one_cikan_sayisi: number;
  oneri_sayisi: number;
}

export interface AnalizVerisi {
  guncelleme_zamani: string;
  istatistik_dosyasi?: string;
  istatistik_zamani?: string;
  toplam: {
    gonderi_sayisi: number;
    izlenme: number;
    erisim: number;
    begeni: number;
    yorum: number;
    kaydetme: number;
    paylasim: number;
    etkilesim: number;
    etkilesim_orani: number;
  };
  gonderiler: AnalizGonderi[];
  alan_ozeti: AlanPerformansi[];
  son_rapor: AnalizRaporuDetay | null;
  raporlar: AnalizRaporOzeti[];
  /** Süren veya sırada bekleyen analiz; analiz video üretimiyle aynı sırada yürür. */
  aktif_analiz: { calistirma_id: string; baslangic: string; durum: "calisiyor" | "sirada" } | null;
  son_analiz_calistirma: { calistirma_id: string; durum: string; bitis?: string } | null;
}

/** Bilim'in konu alanları her zaman özette görünür; başka alanların konu alanları gönderisi varsa eklenir. */
const ALANLAR: AlanAdi[] = ["matematik", "robotik", "bilim"];

function sayi(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
}

function oranYuzde(etkilesim: number, erisim: number, izlenme: number): number {
  const taban = erisim > 0 ? erisim : izlenme;
  if (taban <= 0) return 0;
  return Number(((etkilesim / taban) * 100).toFixed(2));
}

const KISA_AD = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function gecerliAlan(v: unknown): AlanAdi | undefined {
  return typeof v === "string" && v.length <= 30 && KISA_AD.test(v) ? v : undefined;
}

async function jsonDosyalariSirali(goreliKlasor: string): Promise<{ ad: string; goreli: string; tam: string }[]> {
  const klasor = veriYolu(yapilandirma().calismaDizini, goreliKlasor);
  if (!klasor) return [];
  const adlar = await readdir(klasor).catch(() => []);
  return adlar
    .filter((a) => a.endsWith(".json") && !a.startsWith("."))
    .sort()
    .reverse()
    .map((ad) => ({ ad, goreli: `${goreliKlasor}/${ad}`, tam: join(klasor, ad) }));
}

export async function analizVerisi(): Promise<AnalizVerisi> {
  const kok = yapilandirma().calismaDizini;
  const [analizDosyalari, istatistikDosyalari, onaySonuc, konuGecmisi, calistirmaSonuc] = await Promise.all([
    jsonDosyalariSirali(ANALIZ_KLASORU),
    jsonDosyalariSirali(ISTATISTIK_KLASORU),
    onayListesiOku().catch(() => ({ videolar: [] })),
    (async () => {
      const yol = veriYolu(kok, KONU_GECMISI);
      return yol ? jsonOku<{ konular?: any[] }>(yol).catch(() => ({ konular: [] })) : { konular: [] };
    })(),
    calistirmalar().catch(() => ({ liste: [], calistirici: { erisilebilir: false } })),
  ]);

  // video_id -> alan ve baslik -> alan eşleşmesi
  const videoAlan = new Map<string, AlanAdi>();
  const baslikAlan = new Map<string, AlanAdi>();
  for (const k of Array.isArray(konuGecmisi?.konular) ? konuGecmisi.konular : []) {
    const alan = gecerliAlan(k?.alan);
    if (!alan) continue;
    if (typeof k?.video_id === "string") videoAlan.set(k.video_id, alan);
    if (typeof k?.baslik === "string") baslikAlan.set(k.baslik.trim().toLowerCase(), alan);
  }

  // medya_id -> onay kaydı
  const medyaBilgi = new Map<string, { video_id: string; baslik: string; alan?: AlanAdi; permalink?: string; zaman?: string }>();
  for (const v of onaySonuc.videolar ?? []) {
    const mid = v.yayin?.medya_id;
    if (!mid) continue;
    const alan = videoAlan.get(v.video_id) ?? baslikAlan.get(v.baslik.trim().toLowerCase());
    medyaBilgi.set(mid, {
      video_id: v.video_id,
      baslik: v.baslik,
      alan,
      permalink: v.yayin?.permalink,
      zaman: v.yayin?.zaman,
    });
  }

  // Tüm geçerli analiz raporlarını oku (en yeniden eskiye)
  const raporlarTam: AnalizRaporuDetay[] = [];
  for (const d of analizDosyalari) {
    const ham = await jsonOku<any>(d.tam).catch(() => null);
    if (!ham || typeof ham.ozet !== "string" || typeof ham.rapor_zamani !== "string") continue;
    const tarih = d.ad.replace(/\.json$/, "");
    const one_cikanlar: OneCikanKayit[] = Array.isArray(ham.one_cikanlar)
      ? ham.one_cikanlar
          .filter((o: any) => o && typeof o.medya_id === "string" && typeof o.neden === "string")
          .map((o: any) => {
            const b = medyaBilgi.get(o.medya_id);
            return {
              medya_id: o.medya_id,
              neden: o.neden,
              baslik: b?.baslik,
              alan: b?.alan,
              permalink: b?.permalink,
            };
          })
      : [];
    const konu_onerileri: KonuOnerisi[] = Array.isArray(ham.konu_onerileri)
      ? ham.konu_onerileri
          .filter((o: any) => o && gecerliAlan(o.alan) && typeof o.oneri === "string" && typeof o.gerekce === "string")
          .map((o: any) => ({
            ...(gecerliAlan(o.icerik_alani) && o.icerik_alani !== "bilim" ? { icerik_alani: o.icerik_alani } : {}),
            alan: o.alan as AlanAdi,
            oneri: o.oneri,
            gerekce: o.gerekce,
          }))
      : [];
    raporlarTam.push({
      dosya: d.goreli,
      tarih,
      rapor_zamani: ham.rapor_zamani,
      donem: String(ham.donem ?? tarih),
      ozet: ham.ozet,
      one_cikanlar,
      konu_onerileri,
    });
  }

  const sonRapor = raporlarTam[0] ?? null;
  const oneCikanMap = new Map<string, string>();
  for (const o of sonRapor?.one_cikanlar ?? []) oneCikanMap.set(o.medya_id, o.neden);

  // En güncel istatistik dosyasını oku
  let istatistikDosyasi: string | undefined;
  let istatistikZamani: string | undefined;
  const gonderiler: AnalizGonderi[] = [];
  for (const d of istatistikDosyalari) {
    const ham = await jsonOku<any>(d.tam).catch(() => null);
    if (!ham || !Array.isArray(ham.gonderiler)) continue;
    istatistikDosyasi = d.goreli;
    istatistikZamani = typeof ham.toplama_zamani === "string" ? ham.toplama_zamani : undefined;
    for (const g of ham.gonderiler) {
      if (!g || typeof g.medya_id !== "string") continue;
      const b = medyaBilgi.get(g.medya_id);
      const izlenme = sayi(g.izlenme);
      const erisim = sayi(g.erisim);
      const begeni = sayi(g.begeni);
      const yorum = sayi(g.yorum);
      const kaydetme = sayi(g.kaydetme);
      const paylasim = sayi(g.paylasim);
      const etkilesim = begeni + yorum + kaydetme + paylasim;
      gonderiler.push({
        medya_id: g.medya_id,
        video_id: b?.video_id,
        baslik: b?.baslik ?? "Başlığı bilinmeyen video",
        alan: b?.alan,
        permalink: typeof g.permalink === "string" && g.permalink ? g.permalink : b?.permalink,
        yayin_zamani: typeof g.yayin_zamani === "string" ? g.yayin_zamani : b?.zaman,
        izlenme,
        erisim,
        begeni,
        yorum,
        kaydetme,
        paylasim,
        etkilesim,
        etkilesim_orani: oranYuzde(etkilesim, erisim, izlenme),
        one_cikan: oneCikanMap.get(g.medya_id),
      });
    }
    break;
  }

  gonderiler.sort((a, b) => b.izlenme - a.izlenme || b.etkilesim - a.etkilesim);

  // Öne çıkanlara izlenme sayısını ekle
  if (sonRapor) {
    const izlenmeMap = new Map(gonderiler.map((g) => [g.medya_id, g.izlenme]));
    for (const o of sonRapor.one_cikanlar) {
      if (izlenmeMap.has(o.medya_id)) o.izlenme = izlenmeMap.get(o.medya_id);
    }
  }

  // Toplam özet
  const toplamIzlenme = gonderiler.reduce((t, g) => t + g.izlenme, 0);
  const toplamErisim = gonderiler.reduce((t, g) => t + g.erisim, 0);
  const toplamBegeni = gonderiler.reduce((t, g) => t + g.begeni, 0);
  const toplamYorum = gonderiler.reduce((t, g) => t + g.yorum, 0);
  const toplamKaydetme = gonderiler.reduce((t, g) => t + g.kaydetme, 0);
  const toplamPaylasim = gonderiler.reduce((t, g) => t + g.paylasim, 0);
  const toplamEtkilesim = toplamBegeni + toplamYorum + toplamKaydetme + toplamPaylasim;

  // Alan bazlı özet
  const tumAlanlar = [...new Set([...ALANLAR, ...gonderiler.map((g) => g.alan).filter((a): a is AlanAdi => Boolean(a))])];
  const alan_ozeti: AlanPerformansi[] = tumAlanlar.map((alan) => {
    const liste = gonderiler.filter((g) => g.alan === alan);
    const iz = liste.reduce((t, g) => t + g.izlenme, 0);
    const er = liste.reduce((t, g) => t + g.erisim, 0);
    const et = liste.reduce((t, g) => t + g.etkilesim, 0);
    return {
      alan,
      gonderi_sayisi: liste.length,
      toplam_izlenme: iz,
      ort_izlenme: liste.length > 0 ? Math.round(iz / liste.length) : 0,
      toplam_erisim: er,
      toplam_etkilesim: et,
      etkilesim_orani: oranYuzde(et, er, iz),
    };
  });

  // Aktif ve son analiz çalıştırması
  const analizCalistirmalari = (calistirmaSonuc.liste ?? []).filter((c) => c.tur === "analiz");
  const aktif = analizCalistirmalari.find((c) => c.durum === "calisiyor") ?? analizCalistirmalari.find((c) => c.durum === "sirada") ?? null;
  const sonCal = analizCalistirmalari[0] ?? null;

  return {
    guncelleme_zamani: new Date().toISOString(),
    istatistik_dosyasi: istatistikDosyasi,
    istatistik_zamani: istatistikZamani,
    toplam: {
      gonderi_sayisi: gonderiler.length,
      izlenme: toplamIzlenme,
      erisim: toplamErisim,
      begeni: toplamBegeni,
      yorum: toplamYorum,
      kaydetme: toplamKaydetme,
      paylasim: toplamPaylasim,
      etkilesim: toplamEtkilesim,
      etkilesim_orani: oranYuzde(toplamEtkilesim, toplamErisim, toplamIzlenme),
    },
    gonderiler,
    alan_ozeti,
    son_rapor: sonRapor,
    raporlar: raporlarTam.map((r) => ({
      dosya: r.dosya,
      tarih: r.tarih,
      rapor_zamani: r.rapor_zamani,
      donem: r.donem,
      ozet: r.ozet,
      one_cikan_sayisi: r.one_cikanlar.length,
      oneri_sayisi: r.konu_onerileri.length,
    })),
    aktif_analiz: aktif ? { calistirma_id: aktif.calistirma_id, baslangic: aktif.baslangic, durum: aktif.durum === "sirada" ? "sirada" : "calisiyor" } : null,
    son_analiz_calistirma: sonCal ? { calistirma_id: sonCal.calistirma_id, durum: sonCal.durum, bitis: sonCal.bitis } : null,
  };
}
