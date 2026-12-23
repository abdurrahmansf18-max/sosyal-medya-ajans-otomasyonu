import { describe, expect, it } from "vitest";
import { ILK_BAKIS, kaydir, kiskac, ODAK, yakinlastir } from "../src/lib/bakis";
import { ORNEK_CALISTIRMA, ORNEK_OLAYLAR } from "../src/lib/canli";
import { hareketleriKur, hazirSahneSayisi } from "../src/lib/hareketler";
import type { Adim, CalistirmaDurumu, Olay } from "../src/lib/tipler";
import type { UrunOzeti } from "../src/lib/urun";

const boyut = { en: 400, boy: 400 };

describe("Canlı gösterim: yakınlaştırma ve kaydırma", () => {
  it("yakınlık sınırların dışına çıkmaz; tam boyda sahne ortalanır", () => {
    let b = ILK_BAKIS;
    for (let i = 0; i < 20; i++) b = yakinlastir(b, 1.3);
    expect(b.z).toBe(2.6);
    b = kaydir(b, 80, -40, boyut);
    for (let i = 0; i < 20; i++) b = yakinlastir(b, 0.7);
    expect(b).toEqual({ z: 0.6, x: 0, y: 0 });
  });
  it("sahne ekrandan tamamen çıkarılamaz", () => {
    const b = kaydir({ z: 2, x: 0, y: 0 }, 9999, -9999, boyut);
    expect(b).toEqual({ z: 2, x: 400, y: -400 });
  });
  it("iki parmakla büyütürken parmakların altındaki nokta yerinde kalır", () => {
    const parmak = { x: 260, y: 150 };
    const once = { z: 1.2, x: 10, y: -5 };
    const sonra = kiskac(once, parmak, parmak, 1.5, boyut);
    const sahnede = (b: typeof once) => ({
      x: (parmak.x - boyut.en * ODAK.x - b.x) / b.z,
      y: (parmak.y - boyut.boy * ODAK.y - b.y) / b.z,
    });
    expect(sonra.z).toBeCloseTo(1.8);
    expect(sahnede(sonra).x).toBeCloseTo(sahnede(once).x);
    expect(sahnede(sonra).y).toBeCloseTo(sahnede(once).y);
  });
});

const an = (dk: number) => new Date(Date.UTC(2026, 11, 4, 11, dk)).toISOString();
const olay = (dk: number, o: Partial<Olay>): Olay => ({ zaman: an(dk), tur: "ajan_mesaji", mesaj: "", ...o });
const adim = (ad: Adim["ad"], durum: Adim["durum"], bas?: number, bit?: number, ek: Partial<Adim> = {}): Adim => ({
  ad,
  durum,
  ...(bas === undefined ? {} : { baslangic: an(bas) }),
  ...(bit === undefined ? {} : { bitis: an(bit) }),
  ...ek,
});
const urun: UrunOzeti = {
  baslik: "Gökyüzü neden mavi?",
  sahneler: [1, 2, 3].map((no) => ({ no, ...(no < 3 ? { medya: { url: `/s${no}.mp4`, tur: "video" as const } } : {}) })),
};
const kur = (adimlar: Adim[], olaylar: Olay[], hata?: CalistirmaDurumu["hata"]) =>
  hareketleriKur({ calistirma: { hata }, adimlar, olaylar, urun, hazirSahne: 2 });

