import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { ilkDurum } from "../src/durum.js";
import { Yardimci } from "../src/yardimci.js";

const BURASI = dirname(fileURLToPath(import.meta.url));
const SOZLESME = process.env.SOZLESME_KLASORU ?? resolve(BURASI, "../../sozlesme");
const ORNEK = join(SOZLESME, "ornekler");
const PYTHON = process.env.PYTHON ?? "python3";
const CLI = resolve(BURASI, "../dist/ajans-cli.js");

function semayaUygun(sema: string, dosya: string): void {
  execFileSync(PYTHON, [join(SOZLESME, "dogrula.py"), sema, dosya], { stdio: "pipe" });
}
const oku = (d: string) => JSON.parse(readFileSync(d, "utf8"));

const kapat: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const k of kapat.splice(0)) await k();
});

/** Örnek çalıştırma klasörünü `id` adıyla kopyalar; durum.json çalıştırıcının ilk hâlidir. */
function kur(id = "2026-12-05-1", servisAdresi = "http://127.0.0.1:9") {
  const kok = mkdtempSync(join(tmpdir(), "yardimci-"));
  const veri = join(kok, "veri");
  const klasor = join(veri, "calistirmalar", id);
  mkdirSync(join(veri, "calistirmalar"), { recursive: true });
  cpSync(join(ORNEK, "calistirma", "2026-12-04-1"), klasor, { recursive: true });
  writeFileSync(join(klasor, "durum.json"), JSON.stringify(ilkDurum(id, "icerik")));
  const ayarlar = oku(join(ORNEK, "ayarlar.json"));
  for (const ad of Object.keys(ayarlar.servisler)) ayarlar.servisler[ad] = servisAdresi;
  writeFileSync(join(kok, "ayarlar.json"), JSON.stringify(ayarlar));
  const y = { kok, veri, sozlesme: SOZLESME, ayarlar: join(kok, "ayarlar.json") };
  return { kok, veri, klasor, y, yardimci: new Yardimci(y, 50) };
}

describe("durum.json yardımcıları", () => {
  it("adim ve durum: zamanları yazar, şemaya uygun kalır", async () => {
    const { klasor, yardimci } = kur();
    await yardimci.adim("2026-12-05-1", "konu", "calisiyor");
    let d = oku(join(klasor, "durum.json"));
    expect(d.adimlar[0].durum).toBe("calisiyor");
    expect(d.adimlar[0].baslangic).toMatch(/Z$/);
    await yardimci.adim("veri/calistirmalar/2026-12-05-1", "konu", "tamamlandi", { cikti: "konu.json" });
    await yardimci.adim("2026-12-05-1", "dogrulama", "hata", { hata: { kod: "DOGRULAMA_RED", mesaj: "üç tur" } });
    d = oku(join(klasor, "durum.json"));
    expect(d.adimlar[0]).toMatchObject({ durum: "tamamlandi", cikti: "konu.json" });
    expect(d.adimlar[0].bitis).toBeTruthy();
    expect(d.adimlar[2].hata.kod).toBe("DOGRULAMA_RED");
    semayaUygun("calistirma-durumu", join(klasor, "durum.json"));

    await yardimci.durum("2026-12-05-1", "onay_bekliyor");
    d = oku(join(klasor, "durum.json"));
    expect(d).toMatchObject({ durum: "onay_bekliyor", video_id: "v-2026-12-05-1" });
    semayaUygun("calistirma-durumu", join(klasor, "durum.json"));
  });

  it("çalıştırmada olmayan adım ve geçersiz kimlik açık hatayla reddedilir", async () => {
    const { yardimci } = kur();
    await expect(yardimci.adim("2026-12-05-1", "yayin", "calisiyor")).rejects.toThrow(/adımı yok/);
    await expect(yardimci.adim("../etc", "konu", "calisiyor")).rejects.toThrow(/Geçersiz/);
  });

  it("durum hata: çalışan adım da hata olur", async () => {
    const { klasor, yardimci } = kur();
    await yardimci.adim("2026-12-05-1", "senaryo", "calisiyor");
    await yardimci.durum("2026-12-05-1", "hata", { hata: { kod: "DOGRULAMA_RED", mesaj: "Senaryo üç turda onaylanmadı." } });
    const d = oku(join(klasor, "durum.json"));
    expect(d.durum).toBe("hata");
    expect(d.adimlar[1]).toMatchObject({ durum: "hata", hata: { kod: "DOGRULAMA_RED" } });
    semayaUygun("calistirma-durumu", join(klasor, "durum.json"));
  });
});

