import { calistir } from "./calistirici";
import { PanelHatasi } from "./hata";
import { onayListesiOku } from "./onay";
import { hesapBagliMi, YAYINLANABILIR } from "./tipler";

/**
 * "Yayınla" / "Yeniden dene": yalnızca durumu onaylandi veya yayin_hatasi olan video için
 * çalıştırıcıya {"tur": "yayin", "video_id": ...} gönderilir; diğer durumlarda istek gönderilmez.
 */
export async function yayinBaslat(videoId: string) {
  const kayit = (await onayListesiOku()).videolar.find((v) => v.video_id === videoId);
  if (!kayit) throw new PanelHatasi("VIDEO_BULUNAMADI", `${videoId} onay listesinde yok.`, 404);
  if (!YAYINLANABILIR.includes(kayit.durum)) {
    throw new PanelHatasi("YAYINLANAMAZ", `${videoId} yayınlanamaz (durum: ${kayit.durum}); yalnızca onaylanan veya yayını hata alan videolar yayınlanır.`, 409);
  }
  if (!hesapBagliMi(kayit)) {
    throw new PanelHatasi("HESAP_YOK", `${videoId} bağlı hesabı olmayan bir içerik alanında; paylaşılmaz, videoyu indirebilirsiniz.`, 409);
  }
  return calistir({ tur: "yayin", video_id: videoId });
}
