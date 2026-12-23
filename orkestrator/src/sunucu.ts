import Fastify, { type FastifyInstance } from "fastify";
import { open } from "node:fs/promises";
import { dirname, join } from "node:path";
import { CalistirmaHatasi, type CalistirIstegi, type Calistirici } from "./calistirici.js";
import { alanUclariniKur } from "./alan-uclari.js";
import { claudeKotasi } from "./claude-kota.js";
import { HesapHatasi } from "./claude-hesabi.js";
import { kaynakUclariniKur } from "./kaynak-uclari.js";
import { n8nUclariniKur } from "./n8n-uclari.js";
import { sefUclariniKur } from "./sef-uclari.js";
import type { Dogrulayici } from "./sema.js";
import { SohbetHatasi, type Sohbetler } from "./sohbet.js";
import { UretimTakvimcisi } from "./uretim-takvimi.js";
import { YayinTakvimcisi } from "./yayin-takvimi.js";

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

export function sunucuKur(c: Calistirici, dogrulayici: Dogrulayici, sohbetler?: Sohbetler, saat?: () => Date): FastifyInstance {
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
    try {
      return yanit.code(202).send(await c.baslat(istek.body as CalistirIstegi));
    } catch (e) {
      if (e instanceof CalistirmaHatasi) return yanit.code(e.http).send({ kod: e.kod, mesaj: e.message });
      throw e;
    }
  });

  app.get("/calistirmalar", async () => c.liste());

  /** Çalıştırma kuyruğu: yürüyen ve sıradaki işler, sırasıyla (şema `kuyruk`). */
  app.get("/kuyruk", async () => c.kuyrukDurumu());

  /** Claude aboneliğinin son okunan 5 saatlik ve haftalık kullanımı (şema `claude-kota`). */
  app.get("/claude-kota", async () => claudeKotasi(dirname(c.calistirmalarKlasoru)).oku());

  /** Ajanların kullandığı Claude aboneliği (şema `claude-hesap`); anahtar hiçbir yanıtta yer almaz. */
  app.get("/claude-hesap", async () => c.claudeHesabi.durum());

  /** Yeni hesabın anahtarı: önce denenir, çalışırsa kaydedilir; sonraki Claude süreçleri onu kullanır. */
  app.put("/claude-hesap", async (istek, yanit) => {
    try {
      return await c.claudeHesabi.degistir((istek.body as { anahtar?: unknown } | null)?.anahtar);
    } catch (e) {
      if (e instanceof HesapHatasi) return yanit.code(e.http).send({ kod: e.kod, mesaj: e.message });
      throw e;
    }
  });

  app.post<{ Params: { id: string } }>("/calistirmalar/:id/iptal", async (istek, yanit) => {
    try {
      return await c.iptalEt(istek.params.id);
    } catch (e) {
      if (e instanceof CalistirmaHatasi) return yanit.code(e.http).send({ kod: e.kod, mesaj: e.message });
      throw e;
    }
  });

  const takvim = new YayinTakvimcisi(c, dirname(c.calistirmalarKlasoru), dogrulayici, saat);
  n8nUclariniKur(app, c, dogrulayici, takvim);
  app.get("/yayin-plani", async () => takvim.plan());

  // Üretim takvimi: n8n "Zamanlama" akışı her dakika tetikler; hangi saatte ne üretileceğine burası karar verir.
  const uretim = new UretimTakvimcisi(c, dirname(c.calistirmalarKlasoru), dogrulayici, saat);
  app.post("/n8n/uretim-takvimi/tetikle", async () => ({ tamam: true, baslatilan: await uretim.tetikle() }));
  app.get("/uretim-plani", async () => uretim.plan());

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

  sefUclariniKur(app, c, sohbetler);
  alanUclariniKur(app, c, sohbetler);
  kaynakUclariniKur(app, c, sohbetler);
  if (sohbetler) sohbetUclariniKur(app, sohbetler);
  return app;
}

/** Şefle konuşma uçları (sözleşme → "Şefle konuşma"). */
function sohbetUclariniKur(app: FastifyInstance, s: Sohbetler): void {
  const hata = (yanit: any, e: unknown) => {
    if (e instanceof SohbetHatasi) return yanit.code(e.http).send({ kod: e.kod, mesaj: e.message });
    throw e;
  };
  /** Sessiz konuşmaların kayıt turu (n8n "Zamanlama" her dakika çağırır); hemen döner, tur arka planda sürer. */
  app.post("/n8n/sohbet-kaydi/tetikle", async () => ({ tamam: true, ...(await s.kayitTuruTetikle()) }));
  app.post("/sohbetler", async (_istek, yanit) => yanit.code(201).send(await s.yeni()));
  app.get("/sohbetler", async () => s.liste());
  app.get<{ Params: { id: string } }>("/sohbetler/:id", async (istek, yanit) => {
    try {
      return { sohbet: await s.oku(istek.params.id), mesajlar: await s.mesajlar(istek.params.id) };
    } catch (e) {
      return hata(yanit, e);
    }
  });
  app.post<{ Params: { id: string } }>("/sohbetler/:id/mesajlar", async (istek, yanit) => {
    const g: any = istek.body ?? {};
    if (typeof g.metin !== "string") return yanit.code(422).send({ kod: "GECERSIZ_ISTEK", mesaj: "Gövde {metin} olmalı." });
    try {
      return yanit.code(202).send(await s.mesajGonder(istek.params.id, g.metin));
    } catch (e) {
      return hata(yanit, e);
    }
  });
  /** Canlı mesaj akışı (SSE): `sira`'dan (satır sırası) itibaren; bağlantı açık kalır, yeni mesajlar geldikçe gönderilir. */
  app.get<{ Params: { id: string }; Querystring: { sira?: string } }>("/sohbetler/:id/akis", async (istek, yanit) => {
    try {
      await s.oku(istek.params.id);
    } catch (e) {
      return hata(yanit, e);
    }
    const dosya = s.mesajDosyasi(istek.params.id);
    let atla = Math.max(0, Number(istek.query.sira ?? 0) || 0);
    yanit.hijack();
    const ham = yanit.raw;
    ham.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache", connection: "keep-alive", "x-accel-buffering": "no" });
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
        let i: number;
        while ((i = artik.indexOf(0x0a)) >= 0) {
          const satir = artik.subarray(0, i).toString("utf8").trim();
          artik = artik.subarray(i + 1);
          if (!satir) continue;
          if (atla > 0) {
            atla--;
            continue;
          }
          ham.write(`data: ${satir}\n\n`);
        }
        continue;
      }
      if (Date.now() - sonCanlilik > 15_000) {
        ham.write(": canli\n\n");
        sonCanlilik = Date.now();
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    ham.end();
  });
}
