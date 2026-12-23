import type { IncomingMessage } from "node:http";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DenemeSiniri } from "../src/deneme-siniri.js";
import { CEREZ, type Kapi, kapiAc, yerelYol } from "../src/kapi.js";
import { ozetGecerli, parolaDogru } from "../src/parola.js";
import { PAROLA, bekleKadar, iste, ozetle, sahteSunucu } from "./yardimci.js";

const OZET = ozetle(PAROLA);
const FORM = { "content-type": "application/x-www-form-urlencoded", "sec-fetch-site": "same-origin" };
const giris = (port: number, parola: string, ek: Record<string, string> = {}, sonra = "/onay") =>
  iste(port, "/__kapi/giris", { yontem: "POST", basliklar: { ...FORM, ...ek }, govde: new URLSearchParams({ parola, sonra }).toString() });

let gelen: { yontem?: string; yol?: string; basliklar: IncomingMessage["headers"]; govde: string }[];
let panel: Awaited<ReturnType<typeof sahteSunucu>>;
let kapi: Kapi;
let saat: number;

beforeEach(async () => {
  gelen = [];
  saat = Date.now();
  panel = await sahteSunucu((i, y) => {
    let govde = "";
    i.on("data", (p) => (govde += p)).on("end", () => {
      gelen.push({ yontem: i.method, yol: i.url, basliklar: i.headers, govde });
      if (i.url === "/akis") return void y.writeHead(200, { "content-type": "text/event-stream" }).write("data: 1\n\n");
      if (i.url?.startsWith("/_next/static/")) return void y.writeHead(200, { "cache-control": "public, max-age=31536000, immutable" }).end("js");
      if (i.headers.range) return void y.writeHead(206, { "content-range": "bytes 0-3/10", "content-type": "video/mp4" }).end("0123");
      y.writeHead(200, { "content-type": "application/json", "set-cookie": "bilim-ajansi-tema=dark" }).end('{"panel":true}');
    });
  });
  kapi = await kapiAc({ panelAdresi: panel.adres, parolaOzeti: OZET, simdi: () => saat, sinir: new DenemeSiniri(() => saat) });
});
afterEach(async () => {
  await kapi.kapat();
  panel.kapat();
});

async function oturumAc(): Promise<string> {
  const y = await giris(kapi.port, PAROLA);
  expect(y.durum).toBe(303);
  return y.basliklar["set-cookie"]![0].split(";")[0];
}

describe("girişsiz istek", () => {
  it.each([
    ["GET", "/"],
    ["GET", "/onay"],
    ["GET", "/api/onay-listesi"],
    ["GET", "/api/video/v-2026-12-04-1"],
    ["GET", "/_next/static/a.js"],
    ["GET", "//api/onay-listesi"],
    ["GET", "/__kapi/../api/onay-listesi"],
    ["GET", "/__kapi/yokla/../../api/ayarlar"],
    ["GET", "/__kapi/baska"],
    ["HEAD", "/api/ayarlar"],
    ["POST", "/api/onay"],
    ["PUT", "/api/ayarlar"],
    ["DELETE", "/api/baglantilar/elevenlabs"],
    ["OPTIONS", "/api/onay"],
  ])("%s %s panele ulaşmaz", async (yontem, yol) => {
    for (const cerez of [undefined, `${CEREZ}=`, `${CEREZ}=uydurma`, `${CEREZ}=__proto__`]) {
      const y = await iste(kapi.port, yol, { yontem, basliklar: { "sec-fetch-site": "same-origin", ...(cerez ? { cookie: cerez } : {}) } });
      expect(y.durum).toBe(401);
    }
    expect(gelen).toEqual([]);
  });

  it("tarayıcıya giriş sayfasını gösterir; adres sayfaya kaçışlı yazılır", async () => {
    const y = await iste(kapi.port, '/onay?a="><script>1</script>', { basliklar: { accept: "text/html" } });
    expect(y.durum).toBe(401);
    expect(y.govde).toContain('name="parola"');
    expect(y.govde).not.toContain("<script>");
    expect(y.basliklar["content-security-policy"]).toContain("default-src 'none'");
    expect(y.basliklar["cache-control"]).toBe("no-store");
    expect(gelen).toEqual([]);
  });

  it("mutlak adresli istek reddedilir", async () => {
    expect((await iste(kapi.port, "http://127.0.0.1/api/ayarlar")).durum).toBe(400);
  });
});

