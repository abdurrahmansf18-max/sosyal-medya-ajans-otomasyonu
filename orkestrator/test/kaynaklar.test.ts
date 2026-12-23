import { execFileSync } from "node:child_process";
import Fastify from "fastify";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sefModelArgumanlari, type AjanModelleri } from "../src/ajan-modelleri.js";
import { AlanYonetimi, type AlanKarti } from "../src/alanlar.js";
import { Calistirici } from "../src/calistirici.js";
import { EN_FAZLA_KARAKTER, KaynakYonetimi, baglantiDenetle } from "../src/kaynaklar.js";
import { Dogrulayici } from "../src/sema.js";
import { Sohbetler } from "../src/sohbet.js";
import { sunucuKur } from "../src/sunucu.js";
import type { Yapilandirma } from "../src/yapilandirma.js";
import { Yardimci } from "../src/yardimci.js";

const BURASI = dirname(fileURLToPath(import.meta.url));
const SOZLESME = process.env.SOZLESME_KLASORU ?? resolve(BURASI, "../../sozlesme");
const ALANLAR = process.env.ALANLAR_KLASORU ?? resolve(SOZLESME, "../ajans/alanlar");
const CLI = resolve(BURASI, "../dist/ajans-cli.js");
const PYTHON = process.env.PYTHON ?? "python3";
const dogrulayici = new Dogrulayici(join(SOZLESME, "semalar"));
const oku = (d: string) => JSON.parse(readFileSync(d, "utf8"));
const semayaUygun = (sema: string, dosya: string) => execFileSync(PYTHON, [join(SOZLESME, "dogrula.py"), sema, dosya], { stdio: "pipe" });
const yemek = (): AlanKarti => oku(join(SOZLESME, "ornekler", "alan-karti.json"));
const METIN = "Mercimek çorbası için bir su bardağı kırmızı mercimek, bir soğan ve altı su bardağı su gerekir. Mercimek yıkanır, soğan kavrulur.";

