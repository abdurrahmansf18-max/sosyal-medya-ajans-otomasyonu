import { ADIM_DUGUMU, istatistikOlayiMi, olayDugumu, type DugumId } from "./canli";
import { saatte } from "./liste";
import { ADIM_ADI, CLAUDE_SINIRI, KULLANICI_IPTAL, type Adim, type CalistirmaDurumu, type Olay } from "./tipler";
import type { UrunOzeti } from "./urun";

export interface Hareket {
  id: string;
  /** sira: önceki iş bitene kadar sırada bekliyor. */
  hal: "suruyor" | "tamam" | "karar" | "uyari" | "hata" | "sira";
  dugum: DugumId;
  baslik: string;
  ayrinti?: string;
  /** Sürüyorsa başladığı, bittiyse bittiği an. */
  zaman: string;
  /** Biten işin başladığı an (süre için). */
  baslangic?: string;
}

/** Adım sürerken ve bitince görünen başlık. */
const ADIM_BASLIGI: Record<string, [string, string]> = {
  konu: ["Konu seçiliyor", "Konu seçildi"],
  senaryo: ["Metin yazılıyor", "Metin yazıldı"],
  dogrulama: ["Bilgiler denetleniyor", "Bilgiler doğrulandı"],
  sahne_plani: ["Sahneler planlanıyor", "Sahneler planlandı"],
  uretim: ["Sahneler üretiliyor", "Sahneler üretildi"],
  seslendirme: ["Metin seslendiriliyor", "Ses hazır"],
  kurgu: ["Video birleştiriliyor", "Video birleştirildi"],
  onaya_sunma: ["Video onaya hazırlanıyor", "Video onaya sunuldu"],
  yayin: ["Instagram'da paylaşılıyor", "Instagram'da paylaşıldı"],
  analiz: ["İzlenmeler yorumlanıyor", "İzlenmeler yorumlandı"],
};
const ISTATISTIK_BASLIGI: [string, string] = ["İzlenme sayıları Instagram'dan alınıyor", "İzlenme sayıları alındı"];
/** Kendi adımı olmayan ajanlar; işleri olaylardan okunur. */
const ADIMSIZ_AJAN: Record<string, [string, string]> = {
  threejs: ["Animasyon kodlanıyor", "Animasyon kodu hazır"],
  yayin: ["Paylaşım metni yazılıyor", "Paylaşım metni hazır"],
};
const KARAR_BASLIGI: Record<string, string> = {
  "yeniden-dene": "Şef yeniden deniyor",
  "geri-gonder": "Şef işi geri gönderdi",
  "talep-kabul": "Şef isteği kabul etti",
  "talep-red": "Şef isteği reddetti",
  atla: "Şef bu işi atladı",
  bitir: "Şef üretimi bitirdi",
};

/** İzlenen anda hazır olan sahne sayısı. Geri sarılınca, o ana kadar gelen araç sonuçlarından bulunur. */
export function hazirSahneSayisi(urun: UrunOzeti | null, adimlar: Adim[], olaylar: Olay[], sonda: boolean): number {
  const cizilmis = urun?.sahneler.filter((s) => s.medya).length ?? 0;
  const uretim = adimlar.find((a) => a.ad === "uretim")?.durum;
  if (sonda || uretim === "tamamlandi") return cizilmis;
  if (uretim !== "calisiyor") return 0;
  return Math.min(cizilmis, olaylar.filter((o) => o.tur === "arac_sonucu" && o.adim === "uretim").length);
}

function adimAyrintisi(a: Adim, urun: UrunOzeti | null, hazirSahne: number): string | undefined {
  if (a.durum === "hata") return a.hata?.mesaj;
  const sahne = urun?.sahneler.length ?? 0;
  if (a.ad === "uretim" && sahne > 0) {
    return a.durum === "calisiyor" ? `${sahne} sahneden ${hazirSahne} tanesi hazır` : `${sahne} sahne`;
  }
  if (a.durum !== "tamamlandi") return undefined;
  if (a.ad === "konu") return urun?.baslik;
  if (a.ad === "sahne_plani" && sahne > 0) return `${sahne} sahne`;
  return undefined;
}

const SINIR_BASLIGI = "Claude kullanım sınırı doldu";

/** "Claude kullanım sınırı doldu; 14:50'de açılıyor. …" → kalın başlıktan sonraki kısım ("14:50'de açılıyor. …"). */
export function sinirAyrintisi(mesaj: string): string {
  const geri = mesaj.replace(/^Claude kullanım sınırı doldu[;.]?\s*/, "");
  return geri.charAt(0).toLocaleUpperCase("tr-TR") + geri.slice(1);
}

