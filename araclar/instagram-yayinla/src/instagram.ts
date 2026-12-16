import { readFile } from "node:fs/promises";
import { AracHatasi } from "./hatalar.js";

/** Doğrudan (resumable) yüklemenin tek izinli adresi; anahtar başka bir adrese gönderilmez. */
export const RUPLOAD_URL = "https://rupload.facebook.com";

/**
 * Videonun Instagram'a ulaşma yolu:
 * - `dosya`: video baytları rupload.facebook.com'a doğrudan yüklenir (upload_type=resumable; herkese açık adres gerekmez),
 * - `url`: Instagram videoyu verilen herkese açık adresten (tünel) kendisi indirir (video_url).
 */
export type VideoKaynagi = { tur: "dosya"; videoYolu: string } | { tur: "url"; videoUrl: string };

export interface IstemciAyari {
  token: string;
  /** Ör. https://graph.facebook.com (sistem kullanıcısı anahtarı bu adreste çalışır). */
  graphUrl: string;
  /** Ör. v27.0 */
  surum: string;
  fetch: typeof fetch;
  bekle: (ms: number) => Promise<void>;
  /** Konteyner durumunu sorma aralığı ve en fazla bekleme */
  durumAraligiMs: number;
  durumSuresiMs: number;
  kayit: (bilgi: object, mesaj: string) => void;
}

/** POST /{ig-user-id}/media parametreleri (video_url hariç). */
export type ReelsParametreleri = Record<string, string>;

interface GraphHatasi {
  message?: string;
  code?: number;
  error_subcode?: number;
  error_user_msg?: string;
}

class GraphCevapHatasi extends Error {
  constructor(readonly hata: GraphHatasi) {
    super(hata.message ?? "Graph API hatası");
  }
}

/** Instagram'ın istek sınırı hata kodları (Graph API: 4, 17, 32, 613; yayın sınırı: 9 / 2207042). */
const SINIR_KODLARI = new Set([4, 17, 32, 613]);

export class InstagramIstemcisi {
  constructor(private readonly a: IstemciAyari) {}

  /** Anahtar URL'ye ve gövdeye değil Authorization başlığına konur; böylece hiçbir kayıtta görünmez. */
  private async istek(yontem: "GET" | "POST", yol: string, parametre: Record<string, string>): Promise<any> {
    const taban = `${this.a.graphUrl.replace(/\/$/, "")}/${this.a.surum}/${yol}`;
    const basliklar: Record<string, string> = { Authorization: `Bearer ${this.a.token}` };
    let url = taban;
    let govde: string | undefined;
    if (yontem === "GET") url += `?${new URLSearchParams(parametre)}`;
    else {
      govde = new URLSearchParams(parametre).toString();
      basliklar["content-type"] = "application/x-www-form-urlencoded";
    }
    let yanit: Response;
    try {
      yanit = await this.a.fetch(url, { method: yontem, headers: basliklar, body: govde, signal: AbortSignal.timeout(60_000) });
    } catch (e: any) {
      throw new AracHatasi("BAGLANTI_HATASI", `Instagram'a ulaşılamadı: ${e?.cause?.code ?? e?.name ?? "bilinmeyen"}`);
    }
    const cevap: any = await yanit.json().catch(() => ({}));
    if (!yanit.ok || cevap?.error) throw new GraphCevapHatasi(cevap?.error ?? { message: `HTTP ${yanit.status}` });
    return cevap;
  }

  /** Graph hatasını aracın hata koduna çevirir (mesajda anahtar yoktur). */
  private cevir(e: unknown, adim: string): never {
    if (e instanceof AracHatasi) throw e;
    const h = e instanceof GraphCevapHatasi ? e.hata : { message: String(e) };
    const ayrinti = [h.message, h.error_user_msg].filter(Boolean).join(" — ");
    if (h.code === 190) throw new AracHatasi("ANAHTAR_GECERSIZ", `Erişim anahtarı geçersiz veya süresi dolmuş: ${ayrinti}`);
    if (h.code === 10 || h.code === 200) throw new AracHatasi("YETKI_YOK", `${adim}: izin yok (instagram_content_publish?): ${ayrinti}`);
    if ((h.code !== undefined && SINIR_KODLARI.has(h.code)) || h.error_subcode === 2207042) {
      throw new AracHatasi("PAYLASIM_SINIRI", `${adim}: Instagram istek/paylaşım sınırı aşıldı (kod ${h.code}): ${ayrinti}`);
    }
    const kod = `kod ${h.code ?? "?"}${h.error_subcode ? `/${h.error_subcode}` : ""}`;
    throw new AracHatasi("INSTAGRAM_HATASI", `${adim}: Instagram hatası (${kod}): ${ayrinti}`);
  }

