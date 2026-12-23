import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  adimKaresi,
  adimlarAni,
  dugumDurumlari,
  DUGUMLER,
  etkinDugum,
  izlenecekCalistirma,
  kareleriKur,
  kareSuresiMs,
  olayDugumu,
  ORNEK_CALISTIRMA,
  ORNEK_OLAYLAR,
} from "../src/lib/canli";
import { hareketleriKur, sinirAyrintisi } from "../src/lib/hareketler";
import { dogrula } from "../src/lib/sema";
import { gorunurCalistirmaDurumu, hataliMi, hicBaslamadi, type Adim, type CalistirmaDurumu, type Olay } from "../src/lib/tipler";
import { ornek, PANEL, SOZLESME } from "./yardimci";

const oku = (klasor: string): { c: CalistirmaDurumu; olaylar: Olay[] } => ({
  c: JSON.parse(readFileSync(join(klasor, "durum.json"), "utf8")),
  olaylar: readFileSync(join(klasor, "olaylar.jsonl"), "utf8").trim().split("\n").map((s) => JSON.parse(s)),
});
const calisan = oku(join(PANEL, "ornek-veri/calistirmalar/2026-12-04-3"));
const hatali = oku(join(PANEL, "ornek-veri/calistirmalar/2026-12-03-1"));
const biten = oku(join(SOZLESME, "ornekler/calistirma/2026-12-04-1"));

const sonDurum = ({ c, olaylar }: typeof calisan) => {
  const kareler = kareleriKur(olaylar, c);
  return { kareler, durumlar: dugumDurumlari(kareler, kareler.length - 1, c.adimlar, c.durum !== "calisiyor") };
};

describe("Canlı gösterim: olaydan düğüme", () => {
  const olay = (o: Partial<Olay>) => olayDugumu({ zaman: "2026-12-04T11:00:00Z", tur: "ajan_mesaji", mesaj: "", ...o } as Olay);
  it("ajan, araç ve n8n olayları kendi düğümüne gider", () => {
    expect(olay({ ajan: "senaryo", adim: "senaryo" })).toBe("senaryo");
    expect(olay({ tur: "arac_cagrisi", ajan: "orkestrator", adim: "uretim", veri: { arac: "threejs-render" } })).toBe("medya");
    expect(olay({ tur: "arac_cagrisi", ajan: "n8n", adim: "seslendirme", veri: { arac: "seslendir" } })).toBe("seslendir");
    expect(olay({ tur: "arac_cagrisi", ajan: "n8n", veri: { akis: "onaya-sunma" } })).toBe("panel");
  });
  it("her düğümü çalıştıran düğüm tanımlıdır ve konumlar sahnenin içindedir", () => {
    const idler = DUGUMLER.map((d) => d.id);
    expect(new Set(idler).size).toBe(idler.length);
    for (const d of DUGUMLER) {
      if (d.veren) expect(idler).toContain(d.veren);
      for (const k of [d.x, d.y]) {
        expect(k).toBeGreaterThan(4);
        expect(k).toBeLessThan(96);
      }
    }
  });
});

