import { scryptSync } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PUT } from "../src/app/api/dis-erisim/parola/route";
import { DELETE, GET, POST } from "../src/app/api/dis-erisim/route";
import { ornek, ortamKur } from "./yardimci";

const PAROLA = "Çok gizli şifre 42";
let dosya: string;
let servis: Server;
let istekler: { yol?: string; govde: any }[];

beforeEach(async () => {
  const o = ortamKur();
  mkdirSync(join(o.dizin, "gizli"));
  dosya = join(o.dizin, "gizli/.env");
  process.env.GIZLI_DOSYASI = dosya;
  istekler = [];
  servis = createServer((i, y) => {
    let govde = "";
    i.on("data", (d) => (govde += d)).on("end", () => {
      istekler.push({ yol: i.url, govde: govde ? JSON.parse(govde) : null });
      y.setHeader("content-type", "application/json");
      y.end(JSON.stringify(i.url === "/durum" ? ornek("dis-erisim-durumu.json") : { durum: i.url === "/ac" ? "aciliyor" : "kapali" }));
    });
  });
  await new Promise<void>((t) => servis.listen(0, "127.0.0.1", t));
  process.env.DIS_ERISIM_ADRESI = `http://127.0.0.1:${(servis.address() as any).port}`;
});
afterEach(() => {
  servis.close();
  delete process.env.GIZLI_DOSYASI;
  delete process.env.DIS_ERISIM_ADRESI;
});

const istek = (yontem: string, govde?: unknown, basliklar: Record<string, string> = {}) =>
  new Request("http://127.0.0.1:3000/api/dis-erisim", {
    method: yontem,
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", ...basliklar },
    body: govde === undefined ? undefined : JSON.stringify(govde),
  });
const DISARIDAN = { "x-dis-erisim": "1" };

describe("Dışarıdan erişim", () => {
  it("parola belirlenmeden link açılmaz", async () => {
    const y = await POST(istek("POST", { sure_saat: 24 }));
    expect([y.status, (await y.json()).kod]).toEqual([422, "PAROLA_YOK"]);
    expect(istekler).toEqual([]);
  });

  // Aynı biçimi kapı da doğrular: dis-erisim/test/kapi.test.ts → "panelin ürettiği özet".
  it("parolanın yalnızca özeti saklanır ve linki açarken kapıya özet gönderilir", async () => {
    const y = await PUT(istek("PUT", { parola: PAROLA }));
    const metin = await y.text();
    expect(y.status).toBe(200);
    expect(JSON.parse(metin)).toEqual({ durum: "kapali", parola_var: true, disaridan: false });
    const kayit = readFileSync(dosya, "utf8");
    expect(kayit + metin).not.toContain(PAROLA);
    expect(metin).not.toContain("scrypt");
    expect(istekler.map((i) => i.yol)).toEqual(["/kapat"]); // eski parolayla açık link kalmaz

    expect((await POST(istek("POST", { sure_saat: 24 }))).status).toBe(202);
    const { parola_ozeti, sure_saat } = istekler.at(-1)!.govde;
    expect(sure_saat).toBe(24);
    expect(kayit).toBe(`PANEL_PAROLA_OZETI=${parola_ozeti}\n`);
    const [tur, N, r, p, tuz, ozet] = parola_ozeti.split(":");
    expect([tur, N, r, p]).toEqual(["scrypt", "32768", "8", "1"]);
    expect(scryptSync(PAROLA, Buffer.from(tuz, "base64url"), 32, { N: 32768, r: 8, p: 1, maxmem: 2 ** 27 }).toString("base64url")).toBe(ozet);
  });

  it.each([undefined, "", "kisa", "          ", "x".repeat(129), 1234567890])("zayıf veya geçersiz parola kaydedilmez: %j", async (parola) => {
    const y = await PUT(istek("PUT", { parola }));
    expect([y.status, (await y.json()).kod]).toEqual([422, "GECERSIZ_PAROLA"]);
    expect(istekler).toEqual([]);
  });

  it("dış linkten parola değiştirilemez ve link açılamaz; durum görülür ve link kapatılabilir", async () => {
    await PUT(istek("PUT", { parola: PAROLA }));
    const once = readFileSync(dosya, "utf8");
    for (const y of [await PUT(istek("PUT", { parola: "baska bir parola" }, DISARIDAN)), await POST(istek("POST", {}, DISARIDAN))]) {
      expect([y.status, (await y.json()).kod]).toEqual([403, "YALNIZCA_YEREL"]);
    }
    expect(readFileSync(dosya, "utf8")).toBe(once);
    expect(await (await GET(istek("GET", undefined, DISARIDAN))).json()).toEqual({ ...ornek("dis-erisim-durumu.json"), parola_var: true, disaridan: true });
    expect((await (await DELETE(istek("DELETE", {}, DISARIDAN))).json()).durum).toBe("kapali");
  });

  it("tarayıcıda açık başka bir site linki açamaz, kapatamaz, parolayı değiştiremez", async () => {
    for (const b of [{ "sec-fetch-site": "cross-site" }, { "content-type": "text/plain" }]) {
      for (const [f, m] of [[POST, "POST"], [DELETE, "DELETE"], [PUT, "PUT"]] as const) expect((await f(istek(m, { parola: PAROLA }, b))).status).toBe(403);
    }
    expect(istekler).toEqual([]);
  });

  it("servis çalışmıyorsa anlaşılır hata verir", async () => {
    process.env.DIS_ERISIM_ADRESI = "http://127.0.0.1:9";
    const y = await GET(istek("GET"));
    expect([y.status, (await y.json()).kod]).toEqual([503, "SERVIS_ULASILAMIYOR"]);
  });
});
