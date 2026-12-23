import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AyarYonetimi, farkMetni } from "../src/ayar-yonetimi.js";
import { Calistirici } from "../src/calistirici.js";
import { yerelTarih } from "../src/dosya.js";
import { Dogrulayici } from "../src/sema.js";
import { Sohbetler } from "../src/sohbet.js";
import { sunucuKur } from "../src/sunucu.js";
import type { Yapilandirma } from "../src/yapilandirma.js";

const BURASI = dirname(fileURLToPath(import.meta.url));
const SOZLESME = process.env.SOZLESME_KLASORU ?? resolve(BURASI, "../../sozlesme");
/** Ekibin varsayılan içerik alanı kartı (ajans/alanlar/bilim.json); çalıştırıcı her içerik çalıştırmasında okur. */
const ALANLAR = process.env.ALANLAR_KLASORU ?? resolve(SOZLESME, "../ajans/alanlar");
const PYTHON = process.env.PYTHON ?? "python3";
const CLI = resolve(BURASI, "../dist/ajans-cli.js");
const dogrulayici = new Dogrulayici(join(SOZLESME, "semalar"));
const oku = (d: string) => JSON.parse(readFileSync(d, "utf8"));
const semayaUygun = (sema: string, dosya: string) => execFileSync(PYTHON, [join(SOZLESME, "dogrula.py"), sema, dosya], { stdio: "pipe" });

let kok: string;
let y: Yapilandirma;
beforeEach(() => {
  kok = mkdtempSync(join(tmpdir(), "ayar-"));
  cpSync(ALANLAR, join(kok, "alanlar"), { recursive: true });
  mkdirSync(join(kok, "veri"));
  y = {
    port: 0, ajansKlasoru: kok, veriKlasoru: join(kok, "veri"), ayarlarDosyasi: join(kok, "ayarlar.json"),
    sozlesmeKlasoru: SOZLESME, izinDosyasi: join(kok, "settings.json"), claudeKomutu: join(BURASI, "sahte-claude.mjs"), claudeModeli: "opus",
    izinModu: "dontAsk", enUzunSureDk: 5, n8nAdresi: "http://127.0.0.1:9", n8nDenemeSayisi: 1, n8nDenemeAraligiMs: 10,
  };
  const ayar = oku(join(SOZLESME, "ornekler", "ayarlar.json"));
  delete ayar.ajan_modelleri;
  delete ayar.kurgu;
  Object.assign(ayar.seslendir, { saglayici: "edge-tts", varsayilan_ses: "emma" });
  writeFileSync(y.ayarlarDosyasi, JSON.stringify(ayar));
});

const kapat: (() => Promise<unknown> | void)[] = [];
afterEach(async () => {
  for (const k of kapat.splice(0)) await k();
  vi.unstubAllEnvs();
});