describe("Canlı gösterim: kareler", () => {
  it("kareler zaman sırasındadır; olayı yazılmamış adım da atlanmaz", () => {
    const { kareler } = sonDurum(calisan);
    const zamanlar = kareler.map((k) => Date.parse(k.zaman));
    expect(zamanlar).toEqual([...zamanlar].sort((a, b) => a - b));
    for (const a of calisan.c.adimlar.filter((x) => x.baslangic)) expect(kareler.some((k) => k.adim === a.ad)).toBe(true);
  });

  it("aynı düğümün art arda olayları tek karede toplanır, son mesaj kalır", () => {
    const o = (sn: number, mesaj: string): Olay => ({ zaman: `2026-12-04T11:00:0${sn}Z`, tur: "ajan_mesaji", ajan: "konu", adim: "konu", mesaj });
    const kareler = kareleriKur([o(1, "ilk"), o(2, "son")], { adimlar: [], durum: "calisiyor" });
    expect(kareler).toHaveLength(1);
    expect(kareler[0].mesaj).toBe("son");
  });

  it("ses bitmiş, sahneler sürerken etkin düğüm sahne üretimidir; işi veren n8n de çalışıyor görünür", () => {
    const { kareler, durumlar } = sonDurum(calisan);
    expect(etkinDugum(kareler, kareler.length - 1, calisan.c.adimlar)).toBe("medya");
    expect(durumlar).toMatchObject({ medya: "calisiyor", n8n: "calisiyor", seslendir: "tamam", kurgu: "sirada" });
  });

  it("biten çalıştırmanın sonunda hiçbir düğüm çalışıyor görünmez; hata düğümünde kalır", () => {
    expect(Object.values(sonDurum(biten).durumlar)).not.toContain("calisiyor");
    const h = sonDurum(hatali).durumlar;
    expect(h.medya).toBe("hata");
    expect(Object.values(h)).not.toContain("calisiyor");
  });

  it("geri sarınca sonraki adımlar sırada görünür", () => {
    const an = biten.c.adimlar.find((a) => a.ad === "senaryo")!.baslangic!;
    const adimlar = adimlarAni(biten.c.adimlar, an);
    expect(adimlar.find((a) => a.ad === "konu")!.durum).toBe("tamamlandi");
    expect(adimlar.find((a) => a.ad === "senaryo")!.durum).toBe("calisiyor");
    expect(adimlar.find((a) => a.ad === "kurgu")!.durum).toBe("bekliyor");
  });

  it("zaman çubuğunda başlamış adımın karesi vardır, başlamamış adımın yoktur", () => {
    const { kareler } = sonDurum(calisan);
    const adim = (ad: string) => calisan.c.adimlar.find((a) => a.ad === ad)!;
    expect(kareler[adimKaresi(kareler, adim("senaryo"))].adim).toBe("senaryo");
    expect(adimKaresi(kareler, adim("kurgu"))).toBe(-1);
  });

  it("uzun kayıt da yaklaşık bir dakikada oynar; hız süreyi böler", () => {
    expect(kareSuresiMs(5, 1)).toBe(1600);
    expect(kareSuresiMs(300, 1) * 300).toBeLessThanOrEqual(60_000);
    expect(kareSuresiMs(300, 4)).toBe(kareSuresiMs(300, 1) / 4);
  });

  it("örnek akış şemalara uyar ve bütün adımlardan geçer", () => {
    // Kimlik gerçek bir çalıştırmayla karışmasın diye "ornek"; şema denetimi için gerçek biçimde kimlik verilir.
    expect(dogrula("calistirma-durumu", { ...ORNEK_CALISTIRMA, calistirma_id: ornek("calistirma/2026-12-04-1/durum.json").calistirma_id })).toBeNull();
    for (const o of ORNEK_OLAYLAR) expect(dogrula("olay", o)).toBeNull();
    const adimlar = new Set(kareleriKur(ORNEK_OLAYLAR, ORNEK_CALISTIRMA).map((k) => k.adim));
    for (const a of ORNEK_CALISTIRMA.adimlar) expect(adimlar).toContain(a.ad);
  });
});