describe("altyazı aktarımı", () => {
  it("ses/anlatim.json kelimeleri istekler/kurgu.json → altyazi.kelimeler alanına aktarılır", async () => {
    const { klasor, yardimci } = kur();
    const kurgu = oku(join(klasor, "istekler", "kurgu.json"));
    kurgu.altyazi.kelimeler = [];
    writeFileSync(join(klasor, "istekler", "kurgu.json"), JSON.stringify(kurgu));
    const sayi = await yardimci.altyaziAktar("2026-12-05-1");
    const ses = oku(join(klasor, "ses", "anlatim.json"));
    const sonra = oku(join(klasor, "istekler", "kurgu.json"));
    expect(sayi).toBe(ses.kelimeler.length);
    expect(sonra.altyazi.kelimeler[1]).toEqual({ kelime: ses.kelimeler[1].kelime, baslangic: ses.kelimeler[1].baslangic, bitis: ses.kelimeler[1].bitis });
    expect(sonra.altyazi.en_fazla_kelime).toBe(3);
    semayaUygun("kurgu-istegi", join(klasor, "istekler", "kurgu.json"));
  });
});

describe("onay listesi (kilit kuralı)", () => {
  it("onaya-sun: paylaşım metniyle bekliyor kaydı ekler, kilidi bırakır, ikinci kez eklemez", async () => {
    const { veri, yardimci } = kur();
    cpSync(join(ORNEK, "onay-listesi.json"), join(veri, "onay-listesi.json"));
    const kayit = await yardimci.onayaSun("2026-12-05-1");
    const metin = oku(join(ORNEK, "calistirma", "2026-12-04-1", "paylasim-metni.json"));
    expect(kayit).toMatchObject({
      video_id: "v-2026-12-05-1",
      calistirma_klasoru: "veri/calistirmalar/2026-12-05-1",
      video_dosyasi: "son-video.mp4",
      durum: "bekliyor",
      aciklama_metni: metin.aciklama_metni,
      etiketler: metin.etiketler,
    });
    const liste = oku(join(veri, "onay-listesi.json"));
    expect(liste.videolar).toHaveLength(6);
    expect(liste.videolar.slice(0, 5)).toEqual(oku(join(ORNEK, "onay-listesi.json")).videolar);
    semayaUygun("onay-listesi", join(veri, "onay-listesi.json"));
    expect(existsSync(join(veri, "onay-listesi.kilit"))).toBe(false);
    await expect(yardimci.onayaSun("2026-12-05-1")).rejects.toThrow(/zaten onay listesinde/);
    expect(existsSync(join(veri, "onay-listesi.kilit"))).toBe(false);
  });

  it("kilit doluysa bekler, bırakılınca yazar; 30 sn'den eski kilit bayat sayılır", async () => {
    const { veri, yardimci } = kur();
    const kilit = join(veri, "onay-listesi.kilit");
    mkdirSync(kilit);
    const baslangic = Date.now();
    const is = yardimci.onayaSun("2026-12-05-1");
    setTimeout(() => spawnSync("rmdir", [kilit]), 500);
    await is;
    expect(Date.now() - baslangic).toBeGreaterThanOrEqual(450);

    const { veri: veri2, yardimci: y2 } = kur("2026-12-05-2");
    const kilit2 = join(veri2, "onay-listesi.kilit");
    mkdirSync(kilit2);
    const eski = new Date(Date.now() - 60_000);
    utimesSync(kilit2, eski, eski);
    await y2.onayaSun("2026-12-05-2");
    expect(oku(join(veri2, "onay-listesi.json")).videolar).toHaveLength(1);
  });
});

describe("ajans hafızası", () => {
  it("hafiza-esitle onay durumlarını onay listesiyle eşitler; konu-ekle geçmişe ekler", async () => {
    const { veri, yardimci } = kur();
    mkdirSync(join(veri, "hafiza"));
    const gecmis = oku(join(ORNEK, "konu-gecmisi.json"));
    gecmis.konular.find((k: any) => k.video_id === "v-2026-11-30-1").onay_durumu = "bekliyor";
    writeFileSync(join(veri, "hafiza", "konu-gecmisi.json"), JSON.stringify(gecmis));
    cpSync(join(ORNEK, "onay-listesi.json"), join(veri, "onay-listesi.json"));
    expect(await yardimci.hafizaEsitle()).toBe(1);
    let sonra = oku(join(veri, "hafiza", "konu-gecmisi.json"));
    expect(sonra.konular.find((k: any) => k.video_id === "v-2026-11-30-1").onay_durumu).toBe("onaylandi");

    await yardimci.konuEkle("2026-12-05-1", "v-2026-12-05-1");
    sonra = oku(join(veri, "hafiza", "konu-gecmisi.json"));
    expect(sonra.konular.at(-1)).toMatchObject({ konu_id: "2026-12-04-disli-oranlari", alan: "robotik", video_id: "v-2026-12-05-1", onay_durumu: "bekliyor" });
    semayaUygun("konu-gecmisi", join(veri, "hafiza", "konu-gecmisi.json"));
  });
});

