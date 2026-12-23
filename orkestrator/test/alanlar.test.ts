import { execFileSync } from "node:child_process";
import Fastify from "fastify";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sefModelArgumanlari, type AjanModelleri } from "../src/ajan-modelleri.js";
import { AlanYonetimi, ajanKartMetni, alanaUygun, hesapBagliMi, kartIzinArgumanlari, type AlanKarti } from "../src/alanlar.js";
import { AyarYonetimi } from "../src/ayar-yonetimi.js";
import { islenmemisKararlar } from "../src/baglam-ozeti.js";
import { Calistirici, gunlukVideoPlanla } from "../src/calistirici.js";
import { Dogrulayici } from "../src/sema.js";
import { Sohbetler } from "../src/sohbet.js";
import { sunucuKur } from "../src/sunucu.js";
import type { Yapilandirma } from "../src/yapilandirma.js";
import { Yardimci } from "../src/yardimci.js";

const BURASI = dirname(fileURLToPath(import.meta.url));
const SOZLESME = process.env.SOZLESME_KLASORU ?? resolve(BURASI, "../../sozlesme");
/** Ekibin varsayılan içerik alanı kartı (ajans/alanlar/bilim.json). */
const ALANLAR = process.env.ALANLAR_KLASORU ?? resolve(SOZLESME, "../ajans/alanlar");
const CLI = resolve(BURASI, "../dist/ajans-cli.js");
const PYTHON = process.env.PYTHON ?? "python3";
const dogrulayici = new Dogrulayici(join(SOZLESME, "semalar"));
const oku = (d: string) => JSON.parse(readFileSync(d, "utf8"));
const semayaUygun = (sema: string, dosya: string) => execFileSync(PYTHON, [join(SOZLESME, "dogrula.py"), sema, dosya], { stdio: "pipe" });
/** Örnek "Yemek tarifleri" kartı: Three.js kapalı, senaryoya ek talimat, bir yardımcı ajan. */
const yemek = (): AlanKarti => oku(join(SOZLESME, "ornekler", "alan-karti.json"));

let kok: string;
let y: Yapilandirma;
beforeEach(() => {
  kok = mkdtempSync(join(tmpdir(), "alanlar-"));
  cpSync(ALANLAR, join(kok, "alanlar"), { recursive: true });
  mkdirSync(join(kok, "veri"));
  y = {
    port: 0, ajansKlasoru: kok, veriKlasoru: join(kok, "veri"), ayarlarDosyasi: join(kok, "ayarlar.json"),
    sozlesmeKlasoru: SOZLESME, izinDosyasi: join(kok, "settings.json"), claudeKomutu: join(BURASI, "sahte-claude.mjs"), claudeModeli: "opus",
    izinModu: "dontAsk", enUzunSureDk: 5, n8nAdresi: "http://127.0.0.1:9", n8nDenemeSayisi: 1, n8nDenemeAraligiMs: 10,
  };
  const ayar = oku(join(SOZLESME, "ornekler", "ayarlar.json"));
  delete ayar.ajan_modelleri;
  writeFileSync(y.ayarlarDosyasi, JSON.stringify(ayar));
});

const kapat: (() => Promise<unknown> | void)[] = [];
afterEach(async () => {
  for (const k of kapat.splice(0)) await k();
  vi.unstubAllEnvs();
});

/** Taslağı yazar ve onaylar (panelin yaptığı). */
async function ac(a: AlanYonetimi, kart: AlanKarti = yemek()) {
  const t = await a.taslakEkle(kart, "Kullanıcı: yemek tarifleri de üretelim");
  return a.taslakKarari(t.taslak_id, "onay");
}

