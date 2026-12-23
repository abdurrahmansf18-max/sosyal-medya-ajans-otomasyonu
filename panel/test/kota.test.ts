import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { claudeKotaOku } from "../src/lib/calistirici";
import { ESKI_BILGI_DK, gecenSure, kotaGorunumu } from "../src/lib/kota";
import { dogrula } from "../src/lib/sema";
import type { ClaudeKota } from "../src/lib/tipler";
import { ornek, ortamKur, sahteCalistiriciBaslat } from "./yardimci";

/** Sözleşme örneği: gerçek satırdan (2026-12-23 15:41, %54 / %24). */
const ORNEK: ClaudeKota = ornek("claude-kota.json");
const OKUNMA = new Date("2026-12-23T12:41:07Z");
const dk = (n: number) => new Date(OKUNMA.getTime() + n * 60_000);

describe("Claude kullanımı: görünüm", () => {
  it("güncel okuma: kalan yüzde, kullanılan ve yenilenme saati (Türkçe ekle), son okuma zamanı", () => {
    const g = kotaGorunumu(ORNEK, dk(3));
    expect(g).toMatchObject({ bos: false, eski: false, okuma: "Son okuma 15:41 (3 dk önce)" });
    expect(g.pencereler).toEqual([
      { ad: "bes_saat", baslik: "5 saatlik", hal: "guncel", kalan: 46, ana: "%46 kaldı", ayrinti: "%54 kullanıldı · 19:50'de yenilenir", seviye: "bol" },
      { ad: "haftalik", baslik: "Haftalık", hal: "guncel", kalan: 76, ana: "%76 kaldı", ayrinti: "%24 kullanıldı · 27 Aralık 13:00'te yenilenir", seviye: "bol" },
    ]);
  });

  it("eski okuma güncel gibi durmaz: 'en çok kaldı / en az kullanıldı' ve 'eski' işareti", () => {
    const g = kotaGorunumu(ORNEK, dk(ESKI_BILGI_DK + 50));
    expect(g.eski).toBe(true);
    expect(g.okuma).toBe("Son okuma 15:41 (1 sa önce)");
    expect(g.pencereler[0]).toMatchObject({ hal: "eski", kalan: 46, ana: "En çok %46 kaldı", ayrinti: "En az %54 kullanıldı · 19:50'de yenilenir" });
    // Ertesi gün: saat günüyle yazılır.
    expect(kotaGorunumu(ORNEK, new Date("2026-12-24T07:00:00Z")).okuma).toBe("Son okuma dün 15:41 (18 sa önce)");
  });

  it("yenilenme saati geçen pencerenin eski değeri gösterilmez; dolu pencere açılış saatini söyler", () => {
    const g = kotaGorunumu(ORNEK, new Date("2026-12-23T17:30:00Z"));
    expect(g.pencereler[0]).toEqual({ ad: "bes_saat", baslik: "5 saatlik", hal: "yenilendi", ana: "Yenilendi", ayrinti: "19:50'de yenilendi; yeni kullanım Claude çalışınca okunur.", seviye: "soluk" });
    expect(g.pencereler[0].kalan).toBeUndefined();
    expect(g.pencereler[1]).toMatchObject({ hal: "eski", ana: "En çok %76 kaldı" });

    const dolu: ClaudeKota = { pencereler: { ...ORNEK.pencereler, bes_saat: { ...ORNEK.pencereler.bes_saat!, kullanim_yuzde: 100, durum: "dolu" } } };
    expect(kotaGorunumu(dolu, dk(1)).pencereler[0]).toMatchObject({ hal: "dolu", kalan: 0, ana: "Doldu", ayrinti: "19:50'de açılır.", seviye: "bitti" });
    const az: ClaudeKota = { pencereler: { haftalik: { ...ORNEK.pencereler.haftalik!, kullanim_yuzde: 86.4 } } };
    expect(kotaGorunumu(az, dk(1)).pencereler).toMatchObject([{ hal: "bilinmiyor", ana: "Bilinmiyor" }, { kalan: 14, ana: "%14 kaldı", seviye: "az" }]);
  });

  it("hiç okunmadıysa söyler; hesap kimliği veya e-posta hiçbir metinde yok", () => {
    const g = kotaGorunumu({ pencereler: {} }, OKUNMA);
    expect(g.bos).toBe(true);
    expect(g.okuma).toMatch(/^Henüz okunmadı\./);
    expect(g.pencereler.map((p) => p.ana)).toEqual(["Bilinmiyor", "Bilinmiyor"]);
    expect(kotaGorunumu(null, OKUNMA).bos).toBe(true);
    expect(JSON.stringify(kotaGorunumu(ORNEK, dk(3)))).not.toMatch(/@|session|uuid|hesap_?id/i);
  });

  it("geçen süre", () => {
    expect([0.5, 12, 61, 60 * 49].map((n) => gecenSure(OKUNMA.toISOString(), dk(n)))).toEqual(["az önce", "12 dk önce", "1 sa önce", "2 gün önce"]);
  });
});

describe("Claude kullanımı: okuma", () => {
  const o = ortamKur();
  const dosya = join(o.dizin, "veri/claude-kota.json");
  let sahte: Awaited<ReturnType<typeof sahteCalistiriciBaslat>>;
  beforeAll(async () => {
    sahte = await sahteCalistiriciBaslat(join(o.dizin, "veri"));
  });
  afterAll(() => sahte.durdur());

  it("çalıştırıcıdan okur (sözleşmeye uygun); kayıt yoksa boş", async () => {
    o.ayarlariYonlendir(sahte.adres);
    rmSync(dosya, { force: true });
    expect(await claudeKotaOku()).toEqual({ pencereler: {} });
    writeFileSync(dosya, JSON.stringify(ORNEK));
    const k = await claudeKotaOku();
    expect(k).toEqual(ORNEK);
    expect(await dogrula("claude-kota", k)).toBeNull();
  });

  it("çalıştırıcıya ulaşılamazsa veya eski sürümse veri klasöründeki son kayıttan", async () => {
    o.ayarlariYonlendir("http://127.0.0.1:9");
    writeFileSync(dosya, JSON.stringify(ORNEK));
    expect(await claudeKotaOku()).toEqual(ORNEK);
    writeFileSync(dosya, "bozuk");
    expect(await claudeKotaOku()).toEqual({ pencereler: {} });
  });
});
