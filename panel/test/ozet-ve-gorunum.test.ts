import { describe, expect, it } from "vitest";
import { gorunumCoz, kokSinifi } from "../src/lib/gorunum";
import type { Akis } from "../src/lib/n8n";
import { gununPlani, kapakSirasi } from "../src/lib/ozet";
import type { CalistirmaDurumu } from "../src/lib/tipler";

describe("Görünüm seçimi", () => {
  it("seçim yoksa veya tanınmıyorsa Gözlemevi · koyu", () => {
    expect(gorunumCoz()).toEqual({ gorunum: "gozlemevi", tema: "dark" });
    expect(gorunumCoz("<script>", "mavi")).toEqual({ gorunum: "gozlemevi", tema: "dark" });
  });
  it("dört birleşimin html sınıfı", () => {
    expect(kokSinifi(gorunumCoz("gozlemevi", "dark"))).toBe("gozlemevi dark");
    expect(kokSinifi(gorunumCoz("gozlemevi", "light"))).toBe("gozlemevi");
    expect(kokSinifi(gorunumCoz("klasik", "dark"))).toBe("klasik dark");
    expect(kokSinifi(gorunumCoz("klasik", "light"))).toBe("klasik");
  });
});

describe("Özet: bugünün üretimleri", () => {
  const simdi = new Date("2026-12-22T11:00:00Z"); // İstanbul 14:00
  const c = (calistirma_id: string, baslangic: string, durum: CalistirmaDurumu["durum"], tur: CalistirmaDurumu["tur"] = "icerik") =>
    ({ calistirma_id, baslangic, durum, tur, adimlar: [] }) as CalistirmaDurumu;
  const zamanlama = (etkin: boolean) => [{ id: "Zamanlama", etkin, zamanlama: ["Her gün 10:00", "Her gün 18:30", "Her 6 saatte bir"] }] as unknown as Akis[];

  it("başlamış olanlar ve bugün sırası gelecek saatler, saat sırasıyla", () => {
    const { satirlar, zamanlamaAcik } = gununPlani(
      [
        c("2026-12-22-2", "2026-12-22T10:30:00Z", "calisiyor"),
        c("2026-12-22-1", "2026-12-22T07:00:00Z", "onay_bekliyor"),
        c("2026-12-22-3", "2026-12-22T08:00:00Z", "tamamlandi", "analiz"),
        c("2026-12-21-1", "2026-12-21T07:00:00Z", "hata"),
      ],
      zamanlama(true),
      simdi,
    );
    expect(zamanlamaAcik).toBe(true);
    expect(satirlar.map((s) => [s.saat, s.durum])).toEqual([["10:00", "bitti"], ["13:30", "suruyor"], ["18:30", "sirada"]]);
  });
  it("gün, İstanbul saatine göre ayrılır", () => {
    const gece = c("2026-12-22-1", "2026-12-21T21:30:00Z", "hata"); // İstanbul 22 Aralık 00:30
    expect(gununPlani([gece], [], simdi).satirlar).toEqual([{ saat: "00:30", durum: "hata", calistirma_id: "2026-12-22-1" }]);
  });
  it("zamanlama kapalıysa sıradaki saat gösterilmez", () => {
    expect(gununPlani([], zamanlama(false), simdi)).toEqual({ satirlar: [], zamanlamaAcik: false });
  });
});

describe("Özet: kapak sırası", () => {
  it("seçili ortada, iki yanında ikişer komşu, uçlarda başa döner", () => {
    expect(kapakSirasi(7, 0)).toEqual([5, 6, 0, 1, 2].map((indeks, i) => ({ indeks, uzaklik: i - 2 })));
  });
  it("kısa listede hiçbir video iki kez görünmez", () => {
    for (const adet of [0, 1, 2, 3, 4]) {
      const indeksler = kapakSirasi(adet, 0).map((k) => k.indeks);
      expect(new Set(indeksler).size).toBe(indeksler.length);
      expect(indeksler).toHaveLength(adet);
    }
  });
});