describe("alan kartları", () => {
  it("varsayılan yalnızca Bilim; kart şemaya uyar ve bugünkü konu alanlarını taşır", async () => {
    const a = new AlanYonetimi(y, dogrulayici);
    const acik = await a.acikAlanlar();
    expect(acik.map((k) => k.alan_id)).toEqual(["bilim"]);
    expect(acik[0].konu_alanlari.map((k) => k.ad)).toEqual(["matematik", "robotik", "bilim"]);
    expect(acik[0].hesap).toBe("ana");
    semayaUygun("alan-karti", join(kok, "alanlar", "bilim.json"));
    expect(await a.gecerli()).toEqual({ kart: acik[0] });
  });

  it("taslak onaylanmadan geçerli olmaz; onaylanınca açılır, sürüm şefin yazdığından değil çalıştırıcıdan gelir", async () => {
    const a = new AlanYonetimi(y, dogrulayici);
    const t = await a.taslakEkle({ ...yemek(), surum: 99 }, "Kullanıcı: yemek tarifleri de üretelim");
    expect(t).toMatchObject({ durum: "bekliyor", kart: { surum: 1 } });
    expect((await a.acikAlanlar()).map((k) => k.alan_id)).toEqual(["bilim"]);
    expect(await a.gecerli("yemek-tarifleri")).toMatchObject({ kart: { alan_id: "bilim" }, uyari: expect.stringContaining("açık bir içerik alanı değil") });
    semayaUygun("alanlar", join(y.veriKlasoru, "alanlar.json"));

    await a.taslakKarari(t.taslak_id, "onay");
    expect((await a.acikAlanlar()).map((k) => k.alan_id)).toEqual(["bilim", "yemek-tarifleri"]);
    expect((await a.gecerli("yemek-tarifleri")).kart.surum).toBe(1);
    await expect(a.taslakKarari(t.taslak_id, "ret")).rejects.toMatchObject({ kod: "TASLAK_KARARLI", http: 409 });
    semayaUygun("alanlar", join(y.veriKlasoru, "alanlar.json"));
  });

  it("Bilim kartı değiştirilemez, hesap şef tarafından bağlanamaz, doğrulama kapatılamaz, yardımcı yeni araç alamaz", async () => {
    const a = new AlanYonetimi(y, dogrulayici);
    const bilim = await a.bilim();
    await expect(a.taslakEkle({ ...bilim, ad: "Bilim 2" }, "x")).rejects.toMatchObject({ kod: "ALAN_KORUNUYOR" });
    await expect(a.taslakEkle({ ...yemek(), hesap: "ana" }, "x")).rejects.toMatchObject({ kod: "HESAP_SEFE_KAPALI" });
    await expect(a.taslakEkle({ ...yemek(), ekip: { kapali: ["dogrulama"] } }, "x")).rejects.toMatchObject({ kod: "GECERSIZ_KART" });
    await expect(a.taslakEkle({ ...yemek(), ekip: { kapali: ["konu"] } }, "x")).rejects.toMatchObject({ kod: "GECERSIZ_KART" });
    const arac = { ...yemek(), ekip: { yardimci: [{ ad: "yardimci-x", aciklama: "a", talimat: "b", tools: ["Bash"] }] } };
    await expect(a.taslakEkle(arac, "x")).rejects.toMatchObject({ kod: "GECERSIZ_KART" });
    await expect(a.taslakEkle({ ...yemek(), ekip: { ek_talimat: { analiz: "x" } } }, "x")).rejects.toMatchObject({ kod: "GECERSIZ_KART" });
    const cift = { ...yemek(), konu_alanlari: [{ ad: "tatli", baslik: "A" }, { ad: "tatli", baslik: "B" }] };
    await expect(a.taslakEkle(cift, "x")).rejects.toMatchObject({ kod: "GECERSIZ_KART" });
    await expect(a.taslakEkle(yemek(), "  ")).rejects.toMatchObject({ kod: "GECERSIZ_ISTEK" });
    expect(existsSync(join(y.veriKlasoru, "alanlar.json"))).toBe(false);
    await expect(a.durumDegistir("bilim", "kapali")).rejects.toMatchObject({ kod: "ALAN_KORUNUYOR" });
  });

  it("yeni sürüm eskisini geçmişe yazar, geri alınabilir; bekleyen eski taslak yenisiyle değişir", async () => {
    const a = new AlanYonetimi(y, dogrulayici);
    await ac(a);
    const ilk = await a.taslakEkle({ ...yemek(), ad: "Yemek" }, "Kullanıcı: adı Yemek olsun");
    const ikinci = await a.taslakEkle({ ...yemek(), ad: "Mutfak" }, "Kullanıcı: yok, Mutfak olsun");
    expect((await a.ozet()).taslaklar.map((t) => t.taslak_id)).toEqual([ikinci.taslak_id]);
    expect((await a.ozet()).taslaklar[0].mevcut).toMatchObject({ ad: "Yemek tarifleri", surum: 1 });
    await expect(a.taslakKarari(ilk.taslak_id, "onay")).rejects.toMatchObject({ kod: "TASLAK_BULUNAMADI", http: 404 });
    await a.taslakKarari(ikinci.taslak_id, "onay");
    expect((await a.gecerli("yemek-tarifleri")).kart).toMatchObject({ ad: "Mutfak", surum: 2 });
    expect((await a.ozet()).alanlar[1]).toMatchObject({ onceki_surum: 1 });

    const geri = await a.geriAl("yemek-tarifleri");
    expect(geri.kart).toMatchObject({ ad: "Yemek tarifleri", surum: 3 });
    expect((await a.geriAl("yemek-tarifleri")).kart).toMatchObject({ ad: "Mutfak", surum: 4 });
    semayaUygun("alanlar", join(y.veriKlasoru, "alanlar.json"));
  });

  it("kapatılan alan seçilemez; çalıştırma Bilim'e döner ve nedeni söylenir; yeniden açılabilir", async () => {
    const a = new AlanYonetimi(y, dogrulayici);
    await ac(a);
    expect((await a.durumDegistir("yemek-tarifleri", "kapali")).degisti).toBe(true);
    expect((await a.durumDegistir("yemek-tarifleri", "kapali")).degisti).toBe(false);
    expect(await a.gecerli("yemek-tarifleri")).toMatchObject({ kart: { alan_id: "bilim" }, uyari: expect.any(String) });
    expect((await a.butunAdlar()).get("yemek-tarifleri")).toBe("Yemek tarifleri");
    await a.durumDegistir("yemek-tarifleri", "acik");
    expect((await a.gecerli("yemek-tarifleri")).kart.alan_id).toBe("yemek-tarifleri");
  });
});

