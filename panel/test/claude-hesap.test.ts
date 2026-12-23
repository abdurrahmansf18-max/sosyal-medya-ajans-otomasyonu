import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET, PUT } from "../src/app/api/claude-hesap/route";
import { kotaGorunumu } from "../src/lib/kota";
import { dogrula } from "../src/lib/sema";
import { ortamKur } from "./yardimci";

const ANAHTAR = "sk-ant-oat01-panelden-girilen-anahtar-0123456789";
let servis: Server;
let istekler: { yontem?: string; yol?: string; govde: string }[];
/** Sahte orkestratörün sonraki PUT yanıtı. */
let yanit: { kod: number; govde: unknown };

beforeEach(async () => {
  const o = ortamKur();
  istekler = [];
  yanit = { kod: 200, govde: {} };
  servis = createServer((i, y) => {
    let govde = "";
    i.on("data", (d) => (govde += d)).on("end", () => {
      istekler.push({ yontem: i.method, yol: i.url, govde });
      y.setHeader("content-type", "application/json");
      if (i.url !== "/claude-hesap") {
        y.statusCode = 404;
        return y.end(JSON.stringify({ message: "Route not found" }));
      }
      if (i.method === "GET") return y.end(JSON.stringify({ kimlik_modu: "abonelik", kaynak: "kurulum", deneniyor: false }));
      y.statusCode = yanit.kod;
      y.end(JSON.stringify(yanit.govde));
    });
  });
  await new Promise<void>((t) => servis.listen(0, "127.0.0.1", t));
  o.ayarlariYonlendir(`http://127.0.0.1:${(servis.address() as any).port}`);
});
afterEach(() => {
  servis.close();
});

const istek = (yontem: string, govde?: unknown, basliklar: Record<string, string> = {}) =>
  new Request("http://127.0.0.1:3000/api/claude-hesap", {
    method: yontem,
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", ...basliklar },
    body: govde === undefined ? undefined : JSON.stringify(govde),
  });

// Panel bir tünel veya paylaşım linkiyle açılınca istek o linkin adıyla gelir (lib/yerel.ts).
const TUNELDEN = { host: "ornek-link.a.pinggy.link" };

describe("Claude hesabı (panel)", () => {
  it("durum orkestratörden okunur; şemaya uyar; bu bilgisayar dışından bakılınca bunu bildirir", async () => {
    const y = await GET(istek("GET"));
    expect(y.status).toBe(200);
    const g = await y.json();
    expect(g).toEqual({ kimlik_modu: "abonelik", kaynak: "kurulum", deneniyor: false, disaridan: false });
    const { disaridan: _, ...durum } = g;
    expect(dogrula("claude-hesap", durum)).toBeNull();
    expect((await (await GET(istek("GET", undefined, TUNELDEN))).json()).disaridan).toBe(true);
  });

  it("anahtar orkestratöre iletilir, yanıtta geri gelmez; orkestratörden gelen beklenmedik alan da tarayıcıya gitmez", async () => {
    const durum = { kimlik_modu: "abonelik", kaynak: "panel", degistirilme: "2026-12-23T17:45:12Z", deneniyor: false, mesaj: "Yeni Claude hesabı kaydedildi." };
    yanit = { kod: 200, govde: { ...durum, anahtar: ANAHTAR } };
    const y = await PUT(istek("PUT", { anahtar: ANAHTAR }));
    expect(y.status).toBe(200);
    const metin = await y.text();
    expect(JSON.parse(metin)).toEqual({ ...durum, disaridan: false });
    expect(metin).not.toContain(ANAHTAR);
    expect(istekler.at(-1)).toMatchObject({ yontem: "PUT", yol: "/claude-hesap" });
    expect(JSON.parse(istekler.at(-1)!.govde)).toEqual({ anahtar: ANAHTAR });
  });

  it("bu bilgisayar dışından, başka siteden veya boş anahtarla değiştirilemez; orkestratöre hiç gitmez", async () => {
    const disaridan = await PUT(istek("PUT", { anahtar: ANAHTAR }, TUNELDEN));
    expect(disaridan.status).toBe(403);
    expect((await disaridan.json()).kod).toBe("YALNIZCA_YEREL");
    const baskaSite = await PUT(istek("PUT", { anahtar: ANAHTAR }, { "sec-fetch-site": "cross-site" }));
    expect(baskaSite.status).toBe(403);
    expect((await baskaSite.json()).kod).toBe("KOKEN_REDDEDILDI");
    for (const g of [{}, { anahtar: "   " }, { anahtar: 42 }]) {
      const y = await PUT(istek("PUT", g));
      expect(y.status).toBe(422);
      expect((await y.json()).kod).toBe("GECERSIZ_ANAHTAR");
    }
    expect(istekler.filter((i) => i.yontem === "PUT")).toHaveLength(0);
  });

  it("çalışmayan anahtarın nedeni olduğu gibi gösterilir; eski imajda yeniden derleme söylenir", async () => {
    yanit = { kod: 422, govde: { kod: "ANAHTAR_CALISMADI", mesaj: "Anahtar geçersiz, süresi dolmuş veya iptal edilmiş." } };
    const y = await PUT(istek("PUT", { anahtar: ANAHTAR }));
    expect(y.status).toBe(422);
    expect(await y.json()).toEqual({ kod: "ANAHTAR_CALISMADI", mesaj: "Anahtar geçersiz, süresi dolmuş veya iptal edilmiş." });

    yanit = { kod: 409, govde: { kod: "DENEME_SURUYOR", mesaj: "Bir anahtar zaten deneniyor; bitmesini bekleyin." } };
    expect((await PUT(istek("PUT", { anahtar: ANAHTAR }))).status).toBe(409);

    servis.removeAllListeners("request");
    servis.on("request", (_i, c) => {
      c.statusCode = 404;
      c.setHeader("content-type", "application/json");
      c.end(JSON.stringify({ message: "Route PUT:/claude-hesap not found", error: "Not Found", statusCode: 404 }));
    });
    const eski = await PUT(istek("PUT", { anahtar: ANAHTAR }));
    expect(eski.status).toBe(502);
    expect((await eski.json()).mesaj).toMatch(/docker compose up -d --build orkestrator/);
  });

  it("Claude kullanımı kartı: hesap değişip henüz okunmadıysa bunu söyler", () => {
    const g = kotaGorunumu({ pencereler: {}, hesap_degisimi: "2026-12-23T17:45:12.000Z" }, new Date("2026-12-23T17:50:00Z"));
    expect(g).toMatchObject({ bos: true, okuma: "Claude hesabı değiştirildi (20:45); yeni hesabın kullanımı Claude ilk çalıştığında okunur." });
    expect(dogrula("claude-kota", { pencereler: {}, hesap_degisimi: "2026-12-23T17:45:12.000Z" })).toBeNull();
  });
});
