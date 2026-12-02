import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { uygulamaOlustur } from "../src/app.js";
import { Dogrulayici } from "../src/sema.js";

const SOZLESME = process.env.SOZLESME_KLASORU ?? "/app/sozlesme";
const dogrulayici = new Dogrulayici(join(SOZLESME, "semalar"));
const ornekIstek = JSON.parse(readFileSync(join(SOZLESME, "ornekler/istatistik-al-istegi.json"), "utf8"));
const ornekIstatistik = JSON.parse(readFileSync(join(SOZLESME, "ornekler/istatistik.json"), "utf8"));
const TOKEN = "GIZLI-DENEME-ANAHTARI-123";
const SABIT_ZAMAN = new Date("2026-12-05T08:00:00.000Z");

let dizin: string;
let ayarDosyasi: string;

function ayarla(mod: "sahte" | "gercek" | null) {
  const ayarlar = JSON.parse(readFileSync(join(SOZLESME, "ornekler/ayarlar.json"), "utf8"));
  if (mod) ayarlar.instagram.yayin_modu = mod;
  writeFileSync(ayarDosyasi, JSON.stringify(ayarlar));
}

function uygulama(secenek: { token?: string; fetch?: typeof fetch } = {}) {
  return uygulamaOlustur({
    env: { SOZLESME_KLASORU: SOZLESME, AYARLAR_DOSYASI: ayarDosyasi, INSTAGRAM_ACCESS_TOKEN: secenek.token ?? "" },
    calismaDizini: dizin,
    fetch: secenek.fetch,
    simdi: () => SABIT_ZAMAN,
  });
}

