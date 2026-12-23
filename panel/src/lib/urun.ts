import { calistirmaKlasoru, durumDosyadan } from "./calistirici";
import { dosyaVarMi, jsonOku, klasorIcinde } from "./dosya";
import { PanelHatasi } from "./hata";
import { dosyaYaniti, medyaMi } from "./medya";
import { onayListesiOku, videoYolu } from "./onay";
import { kaliteOzeti, type KaliteOzeti } from "./kalite";

export interface UrunSahnesi {
  no: number;
  sure?: number;
  arac?: string;
  /** Sahneyi gerçekte üreten model (aracın sonuç dosyasından; ör. Higgsfield yerine yerel modele dönüldüyse). */
  uretici?: string;
  metin?: string;
  /** Sahnenin görüntüsü hazırsa adresi ve türü. */
  medya?: { url: string; tur: "video" | "gorsel" };
}

/** Bir çalıştırmanın o ana kadar ürettikleri (canlı gösterim ve Özet için). */
export interface UrunOzeti {
  baslik?: string;
  alan?: string;
  neden_secildi?: string;
  sahneler: UrunSahnesi[];
  /** Kurgusu bitmiş videonun adresi. */
  video_url?: string;
  /** Bitmiş videonun kalite kontrolü (`kalite-raporu.json`); kurgu bitmemişse yok. */
  kalite?: KaliteOzeti;
}

/** Kurgunun çalıştırma klasörüne yazdığı video (sozlesme/README.md → "Veri klasörü"). */
const SON_VIDEO = "son-video.mp4";

const VIDEO = /\.(mp4|mov|webm)$/i;

async function oku(id: string, dosya: string): Promise<any> {
  const klasor = calistirmaKlasoru(id);
  const yol = klasor && klasorIcinde(klasor, dosya);
  return yol ? jsonOku(yol).catch(() => null) : null;
}

/** Sahne planındaki dosya; plan çalıştırma klasörünün dışını veya görüntü olmayan bir dosyayı gösteremez. */
async function sahneDosyasi(id: string, plan: any, no: number): Promise<string | null> {
  const klasor = calistirmaKlasoru(id);
  const goreli = plan?.sahneler?.find((s: any) => s?.sahne_no === no)?.cikti_dosyasi;
  if (!klasor || typeof goreli !== "string" || !medyaMi(goreli)) return null;
  const yol = klasorIcinde(klasor, goreli);
  return yol && (await dosyaVarMi(yol)) ? yol : null;
}

export async function urunOzeti(id: string): Promise<UrunOzeti> {
  const durum = await durumDosyadan(id);
  if (!durum) throw new PanelHatasi("CALISTIRMA_BULUNAMADI", `Çalıştırma bulunamadı: ${id}`, 404);
  const [konu, senaryo, plan, onay] = await Promise.all([
    oku(id, "konu.json"),
    oku(id, "senaryo.json"),
    oku(id, "sahne-plani.json"),
    onayListesiOku().catch(() => ({ videolar: [] })),
  ]);
  // Yayın çalıştırmasının kendi klasöründe konu ve video yoktur; ilgili videonun onay kaydından alınır.
  const kayit = durum.video_id ? onay.videolar.find((v) => v.video_id === durum.video_id) : undefined;
  const video = kayit && videoYolu(kayit);
  const planli: any[] = Array.isArray(plan?.sahneler) ? plan.sahneler : Array.isArray(senaryo?.sahneler) ? senaryo.sahneler : [];

  const sahneler = await Promise.all(
    planli
      .filter((s) => Number.isInteger(s?.sahne_no))
      .map(async (s): Promise<UrunSahnesi> => {
        const yol = await sahneDosyasi(id, plan, s.sahne_no);
        // Araç, sahnenin yanına sonucunu yazar (ör. sahneler/1.mp4.json → uretici).
        const sonuc = yol ? await jsonOku(`${yol}.json`).catch(() => null) : null;
        return {
          no: s.sahne_no,
          sure: typeof s.sure === "number" ? s.sure : undefined,
          arac: typeof s.arac === "string" ? s.arac : undefined,
          uretici: typeof sonuc?.uretici === "string" ? sonuc.uretici : undefined,
          metin: senaryo?.sahneler?.find((x: any) => x?.sahne_no === s.sahne_no)?.seslendirme_metni,
          medya: yol ? { url: `/api/calistirmalar/${id}/sahne/${s.sahne_no}`, tur: VIDEO.test(yol) ? "video" : "gorsel" } : undefined,
        };
      }),
  );

  // Onaya gitmemiş video (ör. kalite kontrolünden geçmedi) onay listesinde yoktur; kendi klasöründen sunulur ki
  // kullanıcı neden geçmediğini görebilsin.
  const video_url =
    kayit && video && (await dosyaVarMi(video))
      ? `/api/video/${encodeURIComponent(kayit.video_id)}`
      : !kayit && durum.durum === "hata" && (await calistirmaVideosu(id))
        ? `/api/calistirmalar/${id}/video`
        : undefined;
  const kalite = durum.tur === "icerik" ? await kaliteOzeti(calistirmaKlasoru(id)) : undefined;

  return {
    baslik: konu?.baslik ?? senaryo?.baslik ?? kayit?.baslik,
    alan: konu?.alan,
    neden_secildi: konu?.neden_secildi,
    sahneler,
    video_url,
    ...(kalite ? { kalite } : {}),
  };
}

/** Çalıştırmanın kendi klasöründeki bitmiş video; yoksa null. */
async function calistirmaVideosu(id: string): Promise<string | null> {
  const klasor = calistirmaKlasoru(id);
  const yol = klasor && klasorIcinde(klasor, SON_VIDEO);
  return yol && (await dosyaVarMi(yol)) ? yol : null;
}

/**
 * Onaya gitmeden yarıda kalan çalıştırmanın videosu (aralık destekli). Onay listesindeki video kendi ucundan
 * (`/api/video/...`) sunulur; bu uç yalnızca hata ile bitmiş ve onay kaydı olmayan çalıştırmanın videosunu verir.
 */
export async function calistirmaVideoYaniti(id: string, range: string | null): Promise<Response> {
  const durum = await durumDosyadan(id);
  const kayitli = durum?.video_id && (await onayListesiOku().catch(() => ({ videolar: [] }))).videolar.some((v) => v.video_id === durum.video_id);
  const yanit = durum?.durum === "hata" && !kayitli ? await dosyaYaniti(await calistirmaVideosu(id), range) : null;
  if (!yanit) throw new PanelHatasi("VIDEO_DOSYASI_YOK", `${id} çalıştırmasının onaya gitmemiş bir videosu yok.`, 404);
  return yanit;
}

export async function sahneYaniti(id: string, no: number, range: string | null): Promise<Response> {
  const yanit = await dosyaYaniti(await sahneDosyasi(id, await oku(id, "sahne-plani.json"), no), range);
  if (!yanit) throw new PanelHatasi("SAHNE_BULUNAMADI", `${id} çalıştırmasında ${no}. sahnenin görüntüsü yok.`, 404);
  return yanit;
}
