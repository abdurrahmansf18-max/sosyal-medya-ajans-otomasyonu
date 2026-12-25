import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as cizimGET } from "../src/app/api/akislar/cizim/route";
import { GET as ilerlemeGET } from "../src/app/api/model/ilerleme/route";
import KOPYA from "../src/lib/n8n-akislari.json";
import { ORNEK_OLAYLAR } from "../src/lib/canli";
import { modelAni, modelTanimi, planliSahneSayisi, sahneIsleri } from "../src/lib/modelCanli";
import { akisCizimi } from "../src/lib/n8n";
import { cizimiKur, n8nAni, type N8nCizimi, olayKutusu, simdikiAkis, surenAkis, TETIKLEYICI_KUTU, yolBul } from "../src/lib/n8nCanli";
import type { Olay } from "../src/lib/tipler";
import { ortamKur, PANEL } from "./yardimci";

const AKIS_KLASORU = join(PANEL, "../n8n/akislar");
const olay = (tur: Olay["tur"], veri: Record<string, unknown>, ek: Partial<Olay> = {}): Olay =>
  ({ zaman: "2026-12-23T10:00:00+03:00", tur, ajan: "n8n", mesaj: "", veri, ...ek }) as Olay;
const cizim = (akis: string) => (KOPYA as N8nCizimi[]).find((c) => c.akis === akis)!;