describe("Canlı gösterim: izlenme analizi paylaşım gibi anlatılmaz", () => {
  const z = (sn: number) => `2026-12-23T06:30:${String(sn).padStart(2, "0")}Z`;
  const istatistik: Olay[] = [
    { zaman: z(1), tur: "arac_sonucu", ajan: "n8n", adim: "analiz", mesaj: "Yayınlananlar toplandı.", veri: { arac: "defter", akis: "istatistik" } },
    { zaman: z(2), tur: "arac_cagrisi", ajan: "n8n", adim: "analiz", mesaj: "İstatistik (2 gönderi): istatistik-al işi başladı.", veri: { arac: "istatistik-al", akis: "istatistik" } },
  ];
  const adimlar: CalistirmaDurumu["adimlar"] = [{ ad: "analiz", durum: "calisiyor", baslangic: z(0) }];

  it("İstatistik akışında Instagram düğümü izlenmeleri okuyor görünür, paylaşıyor değil", () => {
    const kareler = kareleriKur(istatistik, { adimlar, durum: "calisiyor" });
    const son = kareler[kareler.length - 1];
    expect(son.dugum).toBe("instagram");
    expect(son.cumle).toMatch(/izlenme/i);
    expect(son.cumle).not.toMatch(/paylaşılıyor/);
  });

  it("Yayın akışında Instagram düğümünün kendi cümlesi kalır", () => {
    const yayin: Olay = { zaman: z(3), tur: "arac_cagrisi", ajan: "n8n", adim: "yayin", mesaj: "Yayın başladı.", veri: { arac: "instagram-yayinla", akis: "yayin" } };
    const [k] = kareleriKur([yayin], { adimlar: [{ ad: "yayin", durum: "calisiyor", baslangic: z(3) }], durum: "calisiyor" });
    expect(k.dugum).toBe("instagram");
    expect(k.cumle).toBeUndefined();
  });

  it("Son hareketler: önce izlenme sayıları alınıyor, ajan başlayınca izlenmeler yorumlanıyor", () => {
    const kur = (olaylar: Olay[]) => hareketleriKur({ calistirma: {}, adimlar, olaylar, urun: null, hazirSahne: 0 })[0];
    expect(kur(istatistik)).toMatchObject({ hal: "suruyor", dugum: "instagram", baslik: "İzlenme sayıları Instagram'dan alınıyor" });
    const yorum: Olay = { zaman: z(9), tur: "ajan_mesaji", ajan: "calistirici", mesaj: "İstatistik hazır; yorum için yalnızca analiz ajanı başlatılıyor." };
    expect(kur([...istatistik, yorum])).toMatchObject({ hal: "suruyor", dugum: "analiz", baslik: "İzlenmeler yorumlanıyor" });
  });

  it("Son hareketler: sırada bekleme tek satırdır; sıra gelince ne kadar beklediği yazar", () => {
    const kur = (olaylar: Olay[]) => hareketleriKur({ calistirma: {}, adimlar: [], olaylar, urun: null, hazirSahne: 0 });
    const sirada: Olay = { zaman: "2026-12-23T08:00:00Z", tur: "uyari", ajan: "calistirici", mesaj: "Önceki çalıştırma bitene kadar sırada bekliyor (önünde 2 iş var).", veri: { sira: 2 } };
    const geriAlindi: Olay = { zaman: "2026-12-23T08:05:00Z", tur: "uyari", ajan: "calistirici", mesaj: "Çalıştırıcı yeniden başladı; iş sıradaki yerini koruyarak yeniden sıraya alındı (önünde 1 iş var).", veri: { sira: 1 } };
    const geldi: Olay = { zaman: "2026-12-23T08:20:00Z", tur: "ajan_mesaji", ajan: "calistirici", mesaj: "Sıra geldi; çalıştırma başladı (20 dk sırada bekledi).", veri: { bekleme_sn: 1200 } };
    expect(kur([sirada])).toEqual([expect.objectContaining({ hal: "sira", baslik: "Sırada bekliyor", ayrinti: expect.stringMatching(/Önünde 2 iş/) })]);
    expect(kur([sirada, geriAlindi])).toEqual([expect.objectContaining({ hal: "sira", zaman: sirada.zaman, ayrinti: expect.stringMatching(/yeri korundu/) })]);
    expect(kur([sirada, geriAlindi, geldi])).toEqual([expect.objectContaining({ hal: "tamam", baslik: "Sırada bekledi", baslangic: sirada.zaman, zaman: geldi.zaman })]);
  });

  it("Canlı Akış hiç başlamamış işi (sırada veya sıradan çıkarılmış) kendiliğinden açmaz", () => {
    const k = (id: string, durum: CalistirmaDurumu["durum"], ek: Partial<CalistirmaDurumu> = {}): CalistirmaDurumu => ({
      calistirma_id: id, tur: "icerik", baslangic: "2026-12-23T12:00:00Z", durum, adimlar: [{ ad: "konu", durum: "bekliyor" }], ...ek,
    });
    const cikarilan = k("2026-12-23-4", "hata", { hata: { kod: "KULLANICI_IPTAL", mesaj: "Çalıştırma sıradayken kullanıcı tarafından iptal edildi." } });
    const sirada = k("2026-12-23-3", "sirada");
    const son = k("2026-12-23-2", "onay_bekliyor", { adimlar: [{ ad: "konu", durum: "tamamlandi" }] });
    const durdurulan = k("2026-12-23-5", "hata", { hata: { kod: "KULLANICI_IPTAL", mesaj: "Çalıştırma kullanıcı tarafından durduruldu." }, adimlar: [{ ad: "konu", durum: "hata" }] });
    expect(izlenecekCalistirma([cikarilan, sirada, son])?.calistirma_id).toBe("2026-12-23-2");
    // Yarıda durdurulan iş gerçekten yürümüştür; son kayıt olarak açılır.
    expect(izlenecekCalistirma([durdurulan, cikarilan, son])?.calistirma_id).toBe("2026-12-23-5");
    expect(izlenecekCalistirma([cikarilan, son], "2026-12-23-4")?.calistirma_id).toBe("2026-12-23-4"); // elle seçilirse açılır
    expect(izlenecekCalistirma([cikarilan])?.calistirma_id).toBe("2026-12-23-4");
    expect(izlenecekCalistirma([])).toBeUndefined();
  });

  it("Son hareketler: sıradan çıkarılan iş 'Sıradan çıkarıldı', durdurulan adım 'durduruldu' olur; ikisi de kırmızı hata değildir", () => {
    const sirada: Olay = { zaman: "2026-12-23T12:00:00Z", tur: "uyari", ajan: "calistirici", mesaj: "Önceki çalıştırma bitene kadar sırada bekliyor (önünde 1 iş var).", veri: { sira: 1 } };
    const hata: Olay = { zaman: "2026-12-23T12:05:00Z", tur: "hata", mesaj: "Çalıştırma sıradayken kullanıcı tarafından iptal edildi.", veri: { kod: "KULLANICI_IPTAL" } };
    const bitis: Olay = { zaman: "2026-12-23T12:05:00Z", tur: "bitis", mesaj: "Çalıştırma bitti (hata)." };
    const iptal = { kod: "KULLANICI_IPTAL", mesaj: "Çalıştırma sıradayken kullanıcı tarafından iptal edildi." };
    expect(hareketleriKur({ calistirma: { hata: iptal }, adimlar: [{ ad: "konu", durum: "bekliyor" }], olaylar: [sirada, hata, bitis], urun: null, hazirSahne: 0 })).toEqual([
      expect.objectContaining({ hal: "sira", baslik: "Sıradan çıkarıldı", ayrinti: "Hiç başlamadı.", zaman: bitis.zaman }),
    ]);
    // Sıra satırı olmasa da (ör. eski kayıt) aynı.
    expect(hareketleriKur({ calistirma: { hata: iptal }, adimlar: [], olaylar: [bitis], urun: null, hazirSahne: 0 })).toEqual([
      expect.objectContaining({ hal: "sira", baslik: "Sıradan çıkarıldı" }),
    ]);
    const durdu = { kod: "KULLANICI_IPTAL", mesaj: "Çalıştırma kullanıcı tarafından durduruldu." };
    const adimlar: Adim[] = [
      { ad: "konu", durum: "tamamlandi", baslangic: "2026-12-23T12:00:00Z", bitis: "2026-12-23T12:02:00Z" },
      { ad: "senaryo", durum: "hata", baslangic: "2026-12-23T12:02:00Z", bitis: "2026-12-23T12:04:00Z", hata: durdu },
    ];
    const l = hareketleriKur({ calistirma: { hata: durdu }, adimlar, olaylar: [bitis], urun: null, hazirSahne: 0 });
    expect(l.some((h) => h.hal === "hata")).toBe(false);
    expect(l).toContainEqual(expect.objectContaining({ hal: "uyari", baslik: "Senaryo durduruldu" }));
  });

  it("Son hareketler: Claude kullanım sınırı sade yazılır; uyarı ile bitiş tek satırdır, yeniden deneme ne zaman başlayacağını söyler", () => {
    const mesaj = "Claude kullanım sınırı doldu; 14:50'de açılıyor. Bu video 14:52'de kendiliğinden bir kez yeniden başlayacak.";
    const limit: Olay = { zaman: "2026-12-23T11:30:01Z", tur: "uyari", ajan: "orkestrator", mesaj: "Claude aboneliği kullanım limiti: rejected (five_hour, yenilenme: 1798026600).", veri: { limit: { status: "rejected", resetsAt: 1798026600 } } };
    const bitis: Olay = { zaman: "2026-12-23T11:30:02Z", tur: "bitis", mesaj: "İçerik çalıştırması hatayla bitti." };
    const sonuc = hareketleriKur({ calistirma: { hata: { kod: "CLAUDE_SINIRI", mesaj } }, adimlar: [], olaylar: [limit, bitis], urun: null, hazirSahne: 0 });
    const ayrinti = "14:50'de açılıyor. Bu video 14:52'de kendiliğinden bir kez yeniden başlayacak.";
    expect(sonuc).toEqual([expect.objectContaining({ hal: "hata", baslik: "Claude kullanım sınırı doldu", ayrinti })]);
    // Sınır bir adımın ortasında geldiyse o adımın satırı sınırı anlatır (ikinci satır açılmaz).
    const adimli = hareketleriKur({
      calistirma: { hata: { kod: "CLAUDE_SINIRI", mesaj } }, olaylar: [limit, bitis], urun: null, hazirSahne: 0,
      adimlar: [{ ad: "konu", durum: "hata", baslangic: "2026-12-23T11:30:00Z", bitis: "2026-12-23T11:30:02Z", hata: { kod: "CLAUDE_SINIRI", mesaj } }],
    });
    expect(adimli.filter((h) => h.hal === "hata")).toEqual([expect.objectContaining({ baslik: "Claude kullanım sınırı doldu", ayrinti })]);
    // Bitmeden önce: uyarı satırı aynı sade başlıkla.
    expect(hareketleriKur({ calistirma: {}, adimlar: [], olaylar: [limit], urun: null, hazirSahne: 0 })).toEqual([expect.objectContaining({ hal: "uyari", baslik: "Claude kullanım sınırı doldu" })]);
    expect(sinirAyrintisi(mesaj)).toBe("14:50'de açılıyor. Bu video 14:52'de kendiliğinden bir kez yeniden başlayacak.");
    expect(sinirAyrintisi("Claude kullanım sınırı doldu; açılış saati okunamadı.")).toBe("Açılış saati okunamadı.");

    const kur = (olaylar: Olay[]) => hareketleriKur({ calistirma: {}, adimlar: [], olaylar, urun: null, hazirSahne: 0 });
    const yeniden: Olay = { zaman: "2026-12-23T11:30:02Z", tur: "uyari", ajan: "calistirici", mesaj: "Claude kullanım sınırı doldu; sınır açılınca (14:52'de) kendiliğinden başlar.", veri: { sira: 0, en_erken_baslama: "2026-12-23T11:52:00Z" } };
    expect(kur([yeniden])).toEqual([expect.objectContaining({ hal: "sira", baslik: "Sırada bekliyor", ayrinti: "Claude kullanım sınırı doldu; 14:52'de başlar." })]);
    const arkada: Olay = { ...yeniden, veri: { sira: 2, en_erken_baslama: "2026-12-23T11:52:00Z" } };
    expect(kur([arkada])[0].ayrinti).toBe("Claude kullanım sınırı doldu; önünde 2 iş var, en erken 14:52'de başlar.");
  });
});

describe("Kullanıcının iptali arıza sayılmaz", () => {
  const k = (ek: Partial<CalistirmaDurumu>): CalistirmaDurumu => ({ calistirma_id: "2026-12-23-4", tur: "icerik", baslangic: "2026-12-23T12:00:00Z", durum: "hata", adimlar: [{ ad: "konu", durum: "bekliyor" }], ...ek });
  it("sıradan çıkarılan 'iptal', yarıda durdurulan 'durduruldu', diğer hatalar 'hata'", () => {
    const iptal = k({ hata: { kod: "KULLANICI_IPTAL", mesaj: "" } });
    const durdu = k({ hata: { kod: "KULLANICI_IPTAL", mesaj: "" }, adimlar: [{ ad: "konu", durum: "hata" }] });
    const ariza = k({ hata: { kod: "ORKESTRATOR_DURDU", mesaj: "" } });
    expect([iptal, durdu, ariza].map(gorunurCalistirmaDurumu)).toEqual(["iptal", "durduruldu", "hata"]);
    expect([iptal, durdu, ariza].map(hataliMi)).toEqual([false, false, true]);
    expect([iptal, durdu, ariza, k({ durum: "sirada" })].map(hicBaslamadi)).toEqual([true, false, false, true]);
  });
});