describe("ayar değişikliği", () => {
  it("genel ayarı değiştirir: eksik bölüm varsayılandan başlar, yalnızca gerçek fark döner, dosya şemaya uygun kalır", async () => {
    const a = new AyarYonetimi(y, dogrulayici);
    const fark = await a.degistir({ "seslendir.varsayilan_ses": "ava", "kurgu.fon_muzigi": "az", "ajan_modelleri.mimari": "tam_opus", "seslendir.saglayici": "edge-tts" });
    expect(farkMetni(fark)).toBe("Ajan modelleri: Karma → Tam Opus · Ses: Emma → Ava · Fon müziği: Orta → Az");
    const ayar = oku(y.ayarlarDosyasi);
    expect(ayar.seslendir.varsayilan_ses).toBe("ava");
    expect(ayar.kurgu).toEqual({ fon_muzigi: "az" });
    expect(ayar.ajan_modelleri).toEqual({ mimari: "tam_opus", opus_effort: "high", sonnet_effort: "medium" });
    semayaUygun("ayarlar", y.ayarlarDosyasi);
    expect(await a.degistir({ "seslendir.varsayilan_ses": "ava" })).toEqual([]);
  });

  it("elle ajan ayarı: mimari seçimi eskileri kaldırır, aynı istekteki korunur, `miras` geri alır", async () => {
    const a = new AyarYonetimi(y, dogrulayici);
    await a.degistir({ "ajan_modelleri.elle.konu.model": "opus" });
    await a.degistir({ "ajan_modelleri.elle.threejs.effort": "max", "ajan_modelleri.mimari": "karma" });
    expect(oku(y.ayarlarDosyasi).ajan_modelleri.elle).toEqual({ threejs: { effort: "max" } });
    await a.degistir({ "ajan_modelleri.elle.threejs.effort": "miras" });
    expect(oku(y.ayarlarDosyasi).ajan_modelleri.elle).toBeUndefined();
  });

  it("servis adresi, yayın modu ve sahte değerler seçilemez; geçersiz istek hiçbir şeyi değiştirmez", async () => {
    const a = new AyarYonetimi(y, dogrulayici);
    const once = readFileSync(y.ayarlarDosyasi, "utf8");
    for (const [anahtar, deger] of [["servisler.kurgu", "http://x"], ["instagram.yayin_modu", "sahte"], ["veri_klasoru", "x"], ["temizlik.ara_dosyalar", "sil"]]) {
      await expect(a.degistir({ "seslendir.varsayilan_ses": "ava", [anahtar]: deger })).rejects.toMatchObject({ kod: "BILINMEYEN_AYAR" });
    }
    for (const [anahtar, deger] of [["wan_uret.mod", "sahte"], ["seslendir.saglayici", "cevrimdisi"], ["seslendir.varsayilan_ses", "zeynep"]]) {
      await expect(a.degistir({ [anahtar]: deger })).rejects.toMatchObject({ kod: "GECERSIZ_DEGER" });
    }
    await expect(a.degistir({ "seslendir.elevenlabs.emel_ses_id": "../x" })).rejects.toMatchObject({ kod: "GECERSIZ_DEGER" });
    expect(readFileSync(y.ayarlarDosyasi, "utf8")).toBe(once);
    const liste = await a.liste();
    expect(liste.find((x) => x.anahtar === "wan_uret.mod")!.secenekler).not.toHaveProperty("sahte");
    expect(liste.find((x) => x.anahtar === "kurgu.fon_muzigi")).toMatchObject({ ad: "Fon müziği", deger: "orta" });
    expect(liste.map((x) => x.anahtar)).toContain("ajan_modelleri.elle.video-yonetmeni.effort");
  });

  it("öneri: onaylanmadan uygulanmaz, aynısı yinelenmez, reddedilen yeniden sunulmaz, ücretli hesap önerilemez", async () => {
    const a = new AyarYonetimi(y, dogrulayici);
    const o = await a.oner({ "kurgu.fon_muzigi": "az" }, "Müzik anlatımı bastırıyor.", "calistirma");
    expect((await a.oner({ "kurgu.fon_muzigi": "az" }, "Yine.", "calistirma")).oneri_id).toBe(o.oneri_id);
    expect(oku(y.ayarlarDosyasi).kurgu).toBeUndefined();
    semayaUygun("oneriler", join(y.veriKlasoru, "oneriler.json"));
    await expect(a.oner({ "seslendir.saglayici": "elevenlabs" }, "Daha iyi ses.", "calistirma")).rejects.toMatchObject({ kod: "ONERILEMEZ" });
    await expect(a.oner({ "seslendir.varsayilan_ses": "emma" }, "Aynı.", "calistirma")).rejects.toMatchObject({ kod: "DEGISIKLIK_YOK" });

    expect(await a.oneriKarari(o.oneri_id, "onay")).toMatchObject({ durum: "onaylandi" });
    expect(oku(y.ayarlarDosyasi).kurgu).toEqual({ fon_muzigi: "az" });
    await expect(a.oneriKarari(o.oneri_id, "ret")).rejects.toMatchObject({ kod: "ONERI_KARARLI", http: 409 });

    const r = await a.oner({ video_turu: "animasyon" }, "Animasyonlar daha çok izleniyor.", "sohbet");
    await a.oneriKarari(r.oneri_id, "ret");
    expect(oku(y.ayarlarDosyasi).video_turu).not.toBe("animasyon");
    await expect(a.oner({ video_turu: "animasyon" }, "Israr.", "calistirma")).rejects.toMatchObject({ kod: "ONERI_REDDEDILMIS" });
    const sonra = new Date(Date.now() + 31 * 24 * 60 * 60_000);
    expect((await a.oner({ video_turu: "animasyon" }, "Bir ay sonra.", "calistirma", sonra)).durum).toBe("bekliyor");
  });
});