describe("giriş", () => {
  it("panelin ürettiği özet biçimi doğrulanır (panel/src/lib/dis-erisim.ts → parolaOzetle)", async () => {
    const ozet = "scrypt:32768:8:1:XtJqu9qeOUAyuyNktG6ouw:SVeB0bIzLEvpjK3RxsgqAByv2Rhq6wkavfJpklH5Jdg";
    expect(ozetGecerli(ozet)).toBe(true);
    expect(await parolaDogru(PAROLA, ozet)).toBe(true);
    expect(await parolaDogru(PAROLA.normalize("NFD"), ozet)).toBe(true); // telefon klavyesi harfi iki parça gönderebilir
    expect(await parolaDogru(PAROLA + " ", ozet)).toBe(false);
  });

  it("doğru parola güvenli çerez verir ve istenen sayfaya döner", async () => {
    const y = await giris(kapi.port, PAROLA);
    expect(y.durum).toBe(303);
    expect(y.basliklar.location).toBe("/onay");
    expect(y.basliklar["set-cookie"]![0]).toMatch(/^__Host-panel-oturumu=[\w-]{43}; Path=\/; Max-Age=604800; HttpOnly; Secure; SameSite=Lax$/);
  });

  it("yanlış parola oturum açmaz; 5 yanlıştan sonra doğru parola da 15 dk beklenir", async () => {
    for (let i = 0; i < 5; i++) {
      const y = await giris(kapi.port, "yanlış parola", { "cf-connecting-ip": "203.0.113.5" });
      expect(y.durum).toBe(401);
      expect(y.basliklar["set-cookie"]).toBeUndefined();
    }
    const kilitli = await giris(kapi.port, PAROLA, { "cf-connecting-ip": "203.0.113.5" });
    expect(kilitli.durum).toBe(429);
    expect(kilitli.govde).toContain("15 dakika sonra");
    expect((await giris(kapi.port, PAROLA, { "cf-connecting-ip": "203.0.113.6" })).durum).toBe(303);
    saat += 15 * 60_000;
    expect((await giris(kapi.port, PAROLA, { "cf-connecting-ip": "203.0.113.5" })).durum).toBe(303);
  });

  it("aynı anda gelen ve adres değiştiren denemeler sınırı aşamaz", async () => {
    const ayni = await Promise.all(Array.from({ length: 12 }, () => giris(kapi.port, "x", { "cf-connecting-ip": "203.0.113.9" })));
    expect(ayni.filter((y) => y.durum === 401)).toHaveLength(5);
    const farkli = await Promise.all(Array.from({ length: 50 }, (_, i) => giris(kapi.port, "x", { "cf-connecting-ip": `198.51.100.${i}` })));
    expect(farkli.filter((y) => y.durum === 401)).toHaveLength(35);
  });

  it("başka siteden gönderilen giriş ve büyük gövde reddedilir", async () => {
    expect((await giris(kapi.port, PAROLA, { "sec-fetch-site": "cross-site" })).durum).toBe(403);
    expect((await giris(kapi.port, "x".repeat(5000))).durum).toBe(413);
  });

  it("yönlendirme yalnızca site içinde kalır", () => {
    expect(yerelYol("/onay?a=1")).toBe("/onay?a=1");
    for (const k of ["https://kotu.example/", "//kotu.example", "/\\kotu.example", "/a/..//kotu.example", "javascript:alert(1)", "", null]) expect(yerelYol(k)).toBe("/");
  });
});