describe("n8n görünümü: olaydan kutuya", () => {
  it("akış başı/sonu, adım, defter, araç ve plan olayları akıştaki kutulara düşer", () => {
    const akis = "uretim-ve-kurgu";
    expect(olayKutusu(olay("arac_cagrisi", { arac: "n8n", akis }))).toEqual({ akis, kutu: TETIKLEYICI_KUTU, sinir: "bas" });
    expect(olayKutusu(olay("arac_sonucu", { arac: "n8n", akis, durum: "tamamlandi" }))).toMatchObject({ kutu: "Sonucu bildir", sinir: "son" });
    expect(olayKutusu(olay("uyari", { arac: "n8n", akis, durum: "hata" }))).toMatchObject({ kutu: "Hatayı bildir", hata: true });
    expect(olayKutusu(olay("adim", { durum: "calisiyor", akis }, { adim: "uretim" }))).toMatchObject({ kutu: "Üretimi başlat" });
    expect(olayKutusu(olay("arac_sonucu", { arac: "defter", akis, kelime_sayisi: 48 }))).toMatchObject({ kutu: "Altyazıyı aktar" });
    expect(olayKutusu(olay("arac_cagrisi", { arac: "wan-uret", akis, is_id: "a", sahne_no: 2 }))).toMatchObject({ kutu: "Sahneyi üret" });
    expect(olayKutusu(olay("arac_sonucu", { arac: "wan-uret", akis, onceki_cikti: true }))).toMatchObject({ kutu: "Önceki çıktıyı kullan" });
    expect(olayKutusu(olay("arac_sonucu", { arac: "seslendir", akis, onceki_cikti: true }))).toMatchObject({ kutu: "Önceki sesi kullan" });
    expect(olayKutusu(olay("ajan_mesaji", { akis }, { mesaj: "Sahne planı: 3 sahne (wan, threejs, wan)" }))).toMatchObject({ kutu: "Planı bildir" });
    // Akışı yazmayan olay (ör. ajanın kendi mesajı) n8n görünümünde yer almaz.
    expect(olayKutusu(olay("ajan_mesaji", {}, { mesaj: "Konu seçildi" }))).toBeNull();
  });

  it("olayların çoğu gerçek akıştaki bir kutunun adıdır (kutu adı değişirse test uyarır)", () => {
    const uk = cizim("uretim-ve-kurgu");
    const adlar = new Set(uk.kutular.map((k) => k.ad));
    const kutular = ORNEK_OLAYLAR.map(olayKutusu).filter((k) => k?.akis === "uretim-ve-kurgu" && k.kutu !== TETIKLEYICI_KUTU);
    expect(kutular.length).toBeGreaterThan(10);
    for (const k of kutular) expect(adlar, k!.kutu).toContain(k!.kutu);
  });

  it("yolBul en kısa yolu, aynı kutuya dönüşte döngüyü bulur", () => {
    const b = [
      { kimden: "A", kime: "B", cikis: 0 },
      { kimden: "B", kime: "C", cikis: 0 },
      { kimden: "A", kime: "C", cikis: 1 },
      { kimden: "C", kime: "A", cikis: 0 },
    ];
    expect(yolBul(b, "A", "C")).toEqual(["A", "C"]);
    expect(yolBul(b, "B", "A")).toEqual(["B", "C", "A"]);
    expect(yolBul(b, "A", "A")).toEqual(["A", "C", "A"]);
    expect(yolBul(b, "C", "X")).toBeNull();
  });

  it("örnek üretimde sahne 2 sürerken Sahneyi üret çalışır, rozet Sahne 2/3, geçilen yol yeşil", () => {
    const uk = cizim("uretim-ve-kurgu");
    const sahne2 = ORNEK_OLAYLAR.find((o) => o.tur === "arac_cagrisi" && o.veri?.sahne_no === 2)!;
    const simdiye = ORNEK_OLAYLAR.filter((o) => o.zaman <= sahne2.zaman);
    expect(simdikiAkis(simdiye, "icerik")).toBe("uretim-ve-kurgu");
    expect(surenAkis(simdiye)).toBe("uretim-ve-kurgu");
    const an = n8nAni(uk, simdiye, true);
    expect(an).toMatchObject({ etkin: "Sahneyi üret", durum: "calisiyor" });
    expect(an.durumlar["Sahneyi üret"]).toBe("calisiyor");
    expect(an.rozet["Sahneyi üret"]).toBe("Sahne 2/3");
    expect(an.durumlar.Webhook).toBe("tamam");
    expect(an.gecilen.size).toBeGreaterThan(3);
    expect(an.isin?.endsWith("→Sahneyi üret")).toBe(true);
  });

  it("bitmiş akışta çalışan kutu yoktur; bitmemiş ama duran kayıtta da", () => {
    const uk = cizim("uretim-ve-kurgu");
    const bitti = n8nAni(uk, ORNEK_OLAYLAR, false);
    expect(bitti).toMatchObject({ etkin: null, isin: null, durum: "bitti" });
    expect(Object.values(bitti.durumlar)).not.toContain("calisiyor");
    expect(surenAkis(ORNEK_OLAYLAR)).toBeNull();
    const bos = n8nAni(uk, [], true);
    expect(bos.durum).toBe("bekliyor");
  });

  it("hata veren akışta hatalı kutu kırmızıdır", () => {
    const uk = cizim("uretim-ve-kurgu");
    const akis = "uretim-ve-kurgu";
    const an = n8nAni(uk, [olay("arac_cagrisi", { arac: "n8n", akis }), olay("adim", { durum: "calisiyor", akis }, { adim: "uretim" }), olay("adim", { durum: "hata", akis }, { adim: "uretim" })], true);
    expect(an.durum).toBe("hata");
    expect(an.durumlar["Adımı hata yap"]).toBe("hata");
  });
});

describe("n8n görünümü: akışın çizimi", () => {
  it.skipIf(!existsSync(AKIS_KLASORU))("depodaki kopya n8n/akislar ile aynıdır (betikler/n8n-kopyasi.ts)", () => {
    const beklenen = readdirSync(AKIS_KLASORU)
      .filter((f) => f.endsWith(".json"))
      .map((f) => cizimiKur(JSON.parse(readFileSync(join(AKIS_KLASORU, f), "utf8"))))
      .filter((c) => c.akis)
      .sort((a, b) => a.akis!.localeCompare(b.akis!));
    expect(KOPYA).toEqual(beklenen);
  });

  it("not kutuları çizilmez; bağlar kutu adlarıyla gelir", () => {
    const uk = cizim("uretim-ve-kurgu");
    expect(uk.kutular.some((k) => k.tur.endsWith("stickyNote"))).toBe(false);
    const adlar = new Set(uk.kutular.map((k) => k.ad));
    for (const b of uk.baglar) expect(adlar.has(b.kimden) && adlar.has(b.kime)).toBe(true);
  });

  it("n8n anahtarı yoksa depodaki kopya gelir; geçersiz akış adı 422", async () => {
    const eski = process.env.N8N_API_KEY;
    delete process.env.N8N_API_KEY;
    const y = await akisCizimi("yayin");
    expect(y).toMatchObject({ kaynak: "kopya", hata: expect.stringContaining("N8N_API_KEY") });
    expect(y.cizim?.ad).toBe("Yayın");
    const r = await cizimGET(new Request("http://x/api/akislar/cizim?akis=../etc"));
    expect(r.status).toBe(422);
    if (eski !== undefined) process.env.N8N_API_KEY = eski;
  });
});

