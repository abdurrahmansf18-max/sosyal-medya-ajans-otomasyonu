import Fastify, { type FastifyInstance } from "fastify";
import { open } from "node:fs/promises";
import { join } from "node:path";
import type { CalistirIstegi, Calistirici } from "./calistirici.js";
import { n8nUclariniKur } from "./n8n-uclari.js";
import type { Dogrulayici } from "./sema.js";

const SURUM = "1.0.0";

function bulunamadi(id: string) {
  return { kod: "CALISTIRMA_BULUNAMADI", mesaj: `Çalıştırma bulunamadı: ${id}` };
}

/** Dosyanın `konum` baytından sonrasını okur. */
async function okuDan(dosya: string, konum: number): Promise<Buffer> {
  let fh;
  try {
    fh = await open(dosya, "r");
  } catch {
    return Buffer.alloc(0);
  }
  try {
    const { size } = await fh.stat();
    if (size <= konum) return Buffer.alloc(0);
    const tampon = Buffer.alloc(size - konum);
    await fh.read(tampon, 0, tampon.length, konum);
    return tampon;
  } finally {
    await fh.close();
  }
}

export function sunucuKur(c: Calistirici, dogrulayici: Dogrulayici): FastifyInstance {
  const app = Fastify({ logger: false });

  app.setErrorHandler((hata: any, _istek, yanit) => {
    // Okunamayan gövde (bozuk JSON, yanlış içerik türü) de şemaya uymayan istek sayılır.
    if (typeof hata.code === "string" && hata.code.startsWith("FST_ERR_CTP")) {
      return yanit.code(422).send({ kod: "GECERSIZ_ISTEK", mesaj: `İstek gövdesi okunamadı: ${hata.message}` });
    }
    return yanit.code(hata.statusCode ?? 500).send({ kod: "SUNUCU_HATASI", mesaj: String(hata.message) });
  });

  app.get("/saglik", async () => ({ durum: "ok", arac: "orkestrator", surum: SURUM, mod: "yok" }));

  app.post("/calistir", async (istek, yanit) => {
    const hata = dogrulayici.dogrula("calistir-istegi", istek.body);
    if (hata) return yanit.code(422).send({ kod: "GECERSIZ_ISTEK", mesaj: `İstek şemaya uymuyor: ${hata}` });
    return yanit.code(202).send(await c.baslat(istek.body as CalistirIstegi));
  });

  app.get("/calistirmalar", async () => c.liste());

  n8nUclariniKur(app, c, dogrulayici);

  app.get<{ Params: { id: string } }>("/calistirmalar/:id", async (istek, yanit) => {
    const durum = await c.durumOku(istek.params.id);
    if (!durum) return yanit.code(404).send(bulunamadi(istek.params.id));
    return durum;
  });

  app.get<{ Params: { id: string } }>("/calistirmalar/:id/olaylar", async (istek, yanit) => {
    const { id } = istek.params;
    if (!(await c.durumOku(id))) return yanit.code(404).send(bulunamadi(id));
    const dosya = join(c.klasor(id), "olaylar.jsonl");

    yanit.hijack();
    const ham = yanit.raw;
    ham.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    let kapandi = false;
    istek.raw.on("close", () => {
      kapandi = true;
    });

    let konum = 0;
    let artik = Buffer.alloc(0);
    let sonCanlilik = Date.now();
    while (!kapandi) {
      const yeni = await okuDan(dosya, konum);
      if (yeni.length > 0) {
        konum += yeni.length;
        artik = Buffer.concat([artik, yeni]);
        let satirSonu: number;
        while ((satirSonu = artik.indexOf(0x0a)) >= 0) {
          const satir = artik.subarray(0, satirSonu).toString("utf8").trim();
          artik = artik.subarray(satirSonu + 1);
          if (!satir) continue;
          ham.write(`data: ${satir}\n\n`);
          let tur = "";
          try {
            tur = JSON.parse(satir).tur;
          } catch {
            // bozuk satır olduğu gibi gönderildi
          }
          if (tur === "bitis") {
            kapandi = true;
            break;
          }
        }
        continue;
      }
      if (Date.now() - sonCanlilik > 15_000) {
        ham.write(": canli\n\n"); // bağlantı açık kalsın diye yorum satırı
        sonCanlilik = Date.now();
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    ham.end();
  });

  return app;
}