let kok: string;
let y: Yapilandirma;
beforeEach(() => {
  kok = mkdtempSync(join(tmpdir(), "kaynaklar-"));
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

async function alanAc(a: AlanYonetimi, kart: AlanKarti = yemek()) {
  const t = await a.taslakEkle(kart, "Kullanıcı: yemek tarifleri de üretelim");
  return a.taslakKarari(t.taslak_id, "onay");
}

describe("kaynak kaydı", () => {
  it("metin, PDF metni ve bağlantı eklenir; kayıt şemaya uyar; kaldırınca metni de silinir", async () => {
    const k = new KaynakYonetimi(y, dogrulayici);
    const metin = await k.ekle({ alan_id: "yemek-tarifleri", baslik: "Annemin\nçorba `notları`", not: "Çorbalarda kullan", metin: METIN, ekleyen: "panel" });
    expect(metin).toMatchObject({ tur: "metin", baslik: "Annemin çorba notları", dosya: `veri/hafiza/kaynaklar/yemek-tarifleri/${metin.kaynak_id}.md`, karakter: METIN.length });
    expect(readFileSync(join(kok, metin.dosya!), "utf8")).toBe(`${METIN}\n`);
    const pdf = await k.ekle({ alan_id: "yemek-tarifleri", baslik: "Tatlılar", metin: METIN.repeat(2), pdf: { dosya_adi: "tatlilar.pdf", sayfa: 3 }, kirpildi: true, ekleyen: "panel" });
    expect(pdf).toMatchObject({ tur: "pdf", sayfa: 3, dosya_adi: "tatlilar.pdf", kirpildi: true });
    const bag = await k.ekle({ alan_id: "bilim", baslik: "Dişliler", url: "https://www.ornek.org/disliler", ekleyen: "panel" });
    expect(bag).toMatchObject({ tur: "baglanti", url: "https://www.ornek.org/disliler" });
    expect(bag.dosya).toBeUndefined();
    semayaUygun("kaynaklar", join(y.veriKlasoru, "hafiza", "kaynaklar", "kaynaklar.json"));
    expect((await k.alanKaynaklari("yemek-tarifleri")).map((x) => x.kaynak_id)).toEqual([metin.kaynak_id, pdf.kaynak_id]);

    await expect(k.ekle({ alan_id: "bilim", baslik: "Aynı", url: "https://www.ornek.org/disliler", ekleyen: "panel" })).rejects.toMatchObject({ kod: "KAYNAK_VAR" });
    await k.kaldir(metin.kaynak_id);
    expect(existsSync(join(kok, metin.dosya!))).toBe(false);
    expect((await k.hepsi()).map((x) => x.kaynak_id)).toEqual([pdf.kaynak_id, bag.kaynak_id]);
    await expect(k.kaldir(metin.kaynak_id)).rejects.toMatchObject({ kod: "KAYNAK_BULUNAMADI", http: 404 });
  });

  it("uzun metin kırpılır; kısa metin, boş başlık ve hem metin hem bağlantı reddedilir", async () => {
    const k = new KaynakYonetimi(y, dogrulayici);
    const uzun = await k.ekle({ alan_id: "bilim", baslik: "Uzun", metin: "a".repeat(EN_FAZLA_KARAKTER + 50), ekleyen: "panel" });
    expect(uzun).toMatchObject({ karakter: EN_FAZLA_KARAKTER, kirpildi: true });
    await expect(k.ekle({ alan_id: "bilim", baslik: "Kısa", metin: "az", ekleyen: "panel" })).rejects.toMatchObject({ kod: "GECERSIZ_ISTEK" });
    await expect(k.ekle({ alan_id: "bilim", baslik: "PDF", metin: " ", pdf: {}, ekleyen: "panel" })).rejects.toThrow(/taranmış/);
    await expect(k.ekle({ alan_id: "bilim", baslik: "  ", metin: METIN, ekleyen: "panel" })).rejects.toMatchObject({ kod: "GECERSIZ_ISTEK" });
    await expect(k.ekle({ alan_id: "bilim", baslik: "İkisi", metin: METIN, url: "https://ornek.org", ekleyen: "panel" })).rejects.toMatchObject({ kod: "GECERSIZ_ISTEK" });
    await expect(k.ekle({ alan_id: "../x", baslik: "x", metin: METIN, ekleyen: "panel" })).rejects.toMatchObject({ kod: "GECERSIZ_ISTEK" });
  });

  it("bağlantı kuralı: http(s), alan adı, port ve kullanıcı bilgisi yok", () => {
    expect(baglantiDenetle(" https://tr.wikipedia.org/wiki/Mercimek ").hostname).toBe("tr.wikipedia.org");
    for (const kotu of ["ftp://ornek.org/a", "https://127.0.0.1/a", "http://[::1]/", "http://localhost/a", "http://orkestrator:8000/ayarlar",
      "https://ornek.org:8443/a", "https://kim:parola@ornek.org/", "http://yazici.local/", "javascript:alert(1)", "ornek.org"]) {
      expect(() => baglantiDenetle(kotu), kotu).toThrow(/Bağlantı/);
    }
  });

  it("bir alanda en çok 30 kaynak", async () => {
    const k = new KaynakYonetimi(y, dogrulayici);
    for (let i = 0; i < 30; i++) await k.ekle({ alan_id: "bilim", baslik: `K${i}`, url: `https://ornek.org/${i}`, ekleyen: "panel" });
    await expect(k.ekle({ alan_id: "bilim", baslik: "Fazla", url: "https://ornek.org/fazla", ekleyen: "panel" })).rejects.toMatchObject({ kod: "KAYNAK_SINIRI", http: 409 });
    await expect(k.ekle({ alan_id: "yemek-tarifleri", baslik: "Başka alan", url: "https://ornek.org/fazla", ekleyen: "panel" })).resolves.toBeTruthy();
  });

  it("konu geçmişi kaynak notundaki kullanıcı kaynaklarını taşır; kullanım oradan sayılır", async () => {
    const k = new KaynakYonetimi(y, dogrulayici);
    const kaynak = await k.ekle({ alan_id: "bilim", baslik: "Dişliler", metin: METIN, ekleyen: "panel" });
    const klasor = join(y.veriKlasoru, "calistirmalar", "2026-12-24-1");
    cpSync(join(SOZLESME, "ornekler", "calistirma", "2026-12-04-1"), klasor, { recursive: true });
    const not = oku(join(klasor, "kaynak-notu.json"));
    not.kaynaklar.push({ kimlik: "k3", tur: "kullanici", kaynak_id: kaynak.kaynak_id, baslik: "Dişliler" });
    not.bilgiler.push({ no: 5, bilgi: "Mercimek yıkanır.", kaynak: "k3" });
    writeFileSync(join(klasor, "kaynak-notu.json"), JSON.stringify(not));
    semayaUygun("kaynak-notu", join(klasor, "kaynak-notu.json"));
    const yd = new Yardimci({ kok, veri: y.veriKlasoru, sozlesme: SOZLESME, ayarlar: y.ayarlarDosyasi });
    expect(await yd.konuEkle("2026-12-24-1")).toMatchObject({ kaynaklar: [kaynak.kaynak_id] });
    semayaUygun("konu-gecmisi", join(y.veriKlasoru, "hafiza", "konu-gecmisi.json"));
    expect((await k.kullanim()).get(kaynak.kaynak_id)).toMatchObject({ sayi: 1 });
  });
});

describe("kaynakların ajanlara ve izinlere yansıması", () => {
  const modeller: AjanModelleri = {
    mimari: "karma",
    ajanlar: Object.fromEntries(["sef", "konu", "senaryo", "dogrulama"].map((a) => [a, { model: "sonnet", effort: "medium" }])),
  };
  function ajanDosyalari() {
    mkdirSync(join(kok, ".claude", "agents"), { recursive: true });
    for (const ad of ["konu", "senaryo", "dogrulama"]) {
      writeFileSync(join(kok, ".claude", "agents", `${ad}.md`), `---\nname: ${ad}\ndescription: ${ad}\ntools: Read, Write\n---\n\n${ad} talimatı.\n`);
    }
  }

  it("konu ajanı kaynak listesini görür (en az kullanılan önce); bağlantının alan adı WebFetch iznine girer", async () => {
    ajanDosyalari();
    const k = new KaynakYonetimi(y, dogrulayici);
    const a = await k.ekle({ alan_id: "yemek-tarifleri", baslik: "Eski not", metin: METIN, ekleyen: "panel" });
    const b = await k.ekle({ alan_id: "yemek-tarifleri", baslik: "Bakliyat", not: "Yalnızca \n `bakliyat`", url: "https://bakliyat.ornek.org/rehber", ekleyen: "panel" });
    const liste = await k.alanKaynaklari("yemek-tarifleri");
    const kullanim = new Map([[a.kaynak_id, { sayi: 2, son: "2026-12-20" }]]);
    const arg = await sefModelArgumanlari(y, modeller, yemek(), { liste, kullanim });
    const t = JSON.parse(arg[arg.indexOf("--agents") + 1]);
    expect(t.konu.prompt).toContain("### Kullanıcının bu alana verdiği kaynaklar");
    expect(t.konu.prompt.indexOf(b.kaynak_id)).toBeLessThan(t.konu.prompt.indexOf(a.kaynak_id));
    expect(t.konu.prompt).toContain(`\`${a.kaynak_id}\` · "Eski not" · metin: ${a.dosya} (${METIN.length} karakter) · 2 konuda kullanıldı, son 2026-12-20`);
    expect(t.konu.prompt).toContain('kullanıcının notu: "Yalnızca bakliyat"');
    for (const ad of ["konu", "senaryo", "dogrulama"]) expect(t[ad].prompt).toContain("**Bilgilerin kaynağı** (`kaynak_kullanimi: ikisi`)");
    expect(t.senaryo.prompt).not.toContain("Kullanıcının bu alana verdiği kaynaklar");
    expect(arg.slice(arg.indexOf("--allowedTools"), arg.indexOf("--disallowedTools"))).toEqual([
      "--allowedTools", "WebFetch(domain:tr.wikipedia.org)", "WebFetch(domain:*.tr.wikipedia.org)", "WebFetch(domain:bakliyat.ornek.org)",
    ]);

    // Kart kullanıcı kaynaklarını kullanmıyorsa ne liste ne izin.
    const ajanlar = await sefModelArgumanlari(y, modeller, { ...yemek(), kaynak_kullanimi: "ajanlar" }, { liste, kullanim });
    expect(JSON.parse(ajanlar[ajanlar.indexOf("--agents") + 1]).konu.prompt).not.toContain("Kullanıcının bu alana verdiği kaynaklar");
    expect(ajanlar).not.toContain("WebFetch(domain:bakliyat.ornek.org)");
  });
});

/** Çalıştırıcı + sohbet; sahte Claude, SAHTE_KOMUT'u gerçek `ajans` komutuyla çalıştırır. */
async function kur() {
  const c = new Calistirici(y, dogrulayici, { log: () => {}, warn: () => {}, error: () => {} });
  const s = new Sohbetler(y, dogrulayici);
  const app = sunucuKur(c, dogrulayici, s);
  await app.listen({ host: "127.0.0.1", port: 0 });
  kapat.push(() => c.durdur(), () => app.close());
  vi.stubEnv("CALISTIRICI_ADRESI", `http://127.0.0.1:${(app.server.address() as { port: number }).port}`);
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
  return { c, s, app, soyle };
}

describe("panel ve şefin uçları", () => {
  it("panel ekler, listeler (kullanımla) ve kaldırır; bilinmeyen alana eklenmez", async () => {
    const { c, app } = await kur();
    await alanAc(c.alanYonetimi);
    const yok = await app.inject({ method: "POST", url: "/kaynaklar", payload: { alan_id: "tarih", baslik: "x", metin: METIN } });
    expect(yok.statusCode).toBe(404);
    expect(yok.json()).toMatchObject({ kod: "ALAN_BULUNAMADI" });
    const pdf = await app.inject({ method: "POST", url: "/kaynaklar", payload: { alan_id: "yemek-tarifleri", baslik: "Tatlılar", metin: METIN, pdf: { dosya_adi: "t.pdf", sayfa: 2 } } });
    expect(pdf.statusCode).toBe(201);
    expect(pdf.json()).toMatchObject({ tur: "pdf", ekleyen: "panel", sayfa: 2 });
    const kotu = await app.inject({ method: "POST", url: "/kaynaklar", payload: { alan_id: "bilim", baslik: "İç", url: "http://orkestrator:8000/" } });
    expect(kotu.json()).toMatchObject({ kod: "GECERSIZ_BAGLANTI" });
    const liste = (await app.inject({ method: "GET", url: "/kaynaklar?alan=yemek-tarifleri" })).json();
    expect(liste.kaynaklar).toMatchObject([{ kaynak_id: pdf.json().kaynak_id, kullanim: { sayi: 0 } }]);
    expect((await app.inject({ method: "GET", url: "/kaynaklar?alan=bilim" })).json().kaynaklar).toEqual([]);
    const sil = await app.inject({ method: "DELETE", url: `/kaynaklar/${pdf.json().kaynak_id}` });
    expect(sil.statusCode).toBe(200);
    expect((await app.inject({ method: "DELETE", url: `/kaynaklar/${pdf.json().kaynak_id}` })).statusCode).toBe(404);
  });

  it("şef yalnızca konuşmada ve kullanıcının sözüyle kaynak ekler ve kaldırır; metin dosyası veri/ dışından okunmaz", async () => {
    const { s, app, soyle } = await kur();
    const { sohbet_id: id } = await s.yeni();
    const reddet = await soyle(id, "Merhaba.", "kaynak-ekle", "bilim", "--baslik", "Dişliler", "--baglanti", "https://ornek.org/disli", "--dayanak", "bunu kaynak olarak ekle");
    expect(reddet.komut).toMatchObject({ tamam: false, kod: "DAYANAK_YOK" });
    const ekle = await soyle(id, "Şu sayfayı bunu kaynak olarak ekle: https://ornek.org/disli", "kaynak-ekle", "bilim", "--baslik", "Dişliler", "--baglanti", "https://ornek.org/disli", "--dayanak", "bunu kaynak olarak ekle");
    expect(ekle.komut).toMatchObject({ tamam: true, uygulandi: true, alan_id: "bilim", tur: "baglanti" });
    expect(ekle.mesajlar.find((m) => m.tur === "islem")?.metin).toBe("Kaynak eklendi (Bilim): Dişliler (bağlantı)");

    mkdirSync(join(y.veriKlasoru, "kaynak-taslaklari"));
    writeFileSync(join(y.veriKlasoru, "kaynak-taslaklari", "not.md"), METIN);
    const metin = await soyle(id, "Şu notu da ekle lütfen.", "kaynak-ekle", "bilim", "--baslik", "Not", "--dosya", "veri/kaynak-taslaklari/not.md", "--dayanak", "notu da ekle");
    expect(metin.komut).toMatchObject({ uygulandi: true, tur: "metin" });
    const disari = await soyle(id, "Şunu da ekle.", "kaynak-ekle", "bilim", "--baslik", "Ayar", "--dosya", "ayarlar.json", "--dayanak", "Şunu da ekle");
    expect(disari.komut).toMatchObject({ tamam: false, hata: expect.stringContaining("veri/ altında") });

    const yetkisiz = await app.inject({ method: "POST", url: "/sef/kaynak-ekle", payload: { alan_id: "bilim", baslik: "x", url: "https://ornek.org", dayanak: "x" } });
    expect(yetkisiz.statusCode).toBe(403);

    const liste = await soyle(id, "Kaynaklar neler?", "kaynaklar", "bilim");
    expect(liste.komut.kaynaklar.map((k: any) => k.baslik)).toEqual(["Dişliler", "Not"]);
    const kaldir = await soyle(id, "Dişliler kaynağını kaldır.", "kaynak-kaldir", ekle.komut.kaynak_id, "--dayanak", "Dişliler kaynağını kaldır");
    expect(kaldir.komut).toMatchObject({ uygulandi: true });
    expect(kaldir.mesajlar.find((m) => m.tur === "islem")?.metin).toBe("Kaynak kaldırıldı: Dişliler (bağlantı)");
  });
});

describe("çalıştırma", () => {
  async function n8nKur() {
    const n8n = Fastify();
    n8n.get("/healthz", async () => ({ status: "ok" }));
    await n8n.listen({ host: "127.0.0.1", port: 0 });
    kapat.push(() => n8n.close());
    y.n8nAdresi = `http://127.0.0.1:${(n8n.server.address() as { port: number }).port}`;
  }
  async function bitir(klasor: string) {
    for (let i = 0; i < 200 && !readFileSync(join(klasor, "olaylar.jsonl"), "utf8").includes("\"bitis\""); i++) await new Promise((r) => setTimeout(r, 50));
    return readFileSync(join(klasor, "olaylar.jsonl"), "utf8").trim().split("\n").map((s) => JSON.parse(s));
  }

  it("yalnızca kullanıcı kaynağıyla üreten alanda kaynak yoksa Claude başlamadan biter; varsa şefe sayısı söylenir", async () => {
    await n8nKur();
    const argDosyasi = join(kok, "claude-argumanlari.json");
    vi.stubEnv("SAHTE_ARG_DOSYASI", argDosyasi);
    const { c, app } = await kur();
    await alanAc(c.alanYonetimi, { ...yemek(), kaynak_kullanimi: "kullanici" });

    const ilk = (await app.inject({ method: "POST", url: "/calistir", payload: { tur: "icerik", ayarlar: { icerik_alani: "yemek-tarifleri" } } })).json();
    const klasor1 = join(y.veriKlasoru, "calistirmalar", ilk.calistirma_id);
    await bitir(klasor1);
    expect(oku(join(klasor1, "durum.json"))).toMatchObject({ durum: "hata", hata: { kod: "KAYNAK_YOK", mesaj: expect.stringContaining("Ayarlar → İçerik alanları → Kaynaklar") } });
    expect(existsSync(argDosyasi)).toBe(false);

    await c.kaynakYonetimi.ekle({ alan_id: "yemek-tarifleri", baslik: "Çorbalar", metin: METIN, ekleyen: "panel" });
    const iki = (await app.inject({ method: "POST", url: "/calistir", payload: { tur: "icerik", ayarlar: { icerik_alani: "yemek-tarifleri" } } })).json();
    const olaylar = await bitir(join(y.veriKlasoru, "calistirmalar", iki.calistirma_id));
    expect(olaylar.some((o) => o.mesaj === "Kullanıcının bu alana verdiği 1 kaynak konu ajanına verildi.")).toBe(true);
    const argv: string[] = oku(argDosyasi).argv;
    expect(argv[argv.indexOf("-p") + 1]).toContain("Bilgilerin kaynağı: yalnızca kullanıcının bu alana verdiği kaynaklar; web'den bilgi toplanmaz. Kullanıcının bu alana verdiği kaynak: 1");
  });
});