describe("Model görünümü", () => {
  const ayar = (wan_uret: any, gorsel_uret: any = { mod: "yerel" }) => ({ wan_uret, gorsel_uret });

  it("model ayara ve aracın yazdığı üreticiye göre seçilir", () => {
    expect(modelTanimi("wan-uret", ayar({ mod: "yerel", yerel_model: "FastWan2.2-TI2V-5B" }))).toMatchObject({ tur: "wan", ad: "FastWan 5B Hızlı", adimlar: { sayi: 4 } });
    expect(modelTanimi("wan-uret", ayar({ mod: "yerel", yerel_model: "Wan2.2-TI2V-5B" })).adimlar?.sayi).toBe(30);
    expect(modelTanimi("wan-uret", ayar({ mod: "yerel", yerel_model: "LTX-2.5-Fast" }))).toMatchObject({ tur: "ltx", adimlar: { sayi: 8 } });
    expect(modelTanimi("wan-uret", ayar({ mod: "higgsfield", higgsfield: { model: "kling-4.5-preview" } }))).toMatchObject({ tur: "higgsfield", ad: "Kling 4.5" });
    expect(modelTanimi("wan-uret", ayar({ mod: "uzak" })).tur).toBe("zerogpu");
    // Higgsfield ayarlı ama sahne yerel modelle üretildiyse (yedeğe dönüş) yerel model gösterilir.
    expect(modelTanimi("wan-uret", ayar({ mod: "higgsfield" }), "FastWan2.2-TI2V-5B").tur).toBe("wan");
    expect(modelTanimi("wan-uret", ayar({ mod: "yerel" }), "higgsfield/seedance-2.5").ad).toBe("Seedance 2.5");
    expect(modelTanimi("gorsel-uret", ayar({}, { mod: "yerel" })).tur).toBe("zimage");
    expect(modelTanimi("gorsel-uret", ayar({}, { mod: "uzak" })).tur).toBe("flux");
    expect(modelTanimi("threejs-render", {}).tur).toBe("threejs");
  });

  it("ilerleme aşamayı ve adımı belirler (FastWan: %42 → zamanlayıcı, Adım 2/4)", () => {
    const t = modelTanimi("wan-uret", ayar({ mod: "yerel", yerel_model: "FastWan2.2-TI2V-5B" }));
    const an = modelAni(t, "calisiyor", 0.42);
    expect(an.rozet[t.adimlar!.kutu]).toBe("Adım 2/4");
    expect(an.durumlar[t.adimlar!.kutu]).toBe("calisiyor");
    expect(an.durumlar.cikti).toBe("sirada");
    expect(modelAni(t, "calisiyor", 0.7).rozet[t.adimlar!.kutu]).toBeUndefined();
    expect(modelAni(t, "calisiyor", 0.69).rozet[t.adimlar!.kutu]).toBe("Adım 4/4");
    expect(modelAni(t, "calisiyor", 0.05).durumlar[t.adimlar!.kutu]).toBe("sirada");
    expect(Object.values(modelAni(t, "tamamlandi", 1).durumlar).every((d) => d === "tamam")).toBe(true);
    expect(modelAni(t, "bekliyor", null).asama).toBe(-1);
    expect(modelAni(t, "hata", 0.42).isin).toBeNull();
    // İlerleme bilinmiyorsa ana aşama çalışıyor görünür.
    expect(modelAni(t, "calisiyor", null).durumlar[t.adimlar!.kutu]).toBe("calisiyor");
  });

  it("Three.js kareleri yüzdeyle ilerler", () => {
    const t = modelTanimi("threejs-render", {});
    expect(modelAni(t, "calisiyor", 0.5).rozet[t.yuzde!.kutu]).toBe("%50");
  });

  it("örnek üretimin sahne işleri ve planı", () => {
    const isler = sahneIsleri(ORNEK_OLAYLAR);
    expect(isler.map((i) => [i.arac, i.sahne_no, i.durum])).toEqual([
      ["wan-uret", 1, "tamamlandi"],
      ["threejs-render", 2, "tamamlandi"],
      ["wan-uret", 3, "tamamlandi"],
    ]);
    expect(planliSahneSayisi(ORNEK_OLAYLAR)).toBe(3);
    const ikinciSurerken = ORNEK_OLAYLAR.filter((o) => o.zaman <= isler[1].baslangic);
    expect(sahneIsleri(ikinciSurerken).at(-1)).toMatchObject({ arac: "threejs-render", durum: "calisiyor" });
  });
});

