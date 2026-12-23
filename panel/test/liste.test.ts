import { describe, expect, it } from "vitest";
import { gunEtiketi, istanbulGunAnahtari, sayfala, tariheGoreGrupla } from "../src/lib/liste";

describe("Liste tarih gruplama ve sayfalama yardımcıları", () => {
  const simdi = new Date("2026-12-09T17:00:00Z"); // İstanbul 20:00 (9 Aralık 2026)

  it("İstanbul saat dilimine göre gün anahtarı ve etiket üretir", () => {
    expect(istanbulGunAnahtari("2026-12-08T22:30:00Z")).toBe("2026-12-09"); // UTC+3'te 9 Aralık 01:30
    expect(gunEtiketi("2026-12-09", "2026-12-09")).toBe("Bugün");
    expect(gunEtiketi("2026-12-08", "2026-12-09")).toBe("Dün");
    expect(gunEtiketi("2026-12-03", "2026-12-09")).toContain("2026");
  });

  it("öğeleri tarih gruplarına ayırır ve sırayı korur", () => {
    const kayitlar = [
      { id: "a", t: "2026-12-09T16:40:00Z" },
      { id: "b", t: "2026-12-09T10:00:00Z" },
      { id: "c", t: "2026-12-08T12:00:00Z" },
      { id: "d", t: "2026-12-03T15:00:00Z" },
    ];
    const gruplar = tariheGoreGrupla(kayitlar, (k) => k.t, simdi);
    expect(gruplar.map((g) => [g.gun, g.etiket, g.bugunMu, g.ogeler.length])).toEqual([
      ["2026-12-09", "Bugün", true, 2],
      ["2026-12-08", "Dün", false, 1],
      ["2026-12-03", gruplar[2].etiket, false, 1],
    ]);
  });

  it("sayfalama sınırları ve sayfa aralıklarını doğru hesaplar", () => {
    const liste = Array.from({ length: 25 }, (_, i) => i + 1);
    expect(sayfala(liste, 1, 12)).toMatchObject({ sayfa: 1, toplamSayfa: 3, toplam: 25, baslangic: 1, bitis: 12 });
    expect(sayfala(liste, 3, 12)).toMatchObject({ sayfa: 3, toplamSayfa: 3, toplam: 25, baslangic: 25, bitis: 25, ogeler: [25] });
    expect(sayfala(liste, 99, 12).sayfa).toBe(3);
    expect(sayfala([], 1, 12)).toMatchObject({ sayfa: 1, toplamSayfa: 1, toplam: 0, baslangic: 0, bitis: 0, ogeler: [] });
  });
});
