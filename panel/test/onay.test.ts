import { mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { kararVer, onayListesiGorunumu } from "../src/lib/onay";
import { dogrula } from "../src/lib/sema";
import { kararVerenAdi } from "../src/lib/tipler";
import { ortamKur } from "./yardimci";

let o: ReturnType<typeof ortamKur>;
const ZAMAN = new Date("2026-12-04T08:30:15.123Z");
const digerleri = (l: any) => l.videolar.filter((v: any) => v.video_id !== "v-2026-12-04-1");

beforeEach(() => {
  o = ortamKur();
});

describe("Onay ve ret (veri/onay-listesi.json)", () => {
  it("onay: kayıt onaylandi + karar (karar_veren, UTC zaman); diğer dört kayıt ve kaydın diğer alanları aynı; şemaya uygun", async () => {
    const once = o.liste();
    await kararVer({ video_id: "v-2026-12-04-1", karar: "onaylandi", karar_veren: "kullanici" }, ZAMAN);
    const sonra = o.liste();
    expect(dogrula("onay-listesi", sonra)).toBeNull();
    const k = sonra.videolar[0];
    expect(k.durum).toBe("onaylandi");
    expect(k.karar).toEqual({ karar_veren: "kullanici", zaman: "2026-12-04T08:30:15Z" });
    const { durum: _a, karar: _b, ...kalan } = k;
    const { durum: _c, ...kalanOnce } = once.videolar[0];
    expect(kalan).toEqual(kalanOnce);
    expect(digerleri(sonra)).toEqual(digerleri(once));
    expect(existsSync(join(o.dizin, "veri/onay-listesi.kilit"))).toBe(false);
  });

  it("ret: kayıt reddedildi + karar.not yazılan not; şemaya uygun", async () => {
    await kararVer({ video_id: "v-2026-12-04-1", karar: "reddedildi", karar_veren: "lider-test", not: "  Giriş çok yavaş.  " }, ZAMAN);
    const k = o.liste().videolar[0];
    expect(k.durum).toBe("reddedildi");
    expect(k.karar).toEqual({ karar_veren: "lider-test", zaman: "2026-12-04T08:30:15Z", not: "Giriş çok yavaş." });
    expect(dogrula("onay-listesi", o.liste())).toBeNull();
  });

  it("karar verilmiş video (onaylandi, reddedildi, yayinlandi, yayin_hatasi) değiştirilemez: KARAR_VERILMIS, dosya birebir aynı", async () => {
    const once = readFileSync(o.listeYolu);
    for (const id of ["v-2026-11-30-1", "v-2026-11-29-1", "v-2026-11-28-1", "v-2026-11-27-1"]) {
      await expect(kararVer({ video_id: id, karar: "onaylandi", karar_veren: "kullanici" })).rejects.toMatchObject({ kod: "KARAR_VERILMIS", http: 409 });
    }
    expect(readFileSync(o.listeYolu).equals(once)).toBe(true);
  });

  it("geçersiz istekler: bilinmeyen video 404, boş karar veren ve geçersiz karar 422", async () => {
    await expect(kararVer({ video_id: "v-yok", karar: "onaylandi", karar_veren: "kullanici" })).rejects.toMatchObject({ kod: "VIDEO_BULUNAMADI", http: 404 });
    await expect(kararVer({ video_id: "v-2026-12-04-1", karar: "onaylandi", karar_veren: "  " })).rejects.toMatchObject({ http: 422 });
    await expect(kararVer({ video_id: "v-2026-12-04-1", karar: "yayinlandi" as any, karar_veren: "kullanici" })).rejects.toMatchObject({ http: 422 });
    expect(o.liste().videolar[0].durum).toBe("bekliyor");
  });

  it("görünüm: klasörü olmayan çalıştırmaların videosu için video_var=false (çökmez)", async () => {
    const g = await onayListesiGorunumu();
    expect(g.map((v) => [v.video_id, v.video_var, v.calistirma_id])).toEqual([
      ["v-2026-12-04-1", true, "2026-12-04-1"],
      ["v-2026-11-30-1", false, "2026-11-30-1"],
      ["v-2026-11-29-1", false, "2026-11-29-1"],
      ["v-2026-11-28-1", false, "2026-11-28-1"],
      ["v-2026-11-27-1", false, "2026-11-27-1"],
    ]);
  });

  it("görünüm: kalite kontrolünün özeti (otomatik denetim + şefin notu); raporu olmayan eski videoda yok", async () => {
    const g = await onayListesiGorunumu();
    expect(g[0].kalite).toMatchObject({ sonuc: "gecti", sef: { sonuc: "gecti" }, ses: { denetlendi: true, dogruluk: 0.971 } });
    expect(g[0].kalite!.sef!.not).toContain("altyazı");
    expect(g[0].kalite!.bulgular).toEqual([]);
    expect(g.slice(1).every((v) => v.kalite === undefined)).toBe(true);
    // Bozuk veya beklenmeyen biçimdeki rapor ekranı çökertmez: özet yok sayılır.
    writeFileSync(join(o.dizin, "veri/calistirmalar/2026-12-04-1/kalite-raporu.json"), "{bozuk");
    expect((await onayListesiGorunumu())[0].kalite).toBeUndefined();
  });
});

describe("Kilit kuralı (veri/onay-listesi.kilit)", () => {
  it("kilit varken bekler; kilit altında dosyayı yeniden okur (başka yazıcının değişikliği korunur); sonra kilidi siler", async () => {
    const kilit = join(o.dizin, "veri/onay-listesi.kilit");
    mkdirSync(kilit);
    const is = kararVer({ video_id: "v-2026-12-04-1", karar: "onaylandi", karar_veren: "kullanici" }, ZAMAN);
    await new Promise((r) => setTimeout(r, 300));
    expect(o.liste().videolar[0].durum).toBe("bekliyor"); // henüz yazmadı
    const l = o.liste(); // başka yazıcı (ör. instagram-yayinla) kilit altında bir kaydı günceller
    l.videolar[4].durum = "yayinlandi";
    delete l.videolar[4].hata;
    l.videolar[4].yayin = { medya_id: "17900000000000003", zaman: "2026-12-04T08:30:00Z" };
    writeFileSync(o.listeYolu, JSON.stringify(l, null, 2));
    rmSync(kilit, { recursive: true });
    await is;
    const son = o.liste();
    expect(son.videolar[0].durum).toBe("onaylandi");
    expect(son.videolar[4].yayin.medya_id).toBe("17900000000000003");
    expect(dogrula("onay-listesi", son)).toBeNull();
    expect(existsSync(kilit)).toBe(false);
  });

  it("30 sn'den eski (bayat) kilit kaldırılır", async () => {
    const kilit = join(o.dizin, "veri/onay-listesi.kilit");
    mkdirSync(kilit);
    const eski = new Date(Date.now() - 60_000);
    utimesSync(kilit, eski, eski);
    await kararVer({ video_id: "v-2026-12-04-1", karar: "onaylandi", karar_veren: "kullanici" });
    expect(o.liste().videolar[0].durum).toBe("onaylandi");
    expect(existsSync(kilit)).toBe(false);
  });

  it("kilit süresinde alınamazsa KILIT_ALINAMADI; dosya değişmez; başkasının kilidine dokunulmaz", async () => {
    const kilit = join(o.dizin, "veri/onay-listesi.kilit");
    mkdirSync(kilit);
    const once = readFileSync(o.listeYolu);
    await expect(
      kararVer({ video_id: "v-2026-12-04-1", karar: "onaylandi", karar_veren: "kullanici" }, ZAMAN, { beklemeSuresiMs: 300 }),
    ).rejects.toMatchObject({ kod: "KILIT_ALINAMADI" });
    expect(readFileSync(o.listeYolu).equals(once)).toBe(true);
    expect(existsSync(kilit)).toBe(true);
  });
});

it("karar verenin görünen adı: eski kayıtlardaki \"hoca\" da Kullanıcı olarak görünür", () => {
  expect(["kullanici", "hoca", "lider-test", "Ayşe"].map(kararVerenAdi)).toEqual(["Kullanıcı", "Kullanıcı", "lider-test", "Ayşe"]);
});
