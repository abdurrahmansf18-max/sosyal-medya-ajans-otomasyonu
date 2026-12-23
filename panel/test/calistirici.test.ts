import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { calistir, calistirmaIptal, calistirmalar, durumDosyadan, gorunurCalistirmaDurumu, kuyrukKayitlardan, kuyrukOku, olayAkisi, videoBilgileriEkle } from "../src/lib/calistirici";
import type { CalistirmaDurumu, KuyrukDurumu } from "../src/lib/tipler";
import { dogrula } from "../src/lib/sema";
import { kararVerVeYayinla } from "../src/lib/onay";
import { yayinBaslat } from "../src/lib/yayin";
import { ortamKur, sahteCalistiriciBaslat, sseOku } from "./yardimci";

let o: ReturnType<typeof ortamKur>;
let sahte: Awaited<ReturnType<typeof sahteCalistiriciBaslat>>;
const kayitlar = () => (existsSync(sahte.kayit) ? readFileSync(sahte.kayit, "utf8").trim().split("\n").filter(Boolean).map((s) => JSON.parse(s).govde) : []);
const TEST_CALISTIRMALARI = ["2026-12-04-3", "2026-12-04-1", "2026-12-03-1", "2026-11-30-2", "2026-11-28-2"];

beforeAll(async () => {
  o = ortamKur();
  sahte = await sahteCalistiriciBaslat(join(o.dizin, "veri"));
});
afterAll(() => sahte.durdur());
beforeEach(() => {
  o.ayarlariYonlendir(sahte.adres);
  writeFileSync(o.listeYolu, readFileSync(join(process.env.SOZLESME_KLASORU!, "ornekler/onay-listesi.json")));
});

