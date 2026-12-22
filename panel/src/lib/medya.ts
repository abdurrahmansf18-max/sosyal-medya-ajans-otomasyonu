import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname } from "node:path";
import { Readable } from "node:stream";
import { PanelHatasi } from "./hata";
import { onayListesiOku, videoYolu } from "./onay";

/**
 * Onay listesindeki videonun dosyasını sunar (video oynatıcı için, aralık/Range destekli).
 * Yalnızca listedeki kaydın kendi video dosyası sunulur; istekte yol alınmaz.
 */
export async function videoYaniti(videoId: string, range: string | null): Promise<Response> {
  const kayit = (await onayListesiOku()).videolar.find((v) => v.video_id === videoId);
  if (!kayit) throw new PanelHatasi("VIDEO_BULUNAMADI", `${videoId} onay listesinde yok.`, 404);
  const yanit = await dosyaYaniti(videoYolu(kayit), range);
  if (!yanit) throw new PanelHatasi("VIDEO_DOSYASI_YOK", `Video bulunamadı: ${kayit.calistirma_klasoru}/${kayit.video_dosyasi}`, 404);
  return yanit;
}

const ICERIK_TURU: Record<string, string> = {
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

export const medyaMi = (yol: string) => extname(yol).toLowerCase() in ICERIK_TURU;

/** Dosyayı aralık (Range) destekli sunar; dosya yoksa veya görüntü/video değilse null. */
export async function dosyaYaniti(yol: string | null, range: string | null): Promise<Response | null> {
  const bilgi = yol && medyaMi(yol) ? await stat(yol).catch(() => null) : null;
  if (!yol || !bilgi?.isFile()) return null;
  const boyut = bilgi.size;
  const tur = ICERIK_TURU[extname(yol).toLowerCase()];
  const m = /^bytes=(\d*)-(\d*)$/.exec(range ?? "");
  if (m && (m[1] || m[2])) {
    let bas = m[1] ? Number(m[1]) : Math.max(0, boyut - Number(m[2]));
    const son = m[1] && m[2] ? Math.min(Number(m[2]), boyut - 1) : boyut - 1;
    if (bas >= boyut || bas > son) return new Response(null, { status: 416, headers: { "content-range": `bytes */${boyut}` } });
    return new Response(Readable.toWeb(createReadStream(yol, { start: bas, end: son })) as ReadableStream, {
      status: 206,
      headers: { "content-type": tur, "content-length": String(son - bas + 1), "content-range": `bytes ${bas}-${son}/${boyut}`, "accept-ranges": "bytes" },
    });
  }
  return new Response(Readable.toWeb(createReadStream(yol)) as ReadableStream, {
    headers: { "content-type": tur, "content-length": String(boyut), "accept-ranges": "bytes" },
  });
}
