import { AracHatasi } from "./hatalar.js";

/** istatistik şemasındaki bir gönderi. Instagram'ın vermediği alan yazılmaz (sıfır veya tahmin yok). */
export interface Gonderi {
  medya_id: string;
  permalink?: string;
  yayin_zamani?: string;
  izlenme?: number;
  erisim?: number;
  begeni?: number;
  yorum?: number;
  kaydetme?: number;
  paylasim?: number;
}

export interface IstemciAyari {
  token: string;
  /** Ör. https://graph.facebook.com (sistem kullanıcısı anahtarı bu adreste çalışır). */
  graphUrl: string;
  /** Ör. v27.0 */
  surum: string;
  fetch: typeof fetch;
}

/** Medya nesnesinin alanları → şema alanı. */
const ALANLAR = "id,permalink,timestamp,like_count,comments_count";

/** Insights metrikleri → şema alanı. Her metrik ayrı istenir: medya türünün vermediği metrik tek başına atlanır. */
export const METRIKLER: Record<string, keyof Gonderi> = {
  views: "izlenme",
  reach: "erisim",
  saved: "kaydetme",
  shares: "paylasim",
};

interface GraphHatasi {
  message?: string;
  code?: number;
  error_subcode?: number;
}

class GraphCevapHatasi extends Error {
  constructor(readonly hata: GraphHatasi) {
    super(hata.message ?? "Graph API hatası");
  }
}

export class InstagramIstemcisi {
  constructor(private readonly ayar: IstemciAyari) {}

  /** Anahtar URL'ye değil Authorization başlığına konur; böylece adres kayıtlarında görünmez. */
  private async getir(yol: string, sorgu: Record<string, string>): Promise<any> {
    const url = `${this.ayar.graphUrl.replace(/\/$/, "")}/${this.ayar.surum}/${yol}?${new URLSearchParams(sorgu)}`;
    let yanit: Response;
    try {
      yanit = await this.ayar.fetch(url, { headers: { Authorization: `Bearer ${this.ayar.token}` } });
    } catch (e: any) {
      throw new AracHatasi("BAGLANTI_HATASI", `Instagram'a ulaşılamadı: ${e?.cause?.code ?? e?.name ?? "bilinmeyen"}`);
    }
    const govde: any = await yanit.json().catch(() => ({}));
    if (!yanit.ok || govde?.error) throw new GraphCevapHatasi(govde?.error ?? { message: `HTTP ${yanit.status}` });
    return govde;
  }

  /** Graph hatasını aracın hata koduna çevirir (mesajda anahtar yoktur). */
  private cevir(e: unknown, medyaId: string): never {
    if (e instanceof AracHatasi) throw e;
    const h = e instanceof GraphCevapHatasi ? e.hata : { message: String(e) };
    if (h.code === 190) throw new AracHatasi("ANAHTAR_GECERSIZ", `Erişim anahtarı geçersiz veya süresi dolmuş: ${h.message}`);
    if (h.code === 10 || h.code === 200) throw new AracHatasi("YETKI_YOK", `${medyaId} için izin yok: ${h.message}`);
    if (h.code === 100 && (h.error_subcode === 33 || /does not exist|nonexisting/i.test(h.message ?? ""))) {
      throw new AracHatasi("MEDYA_BULUNAMADI", `${medyaId} kimlikli medya bulunamadı veya bu hesaba ait değil.`);
    }
    throw new AracHatasi("INSTAGRAM_HATASI", `${medyaId}: Instagram hatası (kod ${h.code ?? "?"}): ${h.message}`);
  }

  async gonderiGetir(medyaId: string): Promise<Gonderi> {
    const g: Gonderi = { medya_id: medyaId };
    let medya: any;
    try {
      medya = await this.getir(encodeURIComponent(medyaId), { fields: ALANLAR });
    } catch (e) {
      this.cevir(e, medyaId);
    }
    if (typeof medya.permalink === "string") g.permalink = medya.permalink;
    if (typeof medya.timestamp === "string") {
      const t = new Date(medya.timestamp);
      if (!Number.isNaN(t.getTime())) g.yayin_zamani = t.toISOString().replace(/\.\d{3}Z$/, "Z");
    }
    if (sayiMi(medya.like_count)) g.begeni = medya.like_count;
    if (sayiMi(medya.comments_count)) g.yorum = medya.comments_count;

    for (const [metrik, alan] of Object.entries(METRIKLER)) {
      try {
        const cevap = await this.getir(`${encodeURIComponent(medyaId)}/insights`, { metric: metrik });
        const deger = metrikDegeri(cevap, metrik);
        if (sayiMi(deger)) (g as any)[alan] = deger;
      } catch (e) {
        // Bu medya türü için desteklenmeyen metrik (kod 100): değer yok, alan yazılmaz.
        if (e instanceof GraphCevapHatasi && e.hata.code === 100 && e.hata.error_subcode !== 33) continue;
        this.cevir(e, medyaId);
      }
    }
    return g;
  }
}

function sayiMi(x: unknown): x is number {
  return typeof x === "number" && Number.isInteger(x) && x >= 0;
}

/** Insights yanıtından değeri okur: `values[0].value` veya yeni sürümlerdeki `total_value.value`. */
function metrikDegeri(cevap: any, metrik: string): unknown {
  const kayit = (cevap?.data ?? []).find((d: any) => d?.name === metrik) ?? cevap?.data?.[0];
  return kayit?.total_value?.value ?? kayit?.values?.[0]?.value;
}