describe("kartın ajanlara ve izinlere yansıması", () => {
  const modeller: AjanModelleri = {
    mimari: "karma",
    ajanlar: Object.fromEntries(["sef", "konu", "senaryo", "dogrulama", "threejs", "analiz"].map((a) => [a, { model: "sonnet", effort: "medium" }])),
  };

  function ajanDosyalari() {
    mkdirSync(join(kok, ".claude", "agents"), { recursive: true });
    for (const ad of ["konu", "senaryo", "dogrulama", "threejs"]) {
      writeFileSync(join(kok, ".claude", "agents", `${ad}.md`), `---\nname: ${ad}\ndescription: ${ad}\ntools: Read, Write\n---\n\n${ad} talimatı.\n`);
    }
  }

  it("Three.js kapalı: listeden çıkar ve Agent yasağı eklenir; ek talimat yalnızca sahibine; yardımcı yalnızca okur-yazar", async () => {
    ajanDosyalari();
    const kart = yemek();
    const arg = await sefModelArgumanlari(y, modeller, kart);
    const tanimlar = JSON.parse(arg[arg.indexOf("--agents") + 1]);
    expect(Object.keys(tanimlar).sort()).toEqual(["dogrulama", "konu", "senaryo", "yardimci-malzeme"]);
    expect(tanimlar.senaryo.prompt).toMatch(/^senaryo talimatı\.\n\n## İçerik alanı: Yemek tarifleri/);
    expect(tanimlar.senaryo.prompt).toContain("Her videoda yalnızca bir püf noktası anlat");
    expect(tanimlar.konu.prompt).not.toContain("Her videoda yalnızca bir püf noktası anlat");
    expect(tanimlar.konu.prompt).toContain("tr.wikipedia.org");
    expect(tanimlar.senaryo.prompt).not.toContain("Okunabilen siteler");
    expect(tanimlar.konu.prompt).toContain("Three.js ajanı kapalı");
    expect(tanimlar["yardimci-malzeme"]).toMatchObject({ tools: ["Read", "Glob", "Grep", "Write"], model: "sonnet", effort: "medium" });
    expect(arg.slice(arg.indexOf("--allowedTools"), arg.indexOf("--disallowedTools"))).toEqual(["--allowedTools", "WebFetch(domain:tr.wikipedia.org)", "WebFetch(domain:*.tr.wikipedia.org)"]);
    expect(arg.slice(arg.indexOf("--disallowedTools"))).toEqual(["--disallowedTools", "Agent(threejs)"]);
  });

  it("Bilim kartı: bütün ajanlar kalır, yasak yok; siteler alt alan adlarıyla izinli (www.nasa.gov dahil)", async () => {
    ajanDosyalari();
    const bilim = await new AlanYonetimi(y, dogrulayici).bilim();
    const arg = await sefModelArgumanlari(y, modeller, bilim);
    expect(Object.keys(JSON.parse(arg[arg.indexOf("--agents") + 1])).sort()).toEqual(["dogrulama", "konu", "senaryo", "threejs"]);
    expect(arg).not.toContain("--disallowedTools");
    expect(arg).toContain("WebFetch(domain:*.nasa.gov)");
    expect(ajanKartMetni(bilim, "konu")).toContain("`bilim` (Bilim: Fizik, astronomi");
    // Kartsız (eski çağrı) hiçbir şey eklenmez.
    const kartsiz = await sefModelArgumanlari(y, modeller);
    expect(JSON.parse(kartsiz[kartsiz.indexOf("--agents") + 1]).konu.prompt).toBe("konu talimatı.");
    expect(kartsiz).not.toContain("--allowedTools");
  });

  it("izin argümanları ve hafıza etiketi", () => {
    expect(kartIzinArgumanlari({ ...yemek(), kaynak_siteleri: [], ekip: {} })).toEqual([]);
    expect(alanaUygun("[Alan: yemek-tarifleri] Tatlılar şekersiz olsun", "yemek-tarifleri")).toBe(true);
    expect(alanaUygun("[Alan: yemek-tarifleri] Tatlılar şekersiz olsun", "bilim")).toBe(false);
    expect(alanaUygun("Ses Emma olsun", "bilim")).toBe(true);
    expect(hesapBagliMi({})).toBe(true);
    expect(hesapBagliMi({ icerik_alani: "bilim", hesap: "ana" })).toBe(true);
    expect(hesapBagliMi({ icerik_alani: "yemek-tarifleri" })).toBe(false);
    const k = islenmemisKararlar([{ video_id: "v-2026-12-24-1", icerik_alani: "yemek-tarifleri", durum: "reddedildi", baslik: "B", karar: { zaman: "2026-12-24T10:00:00Z", not: "çok hızlı" } }], "");
    expect(k[0]).toMatch(/^\[Alan: yemek-tarifleri\] v-2026-12-24-1 ret/);
  });

  it("günlük plan alanın konu alanlarını döndürür; Three.js kapalıysa tür hep gerçek", () => {
    const p = gunlukVideoPlanla("otomatik", ["tatli"], ["gercek"], ["tatli", "ana-yemek", "pratik"], true);
    expect(p).toMatchObject({ hedefTur: "gercek", kalanAlanlar: ["ana-yemek", "pratik"] });
    expect(gunlukVideoPlanla("animasyon", [], [], ["tatli"], true).hedefTur).toBe("gercek");
    expect(gunlukVideoPlanla("otomatik", ["robotik"], ["gercek"]).kalanAlanlar).toEqual(["matematik", "bilim"]);
  });
});

describe("içerik alanı ayarı", () => {
  it("yalnızca açık alan seçilir; genel, videoya özel ve saate özel", async () => {
    const alanlar = new AlanYonetimi(y, dogrulayici);
    const a = new AyarYonetimi(y, dogrulayici, () => alanlar.alanSecenekleri());
    expect((await a.liste()).find((x) => x.anahtar === "icerik_alani")).toMatchObject({ ad: "İçerik alanı", deger: "bilim", secenekler: { bilim: "Bilim" } });
    await expect(a.degistir({ icerik_alani: "yemek-tarifleri" })).rejects.toMatchObject({ kod: "GECERSIZ_DEGER" });
    await expect(a.videoSecimleri({ icerik_alani: "yemek-tarifleri" })).rejects.toMatchObject({ kod: "GECERSIZ_DEGER" });
    await ac(alanlar);
    expect(await a.degistir({ icerik_alani: "yemek-tarifleri" })).toMatchObject([{ eski: "Bilim", yeni: "Yemek tarifleri" }]);
    expect(oku(y.ayarlarDosyasi).icerik_alani).toBe("yemek-tarifleri");
    semayaUygun("ayarlar", y.ayarlarDosyasi);
    expect(await a.videoSecimleri({ icerik_alani: "bilim" })).toEqual([{ ad: "İçerik alanı", deger: "Bilim" }]);
    const fark = await a.degistir({ "uretim.yarin": "13:00", "uretim.yarin.13:00.icerik_alani": "bilim" });
    expect(fark.length).toBeGreaterThan(0);
  });
});

/** Çalıştırıcı + sohbet; sahte Claude, SAHTE_KOMUT'u gerçek `ajans` komutuyla çalıştırır. */
async function kur() {
  const c = new Calistirici(y, dogrulayici, { log: () => {}, warn: () => {}, error: () => {} });
  const s = new Sohbetler(y, dogrulayici);
  const app = sunucuKur(c, dogrulayici, s);
  await app.listen({ host: "127.0.0.1", port: 0 });
  kapat.push(() => c.durdur(), () => app.close());
  const adres = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
  vi.stubEnv("CALISTIRICI_ADRESI", adres);
  vi.stubEnv("AJANS_KLASORU", kok);
  vi.stubEnv("VERI_KLASORU", y.veriKlasoru);
  async function soyle(id: string, metin: string, ...komut: string[]) {
    vi.stubEnv("SAHTE_KOMUT", JSON.stringify([CLI, ...komut]));
    const { sira } = await s.mesajGonder(id, metin);
    for (let i = 0; i < 200; i++) {
      const m = (await s.mesajlar(id)).slice(sira);
      if (m.some((x) => x.tur === "bitti") && (await s.oku(id)).durum === "hazir") {
        return { mesajlar: m, komut: JSON.parse(m.find((x) => x.metin.startsWith("KOMUT "))!.metin.slice(6)) };
      }
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error("yanıt gelmedi");
  }
  return { c, s, app, adres, soyle };
}

describe("şef: sohbette kart taslağı ve alanı kapatma", () => {
  it("taslak yalnızca konuşmada yazılır ve panel onayını bekler; dosya veri/ dışından okunmaz", async () => {
    const { s, app, soyle } = await kur();
    mkdirSync(join(y.veriKlasoru, "alan-taslaklari"));
    writeFileSync(join(y.veriKlasoru, "alan-taslaklari", "yemek.json"), JSON.stringify(yemek()));
    const { sohbet_id: id } = await s.yeni();
    const r = await soyle(id, "Yemek tarifleri de üretelim.", "alan-taslak", "veri/alan-taslaklari/yemek.json", "--gerekce", "Kullanıcı: yemek tarifleri de üretelim");
    expect(r.komut).toMatchObject({ tamam: true, uygulandi: false, alan_id: "yemek-tarifleri", surum: 1 });
    expect(r.mesajlar.find((m) => m.tur === "islem")?.metin).toContain("Alan kartı taslağı onayınızı bekliyor: Yemek tarifleri");

    const disari = await soyle(id, "Bir daha dene.", "alan-taslak", "ayarlar.json", "--gerekce", "x");
    expect(disari.komut).toMatchObject({ tamam: false, hata: expect.stringContaining("veri/ altında") });

    // Konuşma dışından (üretimdeki şef gibi) taslak yazılamaz.
    const yetkisiz = await app.inject({ method: "POST", url: "/sef/alan-taslak", payload: { kart: yemek(), gerekce: "x" } });
    expect(yetkisiz.statusCode).toBe(403);

    const ozet = (await app.inject({ method: "GET", url: "/alanlar" })).json();
    expect(ozet.taslaklar).toHaveLength(1);
    const karar = await app.inject({ method: "POST", url: `/alanlar/taslaklar/${ozet.taslaklar[0].taslak_id}/karar`, payload: { karar: "onay" } });
    expect(karar.json()).toMatchObject({ durum: "onaylandi" });
    expect((await app.inject({ method: "GET", url: "/sef/alanlar" })).json()).toMatchObject({ secili: "bilim", alanlar: [{ alan_id: "bilim" }, { alan_id: "yemek-tarifleri", durum: "acik", hesap: null }] });
  });

  it("kullanıcı isterse alan sohbetten seçilir ve kapatılır; kapanan seçili alan Bilim'e döner", async () => {
    const { c, s, soyle } = await kur();
    await ac(c.alanYonetimi);
    const { sohbet_id: id } = await s.yeni();
    const sec = await soyle(id, "Bundan sonra yemek tarifleri üretelim.", "ayar-degistir", "icerik_alani=yemek-tarifleri", "--dayanak", "yemek tarifleri üretelim");
    expect(sec.komut).toMatchObject({ uygulandi: true });
    expect(oku(y.ayarlarDosyasi).icerik_alani).toBe("yemek-tarifleri");

    const reddet = await soyle(id, "Neyse.", "alan-durum", "yemek-tarifleri", "kapali", "--dayanak", "yemekleri kapat");
    expect(reddet.komut).toMatchObject({ tamam: false, kod: "DAYANAK_YOK" });
    const kapat = await soyle(id, "Yemekleri kapat artık.", "alan-durum", "yemek-tarifleri", "kapali", "--dayanak", "yemekleri kapat");
    expect(kapat.komut).toMatchObject({ uygulandi: true, durum: "kapali", ayar: "İçerik alanı: Yemek tarifleri → Bilim" });
    expect(oku(y.ayarlarDosyasi).icerik_alani).toBe("bilim");
    expect(kapat.mesajlar.find((m) => m.tur === "islem")?.metin).toBe("İçerik alanı kapatıldı: Yemek tarifleri (İçerik alanı: Yemek tarifleri → Bilim)");
  });
});

describe("alanların ayrılması: onay kaydı, konu geçmişi, yayın", () => {
  function calistirma(id: string, icerikAlani?: string) {
    const klasor = join(y.veriKlasoru, "calistirmalar", id);
    cpSync(join(SOZLESME, "ornekler", "calistirma", "2026-12-04-1"), klasor, { recursive: true });
    const durum = oku(join(klasor, "durum.json"));
    writeFileSync(join(klasor, "durum.json"), JSON.stringify({ ...durum, calistirma_id: id, ...(icerikAlani ? { icerik_alani: icerikAlani } : {}) }));
  }

  it("onay kaydı ve konu geçmişi alanı taşır; hesabı olmayan alanın videosu yayına gönderilmez", async () => {
    const { c, app } = await kur();
    await ac(c.alanYonetimi);
    const yd = new Yardimci({ kok, veri: y.veriKlasoru, sozlesme: SOZLESME, ayarlar: y.ayarlarDosyasi });
    calistirma("2026-12-24-1", "yemek-tarifleri");
    calistirma("2026-12-24-2");
    const yemekKaydi = await yd.onayaSun("2026-12-24-1");
    const bilimKaydi = await yd.onayaSun("2026-12-24-2");
    expect(yemekKaydi).toMatchObject({ icerik_alani: "yemek-tarifleri" });
    expect(yemekKaydi.hesap).toBeUndefined();
    expect(bilimKaydi).toMatchObject({ icerik_alani: "bilim", hesap: "ana" });
    semayaUygun("onay-listesi", join(y.veriKlasoru, "onay-listesi.json"));
    expect(await yd.konuEkle("2026-12-24-1", "v-2026-12-24-1")).toMatchObject({ icerik_alani: "yemek-tarifleri" });
    semayaUygun("konu-gecmisi", join(y.veriKlasoru, "hafiza", "konu-gecmisi.json"));

    await yd.onayListesiniDegistir((l) => {
      for (const v of l.videolar) Object.assign(v, { durum: "onaylandi", karar: { karar_veren: "kullanici", zaman: "2026-12-24T10:00:00Z" } });
    });
    const r = await app.inject({ method: "POST", url: "/calistir", payload: { tur: "yayin", video_id: "v-2026-12-24-1" } });
    expect(r.statusCode).toBe(409);
    expect(r.json()).toMatchObject({ kod: "HESAP_YOK", mesaj: expect.stringContaining("Yemek tarifleri") });
    expect(existsSync(join(y.veriKlasoru, "calistirmalar", "2026-12-24-3"))).toBe(false);
  });

  it("içerik çalıştırması seçili alanla yürür: durum.json'a işlenir, şef istemi ve olay akışı kartı gösterir", async () => {
    // n8n'e ulaşılamazsa çalıştırma Claude başlamadan biter; yalnızca sağlık ucu yeter.
    const n8n = Fastify();
    n8n.get("/healthz", async () => ({ status: "ok" }));
    await n8n.listen({ host: "127.0.0.1", port: 0 });
    kapat.push(() => n8n.close());
    y.n8nAdresi = `http://127.0.0.1:${(n8n.server.address() as { port: number }).port}`;
    const argDosyasi = join(kok, "claude-argumanlari.json");
    vi.stubEnv("SAHTE_ARG_DOSYASI", argDosyasi);
    const { c, app } = await kur();
    await ac(c.alanYonetimi);
    const kayit = await app.inject({ method: "POST", url: "/calistir", payload: { tur: "icerik", ayarlar: { icerik_alani: "yemek-tarifleri" } } });
    expect(kayit.statusCode).toBe(202);
    const { calistirma_id: id } = kayit.json();
    const klasor = join(y.veriKlasoru, "calistirmalar", id);
    for (let i = 0; i < 200 && !readFileSync(join(klasor, "olaylar.jsonl"), "utf8").includes("\"bitis\""); i++) await new Promise((r) => setTimeout(r, 50));
    expect(oku(join(klasor, "durum.json")).icerik_alani).toBe("yemek-tarifleri");
    semayaUygun("calistirma-durumu", join(klasor, "durum.json"));
    const olaylar = readFileSync(join(klasor, "olaylar.jsonl"), "utf8").trim().split("\n").map((s) => JSON.parse(s));
    expect(olaylar.find((o) => o.veri?.icerik_alani)?.mesaj).toMatch(/^İçerik alanı: Yemek tarifleri \(kart sürümü 1\); kapalı: Three\.js ajanı; yardımcı: yardimci-malzeme; ek talimat: senaryo\. Bu alanın bağlı Instagram hesabı yok/);
    const argv: string[] = oku(argDosyasi).argv;
    expect(argv[argv.indexOf("-p") + 1]).toContain("--- İçerik alanı: Yemek tarifleri (yemek-tarifleri, kart sürümü 1) ---");
    expect(argv[argv.indexOf("-p") + 1]).toContain("Bugün bu içerik alanında kullanılmayan konu alanları (öncelikli seç): tatli, ana-yemek, pratik.");
    expect(argv.slice(argv.indexOf("--disallowedTools"), argv.indexOf("--disallowedTools") + 2)).toEqual(["--disallowedTools", "Agent(threejs)"]);
  });
});
