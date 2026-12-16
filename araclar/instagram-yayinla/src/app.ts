import Fastify, { type FastifyInstance } from "fastify";
import { modOku } from "./ayarlar.js";
import { GECERSIZ_ISTEK_HTTP } from "./hatalar.js";
import { IsDeposu } from "./isler.js";
import { Dogrulayici } from "./sema.js";
import { CloudflaredTunel, type TunelAcici, genelDnsIleHead } from "./tunel.js";
import type { Ortam, YayinIstegi, YuklemeYontemi } from "./yayin.js";

export const SURUM = "1.0.0";

export interface Secenekler {
  /** Ortam değişkenleri (testlerde verilir). Varsayılan: process.env */
  env?: NodeJS.ProcessEnv;
  calismaDizini?: string;
  fetch?: typeof fetch;
  simdi?: () => Date;
  bekle?: (ms: number) => Promise<void>;
  /** Testlerde sahte tünel verilir; varsayılan cloudflared Quick Tunnel (yalnızca INSTAGRAM_YUKLEME_YONTEMI=tunel) */
  tunel?: TunelAcici;
  /** Testlerde kayıtları yakalamak için */
  kayit?: (bilgi: object, mesaj: string) => void;
  kilitBeklemeMs?: number;
  logger?: boolean;
}

const sayi = (deger: string | undefined, varsayilan: number) => {
  const n = Number(deger);
  return Number.isFinite(n) && n > 0 ? n : varsayilan;
};

export function uygulamaOlustur(s: Secenekler = {}): FastifyInstance {
  const env = s.env ?? process.env;
  const sozlesmeKlasoru = env.SOZLESME_KLASORU ?? "/app/sozlesme";
  const dogrulayici = new Dogrulayici(`${sozlesmeKlasoru}/semalar`);
  const ayarlarDosyasi = () => env.AYARLAR_DOSYASI ?? "/app/ayarlar.json";
  const bekle = s.bekle ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const fetchFn = s.fetch ?? fetch;

  const app = Fastify({ logger: s.logger ?? false });
  const kayit = s.kayit ?? ((bilgi: object, mesaj: string) => app.log.info(bilgi, mesaj));
  const tunel =
    s.tunel ??
    new CloudflaredTunel({
      protokol: env.TUNEL_PROTOKOLU || "http2",
      acilmaSuresiMs: sayi(env.TUNEL_ACILMA_SURESI_SN, 90) * 1000,
      headIstegi: genelDnsIleHead,
      bekle,
      kayit,
    });

  // Ortam her işte yeniden kurulur: ayarlar ve anahtar önbelleğe alınmaz.
  const ortam = (): Ortam => ({
    calismaDizini: s.calismaDizini ?? process.cwd(),
    ayarlarDosyasi: ayarlarDosyasi(),
    token: (env.INSTAGRAM_ACCESS_TOKEN ?? "").trim(),
    kullaniciId: (env.INSTAGRAM_USER_ID ?? "").trim(),
    graphUrl: env.INSTAGRAM_GRAPH_URL || "https://graph.facebook.com",
    graphSurum: env.INSTAGRAM_GRAPH_SURUM || "v27.0",
    fetch: fetchFn,
    simdi: s.simdi ?? (() => new Date()),
    bekle,
    dogrulayici,
    tunel,
    // Varsayılan doğrudan yükleme; Quick Tunnel yalnızca açıkça "tunel" seçilirse (yedek yol).
    yuklemeYontemi: ((env.INSTAGRAM_YUKLEME_YONTEMI ?? "").trim() === "tunel" ? "tunel" : "dogrudan") as YuklemeYontemi,
    kilit: {
      denemeAraligiMs: 100,
      beklemeSuresiMs: s.kilitBeklemeMs ?? 60_000,
      bayatMs: 30_000,
      simdi: () => Date.now(),
      bekle,
    },
    durumAraligiMs: sayi(env.INSTAGRAM_DURUM_ARALIGI_SN, 10) * 1000,
    durumSuresiMs: sayi(env.INSTAGRAM_DURUM_SURESI_SN, 300) * 1000,
    kayit,
  });

  const isler = new IsDeposu(ortam);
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
    arac: "instagram-yayinla",
    surum: SURUM,
    // Sözleşme: ağır modelli olmayan araçlar sahte moddaysa "sahte", değilse "yok" yazar.
    mod: modOku(ayarlarDosyasi()) === "sahte" ? "sahte" : "yok",
  }));

  app.post("/isler", async (istek, cevap) => {
    const hata = dogrulayici.dogrula("instagram-yayinla-istegi", istek.body ?? null);
    if (hata) {
      return cevap.code(GECERSIZ_ISTEK_HTTP).send(gecersiz(`İstek instagram-yayinla-istegi şemasına uymuyor: ${hata}`));
    }
    return cevap.code(202).send(isler.baslat(istek.body as YayinIstegi));
  });

  app.get<{ Params: { is_id: string } }>("/isler/:is_id", async (istek, cevap) => {
    const k = isler.getir(istek.params.is_id);
    if (!k) return cevap.code(404).send({ kod: "IS_BULUNAMADI", mesaj: `${istek.params.is_id} kimlikli iş bulunamadı.` });
    return k;
  });

  return app;
}