describe("araç işleri", () => {
  async function sahteArac() {
    const app = Fastify();
    let sorgu = 0;
    const gelen: any[] = [];
    app.post("/isler", async (istek, yanit) => {
      gelen.push(istek.body);
      return yanit.code(202).send({ is_id: "is-1", durum: "bekliyor" });
    });
    app.get("/isler/:id", async () => {
      sorgu++;
      return sorgu < 3
        ? { is_id: "is-1", arac: "wan-uret", durum: "calisiyor", ilerleme: sorgu / 3 }
        : { is_id: "is-1", arac: "wan-uret", durum: "tamamlandi", ilerleme: 1, sonuc: { dosya: "sahneler/sahne-1.mp4" } };
    });
    await app.listen({ host: "127.0.0.1", port: 0 });
    kapat.push(() => app.close());
    const adres = app.server.address() as { port: number };
    return { adres: `http://127.0.0.1:${adres.port}`, gelen };
  }

  it("is: isteği doğrular, başlatır ve bitene kadar sorgular", async () => {
    const { adres, gelen } = await sahteArac();
    const { yardimci } = kur("2026-12-05-1", adres);
    const { sonuc, bitti } = await yardimci.isBaslat("wan-uret", "veri/calistirmalar/2026-12-05-1/istekler/sahne-1.json", 10);
    expect(bitti).toBe(true);
    expect(sonuc.durum).toBe("tamamlandi");
    expect(gelen[0].istem_en).toContain("robotic arm");
  });

  it("süre dolarsa iş kimliğiyle döner (is-bekle ile sürdürülür)", async () => {
    const { adres } = await sahteArac();
    const { yardimci } = kur("2026-12-05-1", adres);
    const { sonuc, bitti } = await yardimci.isBaslat("wan-uret", "veri/calistirmalar/2026-12-05-1/istekler/sahne-1.json", 0);
    expect(bitti).toBe(false);
    expect(sonuc.is_id).toBe("is-1");
    const devam = await yardimci.isBekle("wan-uret", "is-1", 10);
    expect(devam.bitti).toBe(true);
  });

  it("mod alanı yazılmış veya şemaya uymayan istek gönderilmez", async () => {
    const { adres, gelen } = await sahteArac();
    const { klasor, yardimci } = kur("2026-12-05-1", adres);
    const istek = oku(join(klasor, "istekler", "sahne-1.json"));
    writeFileSync(join(klasor, "istekler", "modlu.json"), JSON.stringify({ ...istek, mod: "sahte" }));
    await expect(yardimci.isBaslat("wan-uret", "veri/calistirmalar/2026-12-05-1/istekler/modlu.json", 5)).rejects.toThrow(/mod/);
    writeFileSync(join(klasor, "istekler", "bozuk.json"), JSON.stringify({ ...istek, sure: 9 }));
    await expect(yardimci.isBaslat("wan-uret", "veri/calistirmalar/2026-12-05-1/istekler/bozuk.json", 5)).rejects.toThrow(/şemaya uymuyor/);
    expect(gelen).toHaveLength(0);
  });
});

describe("ajans komutu", () => {
  it("JSON yazar ve çıkış kodu verir", () => {
    const { kok, veri, klasor } = kur();
    const env = { ...process.env, AJANS_KLASORU: kok, VERI_KLASORU: veri, SOZLESME_KLASORU: SOZLESME, AYARLAR_DOSYASI: join(kok, "ayarlar.json") };
    const iyi = spawnSync("node", [CLI, "adim", "2026-12-05-1", "konu", "calisiyor"], { env, encoding: "utf8" });
    expect(iyi.status).toBe(0);
    expect(JSON.parse(iyi.stdout)).toMatchObject({ tamam: true, adim: { ad: "konu", durum: "calisiyor" } });
    const kotu = spawnSync("node", [CLI, "adim", "2026-12-05-1", "yok", "calisiyor"], { env, encoding: "utf8" });
    expect(kotu.status).toBe(1);
    expect(JSON.parse(kotu.stdout).tamam).toBe(false);
    expect(oku(join(klasor, "durum.json")).adimlar[0].durum).toBe("calisiyor");
  });
});
