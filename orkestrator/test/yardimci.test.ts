import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { ilkDurum } from "../src/durum.js";
import { hafizaFarki, Yardimci } from "../src/yardimci.js";

const BURASI = dirname(fileURLToPath(import.meta.url));
const SOZLESME = process.env.SOZLESME_KLASORU ?? resolve(BURASI, "../../sozlesme");
/** Ekibin varsayılan içerik alanı kartı (ajans/alanlar/bilim.json); çalıştırıcı her içerik çalıştırmasında okur. */
const ALANLAR = process.env.ALANLAR_KLASORU ?? resolve(SOZLESME, "../ajans/alanlar");
const ORNEK = join(SOZLESME, "ornekler");
const PYTHON = process.env.PYTHON ?? "python3";
const CLI = resolve(BURASI, "../dist/ajans-cli.js");
const SABLON = process.env.HAFIZA_SABLONU ?? resolve(BURASI, "../../ajans/hafiza-sablonu");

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
  cpSync(ALANLAR, join(kok, "alanlar"), { recursive: true });
  const veri = join(kok, "veri");
  const klasor = join(veri, "calistirmalar", id);
  mkdirSync(join(veri, "calistirmalar"), { recursive: true });
  cpSync(join(ORNEK, "calistirma", "2026-12-04-1"), klasor, { recursive: true });
  writeFileSync(join(klasor, "durum.json"), JSON.stringify(ilkDurum(id, "icerik")));
  const ayarlar = oku(join(ORNEK, "ayarlar.json"));
  for (const ad of Object.keys(ayarlar.servisler)) ayarlar.servisler[ad] = servisAdresi;
  writeFileSync(join(kok, "ayarlar.json"), JSON.stringify(ayarlar));
  const y = { kok, veri, sozlesme: SOZLESME, ayarlar: join(kok, "ayarlar.json") };
  return { kok, veri, klasor, y, yardimci: new Yardimci(y) };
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

    await expect(yardimci.durum("2026-12-05-1", "onay_bekliyor")).rejects.toThrow(/onay listesinde yok/);
    expect(oku(join(klasor, "durum.json")).durum).toBe("calisiyor");
    const liste = oku(join(ORNEK, "onay-listesi.json"));
    liste.videolar[0].video_id = "v-2026-12-05-1";
    writeFileSync(join(klasor, "..", "..", "onay-listesi.json"), JSON.stringify(liste));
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