/** Ekipten birinin bilmesi gereken uyarı; ajanların kendi çözdüğü araç hataları ve sistem notları değil. */
function uyariHareketi(o: Olay): Pick<Hareket, "baslik" | "ayrinti"> | null {
  const limit = o.veri?.limit as { status?: string } | undefined;
  if (limit) return { baslik: limit.status === "rejected" ? SINIR_BASLIGI : "Claude kullanım sınırına yaklaşıldı" };
  if (o.veri?.izin_reddi || o.veri?.hata === true || o.ajan === "calistirici") return null;
  return { baslik: o.mesaj };
}

/**
 * Canlı gösterimin "Son hareketler" listesi, en yenisi başta. Olay kaydının tamamı değil, izleyen
 * kişiye anlamlı gelen kısmıdır: adımlar, şefin kararları, uyarılar ve hatalar. Dosya yazma, komut
 * çıktısı, oturum bilgisi gibi teknik satırlar çalıştırmanın kendi sayfasında kalır.
 */
export function hareketleriKur({
  calistirma,
  adimlar,
  olaylar,
  urun,
  hazirSahne,
}: {
  calistirma: Pick<CalistirmaDurumu, "hata">;
  adimlar: Adim[];
  olaylar: Olay[];
  urun: UrunOzeti | null;
  hazirSahne: number;
}): Hareket[] {
  const liste: Hareket[] = [];

  for (const a of adimlar) {
    if (!a.baslangic || a.durum === "bekliyor" || a.durum === "atlandi") continue;
    const suruyor = a.durum === "calisiyor";
    // İzlenme analizinin ilk yarısı: sayılar Instagram'dan okunur, ajan henüz yorumlamaya başlamamıştır.
    const sayilarAliniyor = suruyor && a.ad === "analiz" && olaylar.length > 0 && istatistikOlayiMi(olaylar[olaylar.length - 1]);
    const [suren, biten] = sayilarAliniyor ? ISTATISTIK_BASLIGI : (ADIM_BASLIGI[a.ad] ?? [`${a.ad} sürüyor`, `${a.ad} bitti`]);
    // Kullanıcının durdurduğu adım arıza değildir: kırmızı "tamamlanamadı" yerine "durduruldu".
    const durduruldu = a.durum === "hata" && a.hata?.kod === KULLANICI_IPTAL;
    liste.push({
      id: `adim-${a.ad}`,
      hal: suruyor ? "suruyor" : durduruldu ? "uyari" : a.durum === "hata" ? "hata" : "tamam",
      dugum: sayilarAliniyor ? "instagram" : (ADIM_DUGUMU[a.ad] ?? "sef"),
      baslik: suruyor ? suren : durduruldu ? `${ADIM_ADI[a.ad] ?? a.ad} durduruldu` : a.durum === "hata" ? `${ADIM_ADI[a.ad] ?? a.ad} tamamlanamadı` : biten,
      ayrinti: adimAyrintisi(a, urun, hazirSahne),
      zaman: suruyor ? a.baslangic : (a.bitis ?? a.baslangic),
      ...(suruyor ? {} : { baslangic: a.baslangic }),
    });
  }

  const suren = new Map<string, Hareket>();
  olaylar.forEach((o, i) => {
    const id = `olay-${i}`;
    const ajan = String(o.veri?.alt_ajan ?? "");
    if (ajan in ADIMSIZ_AJAN && o.tur === "ajan_mesaji") {
      const acik = suren.get(ajan);
      if (o.ajan !== ajan) {
        const h: Hareket = { id, hal: "suruyor", dugum: ajan as DugumId, baslik: ADIMSIZ_AJAN[ajan][0], zaman: o.zaman };
        suren.set(ajan, h);
        liste.push(h);
      } else if (acik) {
        Object.assign(acik, { hal: "tamam", baslik: ADIMSIZ_AJAN[ajan][1], baslangic: acik.zaman, zaman: o.zaman });
        suren.delete(ajan);
      }
    } else if (typeof o.veri?.karar === "string") {
      const ayrinti = o.mesaj.replace(/^Karar \([^)]*\)(?: \[[^\]]*\])?: /, "");
      liste.push({ id, hal: "karar", dugum: "sef", baslik: KARAR_BASLIGI[o.veri.karar] ?? "Şef karar verdi", ayrinti, zaman: o.zaman });
    } else if (o.tur === "uyari" && typeof o.veri?.sira === "number") {
      // Sıra bilgisi tek satırdır: zamanı ilk sıraya alınmadır; yeniden sıraya alınınca yalnızca ayrıntı değişir,
      // sıra gelince "Sırada bekledi" olur.
      const sira = o.veri.sira;
      const acilis = typeof o.veri.en_erken_baslama === "string" && !Number.isNaN(Date.parse(o.veri.en_erken_baslama)) ? o.veri.en_erken_baslama : undefined;
      const ayrinti = o.mesaj.startsWith("Çalıştırıcı yeniden başladı")
        ? "Çalıştırıcı yeniden başladı; sıradaki yeri korundu."
        : acilis
          ? `${SINIR_BASLIGI}; ${sira > 0 ? `önünde ${sira} iş var, en erken ` : ""}${saatte(acilis, new Date(o.zaman))} başlar.`
          : sira > 0 ? `Önünde ${sira} iş var; önceki bitince kendiliğinden başlar.` : "n8n hazır olunca başlar.";
      const onceki = liste.find((h) => h.hal === "sira");
      if (onceki) onceki.ayrinti = ayrinti;
      else liste.push({ id, hal: "sira", dugum: "orkestrator", baslik: "Sırada bekliyor", ayrinti, zaman: o.zaman });
    } else if (o.tur === "ajan_mesaji" && typeof o.veri?.bekleme_sn === "number") {
      const onceki = liste.find((h) => h.hal === "sira");
      const baslangic = onceki?.zaman ?? new Date(Date.parse(o.zaman) - o.veri.bekleme_sn * 1000).toISOString();
      if (onceki) liste.splice(liste.indexOf(onceki), 1);
      liste.push({ id, hal: "tamam", dugum: "orkestrator", baslik: "Sırada bekledi", ayrinti: "Sıra geldi, üretim başladı.", zaman: o.zaman, baslangic });
    } else if (o.tur === "uyari") {
      const u = uyariHareketi(o);
      const ayni = u && liste.find((h) => h.hal === "uyari" && h.baslik === u.baslik);
      if (ayni) ayni.zaman = o.zaman;
      else if (u) liste.push({ id, hal: "uyari", dugum: olayDugumu(o), ...u, zaman: o.zaman });
    } else if (o.tur === "bitis") {
      // Çalıştırma bitince yarım kalmış ajan işi sürüyor görünmesin.
      for (const h of suren.values()) liste.splice(liste.indexOf(h), 1);
      suren.clear();
      // Adıma bağlı hata zaten o adımın satırında yazar.
      if (calistirma.hata?.kod === CLAUDE_SINIRI) {
        // Sınır uyarısı, yarım kalan adım ve bitiş tek satırdır: neden ve ne olacağı (sınır açılınca bir kez
        // yeniden deneme) sade yazılır.
        const uyari = liste.find((h) => h.hal === "uyari" && h.baslik === SINIR_BASLIGI);
        if (uyari) liste.splice(liste.indexOf(uyari), 1);
        const ayrinti = sinirAyrintisi(calistirma.hata.mesaj);
        const adim = liste.find((h) => h.hal === "hata");
        if (adim) Object.assign(adim, { baslik: SINIR_BASLIGI, ayrinti });
        else liste.push({ id, hal: "hata", dugum: "orkestrator", baslik: SINIR_BASLIGI, ayrinti, zaman: o.zaman });
      } else if (calistirma.hata?.kod === KULLANICI_IPTAL) {
        // Kullanıcının kararı: sıradaki iş "Sıradan çıkarıldı" olur; yürüyen işin durdurulan adımı zaten yazar.
        const sira = liste.find((h) => h.hal === "sira");
        if (sira) Object.assign(sira, { baslik: "Sıradan çıkarıldı", ayrinti: "Hiç başlamadı.", zaman: o.zaman });
        else if (adimlar.every((a) => a.durum === "bekliyor")) {
          liste.push({ id, hal: "sira", dugum: "orkestrator", baslik: "Sıradan çıkarıldı", ayrinti: "Hiç başlamadı.", zaman: o.zaman });
        } else if (!liste.some((h) => h.id.startsWith("adim-") && h.hal === "uyari")) {
          liste.push({ id, hal: "uyari", dugum: "orkestrator", baslik: "Çalıştırma durduruldu", ayrinti: calistirma.hata.mesaj, zaman: o.zaman });
        }
      } else if (calistirma.hata && !liste.some((h) => h.hal === "hata")) {
        liste.push({ id, hal: "hata", dugum: "orkestrator", baslik: "Çalıştırma hata ile bitti", ayrinti: calistirma.hata.mesaj, zaman: o.zaman });
      }
    }
  });

  const oncelik = (h: Hareket) => Number(h.hal === "suruyor");
  return liste
    .map((h, i) => ({ h, i }))
    .sort((a, b) => oncelik(b.h) - oncelik(a.h) || Date.parse(b.h.zaman) - Date.parse(a.h.zaman) || b.i - a.i)
    .map(({ h }) => h);
}
