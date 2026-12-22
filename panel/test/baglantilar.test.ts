import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET } from "../src/app/api/baglantilar/route";
import { DELETE, PUT } from "../src/app/api/baglantilar/[saglayici]/route";
import { POST } from "../src/app/api/baglantilar/[saglayici]/test/route";
import { ayarlariKaydet, ayarlariOku } from "../src/lib/ayarlar";
import { dogrula } from "../src/lib/sema";
import { ornek, ortamKur } from "./yardimci";

const ANAHTAR = "sk_deneme_0123456789abcdef";
let dosya: string;
let servis: Server;
let istekler: { yontem?: string; yol?: string; govde: string }[];

beforeEach(async () => {
  const o = ortamKur();
  mkdirSync(join(o.dizin, "gizli"));
  dosya = join(o.dizin, "gizli/.env");
  process.env.GIZLI_DOSYASI = dosya;
  istekler = [];
  servis = createServer((i, y) => {
    let govde = "";
    i.on("data", (d) => (govde += d)).on("end", () => {
      istekler.push({ yontem: i.method, yol: i.url, govde });
      y.setHeader("content-type", "application/json");
      y.end(JSON.stringify(ornek(i.url === "/baglanti" ? "baglanti.json" : "baglanti-testi.json")));
    });
  });
  await new Promise<void>((t) => servis.listen(0, "127.0.0.1", t));
  const a = await ayarlariOku();
  a.servisler.seslendir = `http://127.0.0.1:${(servis.address() as any).port}`;
  a.servisler.wan_uret = "http://127.0.0.1:9";
  await ayarlariKaydet(a);
});
afterEach(() => {
  servis.close();
  delete process.env.GIZLI_DOSYASI;
});

const baglam = (saglayici: string) => ({ params: Promise.resolve({ saglayici }) });
const istek = (yontem: string, govde?: unknown, basliklar: Record<string, string> = {}) =>
  new Request("http://127.0.0.1:3000/api/baglantilar/x", {
    method: yontem,
    headers: { "content-type": "application/json", "sec-fetch-site": "same-origin", ...basliklar },
    body: govde === undefined ? undefined : JSON.stringify(govde),
  });

describe("Hesap bağlantıları", () => {
  it("anahtar yalnızca gizli/.env dosyasına yazılır (0600), yanıtta ve servise giden istekte bulunmaz", async () => {
    writeFileSync(dosya, "# not\nBASKA=1\nELEVENLABS_API_KEY=eski_anahtar\n");
    const y = await PUT(istek("PUT", { anahtar: `  ${ANAHTAR} ` }), baglam("elevenlabs"));
    expect(y.status).toBe(200);
    const metin = await y.text();
    expect(dogrula("baglanti", JSON.parse(metin))).toBeNull();
    expect(readFileSync(dosya, "utf8")).toBe(`# not\nBASKA=1\nELEVENLABS_API_KEY=${ANAHTAR}\n`);
    expect(statSync(dosya).mode & 0o777).toBe(0o600);
    expect(readdirSync(join(dosya, ".."))).toEqual([".env"]);
    expect(metin + JSON.stringify(istekler)).not.toContain(ANAHTAR);
  });

  it("iki hesap birbirini bozmaz; silme yalnızca o hesabın satırlarını kaldırır", async () => {
    await Promise.all([
      PUT(istek("PUT", { anahtar: ANAHTAR }), baglam("elevenlabs")),
      PUT(istek("PUT", { anahtar_id: "kimlik-123456", anahtar_gizli: "gizli-123456" }), baglam("higgsfield")),
    ]);
    expect(readFileSync(dosya, "utf8").trim().split("\n").sort()).toEqual([
      `ELEVENLABS_API_KEY=${ANAHTAR}`,
      "HIGGSFIELD_API_KEY_ID=kimlik-123456",
      "HIGGSFIELD_API_KEY_SECRET=gizli-123456",
    ]);
    expect((await DELETE(istek("DELETE"), baglam("higgsfield"))).status).toBe(200);
    expect(readFileSync(dosya, "utf8")).toBe(`ELEVENLABS_API_KEY=${ANAHTAR}\n`);
  });

  it.each([
    ["elevenlabs", {}],
    ["elevenlabs", { anahtar: "kisa" }],
    ["elevenlabs", { anahtar: "sk_deneme_01234\nINSTAGRAM_ACCESS_TOKEN=x" }],
    ["higgsfield", { anahtar_id: "kimlik-123456" }],
    ["higgsfield", { anahtar_id: "kimlik:123456", anahtar_gizli: "gizli-123456" }],
    ["baska", { anahtar: ANAHTAR }],
    ["constructor", { anahtar: ANAHTAR }],
  ])("geçersiz giriş yazılmaz: %s %j", async (saglayici, govde) => {
    writeFileSync(dosya, "BASKA=1\n");
    expect((await PUT(istek("PUT", govde), baglam(saglayici))).status).toBe(422);
    expect(readFileSync(dosya, "utf8")).toBe("BASKA=1\n");
  });

  it("başka siteden gelen istek reddedilir", async () => {
    for (const b of [{ "sec-fetch-site": "cross-site" }, { "content-type": "text/plain" }]) {
      expect((await PUT(istek("PUT", { anahtar: ANAHTAR }, b), baglam("elevenlabs"))).status).toBe(403);
      expect((await DELETE(istek("DELETE", undefined, b), baglam("elevenlabs"))).status).toBe(403);
      expect((await POST(istek("POST", undefined, b), baglam("elevenlabs"))).status).toBe(403);
    }
    expect(istekler).toEqual([]);
  });

  it("durum listesi: kapalı servis diğerini engellemez", async () => {
    const y = await (await GET()).json();
    expect(y.elevenlabs).toEqual(ornek("baglanti.json"));
    expect(y.higgsfield).toMatchObject({ bagli: false, hata: expect.stringContaining("ulaşılamadı") });
  });

  it("bağlantı testini servis yapar", async () => {
    expect(await (await POST(istek("POST"), baglam("elevenlabs"))).json()).toEqual(ornek("baglanti-testi.json"));
    expect(istekler).toEqual([{ yontem: "POST", yol: "/baglanti/test", govde: "" }]);
    expect((await POST(istek("POST"), baglam("higgsfield"))).status).toBe(503);
  });

  it("ses, model ve kullanım seçimi ayarlar şemasına uyar", async () => {
    const a = await ayarlariOku();
    a.seslendir = { ...a.seslendir, saglayici: "elevenlabs", elevenlabs: { model: "eleven_v4", emel_ses_id: "KadinSesKimligi00001" } };
    a.wan_uret = { ...a.wan_uret, mod: "higgsfield", higgsfield: { model: "kling-4.5-preview" } };
    await ayarlariKaydet(a);
    a.seslendir.elevenlabs.api_key = ANAHTAR;
    await expect(ayarlariKaydet(a)).rejects.toMatchObject({ kod: "GECERSIZ_AYAR" });
  });
});