describe("Çalıştırmalar ve başlatma (sahte çalıştırıcı açık)", () => {
  it("liste çalıştırıcıdan gelir ve test çalıştırmalarını doğru durumlarıyla içerir", async () => {
    const { liste, calistirici } = await calistirmalar();
    expect(calistirici.erisilebilir).toBe(true);
    const durumlar = Object.fromEntries(liste.map((c) => [c.calistirma_id, c.durum]));
    expect(durumlar).toMatchObject({
      "2026-12-04-3": "calisiyor",
      "2026-12-04-1": "onay_bekliyor",
      "2026-12-03-1": "hata",
      "2026-11-30-2": "tamamlandi",
      "2026-11-28-2": "tamamlandi",
    });
    for (const c of liste) expect(dogrula("calistirma-durumu", c)).toBeNull();
  });

  it("içerik ve analiz: istek calistir-istegi şemasına uygun, tur doğru; yanıt calistir-yaniti", async () => {
    const once = kayitlar().length;
    const y1 = await calistir({ tur: "icerik", not: "robotik olsun" });
    const y2 = await calistir({ tur: "analiz" });
    for (const y of [y1, y2]) expect(dogrula("calistir-yaniti", y)).toBeNull();
    // Analiz de üretim şeridindedir: içerik bitene kadar sırada bekler.
    expect([y1.sira, y2.sira]).toEqual([0, 1]);
    const yeni = kayitlar().slice(once);
    expect(yeni).toEqual([{ tur: "icerik", not: "robotik olsun" }, { tur: "analiz" }]);
    for (const g of yeni) expect(dogrula("calistir-istegi", g)).toBeNull();
    for (const y of [y2, y1]) await calistirmaIptal(y.calistirma_id);
  });

  it("aynı anda iki üretim: ikincisi sırada bekler, kuyruk sırayı verir, sıradan çıkarılan iş KULLANICI_IPTAL ile biter", async () => {
    const [a, b] = await Promise.all([calistir({ tur: "icerik", not: "Kara delikler" }), calistir({ tur: "icerik" })]);
    const [ilk, ikinci] = a.sira === 0 ? [a, b] : [b, a];
    expect([ilk.sira, ikinci.sira]).toEqual([0, 1]);

    const bekleyen = await durumDosyadan(ikinci.calistirma_id);
    expect(bekleyen?.durum).toBe("sirada");
    expect(bekleyen?.siraya_alinma).toBeTruthy();
    expect(dogrula("calistirma-durumu", bekleyen)).toBeNull();
    // Yalnızca gerçekten yürüyen iş "çalışıyor" görünür.
    expect((await durumDosyadan(ilk.calistirma_id))?.durum).toBe("calisiyor");

    const k = await kuyrukOku();
    expect(dogrula("kuyruk", k)).toBeNull();
    expect(k.ogeler.filter((x) => x.serit === "uretim").map((x) => [x.calistirma_id, x.durum, x.sira])).toEqual([
      [ilk.calistirma_id, "calisiyor", 0],
      [ikinci.calistirma_id, "sirada", 1],
    ]);

    const cikan = await calistirmaIptal(ikinci.calistirma_id);
    expect(cikan.durum).toBe("hata");
    expect(cikan.hata).toMatchObject({ kod: "KULLANICI_IPTAL", mesaj: expect.stringMatching(/sıradayken/) });
    expect((await kuyrukOku()).ogeler.map((x) => x.calistirma_id)).toEqual([ilk.calistirma_id]);

    await calistirmaIptal(ilk.calistirma_id);
    expect((await kuyrukOku()).ogeler).toEqual([]);
  });

  it("sıradaki iş öncekinin bitmesiyle kendiliğinden başlar ve biter", async () => {
    const ilk = await calistir({ tur: "analiz" });
    const ikinci = await calistir({ tur: "analiz" });
    expect(ikinci.sira).toBe(1);
    const olaylar = await sseOku(await olayAkisi(ikinci.calistirma_id, new AbortController().signal), 10_000);
    expect(olaylar.map((x) => x.mesaj).join("\n")).toMatch(/sıraya alındı[\s\S]*sırada bekliyor[\s\S]*Sıra geldi/);
    const [d1, d2] = await Promise.all([durumDosyadan(ilk.calistirma_id), durumDosyadan(ikinci.calistirma_id)]);
    expect([d1?.durum, d2?.durum]).toEqual(["tamamlandi", "tamamlandi"]);
    // İkinci iş ancak birincisi bittikten sonra başladı.
    expect(d2!.baslangic >= d1!.bitis!).toBe(true);
    expect(d2!.siraya_alinma! <= d2!.baslangic).toBe(true);
  });

  it("şemaya uymayan istek çalıştırıcıya gönderilmez (422)", async () => {
    const once = kayitlar().length;
    await expect(calistir({ tur: "baska" })).rejects.toMatchObject({ kod: "GECERSIZ_ISTEK", http: 422 });
    await expect(calistir({ tur: "yayin" })).rejects.toMatchObject({ http: 422 }); // video_id yok
    expect(kayitlar().length).toBe(once);
  });

  it("calistirmaIptal geçersiz kimlikte 404 döner", async () => {
    await expect(calistirmaIptal("../kotu")).rejects.toMatchObject({ kod: "CALISTIRMA_BULUNAMADI", http: 404 });
  });

  it("videoBilgileriEkle ve gorunurCalistirmaDurumu onay sonrası güncel video durumunu yansıtır", async () => {
    const { liste } = await calistirmalar();
    const zengin = await videoBilgileriEkle(liste);
    const bekleyen = zengin.find((c) => c.calistirma_id === "2026-12-04-1")!;
    expect(bekleyen.video_durumu).toBe("bekliyor");
    expect(bekleyen.video_basligi).toBeTruthy();
    expect(gorunurCalistirmaDurumu(bekleyen)).toBe("onay_bekliyor");

    expect(gorunurCalistirmaDurumu({ durum: "onay_bekliyor", video_durumu: "yayinlandi" })).toBe("yayinlandi");
    expect(gorunurCalistirmaDurumu({ durum: "onay_bekliyor", video_durumu: "onaylandi" })).toBe("onaylandi");
    expect(gorunurCalistirmaDurumu({ durum: "onay_bekliyor", video_durumu: "reddedildi" })).toBe("reddedildi");
    expect(gorunurCalistirmaDurumu({ durum: "onay_bekliyor", video_durumu: "yayin_hatasi" })).toBe("yayin_hatasi");
    expect(gorunurCalistirmaDurumu({ durum: "calisiyor", video_durumu: "yayinlandi" })).toBe("calisiyor");
    expect(gorunurCalistirmaDurumu({ durum: "hata", video_durumu: "yayinlandi" })).toBe("hata");
  });
});