describe("Model ilerlemesi (GET /api/model/ilerleme)", () => {
  let sunucu: Server;
  let adres = "";
  beforeAll(async () => {
    sunucu = createServer((q, r) => {
      r.setHeader("content-type", "application/json");
      if (q.url === "/isler/is-1") return r.end(JSON.stringify({ is_id: "is-1", durum: "calisiyor", ilerleme: 1.7, gizli: "x" }));
      if (q.url === "/isler/is-2") return r.end(JSON.stringify({ is_id: "is-2", durum: "tamamlandi", ilerleme: 1, sonuc: { uretici: "FastWan2.2-TI2V-5B", dosya: "/veri/x.mp4" } }));
      r.statusCode = 404;
      r.end("{}");
    });
    await new Promise<void>((ok) => sunucu.listen(0, "127.0.0.1", ok));
    adres = `http://127.0.0.1:${(sunucu.address() as { port: number }).port}`;
    const o = ortamKur();
    const a = JSON.parse(readFileSync(o.ayarYolu, "utf8"));
    a.servisler.wan_uret = adres;
    a.servisler.gorsel_uret = "http://127.0.0.1:9";
    writeFileSync(o.ayarYolu, JSON.stringify(a));
  });
  afterAll(() => sunucu.close());
  const iste = async (q: string) => {
    const r = await ilerlemeGET(new Request(`http://x/api/model/ilerleme?${q}`));
    return { kod: r.status, veri: await r.json() };
  };

  it("yalnızca durum, sınırlanmış ilerleme ve üretici döner", async () => {
    expect(await iste("arac=wan-uret&is_id=is-1")).toEqual({ kod: 200, veri: { durum: "calisiyor", ilerleme: 1 } });
    expect(await iste("arac=wan-uret&is_id=is-2")).toEqual({ kod: 200, veri: { durum: "tamamlandi", ilerleme: 1, uretici: "FastWan2.2-TI2V-5B" } });
  });

  it("bilinmeyen araç veya kimlik 422; ulaşılamayan araç erisilemedi", async () => {
    expect((await iste("arac=orkestrator&is_id=is-1")).kod).toBe(422);
    expect((await iste("arac=wan-uret&is_id=../../x")).kod).toBe(422);
    expect(await iste("arac=wan-uret&is_id=yok")).toEqual({ kod: 200, veri: { erisilemedi: true } });
    expect(await iste("arac=gorsel-uret&is_id=is-1")).toEqual({ kod: 200, veri: { erisilemedi: true } });
  });
});

describe("n8n görünümü: eski biçim kayıt", () => {
  it("n8n adımı başlamış ama olaylar akış adı taşımıyorsa kayıt izlenemez", async () => {
    const { n8nKaydiVar } = await import("../src/lib/n8nCanli");
    const uretimde = [{ ad: "konu", durum: "tamamlandi" }, { ad: "uretim", durum: "calisiyor" }];
    expect(n8nKaydiVar([olay("arac_cagrisi", { arac: "wan-uret", is_id: "a" })], uretimde)).toBe(false);
    expect(n8nKaydiVar(ORNEK_OLAYLAR, uretimde)).toBe(true);
    // n8n'in sırası henüz gelmediyse kayıt uygundur ("n8n beklemede").
    expect(n8nKaydiVar([], [{ ad: "konu", durum: "calisiyor" }, { ad: "uretim", durum: "bekliyor" }])).toBe(true);
  });
});