  /**
   * Doğrudan yükleme (resumable upload): video baytları tek istekte rupload.facebook.com'a gönderilir.
   * Anahtar yalnızca `Authorization: OAuth …` başlığındadır ve yalnızca RUPLOAD_URL adresine gider.
   */
  private async dosyaYukle(konteyner: string, uri: unknown, videoYolu: string): Promise<void> {
    const varsayilan = `${RUPLOAD_URL}/ig-api-upload/${this.a.surum}/${encodeURIComponent(konteyner)}`;
    const hedef = typeof uri === "string" && uri ? uri : varsayilan;
    if (!hedef.startsWith(`${RUPLOAD_URL}/`)) {
      throw new AracHatasi("INSTAGRAM_HATASI", "Video yükleme: Instagram beklenmeyen bir yükleme adresi döndürdü; video gönderilmedi.");
    }
    const video = await readFile(videoYolu);
    let yanit: Response;
    try {
      yanit = await this.a.fetch(hedef, {
        method: "POST",
        headers: { Authorization: `OAuth ${this.a.token}`, offset: "0", file_size: String(video.length) },
        body: video,
        signal: AbortSignal.timeout(300_000),
      });
    } catch (e: any) {
      throw new AracHatasi("BAGLANTI_HATASI", `Video Instagram'a yüklenemedi (ağ): ${e?.cause?.code ?? e?.name ?? "bilinmeyen"}`);
    }
    const cevap: any = await yanit.json().catch(() => ({}));
    if (yanit.ok && cevap?.success === true) {
      this.a.kayit({ konteyner, bayt: video.length }, "video Instagram'a doğrudan yüklendi");
      return;
    }
    if (cevap?.error) this.cevir(new GraphCevapHatasi(cevap.error), "Video yükleme");
    const ayrinti = cevap?.debug_info?.message ?? cevap?.message ?? `HTTP ${yanit.status}`;
    throw new AracHatasi("INSTAGRAM_HATASI", `Video yükleme: Instagram videoyu kabul etmedi: ${ayrinti}; yeniden denenebilir.`);
  }

  /**
   * Reels yayını (resmî akış): 1) POST /{ig-user-id}/media (media_type=REELS, caption…; dosya için
   * upload_type=resumable + baytların rupload.facebook.com'a yüklenmesi, url için video_url) → konteyner;
   * 2) GET /{konteyner}?fields=status_code, FINISHED olana kadar; 3) POST /{ig-user-id}/media_publish
   * (creation_id); 4) GET /{medya}?fields=permalink.
   */
  async reelsYayinla(
    kullaniciId: string,
    parametreler: ReelsParametreleri,
    kaynak: VideoKaynagi,
    ilerleme: (oran: number) => void,
  ): Promise<{ medya_id: string; permalink?: string }> {
    const hesap = encodeURIComponent(kullaniciId);
    const ek: Record<string, string> = kaynak.tur === "dosya" ? { upload_type: "resumable" } : { video_url: kaynak.videoUrl };
    let konteyner: string;
    let uri: unknown;
    try {
      const c = await this.istek("POST", `${hesap}/media`, { ...parametreler, ...ek });
      konteyner = String(c.id);
      uri = c.uri;
    } catch (e) {
      this.cevir(e, "Reels konteyneri oluşturma");
    }
    this.a.kayit({ konteyner }, "Instagram konteyneri oluşturuldu");
    if (kaynak.tur === "dosya") await this.dosyaYukle(konteyner, uri, kaynak.videoYolu);
    this.a.kayit({ konteyner }, "Instagram videoyu işliyor");
    ilerleme(0.4);

    const bitis = Date.now() + this.a.durumSuresiMs;
    for (;;) {
      let d: any;
      try {
        d = await this.istek("GET", encodeURIComponent(konteyner), { fields: "status_code,status" });
      } catch (e) {
        this.cevir(e, "Konteyner durumu");
      }
      if (d.status_code === "FINISHED") break;
      if (d.status_code === "ERROR" || d.status_code === "EXPIRED") {
        throw new AracHatasi(
          "INSTAGRAM_HATASI",
          `Instagram videoyu işleyemedi (status_code: ${d.status_code})${d.status ? `: ${d.status}` : ""}; yeniden denenebilir.`,
        );
      }
      if (Date.now() >= bitis) {
        throw new AracHatasi("INSTAGRAM_ZAMAN_ASIMI", `Instagram videoyu ${Math.round(this.a.durumSuresiMs / 1000)} sn içinde işlemedi (son durum: ${d.status_code ?? "?"}).`);
      }
      await this.a.bekle(this.a.durumAraligiMs);
    }
    ilerleme(0.7);

    let medyaId: string;
    try {
      medyaId = String((await this.istek("POST", `${hesap}/media_publish`, { creation_id: konteyner })).id);
    } catch (e) {
      this.cevir(e, "Yayınlama (media_publish)");
    }
    this.a.kayit({ medya_id: medyaId }, "Reels yayınlandı");
    ilerleme(0.85);

    // Gönderi yayınlandı; bağlantı alınamazsa yayın yine başarılıdır (permalink şemada isteğe bağlı).
    try {
      const m = await this.istek("GET", encodeURIComponent(medyaId), { fields: "permalink" });
      if (typeof m.permalink === "string" && m.permalink) return { medya_id: medyaId, permalink: m.permalink };
    } catch (e: any) {
      this.a.kayit({ medya_id: medyaId, hata: e?.message }, "permalink alınamadı");
    }
    return { medya_id: medyaId };
  }
}