describe("Canlı gösterim: son hareketler", () => {
  it("biten ve süren adımları anlaşılır başlıkla yazar; süren iş en üsttedir", () => {
    const liste = kur([adim("konu", "tamamlandi", 0, 1), adim("uretim", "calisiyor", 5), adim("kurgu", "bekliyor")], []);
    expect(liste.map((h) => [h.hal, h.baslik, h.ayrinti])).toEqual([
      ["suruyor", "Sahneler üretiliyor", "3 sahneden 2 tanesi hazır"],
      ["tamam", "Konu seçildi", "Gökyüzü neden mavi?"],
    ]);
  });

  it("dosya yazma, komut, ham sonuç ve sistem notlarını göstermez", () => {
    const liste = kur([], [
      olay(1, { tur: "baslangic", mesaj: "oturum açıldı" }),
      olay(2, { tur: "arac_cagrisi", ajan: "senaryo", mesaj: "Write: senaryo.json", veri: { arac: "Write" } }),
      olay(3, { tur: "arac_sonucu", ajan: "senaryo", mesaj: '{"ok":true}' }),
      olay(4, { tur: "uyari", ajan: "calistirici", mesaj: "Hafıza notu yazılamadı" }),
      olay(5, { tur: "uyari", ajan: "konu", mesaj: "Komut izni yok", veri: { izin_reddi: true } }),
      olay(6, { ajan: "senaryo", mesaj: "Dosyayı okuyorum" }),
    ]);
    expect(liste).toEqual([]);
  });

  it("şefin kararını, kullanım limitini ve hatayı gösterir; aynı uyarıyı tekrarlamaz", () => {
    const limit = { tur: "uyari" as const, ajan: "orkestrator", mesaj: "limit", veri: { limit: { status: "allowed_warning" } } };
    const liste = kur(
      [adim("dogrulama", "hata", 1, 2, { hata: { kod: "X", mesaj: "Kaynak bulunamadı" } })],
      [
        olay(3, { ajan: "orkestrator", mesaj: "Karar (geri-gonder) [senaryo]: Sayı yanlış", veri: { karar: "geri-gonder" } }),
        olay(4, limit),
        olay(6, limit),
      ],
    );
    expect(liste.map((h) => [h.hal, h.baslik, h.ayrinti])).toEqual([
      ["uyari", "Claude kullanım sınırına yaklaşıldı", undefined],
      ["karar", "Şef işi geri gönderdi", "Sayı yanlış"],
      ["hata", "Doğrulama tamamlanamadı", "Kaynak bulunamadı"],
    ]);
    expect(liste[0].zaman).toBe(an(6));
  });

  it("kendi adımı olmayan ajan başlayınca sürer, yanıt verince biter; iş bitince yarım kalan silinir", () => {
    const basla = olay(1, { ajan: "orkestrator", veri: { alt_ajan: "threejs" } });
    const bitti = olay(4, { ajan: "threejs", veri: { alt_ajan: "threejs" } });
    expect(kur([], [basla])).toMatchObject([{ hal: "suruyor", dugum: "threejs", baslik: "Animasyon kodlanıyor" }]);
    expect(kur([], [basla, bitti])).toMatchObject([{ hal: "tamam", baslik: "Animasyon kodu hazır", baslangic: an(1), zaman: an(4) }]);
    expect(kur([], [basla, olay(5, { tur: "bitis" })], { kod: "Y", mesaj: "Durduruldu" })).toMatchObject([
      { hal: "hata", baslik: "Çalıştırma hata ile bitti", ayrinti: "Durduruldu" },
    ]);
  });

  it("örnek üretimde teknik satır kalmaz", () => {
    const c = ORNEK_CALISTIRMA;
    const liste = hareketleriKur({ calistirma: c, adimlar: c.adimlar, olaylar: ORNEK_OLAYLAR, urun: null, hazirSahne: 0 });
    expect(liste.length).toBeGreaterThan(3);
    expect(liste.length).toBeLessThan(ORNEK_OLAYLAR.length);
    for (const h of liste) expect(h.baslik).not.toMatch(/\.json|\{|_/);
  });

  it("geri sarılınca hazır sahne sayısı o ana göre bulunur", () => {
    const sonuc = olay(3, { tur: "arac_sonucu", adim: "uretim" });
    expect(hazirSahneSayisi(urun, [adim("uretim", "calisiyor", 1)], [sonuc], false)).toBe(1);
    expect(hazirSahneSayisi(urun, [adim("uretim", "bekliyor")], [], false)).toBe(0);
    expect(hazirSahneSayisi(urun, [adim("uretim", "calisiyor", 1)], [], true)).toBe(2);
  });
});