async function isBitir(app: ReturnType<typeof uygulama>, govde: unknown) {
  const y = await app.inject({ method: "POST", url: "/isler", payload: govde as any });
  expect(y.statusCode).toBe(202);
  expect(dogrulayici.dogrula("is-baslatildi", y.json())).toBeNull();
  for (let i = 0; i < 200; i++) {
    const d = (await app.inject({ method: "GET", url: `/isler/${y.json().is_id}` })).json();
    if (d.durum === "tamamlandi" || d.durum === "hata") {
      expect(dogrulayici.dogrula("is-durumu", d)).toBeNull();
      return d;
    }
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error("iş bitmedi");
}

/** Sahte Instagram Graph API: medya kimliği → alanlar ve metrikler. */
function sahteGraph(medyalar: Record<string, { alanlar: any; metrikler: Record<string, number | "desteklenmiyor"> }>) {
  const cagrilar: { url: string; yetki: string }[] = [];
  const f = vi.fn(async (url: string, init?: any) => {
    cagrilar.push({ url, yetki: init?.headers?.Authorization });
    const u = new URL(url);
    const [, , id, alt] = u.pathname.split("/");
    const cevap = (govde: unknown, durum = 200) =>
      new Response(JSON.stringify(govde), { status: durum, headers: { "content-type": "application/json" } });
    if (init?.headers?.Authorization !== `Bearer ${TOKEN}`) {
      return cevap({ error: { message: "Invalid OAuth access token", code: 190 } }, 400);
    }
    const m = medyalar[id];
    if (!m) return cevap({ error: { message: `Object with ID '${id}' does not exist`, code: 100, error_subcode: 33 } }, 400);
    if (!alt) return cevap({ id, ...m.alanlar });
    const metrik = u.searchParams.get("metric")!;
    const deger = m.metrikler[metrik];
    if (deger === undefined || deger === "desteklenmiyor") {
      return cevap({ error: { message: `(#100) metric[0] must be one of the following values: ...`, code: 100 } }, 400);
    }
    return cevap({ data: [{ name: metrik, period: "lifetime", values: [{ value: deger }] }] });
  });
  return { fetch: f as unknown as typeof fetch, cagrilar };
}

beforeEach(() => {
  dizin = mkdtempSync(join(tmpdir(), "istatistik-"));
  mkdirSync(join(dizin, "veri"));
  ayarDosyasi = join(dizin, "ayarlar.test.json");
  ayarla("sahte");
});
afterEach(() => vi.restoreAllMocks());

describe("/saglik", () => {
  it.each([
    ["sahte", "sahte"],
    ["gercek", "yok"],
  ] as const)("mod %s → %s, şemaya uygun", async (mod, beklenen) => {
    ayarla(mod);
    const y = await uygulama().inject({ method: "GET", url: "/saglik" });
    expect(y.statusCode).toBe(200);
    expect(dogrulayici.dogrula("saglik", y.json())).toBeNull();
    expect(y.json()).toMatchObject({ arac: "istatistik-al", mod: beklenen });
  });

  it("ayarlar okunamazsa sahte mod", async () => {
    ayarDosyasi = join(dizin, "yok.json");
    expect((await uygulama().inject({ method: "GET", url: "/saglik" })).json().mod).toBe("sahte");
    writeFileSync((ayarDosyasi = join(dizin, "bozuk.json")), "{bozuk");
    expect((await uygulama().inject({ method: "GET", url: "/saglik" })).json().mod).toBe("sahte");
  });
});

describe("istek doğrulama", () => {
  it.each([
    ["boş medya_idleri", { medya_idleri: [] }],
    ["medya_idleri yok", { cikti_dosyasi: "veri/x.json" }],
    ["fazla alan", { medya_idleri: ["1"], fazla: true }],
    ["yanlış tür", { medya_idleri: "1" }],
  ])("%s → 422 GECERSIZ_ISTEK", async (_ad, govde) => {
    const y = await uygulama().inject({ method: "POST", url: "/isler", payload: govde });
    expect(y.statusCode).toBe(422);
    expect(y.json().kod).toBe("GECERSIZ_ISTEK");
  });

  it("JSON olmayan gövde → 422", async () => {
    const y = await uygulama().inject({
      method: "POST", url: "/isler", payload: "json degil", headers: { "content-type": "application/json" },
    });
    expect(y.statusCode).toBe(422);
    expect(y.json().kod).toBe("GECERSIZ_ISTEK");
  });

  it("bilinmeyen is_id → 404 IS_BULUNAMADI", async () => {
    const y = await uygulama().inject({ method: "GET", url: "/isler/is-olmayan" });
    expect(y.statusCode).toBe(404);
    expect(y.json().kod).toBe("IS_BULUNAMADI");
  });
});

describe("sahte mod", () => {
  it("örnek istek: her kimliğe ilk gönderinin sayısal değerleri, dosya yazılır, internet çağrılmaz", async () => {
    const graph = sahteGraph({});
    const d = await isBitir(uygulama({ token: TOKEN, fetch: graph.fetch }), ornekIstek);
    expect(d.durum).toBe("tamamlandi");
    expect(dogrulayici.dogrula("istatistik", d.sonuc)).toBeNull();
    expect(d.sonuc.toplama_zamani).toBe("2026-12-05T08:00:00Z");
    const ilk = ornekIstatistik.gonderiler[0];
    expect(d.sonuc.gonderiler).toEqual(
      ornekIstek.medya_idleri.map((medya_id: string) => ({
        medya_id, izlenme: ilk.izlenme, erisim: ilk.erisim, begeni: ilk.begeni,
        yorum: ilk.yorum, kaydetme: ilk.kaydetme, paylasim: ilk.paylasim,
      })),
    );
    const dosya = JSON.parse(readFileSync(join(dizin, ornekIstek.cikti_dosyasi), "utf8"));
    expect(dosya).toEqual(d.sonuc);
    expect(readdirSync(join(dizin, "veri/istatistik")).filter((f) => f.endsWith(".tmp"))).toEqual([]);
    expect(graph.fetch).not.toHaveBeenCalled();
  });

  it("cikti_dosyasi yoksa yalnızca iş sonucu döner", async () => {
    const d = await isBitir(uygulama(), { medya_idleri: ["42"] });
    expect(d.durum).toBe("tamamlandi");
    expect(existsSync(join(dizin, "veri/istatistik"))).toBe(false);
  });
});

describe("gerçek mod (sahte Graph API ile)", () => {
  beforeEach(() => ayarla("gercek"));

  const reel = {
    alanlar: { permalink: "https://www.instagram.com/reel/ABC/", timestamp: "2026-12-04T09:05:00+0000", like_count: 87, comments_count: 6 },
    metrikler: { views: 1240, reach: 980, saved: 14, shares: 9 },
  };

  it("bütün değerler doğru alanlara yazılır; anahtar yalnızca Authorization başlığında", async () => {
    const graph = sahteGraph({ "111": reel });
    const d = await isBitir(uygulama({ token: TOKEN, fetch: graph.fetch }), { medya_idleri: ["111"], cikti_dosyasi: "veri/istatistik/g.json" });
    expect(d.durum).toBe("tamamlandi");
    expect(d.sonuc.gonderiler).toEqual([
      { medya_id: "111", permalink: "https://www.instagram.com/reel/ABC/", yayin_zamani: "2026-12-04T09:05:00Z",
        izlenme: 1240, erisim: 980, begeni: 87, yorum: 6, kaydetme: 14, paylasim: 9 },
    ]);
    expect(dogrulayici.dogrula("istatistik", d.sonuc)).toBeNull();
    expect(graph.cagrilar.every((c) => !c.url.includes(TOKEN) && c.yetki === `Bearer ${TOKEN}`)).toBe(true);
    expect(graph.cagrilar[0].url).toContain("https://graph.facebook.com/v27.0/111?");
  });

  it("Instagram'ın vermediği değerler sonuçta yer almaz (sıfır/tahmin yok)", async () => {
    const graph = sahteGraph({
      "222": { alanlar: { comments_count: 0 }, metrikler: { views: 310, reach: "desteklenmiyor", saved: "desteklenmiyor", shares: "desteklenmiyor" } },
    });
    const d = await isBitir(uygulama({ token: TOKEN, fetch: graph.fetch }), { medya_idleri: ["222"] });
    expect(d.durum).toBe("tamamlandi");
    expect(d.sonuc.gonderiler).toEqual([{ medya_id: "222", izlenme: 310, yorum: 0 }]);
  });

  it("var olmayan medya → MEDYA_BULUNAMADI, dosya yazılmaz", async () => {
    const graph = sahteGraph({ "111": reel });
    const d = await isBitir(uygulama({ token: TOKEN, fetch: graph.fetch }), { medya_idleri: ["111", "999"], cikti_dosyasi: "veri/istatistik/x.json" });
    expect(d.durum).toBe("hata");
    expect(d.hata.kod).toBe("MEDYA_BULUNAMADI");
    expect(d.sonuc).toBeUndefined();
    expect(existsSync(join(dizin, "veri/istatistik/x.json"))).toBe(false);
  });

  it("anahtar boş → ANAHTAR_YOK, Instagram'a istek gitmez, servis çökmez", async () => {
    const graph = sahteGraph({ "111": reel });
    const app = uygulama({ token: "", fetch: graph.fetch });
    const d = await isBitir(app, { medya_idleri: ["111"] });
    expect(d.hata.kod).toBe("ANAHTAR_YOK");
    expect(graph.fetch).not.toHaveBeenCalled();
    expect((await app.inject({ method: "GET", url: "/saglik" })).statusCode).toBe(200);
  });

  it("geçersiz anahtar → ANAHTAR_GECERSIZ ve anahtar yanıtta geçmez", async () => {
    const graph = sahteGraph({ "111": reel });
    const d = await isBitir(uygulama({ token: "YANLIS-ANAHTAR-XYZ", fetch: graph.fetch }), { medya_idleri: ["111"] });
    expect(d.hata.kod).toBe("ANAHTAR_GECERSIZ");
    expect(JSON.stringify(d)).not.toContain("YANLIS-ANAHTAR-XYZ");
  });

  it("ağ hatası → BAGLANTI_HATASI", async () => {
    const f = vi.fn(async () => { throw new TypeError("fetch failed"); }) as unknown as typeof fetch;
    const d = await isBitir(uygulama({ token: TOKEN, fetch: f }), { medya_idleri: ["111"] });
    expect(d.hata.kod).toBe("BAGLANTI_HATASI");
  });

  it("veri/ dışındaki çıktı yolu → GECERSIZ_YOL, Instagram'a istek gitmez", async () => {
    const graph = sahteGraph({ "111": reel });
    const d = await isBitir(uygulama({ token: TOKEN, fetch: graph.fetch }), { medya_idleri: ["111"], cikti_dosyasi: "../disari.json" });
    expect(d.hata.kod).toBe("GECERSIZ_YOL");
    expect(graph.fetch).not.toHaveBeenCalled();
  });
});