describe("kalite kapısı: onaya yalnızca kontrolden geçen video", () => {
  /** Gerçek araçlarla üretilmiş gibi: örnekteki sahte görsel sonucu gerçek modele çevrilir. */
  function gercek(klasor: string) {
    const yol = join(klasor, "sahneler", "sahne-3.png.json");
    writeFileSync(yol, JSON.stringify({ ...oku(yol), uretici: "Z-Image-Turbo" }));
  }
  const raporYaz = (klasor: string, degis: (r: any) => void) => {
    const r = oku(join(klasor, "kalite-raporu.json"));
    degis(r);
    writeFileSync(join(klasor, "kalite-raporu.json"), JSON.stringify(r));
  };

  it("rapor yoksa, otomatik denetimde hata varsa ya da şef incelemediyse onaya sunulmaz; şef geçti deyince sunulur", async () => {
    const { klasor, veri, yardimci } = kur();
    gercek(klasor);
    const rapor = readFileSync(join(klasor, "kalite-raporu.json"), "utf8");
    rmSync(join(klasor, "kalite-raporu.json"));
    await expect(yardimci.onayaSun("2026-12-05-1")).rejects.toThrow(/^KALITE_KONTROLU: .*kalite raporu yok/);

    writeFileSync(join(klasor, "kalite-raporu.json"), rapor);
    raporYaz(klasor, (r) => {
      delete r.sef_incelemesi;
      r.sonuc = "kaldi";
      r.bulgular = [{ tur: "beyaz_serit", seviye: "hata", sahne_no: 3, baslangic: 10, bitis: 16.3, mesaj: "3. sahnede görüntünün kenarında beyaz şerit var (sağ kenarda %25)." }];
    });
    await expect(yardimci.onayaSun("2026-12-05-1")).rejects.toThrow(/otomatik denetimde hata var: 3\. sahnede/);
    await expect(yardimci.kaliteIncele("2026-12-05-1", "gecti", "Bence iyi.")).rejects.toThrow(/^KALITE_KONTROLU: Otomatik denetimde hata var, "gecti" denemez/);
    expect(await yardimci.kaliteIncele("2026-12-05-1", "kaldi", "3. sahnede sağda beyaz şerit.")).toMatchObject({ sonuc: "kaldi", otomatik: "kaldi" });
    semayaUygun("kalite-raporu", join(klasor, "kalite-raporu.json"));

    // Düzeltilmiş video: otomatik denetim temiz ama şef henüz bakmadı.
    raporYaz(klasor, (r) => {
      delete r.sef_incelemesi;
      r.sonuc = "gecti";
      r.bulgular = [{ tur: "ses_denetlenemedi", seviye: "uyari", mesaj: "Ses kontrol edilemedi: konuşma tanıma servisine ulaşılamadı." }];
    });
    await expect(yardimci.onayaSun("2026-12-05-1")).rejects.toThrow(/şef kontrol karelerine bakıp "ajans kalite 2026-12-05-1 gecti/);
    await expect(yardimci.kaliteIncele("2026-12-05-1", "gecti", " ")).rejects.toThrow(/--not/);
    expect(await yardimci.kaliteIncele("2026-12-05-1", "gecti", "Altyazı tekerleklerin altında; ilk kare cevabı vermiyor.")).toMatchObject({
      sonuc: "gecti", otomatik: "gecti", hatalar: [], uyarilar: ["Ses kontrol edilemedi: konuşma tanıma servisine ulaşılamadı."],
    });
    expect(oku(join(klasor, "kalite-raporu.json")).sef_incelemesi).toMatchObject({ sonuc: "gecti", not: "Altyazı tekerleklerin altında; ilk kare cevabı vermiyor." });
    expect(await yardimci.onayaSun("2026-12-05-1")).toMatchObject({ video_id: "v-2026-12-05-1", durum: "bekliyor" });
    expect(oku(join(veri, "onay-listesi.json")).videolar).toHaveLength(1);
  });

  it("şef kaldı dediyse veya video rapordan sonra değiştiyse sunulmaz; sahte araçlarla denemede kapı yok", async () => {
    const { klasor, yardimci } = kur();
    gercek(klasor);
    raporYaz(klasor, (r) => {
      r.sef_incelemesi = { sonuc: "kaldi", not: "1. sahnede altyazı tekerleklerin üstüne geliyor.", zaman: "2026-12-23T15:00:00.000Z" };
    });
    await expect(yardimci.onayaSun("2026-12-05-1")).rejects.toThrow(/şefin incelemesinde kaldı: 1\. sahnede altyazı/);
    raporYaz(klasor, (r) => {
      r.sef_incelemesi.sonuc = "gecti";
    });
    writeFileSync(join(klasor, "son-video.mp4"), Buffer.concat([readFileSync(join(klasor, "son-video.mp4")), Buffer.from([0])]));
    await expect(yardimci.onayaSun("2026-12-05-1")).rejects.toThrow(/şimdiki videoya ait değil/);
    await expect(yardimci.kaliteIncele("2026-12-05-1", "gecti", "iyi")).rejects.toThrow(/^KALITE_RAPORU_ESKI/);

    const { klasor: k2, yardimci: y2 } = kur("2026-12-05-2");
    rmSync(join(k2, "kalite-raporu.json")); // örnekteki görsel sahte modda üretildi
    expect(await y2.onayaSun("2026-12-05-2")).toMatchObject({ durum: "bekliyor" });
  });
});

describe("Three.js önizlemesi", () => {
  it("ajans onizleme: sahne isteğiyle baş, iki ara an ve son kare istenir; araç hatası kodu ve mesajıyla döner", async () => {
    const { createServer } = await import("node:http");
    const gelen: any[] = [];
    let cevap: [number, unknown] = [200, { dosya: "onizleme/sahne-2.jpg", zamanlar: [], donanim: "gpu", uretim_suresi_sn: 1.5 }];
    const sunucu = createServer((istek, yanit) => {
      let g = "";
      istek.on("data", (p) => (g += p));
      istek.on("end", () => {
        gelen.push({ yol: istek.url, govde: JSON.parse(g) });
        yanit.writeHead(cevap[0], { "content-type": "application/json" }).end(JSON.stringify(cevap[1]));
      });
    });
    await new Promise<void>((r) => sunucu.listen(0, "127.0.0.1", () => r()));
    kapat.push(() => new Promise((r) => sunucu.close(r)));
    const { yardimci } = kur("2026-12-05-1", `http://127.0.0.1:${(sunucu.address() as any).port}`);
    const sonuc = await yardimci.onizleme("2026-12-05-1", 2);
    expect(gelen[0].yol).toBe("/onizleme");
    expect(gelen[0].govde).toMatchObject({ sahne_kodu_dosyasi: "sahneler/sahne-2.js", cikti_dosyasi: "onizleme/sahne-2.jpg", sure: 5, fps: 30 });
    expect(gelen[0].govde.zamanlar).toEqual([0, 53 / 30, 3.5, 149 / 30]);
    expect(sonuc).toEqual({ dosya: "veri/calistirmalar/2026-12-05-1/onizleme/sahne-2.jpg", zamanlar: gelen[0].govde.zamanlar, donanim: "gpu", sure_sn: 1.5 });
    cevap = [422, { kod: "SAHNE_CALISMA_HATASI", mesaj: "renderAt(1.77) sırasında hata oluştu: x is not defined (kod satırı 12)" }];
    await expect(yardimci.onizleme("2026-12-05-1", 2)).rejects.toMatchObject({ kod: "SAHNE_CALISMA_HATASI", message: expect.stringContaining("kod satırı 12") });
    await expect(yardimci.onizleme("2026-12-05-1", 0)).rejects.toThrow(/Geçersiz sahne numarası/);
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

describe("yaşayan hafızanın hazırlanması", () => {
  const SABLON_DOSYALARI = ["README.md", "ekip-talepleri.md", "hedefler.md", join("kaynaklar", "kaynak-indeksi.md"), "kullanici-tercihleri.md"];
  /** Çalıştırmalardaki eski (madde işaretli) biçim; son satır biçime uymaz ve aynen korunmalıdır. */
  const ESKI = [
    "# Hoca tercihleri",
    "",
    '- 2026-11-29 · ret · "Giriş çok yavaş, ilk saniyeler dikkat çekmiyor." → İlk sahne gerçek görüntülü ve hareketli olmalı.',
    "- 2026-11-28, 2026-11-30 · onay · Matematik ve robotik konular, kısa ve tek kavramlı anlatım onaylandı.",
    "Elle eklenmiş serbest not | dikey çizgili",
    "",
  ].join("\n");

  function hazirla() {
    const k = kur();
    cpSync(SABLON, join(k.kok, "hafiza-sablonu"), { recursive: true });
    return k;
  }

  it("eksik başlangıç dosyalarını şablondan oluşturur; var olana dokunmaz; ikinci kez bir şey yapmaz", async () => {
    const { veri, yardimci } = hazirla();
    mkdirSync(join(veri, "hafiza"));
    writeFileSync(join(veri, "hafiza", "hedefler.md"), "kullanıcının elle yazdığı hedefler");
    const ilk = await yardimci.hafizaHazirla();
    expect(ilk).toEqual({ olusturulan: SABLON_DOSYALARI.filter((d) => d !== "hedefler.md"), tasinan: [], arsivlenen: [] });
    expect(readFileSync(join(veri, "hafiza", "hedefler.md"), "utf8")).toBe("kullanıcının elle yazdığı hedefler");
    for (const d of SABLON_DOSYALARI.filter((d) => d !== "hedefler.md")) {
      expect(readFileSync(join(veri, "hafiza", d), "utf8")).toBe(readFileSync(join(SABLON, d), "utf8"));
    }
    expect(await yardimci.hafizaHazirla()).toEqual({ olusturulan: [], tasinan: [], arsivlenen: [] });
  });

  it("önceden oluşturulmuş dosyalara şablonun yeni açıklama satırlarını ekler; kayıtlara dokunmaz", async () => {
    const { veri, yardimci } = hazirla();
    mkdirSync(join(veri, "hafiza"));
    const sablon = (d: string) => readFileSync(join(SABLON, d), "utf8");
    const KAYIT = "| 2026-12-20 | Açılış soruyla | konuşma | aktif | senaryo |";
    const eskiTercih = sablon("kullanici-tercihleri.md").split("\n").filter((s) => !/^- `(kaldırıldı|bilgi|ekip talebi)/.test(s)).join("\n");
    const eskiHarita = sablon("README.md").split("\n").filter((s) => !/^(\| `arsiv\/`|- `veri\/hafiza\/arsiv|- `veri\/sohbetler|- `veri\/hafiza\/kaynaklar\/kaynaklar\.json|\| `kaynaklar\/kaynaklar\.json)/.test(s)).join("\n");
    writeFileSync(join(veri, "hafiza", "kullanici-tercihleri.md"), `${eskiTercih.trimEnd()}\n${KAYIT}\n`);
    writeFileSync(join(veri, "hafiza", "README.md"), eskiHarita);
    await yardimci.hafizaHazirla();
    expect(readFileSync(join(veri, "hafiza", "kullanici-tercihleri.md"), "utf8")).toBe(`${sablon("kullanici-tercihleri.md").trimEnd()}\n${KAYIT}\n`);
    expect(readFileSync(join(veri, "hafiza", "README.md"), "utf8")).toBe(sablon("README.md"));
    // İkinci kez bir şey eklemez.
    await yardimci.hafizaHazirla();
    expect(readFileSync(join(veri, "hafiza", "README.md"), "utf8")).toBe(sablon("README.md"));
  });

  it("kapanmış ve 90 günden eski kayıtları arşive taşır; arşiv birikir, açık kayıtlar yerinde kalır", async () => {
    const { veri, yardimci } = hazirla();
    await yardimci.hafizaHazirla();
    const tercihler = join(veri, "hafiza", "kullanici-tercihleri.md");
    const sablon = readFileSync(tercihler, "utf8");
    const ESKI_BILGI = "| 2026-08-02 | Onaylanan konular ve anlatım: Pi | onay · v-2026-08-02-1 | bilgi | konu |";
    const ESKI_KALDIRILAN = "| 2026-08-03 | Fon müziği yok | konuşma | kaldırıldı (2026-08-04) | kurgu |";
    const AKTIF = "| 2026-08-01 | Açılış soruyla | konuşma | aktif | senaryo |";
    writeFileSync(tercihler, `${sablon.trimEnd()}\n${AKTIF}\n${ESKI_BILGI}\n${ESKI_KALDIRILAN}\n`);

    expect(await yardimci.hafizaArsivle(new Date("2026-12-23T09:00:00Z"))).toEqual(["kullanici-tercihleri.md (2 kayıt)"]);
    expect(readFileSync(tercihler, "utf8")).toBe(`${sablon.trimEnd()}\n${AKTIF}\n`);
    const arsiv = readFileSync(join(veri, "hafiza", "arsiv", "kullanici-tercihleri.md"), "utf8");
    expect(arsiv).toContain("# Arşiv: kullanici-tercihleri.md");
    expect(arsiv).toContain("| Tarih | Tercih | Dayanak | Durum | Etkilediği alanlar |");
    expect(arsiv.trimEnd().endsWith(`${ESKI_BILGI}\n${ESKI_KALDIRILAN}`)).toBe(true);

    // İkinci taşıma arşivin sonuna eklenir; başlık yinelenmez.
    const ESKI_DEGISEN = "| 2026-07-01 | Ses Emma | konuşma | değiştirildi (2026-07-02: Ava) | ses |";
    writeFileSync(tercihler, `${readFileSync(tercihler, "utf8").trimEnd()}\n${ESKI_DEGISEN}\n`);
    expect((await yardimci.hafizaHazirla()).arsivlenen).toEqual(["kullanici-tercihleri.md (1 kayıt)"]);
    const arsiv2 = readFileSync(join(veri, "hafiza", "arsiv", "kullanici-tercihleri.md"), "utf8");
    expect(arsiv2.match(/# Arşiv/g)).toHaveLength(1);
    expect(arsiv2.trimEnd().endsWith(ESKI_DEGISEN)).toBe(true);
    expect(await yardimci.hafizaArsivle()).toEqual([]);
  });

  it("hazırlıkta eski kurala göre aktif yazılmış notsuz onaylar bilgi olur (bir kez)", async () => {
    const { veri, yardimci } = hazirla();
    await yardimci.hafizaHazirla();
    const tercihler = join(veri, "hafiza", "kullanici-tercihleri.md");
    const sablon = readFileSync(tercihler, "utf8").trimEnd();
    const NOTSUZ = "| 2026-12-20 | Onaylanan konular ve anlatım: Uydu | onay · v-2026-12-20-1 | aktif | konu seçimi |";
    const NOTLU = "| 2026-12-21 | Kısa giriş | onay · v-2026-12-21-1 · \"giriş kısa olsun\" | aktif | senaryo |";
    writeFileSync(tercihler, `${sablon}\n${NOTSUZ}\n${NOTLU}\n`);
    expect(await yardimci.hafizaHazirla()).toEqual({ olusturulan: [], tasinan: [], arsivlenen: [], bilgiyeCevrilen: 1 });
    expect(readFileSync(tercihler, "utf8")).toBe(`${sablon}\n${NOTSUZ.replace("| aktif |", "| bilgi |")}\n${NOTLU}\n`);
    expect(await yardimci.hafizaHazirla()).toEqual({ olusturulan: [], tasinan: [], arsivlenen: [] });
  });

  it("eski biçimdeki tercihleri kayıpsız tabloya taşır; kararların video_id'leri dayanağa eklenir; öncesinin kopyası saklanır", async () => {
    const { veri, yardimci } = hazirla();
    mkdirSync(join(veri, "hafiza"));
    writeFileSync(join(veri, "hafiza", "hoca-tercihleri.md"), ESKI);
    cpSync(join(ORNEK, "onay-listesi.json"), join(veri, "onay-listesi.json"));

    const sonuc = await yardimci.hafizaHazirla();
    expect(sonuc.tasinan).toEqual(["hoca-tercihleri.md", "hoca-tercihleri.md → kullanici-tercihleri.md"]);
    expect(existsSync(join(veri, "hafiza", "hoca-tercihleri.md"))).toBe(false);
    expect(sonuc.olusturulan).not.toContain("kullanici-tercihleri.md");
    const yeni = readFileSync(join(veri, "hafiza", "kullanici-tercihleri.md"), "utf8");
    expect(yeni.startsWith(readFileSync(join(SABLON, "kullanici-tercihleri.md"), "utf8").trimEnd())).toBe(true);
    const satirlar = yeni.split("\n").filter((s) => /^\| 2026/.test(s));
    expect(satirlar).toEqual([
      '| 2026-11-29 | İlk sahne gerçek görüntülü ve hareketli olmalı. | ret · v-2026-11-29-1 · "Giriş çok yavaş, ilk saniyeler dikkat çekmiyor." (eski kayıttan taşındı) | aktif | belirtilmemiş (eski kayıt) |',
      "| 2026-11-28, 2026-11-30 | Matematik ve robotik konular, kısa ve tek kavramlı anlatım onaylandı. | onay · v-2026-11-30-1, v-2026-11-28-1 (eski kayıttan taşındı) | aktif | belirtilmemiş (eski kayıt) |",
    ]);
    // Biçime uymayan satır kaybolmaz.
    expect(yeni).toContain("## Eski biçimden taşınan diğer satırlar");
    expect(yeni).toContain("Elle eklenmiş serbest not | dikey çizgili");
    // Taşıma öncesinin kopyası birebir.
    const yedekler = readdirSync(join(veri, "hafiza", "eski"));
    expect(yedekler).toHaveLength(1);
    expect(readFileSync(join(veri, "hafiza", "eski", yedekler[0]), "utf8")).toBe(ESKI);
    // Yeni biçim bir daha taşınmaz.
    expect((await yardimci.hafizaHazirla()).tasinan).toEqual([]);
  });

  describe("\"hoca\" adlandırmasından geçiş", () => {
    const KAYIT = '| 2026-12-16 | Açılış soruyla başlasın | ret · v-2026-12-16-2 · "hoca: giriş yavaş" | çelişki (2026-12-17: süre ile; hocaya sorulacak) | senaryo |';
    const HEDEF = "| 2026-12-20 | Robotik ağırlıklı | hocayla konuşma | süresiz | aktif |";
    /** Şablonun 2026-12-23 öncesindeki hâli: aynı metin, "hoca" ile. */
    const eskiHali = (d: string) =>
      readFileSync(join(SABLON, d), "utf8").replaceAll("kullanici-tercihleri", "hoca-tercihleri").replaceAll("kullanıcı", "hoca").replaceAll("Kullanıcı", "Hoca");

    function eskiKurulum() {
      const k = hazirla();
      const h = join(k.veri, "hafiza");
      mkdirSync(join(h, "kaynaklar"), { recursive: true });
      for (const d of SABLON_DOSYALARI.filter((d) => d !== "kullanici-tercihleri.md")) writeFileSync(join(h, d), eskiHali(d));
      writeFileSync(join(h, "hedefler.md"), `${eskiHali("hedefler.md")}${HEDEF}\n`);
      writeFileSync(join(h, "hoca-tercihleri.md"), `${eskiHali("kullanici-tercihleri.md")}${KAYIT}\n`);
      return { ...k, h };
    }

    it("dosyanın adı ve açıklamalar değişir, kayıtlar aynen kalır, onay listesine dokunulmaz, öncesi yedeklenir", async () => {
      const { veri, yardimci, h } = eskiKurulum();
      const liste = readFileSync(join(ORNEK, "onay-listesi.json"), "utf8").replaceAll('"karar_veren": "kullanici"', '"karar_veren": "hoca"');
      writeFileSync(join(veri, "onay-listesi.json"), liste);
      const oncekiTercih = readFileSync(join(h, "hoca-tercihleri.md"), "utf8");

      expect(await yardimci.hafizaHazirla()).toEqual({ olusturulan: [], tasinan: ["hoca-tercihleri.md → kullanici-tercihleri.md"], arsivlenen: [] });

      expect(existsSync(join(h, "hoca-tercihleri.md"))).toBe(false);
      const sablon = (d: string) => readFileSync(join(SABLON, d), "utf8");
      expect(readFileSync(join(h, "kullanici-tercihleri.md"), "utf8")).toBe(`${sablon("kullanici-tercihleri.md")}${KAYIT}\n`);
      expect(readFileSync(join(h, "hedefler.md"), "utf8")).toBe(`${sablon("hedefler.md")}${HEDEF}\n`);
      expect(readFileSync(join(h, "README.md"), "utf8")).toBe(sablon("README.md"));
      expect(readFileSync(join(veri, "onay-listesi.json"), "utf8")).toBe(liste);
      const yedek = readdirSync(join(h, "eski")).find((d) => d.startsWith("hoca-tercihleri-"))!;
      expect(readFileSync(join(h, "eski", yedek), "utf8")).toBe(oncekiTercih);
      // İkinci kez bir şey yapmaz.
      expect(await yardimci.hafizaHazirla()).toEqual({ olusturulan: [], tasinan: [], arsivlenen: [] });
    });

    it("yeni adlı dosya da oluşmuşsa iki dosyanın kayıtları birleşir", async () => {
      const { yardimci, h } = eskiKurulum();
      const yeniKayit = "| 2026-12-23 | Kapanış kısa olsun | konuşma · 2026-12-23 | aktif | senaryo |";
      writeFileSync(join(h, "kullanici-tercihleri.md"), `${readFileSync(join(SABLON, "kullanici-tercihleri.md"), "utf8")}${yeniKayit}\n`);
      await yardimci.hafizaHazirla();
      expect(existsSync(join(h, "hoca-tercihleri.md"))).toBe(false);
      expect(readFileSync(join(h, "kullanici-tercihleri.md"), "utf8")).toBe(
        `${readFileSync(join(SABLON, "kullanici-tercihleri.md"), "utf8")}${KAYIT}\n${yeniKayit}\n`,
      );
    });
  });

  it("hafıza özeti ve farkı: değişen dosyalar ve kayıt sayıları; eski/ sayılmaz", async () => {
    const { veri, yardimci } = hazirla();
    await yardimci.hafizaHazirla();
    cpSync(join(ORNEK, "konu-gecmisi.json"), join(veri, "hafiza", "konu-gecmisi.json"));
    const once = await yardimci.hafizaOzeti();
    expect(once["kullanici-tercihleri.md"].kayit).toBe(0);
    expect(once["konu-gecmisi.json"].kayit).toBe(4);
    expect(hafizaFarki(once, await yardimci.hafizaOzeti())).toEqual({ mesaj: "Yaşayan hafıza bu çalıştırmada değişmedi.", degisen: [] });

    const tercihler = join(veri, "hafiza", "kullanici-tercihleri.md");
    writeFileSync(tercihler, readFileSync(tercihler, "utf8") + "| 2026-12-03 | Açıklama takip çağrısıyla bitsin | onay · v-2026-12-03-1 | aktif | paylaşım metni |\n");
    writeFileSync(join(veri, "hafiza", "hedefler.md"), readFileSync(join(veri, "hafiza", "hedefler.md"), "utf8").replace("Durum değerleri", "Durumlar"));
    mkdirSync(join(veri, "hafiza", "eski"));
    writeFileSync(join(veri, "hafiza", "eski", "kopya.md"), "eski");
    expect(hafizaFarki(once, await yardimci.hafizaOzeti())).toEqual({
      mesaj: "Yaşayan hafıza bu çalıştırmada güncellendi: hedefler.md (değişti, 0 kayıt), kullanici-tercihleri.md (0 → 1 kayıt).",
      degisen: ["hedefler.md", "kullanici-tercihleri.md"],
    });
  });

  it("ajans hafiza-hazirla komutu JSON döner", () => {
    const { kok, veri } = hazirla();
    const r = spawnSync("node", [CLI, "hafiza-hazirla"], { env: { ...process.env, AJANS_KLASORU: kok, VERI_KLASORU: veri }, encoding: "utf8" });
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout)).toMatchObject({ tamam: true, tasinan: [] });
    expect(JSON.parse(r.stdout).olusturulan).toHaveLength(SABLON_DOSYALARI.length);
  });
});

describe("n8n için hazırlık", () => {
  it("istatistik: yayınlanmış kayıtların medya kimlikleri; gerçek modda sahte- kimlikler hariç", async () => {
    const { kok, veri, yardimci } = kur();
    const liste = oku(join(ORNEK, "onay-listesi.json"));
    const sahte = { ...liste.videolar.find((v: any) => v.durum === "yayinlandi") };
    sahte.video_id = "v-2026-12-03-9";
    sahte.yayin = { ...sahte.yayin, medya_id: "sahte-v-2026-12-03-9", yayin_modu: "sahte" };
    liste.videolar.push(sahte);
    writeFileSync(join(veri, "onay-listesi.json"), JSON.stringify(liste));
    const gercekId = liste.videolar.find((v: any) => v.durum === "yayinlandi").yayin.medya_id;

    expect((await yardimci.hazirlaIstatistik("2026-12-05-1")).medya_idleri).toEqual([gercekId, "sahte-v-2026-12-03-9"]);
    const ayarlar = oku(join(kok, "ayarlar.json"));
    ayarlar.instagram.yayin_modu = "gercek";
    writeFileSync(join(kok, "ayarlar.json"), JSON.stringify(ayarlar));
    const h = await yardimci.hazirlaIstatistik("2026-12-05-1");
    expect(h).toMatchObject({ medya_idleri: [gercekId], uygun_sayisi: 1 });
    expect(h.cikti_dosyasi).toMatch(/^veri\/istatistik\/\d{4}-\d{2}-\d{2}\.json$/);
  });

  it("yayın: yalnızca onaylandi ve yayin_hatasi uygun", async () => {
    const { veri, yardimci } = kur();
    const liste = oku(join(ORNEK, "onay-listesi.json"));
    writeFileSync(join(veri, "onay-listesi.json"), JSON.stringify(liste));
    for (const v of liste.videolar) {
      expect((await yardimci.hazirlaYayin("2026-12-05-1", v.video_id)).uygun).toBe(["onaylandi", "yayin_hatasi"].includes(v.durum));
    }
    expect(await yardimci.hazirlaYayin("2026-12-05-1", "v-2026-01-01-1")).toEqual({ video_id: "v-2026-01-01-1", kayit_durumu: "yok", uygun: false });
  });

  it("istek-yaz: şemaya uygun isteği yazar; mod/yayin_modu veya şemaya uymayan istek yazılmaz", async () => {
    const { klasor, yardimci } = kur();
    const is = await yardimci.istekYaz("2026-12-05-1", "instagram-yayinla", { video_id: "v-2026-12-04-1" });
    expect(is).toMatchObject({ arac: "instagram-yayinla", istek_dosyasi: "veri/calistirmalar/2026-12-05-1/istekler/instagram-yayinla.json" });
    semayaUygun("instagram-yayinla-istegi", join(klasor, "istekler", "instagram-yayinla.json"));
    await expect(yardimci.istekYaz("2026-12-05-1", "instagram-yayinla", { video_id: "v-2026-12-04-1", yayin_modu: "gercek" })).rejects.toThrow(/yayin_modu/);
    await expect(yardimci.istekYaz("2026-12-05-1", "istatistik-al", { medya_idleri: [] })).rejects.toThrow(/şemaya uymuyor/);
    const istek = oku(join(klasor, "istekler", "sahne-1.json"));
    writeFileSync(join(klasor, "istekler", "modlu.json"), JSON.stringify({ ...istek, mod: "sahte" }));
    await expect(yardimci.hazirlaIs("2026-12-05-1", "wan-uret", "istekler/modlu.json")).rejects.toThrow(/mod/);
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

  it("ajans karar: türü ve çalıştırmayı denetler, dosyaya yazmaz", () => {
    const { kok, veri, klasor } = kur();
    const env = { ...process.env, AJANS_KLASORU: kok, VERI_KLASORU: veri, SOZLESME_KLASORU: SOZLESME, AYARLAR_DOSYASI: join(kok, "ayarlar.json") };
    const once = readFileSync(join(klasor, "durum.json"), "utf8");
    const iyi = spawnSync("node", [CLI, "karar", "2026-12-05-1", "talep-kabul", "Konu tek bakışta gösterilemiyor; konu ajanı yeniden görevlendirildi.", "--kimden", "senaryo", "--kime", "konu"], { env, encoding: "utf8" });
    expect(iyi.status).toBe(0);
    expect(JSON.parse(iyi.stdout)).toMatchObject({
      tamam: true,
      karar: { calistirma_id: "2026-12-05-1", tur: "talep-kabul", gerekce: "Konu tek bakışta gösterilemiyor; konu ajanı yeniden görevlendirildi.", kimden: "senaryo", kime: "konu" },
    });
    expect(readFileSync(join(klasor, "durum.json"), "utf8")).toBe(once);
    const tur = spawnSync("node", [CLI, "karar", "2026-12-05-1", "vazgec", "gerekçe"], { env, encoding: "utf8" });
    expect([tur.status, JSON.parse(tur.stdout)]).toEqual([1, expect.objectContaining({ tamam: false, kod: "GECERSIZ_KARAR" })]);
    const yok = spawnSync("node", [CLI, "karar", "2026-12-09-1", "bitir", "gerekçe"], { env, encoding: "utf8" });
    expect([yok.status, JSON.parse(yok.stdout)]).toEqual([1, expect.objectContaining({ tamam: false, kod: "CALISTIRMA_YOK" })]);
  });
});