describe("Yayınla / Yeniden dene", () => {
  it("onaylandi → Yayınla, yayin_hatasi → Yeniden dene: tur yayin ve doğru video_id gönderilir", async () => {
    const once = kayitlar().length;
    await yayinBaslat("v-2026-11-30-1");
    await yayinBaslat("v-2026-11-27-1");
    const yeni = kayitlar().slice(once);
    expect(yeni).toEqual([
      { tur: "yayin", video_id: "v-2026-11-30-1" },
      { tur: "yayin", video_id: "v-2026-11-27-1" },
    ]);
    for (const g of yeni) expect(dogrula("calistir-istegi", g)).toBeNull();
  });

  it("bekliyor, reddedildi, yayinlandi ve listede olmayan video için yayın isteği gönderilmez", async () => {
    const once = kayitlar().length;
    for (const id of ["v-2026-12-04-1", "v-2026-11-29-1", "v-2026-11-28-1"]) {
      await expect(yayinBaslat(id)).rejects.toMatchObject({ kod: "YAYINLANAMAZ", http: 409 });
    }
    await expect(yayinBaslat("v-yok")).rejects.toMatchObject({ kod: "VIDEO_BULUNAMADI" });
    expect(kayitlar().length).toBe(once);
  });

  it("onay verildiğinde yayın otomatik başlatılır; ret verilirse başlatılmaz", async () => {
    const once = kayitlar().length;
    const sonuc = await kararVerVeYayinla({ video_id: "v-2026-12-04-1", karar: "onaylandi", karar_veren: "kullanici" });
    expect(sonuc.durum).toBe("onaylandi");
    expect(sonuc.yayin_calistirmasi?.calistirma_id).toBeTruthy();
    expect(sonuc.yayin_hatasi).toBeUndefined();
    expect(kayitlar().slice(once)).toEqual([{ tur: "yayin", video_id: "v-2026-12-04-1" }]);

    // Yeni beklemede kayıtla reddetme denemesi
    writeFileSync(o.listeYolu, readFileSync(join(process.env.SOZLESME_KLASORU!, "ornekler/onay-listesi.json")));
    const retSonuc = await kararVerVeYayinla({ video_id: "v-2026-12-04-1", karar: "reddedildi", karar_veren: "kullanici", not: "Tekrar dene" });
    expect(retSonuc.durum).toBe("reddedildi");
    expect(retSonuc.yayin_calistirmasi).toBeUndefined();
    expect(retSonuc.yayin_hatasi).toBeUndefined();
    expect(kayitlar().length).toBe(once + 1);
  });

  it("çalıştırıcı kapalıyken onay kaydedilir ve yayın hatası nazikçe döner", async () => {
    o.ayarlariYonlendir("http://127.0.0.1:9");
    const sonuc = await kararVerVeYayinla({ video_id: "v-2026-12-04-1", karar: "onaylandi", karar_veren: "kullanici" });
    expect(sonuc.durum).toBe("onaylandi");
    expect(sonuc.yayin_calistirmasi).toBeUndefined();
    expect(sonuc.yayin_hatasi).toMatch(/Çalıştırıcıya ulaşılamıyor/);
    expect(o.liste().videolar[0].durum).toBe("onaylandi");
  });
});

describe("Canlı olaylar (SSE)", () => {
  it("bitmiş çalıştırma: geçmiş olaylar baştan, bitis sonrası akış kapanır", async () => {
    const olaylar = await sseOku(await olayAkisi("2026-12-04-1", new AbortController().signal));
    expect(olaylar.map((x) => x.tur)).toEqual(["baslangic", "adim", "ajan_mesaji", "arac_cagrisi", "arac_sonucu", "bitis"]);
    for (const x of olaylar) expect(dogrula("olay", x)).toBeNull();
  });

  it("yeni çalıştırmanın olayları geldikçe akar (sahte çalıştırıcı adımları ilerletir)", async () => {
    const { calistirma_id } = await calistir({ tur: "analiz" });
    const olaylar = await sseOku(await olayAkisi(calistirma_id, new AbortController().signal), 10_000);
    expect(olaylar[0].tur).toBe("baslangic");
    expect(olaylar.at(-1).tur).toBe("bitis");
    expect(olaylar.length).toBeGreaterThanOrEqual(5);
    expect((await durumDosyadan(calistirma_id))?.durum).toBe("tamamlandi");
  });

  it("bilinmeyen çalıştırma → CALISTIRMA_BULUNAMADI", async () => {
    await expect(olayAkisi("2026-01-01-9", new AbortController().signal)).rejects.toMatchObject({ kod: "CALISTIRMA_BULUNAMADI", http: 404 });
    await expect(olayAkisi("../../etc", new AbortController().signal)).rejects.toMatchObject({ http: 404 });
  });
});

