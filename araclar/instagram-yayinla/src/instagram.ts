import { AracHatasi } from "./hatalar.js";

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
   * Reels yayını (resmî akış): 1) POST /{ig-user-id}/media (media_type=REELS, video_url, caption…)
   * → konteyner; 2) GET /{konteyner}?fields=status_code, FINISHED olana kadar; 3) POST
   * /{ig-user-id}/media_publish (creation_id); 4) GET /{medya}?fields=permalink.
   */
  async reelsYayinla(
    kullaniciId: string,
    parametreler: ReelsParametreleri,
    videoUrl: string,
    ilerleme: (oran: number) => void,
  ): Promise<{ medya_id: string; permalink?: string }> {
    const hesap = encodeURIComponent(kullaniciId);
    let konteyner: string;
    try {
      konteyner = String((await this.istek("POST", `${hesap}/media`, { ...parametreler, video_url: videoUrl })).id);
    } catch (e) {
      this.cevir(e, "Reels konteyneri oluşturma");
    }
    this.a.kayit({ konteyner }, "Instagram konteyneri oluşturuldu; video işleniyor");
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
