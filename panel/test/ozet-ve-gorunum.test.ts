import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GORUNUMLER, kokSinifi, secimCoz, secimCerezleri, zeminRengi, type Secim } from "../src/lib/gorunum";
import type { Akis } from "../src/lib/n8n";
import { gununPlani, kapakSirasi } from "../src/lib/ozet";
import type { CalistirmaDurumu } from "../src/lib/tipler";

const cerezden = (c: Record<string, string>) => (ad: string) => c[ad];

describe("Görünüm seçimi", () => {
  it("seçim yoksa veya tanınmıyorsa Gözlemevi · Nebula · koyu · güçlü ışıltı", () => {
    const varsayilan = { gorunum: "gozlemevi", paletler: { gozlemevi: "nebula", sahne: "magma" }, mod: "dark", isilti: "guclu" };
    expect(secimCoz(cerezden({}))).toEqual(varsayilan);
    expect(
      secimCoz(cerezden({ "bilim-ajansi-gorunum": "<script>", "bilim-ajansi-palet-sahne": "mavi", "bilim-ajansi-tema": "gece", "bilim-ajansi-isilti": "9" })),
    ).toEqual(varsayilan);
  });
  it("kaldırılan Klasik tasarımı Gözlemevi'ne döner", () => {
    expect(secimCoz(cerezden({ "bilim-ajansi-gorunum": "klasik" })).gorunum).toBe("gozlemevi");
  });
  it("her tasarım kendi paletini hatırlar; başka tasarımın paleti geçmez", () => {
    const s = secimCoz(cerezden({ "bilim-ajansi-gorunum": "sahne", "bilim-ajansi-palet-sahne": "zumrut", "bilim-ajansi-palet-gozlemevi": "magma" }));
    expect(s.paletler).toEqual({ gozlemevi: "nebula", sahne: "zumrut" });
    expect(secimCoz(cerezden(Object.fromEntries(secimCerezleri(s))))).toEqual(s);
  });
  it("html sınıfları", () => {
    const s: Secim = { gorunum: "sahne", paletler: { gozlemevi: "kutup", sahne: "altin" }, mod: "dark", isilti: "hafif" };
    expect(kokSinifi(s)).toBe("palet sahne p-altin dark isilti-hafif");
    expect(kokSinifi({ ...s, mod: "light" })).toBe("palet sahne p-altin isilti-hafif");
    // Otomatik modda sunucu aydınlık basar; koyu sınıfını tarayıcıdaki kısa kod ekler.
    expect(kokSinifi({ ...s, gorunum: "gozlemevi", mod: "otomatik" })).toBe("palet gozlemevi p-kutup isilti-hafif");
  });

  /** paletler.css'ten bir paletin bir moddaki renkleri. */
  const css = readFileSync(join(__dirname, "../src/app/paletler.css"), "utf8");
  const renkler = (g: string, p: string, koyu: boolean): Record<string, string> => {
    const m = new RegExp(`^\\.${g}\\.p-${p}${koyu ? "\\.dark" : ""} \\{([^}]*)\\}`, "m").exec(css);
    if (!m) throw new Error(`${g} ${p} ${koyu ? "koyu" : "aydınlık"} paletler.css'te yok`);
    return Object.fromEntries([...m[1].matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map(([, ad, d]) => [ad, d.toLowerCase()]));
  };
  const parlaklik = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const karsitlik = (a: string, b: string) => {
    const [x, y] = [parlaklik(a), parlaklik(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  const butun = GORUNUMLER.flatMap((g) => g.paletler.flatMap((p) => [true, false].map((koyu) => ({ g: g.deger, p, koyu }))));

  it("iki tasarımın dörder paleti var, her biri iki modda tanımlı", () => {
    expect(GORUNUMLER.map((g) => g.paletler.length)).toEqual([4, 4]);
    expect(butun).toHaveLength(16);
  });
  it.each(butun)("$g $p.deger (koyu: $koyu): telefon çubuğu rengi zeminle aynı, yazılar okunur", ({ g, p, koyu }) => {
    const r = renkler(g, p.deger, koyu);
    const s = secimCoz(cerezden({ "bilim-ajansi-gorunum": g, [`bilim-ajansi-palet-${g}`]: p.deger }));
    expect(zeminRengi(s, koyu ? "dark" : "light")).toBe(r.z);
    // WCAG AA: gövde yazısı zeminde ve kartta 7:1, vurgu yazısı ve renkli düğmenin yazısı 4.5:1.
    for (const zemin of [r.z, r.y]) {
      expect(karsitlik(r.m, zemin)).toBeGreaterThanOrEqual(7);
      expect(karsitlik(r.vurgu, zemin)).toBeGreaterThanOrEqual(4.5);
    }
    for (const dolgu of [r.ana, r["ana-2"], r.ikinci, r.canli, r.tamam]) expect(karsitlik(r.murekkep, dolgu)).toBeGreaterThanOrEqual(4.5);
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