describe("Sahte çalıştırıcı kapalıyken", () => {
  it("panel çökmez: liste veri klasöründen, uyarı bilgisi; Çalıştır anlaşılır hata; olaylar dosyadan", async () => {
    o.ayarlariYonlendir("http://127.0.0.1:9"); // kapalı port
    const { liste, calistirici } = await calistirmalar();
    expect(calistirici.erisilebilir).toBe(false);
    expect(calistirici.hata).toMatch(/Çalıştırıcıya ulaşılamıyor/);
    expect(liste.map((c) => c.calistirma_id)).toEqual(expect.arrayContaining(TEST_CALISTIRMALARI));
    await expect(calistir({ tur: "icerik" })).rejects.toMatchObject({ kod: "CALISTIRICI_ERISILEMIYOR", http: 502 });
    // Kuyruk kayıtlardan çıkarılır: yürüyen iş başta.
    const k = await kuyrukOku(liste, false);
    expect(k.dosyadan).toBe(true);
    expect(k.ogeler.find((x) => x.serit === "uretim")).toMatchObject({ durum: "calisiyor", sira: 0 });
    const olaylar = await sseOku(await olayAkisi("2026-12-03-1", new AbortController().signal));
    expect(olaylar.map((x) => x.tur)).toEqual(["baslangic", "adim", "ajan_mesaji", "arac_cagrisi", "uyari", "hata", "bitis"]);
  });
});

describe("Kuyruk kayıtlardan (çalıştırıcıya ulaşılamadığında)", () => {
  const c = (id: string, tur: CalistirmaDurumu["tur"], durum: CalistirmaDurumu["durum"], baslangic: string, ek: Partial<CalistirmaDurumu> = {}): CalistirmaDurumu => ({
    calistirma_id: id, tur, durum, baslangic, adimlar: [], ...ek,
  });
  const semaya = (k: KuyrukDurumu) => {
    const { dosyadan, ...geri } = k;
    return geri;
  };

  it("şeritlere ayırır, sıradakileri sıraya alınma zamanına göre numaralar; bitenleri almaz", () => {
    const k = kuyrukKayitlardan([
      c("2026-12-23-4", "icerik", "sirada", "2026-12-23T08:02:00Z", { siraya_alinma: "2026-12-23T08:02:00Z" }),
      c("2026-12-23-3", "analiz", "sirada", "2026-12-23T08:01:00Z", { siraya_alinma: "2026-12-23T08:01:00Z" }),
      c("2026-12-23-2", "icerik", "calisiyor", "2026-12-23T08:00:00Z"),
      c("2026-12-23-5", "yayin", "sirada", "2026-12-23T08:03:00Z", { siraya_alinma: "2026-12-23T08:03:00Z", video_id: "v-2026-12-22-1" }),
      c("2026-12-23-1", "icerik", "tamamlandi", "2026-12-23T07:00:00Z"),
    ]);
    expect(dogrula("kuyruk", semaya(k))).toBeNull();
    expect(k.ogeler.map((x) => [x.calistirma_id, x.serit, x.durum, x.sira])).toEqual([
      ["2026-12-23-2", "uretim", "calisiyor", 0],
      ["2026-12-23-3", "uretim", "sirada", 1],
      ["2026-12-23-4", "uretim", "sirada", 2],
      ["2026-12-23-5", "yayin", "sirada", 1],
    ]);
    expect(k.ogeler[3].video_id).toBe("v-2026-12-22-1");
  });

  it("Claude sınırını bekleyen yeniden deneme kayıtlardan da görünür (bekleme, en erken başlama, önceki çalıştırma)", () => {
    const acilis = new Date(Date.now() + 20 * 60_000).toISOString().replace(/\.\d{3}Z$/, "Z");
    const k = kuyrukKayitlardan([
      c("2026-12-23-7", "icerik", "sirada", "2026-12-23T11:30:02Z", { siraya_alinma: "2026-12-23T11:30:00Z", en_erken_baslama: acilis, yeniden_deneme: { onceki: "2026-12-23-6", neden: "claude_siniri" } }),
      c("2026-12-23-6", "icerik", "hata", "2026-12-23T11:30:00Z", { hata: { kod: "CLAUDE_SINIRI", mesaj: "Claude kullanım sınırı doldu." } }),
    ]);
    expect(dogrula("kuyruk", semaya(k))).toBeNull();
    expect(k.bekleme).toEqual({ neden: "claude_siniri", serit: "uretim", acilis });
    expect(k.ogeler).toEqual([expect.objectContaining({ calistirma_id: "2026-12-23-7", sira: 1, en_erken_baslama: acilis, onceki_calistirma: "2026-12-23-6" })]);
  });

  it("hiç bitmemiş iş yoksa kuyruk boştur", () => {
    expect(kuyrukKayitlardan([c("2026-12-23-1", "icerik", "onay_bekliyor", "2026-12-23T07:00:00Z")]).ogeler).toEqual([]);
  });
});

