import Fastify, { type FastifyInstance } from "fastify";
import { DisErisim } from "./erisim.js";
import { ozetGecerli } from "./parola.js";
import { QuickTunnel, type TunelAcici, genelDnsIleOku } from "./tunel.js";

export const SURUM = "1.0.0";
export const AZAMI_SAAT = 168;

export interface Secenekler {
  env?: NodeJS.ProcessEnv;
  /** Testlerde sahte tünel verilir. */
  tunel?: TunelAcici;
  logger?: boolean;
}

/** Yalnızca Docker ağından erişilen yönetim uçları (8000). Tünel bu sunucuya bağlı değildir. */
export function uygulamaOlustur(s: Secenekler = {}): FastifyInstance {
  const env = s.env ?? process.env;
  const app = Fastify({ logger: s.logger ?? false });
  const kayit = (bilgi: object, mesaj: string) => app.log.info(bilgi, mesaj);
  const tunel =
    s.tunel ??
    new QuickTunnel({
      komut: "cloudflared",
      protokol: env.TUNEL_PROTOKOLU || "http2",
      deneme: 3,
      adresSuresiMs: 30_000,
      erisimSuresiMs: 60_000,
      yoklamaAraligiMs: 3000,
      oku: genelDnsIleOku,
      kayit,
    });
  const erisim = new DisErisim({ panelAdresi: env.PANEL_ADRESI || "http://panel:3000", tunel, kayit });
  app.addHook("onClose", () => erisim.kapat());

  app.setErrorHandler((hata: any, _istek, cevap) => {
    if (hata?.statusCode >= 400 && hata.statusCode < 500) return cevap.code(422).send({ kod: "GECERSIZ_ISTEK", mesaj: "İstek gövdesi okunamadı." });
    app.log.error({ kod: hata?.code }, "beklenmeyen hata");
    return cevap.code(500).send({ kod: "SUNUCU_HATASI", mesaj: "Beklenmeyen sunucu hatası." });
  });

  app.get("/saglik", async () => ({ durum: "ok", arac: "dis-erisim", surum: SURUM, mod: "yok" }));
  app.get("/durum", async () => erisim.durum());

  app.post("/ac", async (istek, cevap) => {
    const g = istek.body as { parola_ozeti?: unknown; sure_saat?: unknown } | null;
    const saat = g?.sure_saat ?? null;
    if (!ozetGecerli(g?.parola_ozeti)) return cevap.code(422).send({ kod: "GECERSIZ_ISTEK", mesaj: "Parola özeti eksik veya geçersiz; parolasız link açılmaz." });
    if (saat !== null && !(Number.isInteger(saat) && (saat as number) >= 1 && (saat as number) <= AZAMI_SAAT)) {
      return cevap.code(422).send({ kod: "GECERSIZ_ISTEK", mesaj: `sure_saat 1 ile ${AZAMI_SAAT} arasında tam sayı veya null olmalı.` });
    }
    if (!erisim.ac(g.parola_ozeti, saat as number | null)) return cevap.code(409).send({ kod: "ZATEN_ACIK", mesaj: "Link zaten açık veya açılıyor." });
    return cevap.code(202).send(erisim.durum());
  });

  app.post("/kapat", async () => {
    await erisim.kapat();
    return erisim.durum();
  });

  return app;
}