/** Çalıştırıcı + sohbet; sahte Claude, SAHTE_KOMUT'u gerçek `ajans` komutuyla kendi ortamında çalıştırır. */
async function kur() {
  const c = new Calistirici(y, dogrulayici, { log: () => {}, warn: () => {}, error: () => {} });
  const s = new Sohbetler(y, dogrulayici);
  const app = sunucuKur(c, dogrulayici, s);
  await app.listen({ host: "127.0.0.1", port: 0 });
  kapat.push(() => c.durdur(), () => app.close());
  const adres = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
  vi.stubEnv("CALISTIRICI_ADRESI", adres);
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

describe("şef: kullanıcının sözüyle doğrudan, kendi fikriyle öneri", () => {
  it("kullanıcı isterse hemen uygulanır ve sohbette çalıştırıcının işlemi olarak görünür", async () => {
    const { s, soyle } = await kur();
    const { sohbet_id: id } = await s.yeni();
    const r = await soyle(id, "Bundan sonra videoların sesi Ava olsun, lütfen.", "ayar-degistir", "seslendir.varsayilan_ses=ava", "--dayanak", "videoların sesi AVA olsun");
    expect(r.komut).toMatchObject({ tamam: true, uygulandi: true });
    expect(r.mesajlar.find((m) => m.tur === "islem")).toMatchObject({ metin: "Ses: Emma → Ava", veri: { degisiklikler: [{ anahtar: "seslendir.varsayilan_ses" }] } });
    expect(oku(y.ayarlarDosyasi).seslendir.varsayilan_ses).toBe("ava");
    semayaUygun("sohbet-mesaji", join(y.veriKlasoru, "sohbetler", id, "mesajlar.jsonl"));
    expect((await s.oku(id)).mesaj_sayisi).toBe((await s.mesajlar(id)).length);
  });

  it("kullanıcının söylemediği dayanak reddedilir; şefin önerisi uygulanmaz, onayı bekler", async () => {
    const { c, s, soyle, app } = await kur();
    const { sohbet_id: id } = await s.yeni();
    const uydurma = await soyle(id, "Onay bekleyen video var mı?", "ayar-degistir", "seslendir.varsayilan_ses=ava", "--dayanak", "sesi Ava yap");
    expect(uydurma.komut).toMatchObject({ tamam: false, kod: "DAYANAK_YOK" });
    expect((await soyle(id, "Peki.", "ayar-degistir", "seslendir.varsayilan_ses=ava")).komut).toMatchObject({ tamam: false, kod: "DAYANAK_YOK" });

    const o = await soyle(id, "Başka?", "ayar-degistir", "seslendir.varsayilan_ses=ava", "--oneri", "Ava daha akıcı.");
    expect(o.komut).toMatchObject({ tamam: true, uygulandi: false });
    expect(oku(y.ayarlarDosyasi).seslendir.varsayilan_ses).toBe("emma");
    const [bekleyen] = await c.ayarYonetimi.oneriler();
    expect(bekleyen).toMatchObject({ kaynak: "sohbet", gerekce: "Ava daha akıcı.", durum: "bekliyor" });
    expect((await app.inject({ method: "POST", url: `/oneriler/${bekleyen.oneri_id}/karar`, payload: { karar: "onay" } })).statusCode).toBe(200);
    expect(oku(y.ayarlarDosyasi).seslendir.varsayilan_ses).toBe("ava");
  });

  it("konuşma dışında (üretim, uydurma yetki) değişiklik öneri olur, çalıştırma başlatılamaz", async () => {
    const { s, app } = await kur();
    const { sohbet_id } = await s.yeni();
    const gonder = (url: string, payload: object) => app.inject({ method: "POST", url, payload });
    const d = await gonder("/sef/ayar-degistir", { sohbet_id, yetki: "uydurma", degisiklikler: { "kurgu.fon_muzigi": "az" }, dayanak: "müzik azalsın" });
    expect(d.statusCode).toBe(202);
    expect(d.json().uygulandi).toBe(false);
    expect(oku(y.ayarlarDosyasi).kurgu).toBeUndefined();
    const c = await gonder("/sef/calistir", { tur: "icerik", dayanak: "video üret" });
    expect([c.statusCode, c.json().kod]).toEqual([403, "YALNIZCA_SOHBET"]);
  });

  it("\"yarın 4 video olsun, hafta sonu 12'de paylaş\": üretim ve paylaşım takvimi sohbetten değişir, plan gösterir", async () => {
    const { s, app, soyle } = await kur();
    const { sohbet_id: id } = await s.yeni();
    const istek = "Yarın 4 video olsun: 10, 13, 16 ve 20'de. Hafta sonu da 12'de paylaşılsın.";
    const r = await soyle(id, istek, "ayar-degistir", "uretim.yarin=10:00,13:00,16:00,20:00", "yayin.hafta_sonu=12:00", "--dayanak", "Yarın 4 video olsun");
    expect(r.komut).toMatchObject({ tamam: true, uygulandi: true });
    expect(r.mesajlar.find((m) => m.tur === "islem")!.metin).toMatch(/^Üretim saatleri \(.+\): her zamanki \(09:00, 14:30, 20:00\) → 10:00, 13:00, 16:00, 20:00 · Paylaşım saatleri \(hafta sonu\): yok → 12:00$/);
    const yarin = new Date();
    yarin.setDate(yarin.getDate() + 1);
    expect(Object.keys(oku(join(y.veriKlasoru, "uretim-takvimi.json")).gunler)).toEqual([yerelTarih(yarin)]);
    semayaUygun("uretim-takvimi", join(y.veriKlasoru, "uretim-takvimi.json"));
    semayaUygun("yayin-takvimi", join(y.veriKlasoru, "yayin-takvimi.json"));

    const ayarlar = (await app.inject({ method: "GET", url: "/sef/ayarlar" })).json();
    expect(ayarlar.takvim.uretim.ozel_gunler).toEqual({ [yerelTarih(yarin)]: ["10:00", "13:00", "16:00", "20:00"] });
    expect(ayarlar.takvim.anahtarlar.length).toBeGreaterThan(5);
    const plan = await app.inject({ method: "GET", url: "/uretim-plani" });
    expect(dogrulayici.dogrula("uretim-plani", plan.json())).toBeNull();
    expect((await app.inject({ method: "POST", url: "/n8n/uretim-takvimi/tetikle", payload: {} })).json()).toEqual({ tamam: true, baslatilan: [] });
  });

  it("tek videoya özel ayar: genel ayar değişmez, çalıştırmanın kendi ayar dosyası kullanılır", async () => {
    const n8n = (await import("fastify")).default();
    n8n.get("/healthz", async () => ({ status: "ok" }));
    await n8n.listen({ host: "127.0.0.1", port: 0 });
    kapat.push(() => n8n.close());
    y.n8nAdresi = `http://127.0.0.1:${(n8n.server.address() as { port: number }).port}`;
    const { s, c, soyle } = await kur();
    const { sohbet_id: id } = await s.yeni();
    const istek = "Bir video üret: sesi Ahmet, animasyon olsun ve tam opus çalışsın.";
    const r = await soyle(id, istek, "calistir", "icerik", "seslendir.varsayilan_ses=ahmet", "video_turu=animasyon", "ajan_modelleri.mimari=tam_opus", "--dayanak", istek, "--not", "Satürn'ün halkaları");
    expect(r.komut.tamam).toBe(true);
    expect(r.mesajlar.find((m) => m.tur === "islem")!.metin).toBe("Video üretimi başlatıldı (Ses: Ahmet · Video türü: Animasyon (3B) · Ajan modelleri: Tam Opus)");

    const klasor = join(kok, r.komut.calistirma_klasoru);
    for (let i = 0; i < 200 && oku(join(klasor, "durum.json")).durum === "calisiyor"; i++) await new Promise((x) => setTimeout(x, 50));
    semayaUygun("ayarlar", join(klasor, "ayarlar.json"));
    expect(oku(join(klasor, "ayarlar.json"))).toMatchObject({ video_turu: "animasyon", seslendir: { varsayilan_ses: "ahmet" }, ajan_modelleri: { mimari: "tam_opus" } });
    expect(oku(y.ayarlarDosyasi).seslendir.varsayilan_ses).toBe("emma");
    const olaylar = readFileSync(join(klasor, "olaylar.jsonl"), "utf8");
    expect(olaylar).toContain("Bu videoya özel: Ses: Ahmet");
    expect(olaylar).toContain("Ajan modelleri (Tam Opus)");
    expect(await c.yardimci.ayarDosyasi(r.komut.calistirma_id)).toBe(join(klasor, "ayarlar.json"));

    await expect(c.baslat({ tur: "icerik", ayarlar: { "wan_uret.mod": "sahte" } })).rejects.toMatchObject({ kod: "GECERSIZ_DEGER", http: 422 });
    await expect(c.baslat({ tur: "analiz", ayarlar: { video_turu: "gercek" } })).rejects.toMatchObject({ http: 422 });
    expect(existsSync(join(y.veriKlasoru, "calistirmalar"))).toBe(true);
  });

  it("\"bir video daha üret\": üretim sürerken şef işin sıraya alındığını ve önünde kaç iş olduğunu yazar", async () => {
    const n8n = (await import("fastify")).default();
    n8n.get("/healthz", async () => ({ status: "ok" }));
    await n8n.listen({ host: "127.0.0.1", port: 0 });
    kapat.push(() => n8n.close());
    y.n8nAdresi = `http://127.0.0.1:${(n8n.server.address() as { port: number }).port}`;
    vi.stubEnv("SAHTE_SENARYO", "asili"); // ilk üretim sürüp gitsin (şefle konuşma bundan etkilenmez)
    const { s, c, soyle } = await kur();
    const ilk = await c.baslat({ tur: "icerik" });
    expect(ilk.sira).toBe(0);
    const { sohbet_id: id } = await s.yeni();
    const istek = "Bir video daha üret, kara delikler hakkında.";
    const r = await soyle(id, istek, "calistir", "icerik", "--dayanak", istek, "--not", "Kara delikler");
    expect(r.komut).toMatchObject({ tamam: true, sira: 1 });
    expect(r.mesajlar.find((m) => m.tur === "islem")!.metin).toBe("Video üretimi sıraya alındı (önünde 1 iş var)");
    const k = await c.kuyrukDurumu();
    expect(k.ogeler.map((o) => [o.durum, o.not ?? null])).toEqual([["calisiyor", null], ["sirada", "Kara delikler"]]);
  });

  it("Claude kullanım sınırı doluyken şef işin sıraya alındığını ve ne zaman başlayacağını yazar", async () => {
    const n8n = (await import("fastify")).default();
    n8n.get("/healthz", async () => ({ status: "ok" }));
    await n8n.listen({ host: "127.0.0.1", port: 0 });
    kapat.push(() => n8n.close());
    y.n8nAdresi = `http://127.0.0.1:${(n8n.server.address() as { port: number }).port}`;
    vi.stubEnv("SAHTE_SENARYO", "sinir");
    vi.stubEnv("SAHTE_SINIR_ACILIS", String(Math.floor(Date.now() / 1000) + 3600));
    const { s, c, soyle } = await kur();
    const ilk = await c.baslat({ tur: "icerik" });
    const durum = () => oku(join(y.veriKlasoru, "calistirmalar", ilk.calistirma_id, "durum.json"));
    for (let i = 0; i < 200 && durum().durum !== "hata"; i++) await new Promise((x) => setTimeout(x, 50));
    expect(durum().hata.kod).toBe("CLAUDE_SINIRI");
    const { sohbet_id: id } = await s.yeni();
    const istek = "Bir video daha üret.";
    const r = await soyle(id, istek, "calistir", "icerik", "--dayanak", istek);
    expect(r.komut.en_erken_baslama).toBeTruthy();
    // Önünde sınırı bekleyen yeniden deneme var.
    expect(r.mesajlar.find((m) => m.tur === "islem")!.metin).toMatch(/^Video üretimi sıraya alındı \(önünde 1 iş var; Claude kullanım sınırı dolu, (yarın )?\d{2}:\d{2}'(de|da|te|ta) başlar\)$/);
  });
});