describe("Claude kullanım sınırı (sahte çalıştırıcı SAHTE_CLAUDE_SINIRI_DK ile)", () => {
  let sinirli: Awaited<ReturnType<typeof sahteCalistiriciBaslat>>;
  beforeAll(async () => {
    sinirli = await sahteCalistiriciBaslat(join(o.dizin, "veri"), { SAHTE_CLAUDE_SINIRI_DK: "0.05" }); // 3 sn
  });
  afterAll(() => sinirli.durdur());

  it("sınıra takılan iş CLAUDE_SINIRI ile biter; yeniden deneme sıranın başında sınır açılınca başlar; arada eklenen iş arkasında bekler", async () => {
    o.ayarlariYonlendir(sinirli.adres);
    const ilk = await calistir({ tur: "icerik", not: "Kara delikler" });
    let d = await durumDosyadan(ilk.calistirma_id);
    for (let i = 0; i < 100 && d?.durum !== "hata"; i++) {
      await new Promise((r) => setTimeout(r, 50));
      d = await durumDosyadan(ilk.calistirma_id);
    }
    expect(d?.hata).toMatchObject({ kod: "CLAUDE_SINIRI", mesaj: expect.stringMatching(/^Claude kullanım sınırı doldu; .+ açılıyor\. Bu video .+ kendiliğinden bir kez yeniden başlayacak\.$/) });
    expect(dogrula("calistirma-durumu", d)).toBeNull();

    const k = await kuyrukOku();
    expect(dogrula("kuyruk", k)).toBeNull();
    expect(k.bekleme).toMatchObject({ neden: "claude_siniri", serit: "uretim" });
    const [yeni] = k.ogeler;
    expect(yeni).toMatchObject({ durum: "sirada", sira: 1, not: "Kara delikler", onceki_calistirma: ilk.calistirma_id, en_erken_baslama: k.bekleme!.acilis });
    const yd = await durumDosyadan(yeni.calistirma_id);
    expect(yd).toMatchObject({ durum: "sirada", yeniden_deneme: { onceki: ilk.calistirma_id, neden: "claude_siniri" } });
    expect(dogrula("calistirma-durumu", yd)).toBeNull();

    const arada = await calistir({ tur: "analiz" });
    expect(arada).toMatchObject({ sira: 1, en_erken_baslama: k.bekleme!.acilis });
    expect(dogrula("calistir-yaniti", arada)).toBeNull();

    // Sınır açılınca önce yeniden deneme, sonra arada eklenen iş.
    const olaylar = await sseOku(await olayAkisi(yeni.calistirma_id, new AbortController().signal), 15_000);
    expect(olaylar.at(-1)?.tur).toBe("bitis");
    const [y2, a2] = await Promise.all([durumDosyadan(yeni.calistirma_id), durumDosyadan(arada.calistirma_id)]);
    expect(y2?.durum).toBe("tamamlandi");
    expect(Date.parse(y2!.baslangic)).toBeGreaterThanOrEqual(Date.parse(k.bekleme!.acilis) - 1000);
    expect(y2?.en_erken_baslama).toBeUndefined();
    expect(["sirada", "calisiyor", "tamamlandi"]).toContain(a2?.durum);
    expect((await kuyrukOku()).bekleme).toBeUndefined();
    await calistirmaIptal(arada.calistirma_id).catch(() => undefined);
  }, 30_000);
});
