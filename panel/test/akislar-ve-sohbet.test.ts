import { createServer, type Server } from "node:http";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GET as calismaGET } from "../src/app/api/akislar/calisma/route";
import { BicimliMetin } from "../src/bilesenler/BicimliMetin";
import { adimlariOzetle, akisGrubu, akisOzeti, grupDurumu, gruplara, kisaSure, sadeHata } from "../src/lib/akisOzeti";
import type { Akis, AkisCalismasi } from "../src/lib/n8n";
import { bloklar, satirIci } from "../src/lib/yaziBicimi";

const SIMDI = Date.parse("2026-12-23T10:00:00Z");
const calisma = (durum: AkisCalismasi["durum"], saatOnce: number): AkisCalismasi => ({
  id: `${durum}-${saatOnce}`,
  durum,
  baslangic: new Date(SIMDI - saatOnce * 3600_000).toISOString(),
  nasil: "webhook",
  baglanti: "",
});
const akis = (id: string, etkin: boolean, son: AkisCalismasi[]): Akis => ({ id, ad: id, aciklama: "", etkin, tetikleyici: "", zamanlama: [], baglanti: "", son_calismalar: son });

describe("n8n Akışları sayfası: gruplar ve özet", () => {
  const liste = [
    akis("UretimVeKurgu", true, [calisma("suruyor", 0.1), calisma("basarili", 3)]),
    akis("Yayin", true, [calisma("hatali", 2), calisma("basarili", 30)]),
    akis("Istatistik", true, []),
    akis("Zamanlama", false, []),
    akis("AracIsi", true, [calisma("basarili", 1)]),
    akis("YeniAkis", true, []),
  ];

  it("akışlar Üretim, Paylaşım, Analiz ve Arka plan gruplarına ayrılır; tanınmayan arka plana düşer", () => {
    expect(gruplara(liste).map((g) => [g.id, g.akislar.map((a) => a.id)])).toEqual([
      ["uretim", ["UretimVeKurgu", "Zamanlama"]],
      ["paylasim", ["Yayin"]],
      ["analiz", ["Istatistik"]],
      ["arka", ["AracIsi", "YeniAkis"]],
    ]);
    expect(akisGrubu("SaglikKontrolu")).toBe("arka");
  });

  it("özet: açık akış, son 24 saatteki çalışma ve hata, süren ve hatalı akışlar", () => {
    expect(akisOzeti(liste, SIMDI)).toEqual({ acik: 5, toplam: 6, gunluk: 4, gunlukHata: 1, suren: ["UretimVeKurgu"], hatali: ["Yayin"] });
    expect(grupDurumu([liste[0]]).tur).toBe("suruyor");
    expect(grupDurumu([liste[1]])).toMatchObject({ tur: "hata", metin: expect.stringContaining("Yayin") });
    expect(grupDurumu([liste[2]]).tur).toBe("bos");
    expect(grupDurumu([liste[4]]).tur).toBe("tamam");
  });

  it("çalışmanın adımları başlama sırasıyla, döngüdekiler toplanarak özetlenir", () => {
    const adimlar = adimlariOzetle({
      "Sahneyi üret": [
        { startTime: 20, executionTime: 1000, executionStatus: "success" },
        { startTime: 40, executionTime: 1500, executionStatus: "success" },
      ],
      Webhook: [{ startTime: 10, executionTime: 2, executionStatus: "success" }],
      "Kurguyu başlat": [{ startTime: 60, executionTime: 30, executionStatus: "error", error: { message: "x" } }],
    });
    expect(adimlar).toEqual([
      { ad: "Webhook", sure: 2, kez: 1, durum: "basarili" },
      { ad: "Sahneyi üret", sure: 2500, kez: 2, durum: "basarili" },
      { ad: "Kurguyu başlat", sure: 30, kez: 1, durum: "hatali" },
    ]);
    expect(adimlariOzetle(undefined)).toEqual([]);
  });

  it("teknik hata sade Türkçeye çevrilir; süre kısa yazılır", () => {
    expect(sadeHata("connect ECONNREFUSED 172.18.0.7:8000")).toMatch(/ulaşılamadı/);
    expect(sadeHata("The service was not able to process your request")).toMatch(/işleyemedi/);
    expect(sadeHata("Authorization failed - please check your credentials")).toMatch(/Yetki/);
    expect(sadeHata("Sahne planı eksik")).toBe("Sahne planı eksik");
    expect(kisaSure(850)).toBe("850 ms");
    expect(kisaSure(4200)).toBe("4,2 sn");
    expect(kisaSure(192_000)).toBe("3 dk 12 sn");
  });
});

