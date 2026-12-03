import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GET } from "../src/app/api/akislar/route";
import { adimKaynaklari, kaynak } from "../src/lib/kaynak";
import { akislar, zamanlamaMetni } from "../src/lib/n8n";
import type { Olay } from "../src/lib/tipler";

const ANAHTAR = "test-anahtari";
const not = (metin: string) => ({ type: "n8n-nodes-base.stickyNote", parameters: { content: metin } });
const AKISLAR = [
  { id: "Zamanlama", name: "Zamanlama", active: false, isArchived: false, nodes: [
    not("## Zamanlama\nİçerik ve analiz çalıştırmalarını zamanı gelince başlatır.\n\n**Değiştirilebilir:** saatler"),
    { type: "n8n-nodes-base.scheduleTrigger", parameters: { rule: { interval: [{ field: "days", triggerAtHour: 10, triggerAtMinute: 0 }] } } },
    { type: "n8n-nodes-base.scheduleTrigger", parameters: { rule: { interval: [{ field: "weeks", triggerAtDay: [1], triggerAtHour: 9 }] } } },
  ] },
  { id: "SaglikKontrolu", name: "Sağlık kontrolü", active: true, isArchived: false, nodes: [{ type: "n8n-nodes-base.manualTrigger" }, { type: "n8n-nodes-base.webhook" }] },
  { id: "UretimVeKurgu", name: "Üretim ve kurgu", active: true, isArchived: false, nodes: [
    not("## Üretim ve kurgu\nSahne planındaki sahneleri **sırayla** üretir, seslendirir ve kurgular.\n\nŞef başlatır."),
    { type: "n8n-nodes-base.webhook" },
  ] },
  { id: "Eski", name: "Arşivlenmiş", active: false, isArchived: true, nodes: [] },
];
const CALISMALAR: Record<string, any[]> = {
  UretimVeKurgu: [
    { id: "60", status: "success", mode: "webhook", startedAt: "2026-12-03T05:32:15.595Z", stoppedAt: "2026-12-03T05:33:05.952Z" },
    { id: "43", status: "error", mode: "webhook", startedAt: "2026-12-03T05:20:39.788Z", stoppedAt: "2026-12-03T05:20:44.849Z" },
    { id: "70", status: "running", mode: "webhook", startedAt: "2026-12-03T06:00:00.000Z", stoppedAt: null },
  ],
};

let sunucu: Server;
let adres = "";
const gelen: string[] = [];

beforeAll(async () => {
  sunucu = createServer((istek, yanit) => {
    gelen.push(istek.url ?? "");
    const json = (kod: number, veri: unknown) => {
      yanit.writeHead(kod, { "content-type": "application/json" });
      yanit.end(JSON.stringify(veri));
    };
    if (istek.headers["x-n8n-api-key"] !== ANAHTAR) return json(401, { message: "unauthorized" });
    const url = new URL(istek.url ?? "/", "http://x");
    if (url.pathname === "/api/v1/workflows") return json(200, { data: AKISLAR, nextCursor: null });
    if (url.pathname === "/api/v1/executions") return json(200, { data: CALISMALAR[url.searchParams.get("workflowId") ?? ""] ?? [], nextCursor: null });
    json(404, {});
  });
  await new Promise<void>((r) => sunucu.listen(0, "127.0.0.1", r));
  adres = `http://127.0.0.1:${(sunucu.address() as { port: number }).port}`;
});
afterAll(() => sunucu.close());
beforeEach(() => {
  process.env.N8N_ADRESI = adres;
  process.env.N8N_EDITOR_ADRESI = "http://127.0.0.1:5678";
  process.env.N8N_API_KEY = ANAHTAR;
  process.env.N8N_ZAMAN_ASIMI_MS = "1500";
});

