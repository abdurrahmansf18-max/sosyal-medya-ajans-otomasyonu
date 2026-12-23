import { ADIM_DUGUMU, istatistikOlayiMi, olayDugumu, type DugumId } from "./canli";
import { ADIM_ADI, type Adim, type CalistirmaDurumu, type Olay } from "./tipler";
import type { UrunOzeti } from "./urun";

export interface Hareket {
  id: string;
  hal: "suruyor" | "tamam" | "karar" | "uyari" | "hata";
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

/** Ekipten birinin bilmesi gereken uyarı; ajanların kendi çözdüğü araç hataları ve sistem notları değil. */
function uyariHareketi(o: Olay): Pick<Hareket, "baslik" | "ayrinti"> | null {
  const limit = o.veri?.limit as { status?: string } | undefined;
  if (limit) return { baslik: limit.status === "rejected" ? "Claude kullanım limiti doldu" : "Claude kullanım limitine yaklaşıldı" };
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
    liste.push({
      id: `adim-${a.ad}`,
      hal: suruyor ? "suruyor" : a.durum === "hata" ? "hata" : "tamam",
      dugum: sayilarAliniyor ? "instagram" : (ADIM_DUGUMU[a.ad] ?? "sef"),
      baslik: suruyor ? suren : a.durum === "hata" ? `${ADIM_ADI[a.ad] ?? a.ad} tamamlanamadı` : biten,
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
      if (calistirma.hata && !liste.some((h) => h.hal === "hata")) {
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
