import Fastify, { type FastifyInstance } from "fastify";
import { modOku } from "./ayarlar.js";
import { GECERSIZ_ISTEK_HTTP } from "./hatalar.js";
import { IsDeposu } from "./isler.js";
import type { IstatistikIstegi, Ortam } from "./istatistik.js";
import { Dogrulayici } from "./sema.js";

export const SURUM = "1.0.0";

export interface Secenekler {
  /** Ortam değişkenleri (testlerde verilir). Varsayılan: process.env */
  env?: NodeJS.ProcessEnv;
  calismaDizini?: string;
  fetch?: typeof fetch;
  simdi?: () => Date;
  logger?: boolean;
}

export function uygulamaOlustur(s: Secenekler = {}): FastifyInstance {
  const env = s.env ?? process.env;
  const sozlesmeKlasoru = env.SOZLESME_KLASORU ?? "/app/sozlesme";
  const dogrulayici = new Dogrulayici(`${sozlesmeKlasoru}/semalar`);
  const ayarlarDosyasi = () => env.AYARLAR_DOSYASI ?? "/app/ayarlar.json";

  // Ortam her işte yeniden kurulur: ayarlar ve anahtar önbelleğe alınmaz.
  const ortam = (): Ortam => ({
    calismaDizini: s.calismaDizini ?? process.cwd(),
    ayarlarDosyasi: ayarlarDosyasi(),
    sozlesmeKlasoru,
    token: (env.INSTAGRAM_ACCESS_TOKEN ?? "").trim(),
    graphUrl: env.INSTAGRAM_GRAPH_URL || "https://graph.facebook.com",
    graphSurum: env.INSTAGRAM_GRAPH_SURUM || "v27.0",
    fetch: s.fetch ?? fetch,
    simdi: s.simdi ?? (() => new Date()),
    dogrulayici,
  });

  const app = Fastify({ logger: s.logger ?? false });
  const isler = new IsDeposu(ortam, (m) => app.log.warn(m));

  const gecersiz = (mesaj: string) => ({ kod: "GECERSIZ_ISTEK", mesaj });

  // JSON olmayan / boş gövde gibi ayrıştırma hataları da sözleşmedeki 422 GECERSIZ_ISTEK olur.
  app.setErrorHandler((hata: any, _istek, cevap) => {
    if (hata?.statusCode && hata.statusCode >= 400 && hata.statusCode < 500) {
      return cevap.code(GECERSIZ_ISTEK_HTTP).send(gecersiz(`İstek gövdesi okunamadı: ${hata.message}`));
    }
    app.log.error({ kod: hata?.code }, "beklenmeyen hata");
    return cevap.code(500).send({ kod: "SUNUCU_HATASI", mesaj: "Beklenmeyen sunucu hatası." });
  });

  app.get("/saglik", async () => ({
    durum: "ok",
    arac: "istatistik-al",
    surum: SURUM,
    // Sözleşme: ağır modelli olmayan araçlar sahte moddaysa "sahte", değilse "yok" yazar.
    mod: modOku(ayarlarDosyasi()) === "sahte" ? "sahte" : "yok",
  }));

  app.post("/isler", async (istek, cevap) => {
    const hata = dogrulayici.dogrula("istatistik-al-istegi", istek.body ?? null);
    if (hata) {
      return cevap.code(GECERSIZ_ISTEK_HTTP).send(gecersiz(`İstek istatistik-al-istegi şemasına uymuyor: ${hata}`));
    }
    return cevap.code(202).send(isler.baslat(istek.body as IstatistikIstegi));
  });

  app.get<{ Params: { is_id: string } }>("/isler/:is_id", async (istek, cevap) => {
    const k = isler.getir(istek.params.is_id);
    if (!k) return cevap.code(404).send({ kod: "IS_BULUNAMADI", mesaj: `${istek.params.is_id} kimlikli iş bulunamadı.` });
    return k;
  });

  return app;
}