describe("Akışlar (n8n API'si)", () => {
  it("akışlar sırayla, açıklama, etkinlik, zamanlama, editör bağlantısı ve son çalışmalarıyla gelir", async () => {
    const { n8n, akislar: liste } = await akislar();
    expect(n8n).toEqual({ erisilebilir: true, editor: "http://127.0.0.1:5678" });
    expect(liste.map((a) => a.id)).toEqual(["UretimVeKurgu", "Zamanlama", "SaglikKontrolu"]); // arşivlenen yok, sıra sabit
    const [uretim, zamanlama, saglik] = liste;
    expect(uretim).toMatchObject({
      ad: "Üretim ve kurgu",
      aciklama: "Sahne planındaki sahneleri sırayla üretir, seslendirir ve kurgular.",
      etkin: true,
      tetikleyici: "Şef (ajans akis uretim-ve-kurgu)",
      baglanti: "http://127.0.0.1:5678/workflow/UretimVeKurgu",
    });
    expect(uretim.son_calismalar.map((c) => c.durum)).toEqual(["basarili", "hatali", "suruyor"]);
    expect(uretim.son_calismalar[0].baglanti).toBe("http://127.0.0.1:5678/workflow/UretimVeKurgu/executions/60");
    expect(zamanlama).toMatchObject({ etkin: false, tetikleyici: "Zamanlama", zamanlama: ["Her gün 10:00", "Her pazartesi 09:00"] });
    expect(saglik.tetikleyici).toBe("Elle");
    expect(gelen.some((u) => u.startsWith("/api/v1/executions?workflowId=UretimVeKurgu&limit=5"))).toBe(true);
  });

  it("anahtar yoksa, geçersizse veya n8n kapalıysa hata fırlatmaz; anlaşılır uyarı döner", async () => {
    process.env.N8N_API_KEY = "";
    expect((await akislar()).n8n).toMatchObject({ erisilebilir: false, hata: expect.stringContaining("N8N_API_KEY") });
    process.env.N8N_API_KEY = "yanlis";
    expect((await akislar()).n8n).toMatchObject({ erisilebilir: false, hata: expect.stringContaining("geçersiz") });
    process.env.N8N_API_KEY = ANAHTAR;
    process.env.N8N_ADRESI = "http://127.0.0.1:9";
    const kapali = await akislar();
    expect(kapali).toMatchObject({ n8n: { erisilebilir: false, hata: expect.stringContaining("n8n'e ulaşılamıyor") }, akislar: [] });
    const yanit = await GET();
    expect(yanit.status).toBe(200);
    expect((await yanit.json()).n8n.erisilebilir).toBe(false);
  });

  it("zamanlama kuralları Türkçe okunur", () => {
    expect(zamanlamaMetni({ field: "minutes", minutesInterval: 1 })).toBe("Her 1 dakikada");
    expect(zamanlamaMetni({ field: "weeks", triggerAtDay: [1, 4], triggerAtHour: 9, triggerAtMinute: 30 })).toBe("Her pazartesi, perşembe 09:30");
    expect(zamanlamaMetni({ field: "cronExpression", expression: "0 10 * * *" })).toBe("cron: 0 10 * * *");
  });
});

describe("Olay ve adım kaynağı (şef, alt ajan, n8n akışı, çalıştırıcı)", () => {
  const z = "2026-12-03T05:32:15Z";
  const olaylar: Olay[] = [
    { zaman: z, tur: "baslangic", mesaj: "İçerik çalıştırması başladı." },
    { zaman: z, tur: "adim", adim: "konu", ajan: "orkestrator", mesaj: "Konu adımı başladı.", veri: { durum: "calisiyor" } },
    { zaman: z, tur: "ajan_mesaji", ajan: "konu", mesaj: "Konu seçildi." },
    { zaman: z, tur: "arac_cagrisi", ajan: "n8n", mesaj: 'n8n "Üretim ve kurgu" akışı başladı.', veri: { arac: "n8n", akis: "uretim-ve-kurgu" } },
    { zaman: z, tur: "adim", adim: "uretim", ajan: "n8n", mesaj: "Üretim adımı tamamlandı.", veri: { durum: "tamamlandi", akis: "uretim-ve-kurgu" } },
    { zaman: z, tur: "adim", adim: "yayin", ajan: "n8n", mesaj: "Yayın adımı başladı.", veri: { durum: "calisiyor", akis: "yayin" } },
    { zaman: z, tur: "ajan_mesaji", ajan: "yayin", mesaj: "Paylaşım metni hazır." },
    { zaman: z, tur: "adim", adim: "analiz", ajan: "calistirici", mesaj: "Analiz adımı tamamlandı.", veri: { durum: "tamamlandi" } },
    { zaman: z, tur: "adim", adim: "kurgu", mesaj: "n8n öncesi çalıştırma: ajan alanı yok.", veri: { durum: "tamamlandi" } },
  ];

  it("her olayın kaynağı ayırt edilir; n8n akışı adıyla, yayın ajanı ile Yayın akışı karışmaz", () => {
    expect(olaylar.map((o) => kaynak(o).ad)).toEqual([
      "Çalıştırıcı", "Şef", "Konu ajanı", "n8n · Üretim ve kurgu", "n8n · Üretim ve kurgu", "n8n · Yayın", "Yayın ajanı", "Çalıştırıcı", "Çalıştırıcı",
    ]);
    expect(olaylar.map((o) => kaynak(o).tur)).toEqual(["calistirici", "sef", "alt_ajan", "n8n", "n8n", "n8n", "alt_ajan", "calistirici", "calistirici"]);
  });

  it("adımları yürüten: son adım olayının kaynağı; ajan alanı olmayan eski olaylar tahmin edilmez", () => {
    const y = adimKaynaklari(olaylar);
    expect(Object.fromEntries(Object.entries(y).map(([a, k]) => [a, k.ad]))).toEqual({
      konu: "Şef",
      uretim: "n8n · Üretim ve kurgu",
      yayin: "n8n · Yayın",
      analiz: "Çalıştırıcı",
    });
  });
});