describe("Çalışma ayrıntısı (GET /api/akislar/calisma)", () => {
  const ANAHTAR = "anahtar";
  let sunucu: Server;
  let adres = "";
  beforeAll(async () => {
    sunucu = createServer((q, r) => {
      r.setHeader("content-type", "application/json");
      if (q.headers["x-n8n-api-key"] !== ANAHTAR) return r.writeHead(401).end("{}");
      if (q.url === "/api/v1/executions/43?includeData=true") {
        return r.end(
          JSON.stringify({
            id: "43",
            workflowId: "UretimVeKurgu",
            status: "error",
            startedAt: "2026-12-03T05:20:39.788Z",
            stoppedAt: "2026-12-03T05:20:44.849Z",
            data: {
              resultData: {
                runData: {
                  Webhook: [{ startTime: 1, executionTime: 3, executionStatus: "success", data: { main: [[{ json: { gizli: "çıktı" } }]] } }],
                  "Sahneyi üret": [{ startTime: 5, executionTime: 5000, executionStatus: "error", error: { message: "connect ECONNREFUSED 10.0.0.2:8000" } }],
                },
                error: { message: "connect ECONNREFUSED 10.0.0.2:8000", node: { name: "Sahneyi üret" } },
              },
            },
          }),
        );
      }
      r.writeHead(404).end("{}");
    });
    await new Promise<void>((ok) => sunucu.listen(0, "127.0.0.1", ok));
    adres = `http://127.0.0.1:${(sunucu.address() as { port: number }).port}`;
  });
  afterAll(() => sunucu.close());
  beforeEach(() => {
    process.env.N8N_ADRESI = adres;
    process.env.N8N_EDITOR_ADRESI = "http://127.0.0.1:5678";
    process.env.N8N_API_KEY = ANAHTAR;
  });
  const iste = async (id: string) => {
    const r = await calismaGET(new Request(`http://x/api/akislar/calisma?id=${encodeURIComponent(id)}`));
    return { kod: r.status, veri: await r.json() };
  };

  it("adımlar, süreleri ve sade hata gelir; adımların çıktı verisi gelmez", async () => {
    const { kod, veri } = await iste("43");
    expect(kod).toBe(200);
    expect(veri).toMatchObject({
      id: "43",
      durum: "hatali",
      adimlar: [
        { ad: "Webhook", sure: 3, kez: 1, durum: "basarili" },
        { ad: "Sahneyi üret", sure: 5000, kez: 1, durum: "hatali" },
      ],
      hata: { adim: "Sahneyi üret", mesaj: expect.stringMatching(/ulaşılamadı/), teknik: expect.stringContaining("ECONNREFUSED") },
      baglanti: "http://127.0.0.1:5678/workflow/UretimVeKurgu/executions/43",
    });
    expect(JSON.stringify(veri)).not.toContain("gizli");
  });

  it("geçersiz kimlik 422; bulunamayan veya anahtarsız 502", async () => {
    expect((await iste("../x")).kod).toBe(422);
    expect((await iste("99")).kod).toBe(502);
    delete process.env.N8N_API_KEY;
    expect((await iste("43")).kod).toBe(502);
  });
});

describe("Sohbet: şefin yazısının biçimi", () => {
  const html = (metin: string) => renderToStaticMarkup(createElement(BicimliMetin, { metin }));

  it("**kalın**, *eğik*, `kod` ve bağlantı parçalara ayrılır", () => {
    expect(satirIci("Bu **çok önemli** ve *ince* bir `ayar`.")).toEqual([
      { tur: "metin", metin: "Bu " },
      { tur: "kalin", ic: [{ tur: "metin", metin: "çok önemli" }] },
      { tur: "metin", metin: " ve " },
      { tur: "egik", ic: [{ tur: "metin", metin: "ince" }] },
      { tur: "metin", metin: " bir " },
      { tur: "kod", metin: "ayar" },
      { tur: "metin", metin: "." },
    ]);
    expect(html("**Konu:** Pisagor")).toContain("<strong class=\"font-bold\">Konu:</strong> Pisagor");
    expect(html("[n8n](https://n8n.io)")).toContain('href="https://n8n.io"');
  });

  it("kapanmayan işaret, çarpma ve alt çizgili adlar düz yazı kalır", () => {
    expect(satirIci("2*3*4 = 24")).toEqual([{ tur: "metin", metin: "2*3*4 = 24" }]);
    expect(satirIci("**yarım")).toEqual([{ tur: "metin", metin: "**yarım" }]);
    expect(satirIci("wan_uret ve yerel_model")).toEqual([{ tur: "metin", metin: "wan_uret ve yerel_model" }]);
  });

  it("listeler, başlıklar ve paragraflar ayrılır", () => {
    expect(bloklar("# Plan\nİlk satır\nikinci satır\n\n- bir\n- **iki**\n1. ilk\n2. son").map((b) => b.tur)).toEqual(["baslik", "paragraf", "liste", "liste"]);
    const h = html("- bir\n- iki");
    expect(h).toContain("<ul");
    expect(h.match(/<li>/g)).toHaveLength(2);
  });

  it("ham HTML ve javascript: bağlantısı çalışmaz, yazı olarak görünür", () => {
    const h = html('<script>alert(1)</script> <img src=x onerror=alert(1)> [tıkla](javascript:alert(1)) **<b>x</b>**');
    expect(h).not.toContain("<script");
    expect(h).not.toContain("<img");
    expect(h).not.toContain('href="javascript');
    expect(h).toContain("&lt;script&gt;");
    expect(h).toContain("<strong class=\"font-bold\">&lt;b&gt;x&lt;/b&gt;</strong>");
  });
});