describe("girişten sonra", () => {
  it("istek panele geçer; oturum çerezi ve uydurma başlıklar geçmez, dışarıdan işareti eklenir", async () => {
    const cerez = await oturumAc();
    const y = await iste(kapi.port, "/api/onay?x=1", {
      yontem: "POST",
      basliklar: { cookie: `bilim-ajansi-tema=light; ${cerez}`, "sec-fetch-site": "same-origin", "content-type": "application/json", "x-dis-erisim": "0", "x-middleware-subrequest": "a", "x-forwarded-host": "kotu" },
      govde: '{"karar":"onaylandi"}',
    });
    expect(y.durum).toBe(200);
    expect(y.basliklar["set-cookie"]).toEqual(["bilim-ajansi-tema=dark"]);
    const g = gelen[0];
    expect([g.yontem, g.yol, g.govde]).toEqual(["POST", "/api/onay?x=1", '{"karar":"onaylandi"}']);
    expect(g.basliklar.cookie).toBe("bilim-ajansi-tema=light");
    expect(g.basliklar["x-dis-erisim"]).toBe("1");
    expect(g.basliklar["x-middleware-subrequest"]).toBeUndefined();
    expect(g.basliklar["x-forwarded-host"]).toBe("deneme.trycloudflare.com");
  });

  it("başka sitenin oturumu kullanarak onay vermesi engellenir", async () => {
    const cookie = await oturumAc();
    for (const b of [{ "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "same-site" }, { origin: "https://kotu.example" }, {}]) {
      expect((await iste(kapi.port, "/api/onay", { yontem: "POST", basliklar: { cookie, ...(b as Record<string, string>) } })).durum).toBe(403);
    }
    expect(gelen).toEqual([]);
    expect((await iste(kapi.port, "/api/onay", { yontem: "POST", basliklar: { cookie, origin: "https://deneme.trycloudflare.com" } })).durum).toBe(200);
  });

  it("video parçalı gelir, hiçbir yanıt aradaki sunucularda saklanmaz", async () => {
    const cookie = await oturumAc();
    const v = await iste(kapi.port, "/api/video/v-1", { basliklar: { cookie, range: "bytes=0-3" } });
    expect([v.durum, v.basliklar["content-range"], v.govde, v.basliklar["cache-control"]]).toEqual([206, "bytes 0-3/10", "0123", "private"]);
    expect((await iste(kapi.port, "/_next/static/a.js", { basliklar: { cookie } })).basliklar["cache-control"]).toBe("private, max-age=31536000, immutable");
  });

  it("çıkış yalnızca o oturumu bitirir; süresi dolan oturum geçersizdir", async () => {
    const [bir, iki] = [await oturumAc(), await oturumAc()];
    await iste(kapi.port, "/__kapi/cikis", { yontem: "POST", basliklar: { cookie: bir, "sec-fetch-site": "same-origin" } });
    expect((await iste(kapi.port, "/api/ayarlar", { basliklar: { cookie: bir } })).durum).toBe(401);
    expect((await iste(kapi.port, "/api/ayarlar", { basliklar: { cookie: iki } })).durum).toBe(200);
    saat += 7 * 24 * 3600_000 + 1;
    expect((await iste(kapi.port, "/api/ayarlar", { basliklar: { cookie: iki } })).durum).toBe(401);
  });

  it("kapı kapanınca süren akış da kesilir", async () => {
    const cookie = await oturumAc();
    const akis = iste(kapi.port, "/akis", { basliklar: { cookie } }).then(() => "bitti", () => "kesildi");
    await bekleKadar(() => gelen.length === 1);
    await kapi.kapat();
    expect(await akis).toBe("kesildi");
    await expect(iste(kapi.port, "/")).rejects.toThrow();
  });

  it("panel kapalıysa anlaşılır hata verir", async () => {
    const cookie = await oturumAc();
    panel.kapat();
    const y = await iste(kapi.port, "/api/ayarlar", { basliklar: { cookie } });
    expect([y.durum, JSON.parse(y.govde).kod]).toEqual([502, "PANEL_ERISILEMIYOR"]);
  });
});
