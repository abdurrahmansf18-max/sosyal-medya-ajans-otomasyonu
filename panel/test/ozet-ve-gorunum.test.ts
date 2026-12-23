import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GORUNUMLER, kokSinifi, secimCoz, secimCerezleri, zeminRengi, type Secim } from "../src/lib/gorunum";
import { gununPlani, kapakSirasi } from "../src/lib/ozet";
import type { CalistirmaDurumu } from "../src/lib/tipler";
import type { UretimPlani } from "../src/lib/uretim-takvimi";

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
  const plan = (etkin: boolean, zamanlayici_calisiyor = true): UretimPlani => ({
    etkin, zamanlayici_calisiyor,
    bugun: [
      { saat: "10:00", zaman: "2026-12-22T07:00:00Z", calistirma_id: "2026-12-22-1", gecti: true },
      { saat: "12:00", zaman: "2026-12-22T09:00:00Z", hata: "Ses için \"zeynep\" seçilemez.", gecti: true },
      { saat: "13:00", zaman: "2026-12-22T10:00:00Z", gecti: true },
      { saat: "18:30", zaman: "2026-12-22T15:30:00Z", gecti: false },
    ],
  });

  it("başlamış olanlar, başlatılamayan ve bugün sırası gelecek saatler, saat sırasıyla", () => {
    const { satirlar, zamanlama } = gununPlani(
      [
        c("2026-12-22-2", "2026-12-22T10:30:00Z", "calisiyor"),
        c("2026-12-22-1", "2026-12-22T07:00:00Z", "onay_bekliyor"),
        c("2026-12-22-3", "2026-12-22T08:00:00Z", "tamamlandi", "analiz"),
        c("2026-12-21-1", "2026-12-21T07:00:00Z", "hata"),
      ],
      plan(true),
      simdi,
    );
    expect(zamanlama).toBe("acik");
    expect(satirlar.map((s) => [s.saat, s.durum])).toEqual([["10:00", "bitti"], ["12:00", "hata"], ["13:30", "suruyor"], ["18:30", "sirada"]]);
  });
  it("sırada bekleyen üretim 'sırada' görünür, 'sürüyor' değil", () => {
    const { satirlar } = gununPlani(
      [c("2026-12-22-3", "2026-12-22T10:45:00Z", "sirada"), c("2026-12-22-2", "2026-12-22T10:30:00Z", "calisiyor")],
      null,
      simdi,
    );
    expect(satirlar.map((s) => [s.saat, s.durum])).toEqual([["13:30", "suruyor"], ["13:45", "sirada"]]);
  });
  it("sıradan çıkarılan üretim plana girmez; yarıda durdurulan 'durduruldu' görünür, hata değil", () => {
    const iptal = { ...c("2026-12-22-3", "2026-12-22T10:45:00Z", "hata"), hata: { kod: "KULLANICI_IPTAL", mesaj: "Çalıştırma sıradayken kullanıcı tarafından iptal edildi." } };
    const durdu = {
      ...c("2026-12-22-2", "2026-12-22T10:30:00Z", "hata"),
      hata: { kod: "KULLANICI_IPTAL", mesaj: "Çalıştırma kullanıcı tarafından durduruldu." },
      adimlar: [{ ad: "konu", durum: "hata" as const, baslangic: "2026-12-22T10:30:05Z", hata: { kod: "KULLANICI_IPTAL", mesaj: "" } }],
    };
    expect(gununPlani([iptal, durdu], null, simdi).satirlar.map((s) => [s.saat, s.durum])).toEqual([["13:30", "durduruldu"]]);
  });
  it("gün, İstanbul saatine göre ayrılır", () => {
    const gece = c("2026-12-22-1", "2026-12-21T21:30:00Z", "hata"); // İstanbul 22 Aralık 00:30
    expect(gununPlani([gece], null, simdi).satirlar).toEqual([{ saat: "00:30", durum: "hata", calistirma_id: "2026-12-22-1" }]);
  });
  it("otomatik üretim kapalıysa sıradaki saat gösterilmez; n8n tetiklemiyorsa bildirilir", () => {
    expect(gununPlani([], plan(false), simdi)).toEqual({ satirlar: [], zamanlama: "kapali" });
    expect(gununPlani([], plan(true, false), simdi).zamanlama).toBe("durdu");
    expect(gununPlani([], undefined, simdi).zamanlama).toBe("bilinmiyor");
  });
  it("takvim açık ama hiç üretim saati yoksa 'açık' denmez", () => {
    const bos: UretimPlani = { etkin: true, zamanlayici_calisiyor: true, bugun: [] };
    expect(gununPlani([], bos, simdi).zamanlama).toBe("saatsiz");
    // bugünün saatleri geçti ama yarın saat var: açık
    expect(gununPlani([], { ...bos, sonraki: "2026-12-23T06:00:00Z" }, simdi).zamanlama).toBe("acik");
    // bugün daha gelecek saat var: açık
    expect(gununPlani([], plan(true), simdi).zamanlama).toBe("acik");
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
