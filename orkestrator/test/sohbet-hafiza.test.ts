import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { simdi } from "../src/dosya.js";
import { Dogrulayici } from "../src/sema.js";
import { hafizayaYaziyor, kaydettiginiSoyluyor, Sohbetler, type Sohbet } from "../src/sohbet.js";
import { sunucuKur } from "../src/sunucu.js";
import { Calistirici } from "../src/calistirici.js";
import type { Yapilandirma } from "../src/yapilandirma.js";

const BURASI = dirname(fileURLToPath(import.meta.url));
const SOZLESME = process.env.SOZLESME_KLASORU ?? resolve(BURASI, "../../sozlesme");
/** Ekibin varsayılan içerik alanı kartı (ajans/alanlar/bilim.json); çalıştırıcı her içerik çalıştırmasında okur. */
const ALANLAR = process.env.ALANLAR_KLASORU ?? resolve(SOZLESME, "../ajans/alanlar");
const SABLON = process.env.HAFIZA_SABLONU ?? resolve(BURASI, "../../ajans/hafiza-sablonu");
const dogrulayici = new Dogrulayici(join(SOZLESME, "semalar"));

function kur() {
  const kok = mkdtempSync(join(tmpdir(), "sohbet-hafiza-"));
  cpSync(ALANLAR, join(kok, "alanlar"), { recursive: true });
  const y: Yapilandirma = {
    port: 0, ajansKlasoru: kok, veriKlasoru: join(kok, "veri"), ayarlarDosyasi: join(kok, "ayarlar.json"),
    sozlesmeKlasoru: SOZLESME, izinDosyasi: join(kok, "settings.json"), claudeKomutu: join(BURASI, "sahte-claude.mjs"), claudeModeli: "opus",
    izinModu: "dontAsk", enUzunSureDk: 5, n8nAdresi: "http://127.0.0.1:9", n8nDenemeSayisi: 1, n8nDenemeAraligiMs: 10,
  };
  const hafiza = join(y.veriKlasoru, "hafiza");
  mkdirSync(hafiza, { recursive: true });
  for (const d of ["hedefler.md", "kullanici-tercihleri.md", "ekip-talepleri.md"]) writeFileSync(join(hafiza, d), readFileSync(join(SABLON, d), "utf8"));
  return { y, s: new Sohbetler(y, dogrulayici), hafiza, argDosyasi: join(kok, "arg.json") };
}

async function bitenYanit(s: Sohbetler, id: string, n: number) {
  for (let i = 0; i < 200; i++) {
    const m = await s.mesajlar(id);
    if (m.filter((x) => x.tur === "bitti").length >= n && (await s.oku(id)).durum === "hazir") return m;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error("yanıt gelmedi");
}

/** sohbet.json'u elle değiştirir (ör. son mesajı geçmişe almak için). */
function sohbetiDegistir(y: Yapilandirma, id: string, degisim: Partial<Sohbet>) {
  const yol = join(y.veriKlasoru, "sohbetler", id, "sohbet.json");
  writeFileSync(yol, JSON.stringify({ ...JSON.parse(readFileSync(yol, "utf8")), ...degisim }));
}

/** Satır sayısı sohbet.json'daki mesaj_sayisi ile tutarlı mı? */
function sayiTutarli(y: Yapilandirma, id: string) {
  const satir = readFileSync(join(y.veriKlasoru, "sohbetler", id, "mesajlar.jsonl"), "utf8").trim().split("\n").length;
  expect(JSON.parse(readFileSync(join(y.veriKlasoru, "sohbetler", id, "sohbet.json"), "utf8")).mesaj_sayisi).toBe(satir);
}

const istemi = (argDosyasi: string) => {
  const { argv } = JSON.parse(readFileSync(argDosyasi, "utf8"));
  return argv[argv.indexOf("-p") + 1] as string;
};

const ORTAM = ["SAHTE_HAFIZA", "SAHTE_SEF_METNI", "SAHTE_SENARYO", "SAHTE_ARG_DOSYASI", "SAHTE_BEKLEME_MS"];
afterEach(() => {
  for (const a of ORTAM) delete process.env[a];
});

const TERCIH = "| 2026-12-23 | Fon müziği az olsun | konuşma: \"müzik az olsun\" | aktif | seslendirme, kurgu |";

describe("şefle konuşma ve hafıza", () => {
  it("şef hafızaya yazınca çalıştırıcı değişikliği konuşmaya yazar; oturum ayarı 90 gün", async () => {
    const { y, s, hafiza } = kur();
    const { sohbet_id: id } = await s.yeni();
    process.env.SAHTE_HAFIZA = JSON.stringify({ yol: join(hafiza, "kullanici-tercihleri.md"), ek: TERCIH });
    await s.mesajGonder(id, "Bunu kaydet: müzik az olsun");
    const m = await bitenYanit(s, id, 1);
    const islem = m.find((x) => x.tur === "islem")!;
    expect(islem.metin).toBe("Hafızaya kaydedildi: Tercih eklendi: «Fon müziği az olsun»");
    expect(islem.veri).toEqual({ hafiza: ["Tercih eklendi: «Fon müziği az olsun»"] });
    expect(m.at(-1)!.tur).toBe("bitti");
    expect(m.some((x) => x.tur === "uyari")).toBe(false);
    sayiTutarli(y, id);
    expect(JSON.parse(readFileSync(join(y.veriKlasoru, "sohbetler", ".claude", "settings.json"), "utf8"))).toEqual({ cleanupPeriodDays: 90 });
  });

  it("var olan oturum ayarına dokunulmaz", async () => {
    const { y, s } = kur();
    mkdirSync(join(y.veriKlasoru, "sohbetler", ".claude"), { recursive: true });
    writeFileSync(join(y.veriKlasoru, "sohbetler", ".claude", "settings.json"), '{"cleanupPeriodDays": 365}');
    const { sohbet_id: id } = await s.yeni();
    await s.mesajGonder(id, "Merhaba");
    await bitenYanit(s, id, 1);
    expect(readFileSync(join(y.veriKlasoru, "sohbetler", ".claude", "settings.json"), "utf8")).toBe('{"cleanupPeriodDays": 365}');
  });

  it("şef 'hafızaya ekledim' der ama hafıza değişmezse uyarı yazılır", async () => {
    const { y, s } = kur();
    const { sohbet_id: id } = await s.yeni();
    process.env.SAHTE_SEF_METNI = "Tamam, bunu hafızaya ekledim.";
    await s.mesajGonder(id, "Bunu kaydet: müzik az olsun");
    const m = await bitenYanit(s, id, 1);
    expect(m.find((x) => x.tur === "uyari")?.metin).toContain("hafıza dosyalarında bir değişiklik görünmüyor");
    expect(m.some((x) => x.tur === "islem")).toBe(false);
    sayiTutarli(y, id);
  });

  it("yeni konuşmanın ilk istemine hafıza özeti ve son konuşmaların özeti eklenir; süren oturumda eklenmez", async () => {
    const { y, s, hafiza, argDosyasi } = kur();
    const tercihler = join(hafiza, "kullanici-tercihleri.md");
    writeFileSync(tercihler, `${readFileSync(tercihler, "utf8").trimEnd()}\n${TERCIH}\n| 2026-12-23 | Sabah videoları kısa olsun | konuşma | doğrulanmamış | senaryo |\n`);
    const eski = (await s.yeni()).sohbet_id;
    sohbetiDegistir(y, eski, { ozet: "Ses Ava yapıldı; yarın 4 video istendi.", ozet_zamani: simdi(), baslik: "Ses ve saatler" });

    const { sohbet_id: id } = await s.yeni();
    process.env.SAHTE_ARG_DOSYASI = argDosyasi;
    await s.mesajGonder(id, "Merhaba");
    const m = await bitenYanit(s, id, 1);
    expect(m.find((x) => x.tur === "sef")!.metin).toContain("Hazır bağlam geldi.");
    const istem = istemi(argDosyasi);
    expect(istem.startsWith("Sohbet modu:")).toBe(true);
    expect(istem).toContain("--- Hazır bağlam (yeni konuşma;");
    expect(istem).toContain("Geçerli kullanıcı tercihleri:\n- Fon müziği az olsun");
    expect(istem).toContain("Kullanıcıya sorulacaklar (doğrulanmamış veya çelişkili; uygun anda sor):\n- Tercih: Sabah videoları kısa olsun (doğrulanmamış)");
    // Konuşma kimliği verilmez: şef yanıtında kullanıcıya yazmasın.
    expect(istem).toMatch(/- «Ses ve saatler» \(\d{4}-\d{2}-\d{2}\): Ses Ava yapıldı; yarın 4 video istendi\./);
    expect(istem).not.toContain(`${eski} (`);
    expect(istem).toContain("Yanıtına dosya yolu, dosya adı, kimlik (sohbet, çalıştırma, video) ve komut yazma");
    expect(istem.endsWith("Mesaj: Merhaba")).toBe(true);

    await s.mesajGonder(id, "Devam");
    await bitenYanit(s, id, 2);
    expect(istemi(argDosyasi)).not.toContain("Hazır bağlam");
  });

  it("oturum kaydı silinmişse konuşma yeni oturumda, özetinden ve son mesajlarından sürer", async () => {
    const { y, s, argDosyasi } = kur();
    const { sohbet_id: id } = await s.yeni();
    await s.mesajGonder(id, "Yarın 4 video olsun");
    await bitenYanit(s, id, 1);
    const ilk = await s.oku(id);
    rmSync(join(y.veriKlasoru, "sohbetler", ".claude", "sahte-oturumlar", `${ilk.oturum_id}.json`));
    sohbetiDegistir(y, id, { ozet: "Yarın için 4 video istendi.", ozet_zamani: simdi() });

    process.env.SAHTE_ARG_DOSYASI = argDosyasi;
    await s.mesajGonder(id, "Saatleri söyledin mi?");
    const m = await bitenYanit(s, id, 2);
    const yeni = m.slice(m.findIndex((x) => x.metin === "Saatleri söyledin mi?"));
    expect(yeni.map((x) => x.tur)).toEqual(["kullanici", "islem", "arac", "sef", "bitti"]);
    expect(yeni[1].metin).toContain("Önceki oturum kaydı bulunamadı");
    expect(yeni[3].metin).toContain("önceki mesaj sayısı: 0");
    const istem = istemi(argDosyasi);
    expect(istem).toContain("önceki oturum kaydı bulunamadı");
    expect(istem).toContain("Bu konuşmanın özeti: Yarın için 4 video istendi.");
    expect(istem).toContain("Bu konuşmanın son mesajları:\n- Kullanıcı: Yarın 4 video olsun\n- Şef: Sahte şef:");
    expect(istem).not.toContain("- Kullanıcı: Saatleri söyledin mi?");
    const son = await s.oku(id);
    expect(son.oturum_id).toBeTruthy();
    expect(son.oturum_id).not.toBe(ilk.oturum_id);
    sayiTutarli(y, id);

    // Yeni oturum sonraki mesajda sürer.
    await s.mesajGonder(id, "Tamam");
    const m2 = await bitenYanit(s, id, 3);
    expect(m2.at(-2)!.metin).toContain('önceki mesaj sayısı: 1 (ilk: "Saatleri söyledin mi?")');
  });

  it("kayıt turu: sessiz konuşmanın kopyasında atlanan isteği hafızaya işler, özeti saklar; konuşmanın oturumu değişmez", async () => {
    const { y, s, hafiza } = kur();
    const { sohbet_id: id } = await s.yeni();
    await s.mesajGonder(id, "Müzik az olsun");
    await bitenYanit(s, id, 1);
    const once = await s.oku(id);

    // Henüz 30 dakika geçmedi: aday yok.
    expect(await s.kayitTuruTetikle()).toEqual({});
    const sessiz = new Date(Date.now() - 40 * 60_000);
    sohbetiDegistir(y, id, { son_mesaj_zamani: simdi(sessiz) });
    process.env.SAHTE_HAFIZA = JSON.stringify({ yol: join(hafiza, "kullanici-tercihleri.md"), ek: TERCIH });
    expect(await s.kayitTuruTetikle()).toEqual({ baslatilan: id });
    await s.kayitBitti();

    const sonra = await s.oku(id);
    expect(sonra.oturum_id).toBe(once.oturum_id);
    expect(sonra.ozet).toBe('Sahte özet: 1 mesaj konuşuldu; ilk: "Müzik az olsun".');
    expect(sonra.ozet_zamani).toBe(sonra.son_mesaj_zamani);
    const m = await s.mesajlar(id);
    expect(m.at(-1)).toMatchObject({ tur: "islem", metin: "Kayıt turu: Hafızaya kaydedildi: Tercih eklendi: «Fon müziği az olsun»" });
    sayiTutarli(y, id);
    expect(readFileSync(join(y.veriKlasoru, "sohbetler", id, "kayit-turu-akisi.jsonl"), "utf8")).toContain("Sahte özet");

    // Yeni mesaj yoksa ikinci tur başlamaz (30 dakika sonra bile).
    sohbetiDegistir(y, id, { son_mesaj_zamani: simdi(sessiz), ozet_zamani: simdi(new Date(sessiz.getTime() + 1000)) });
    expect(await s.kayitTuruTetikle()).toEqual({});
    // 7 günden eski konuşmaya tur yapılmaz.
    sohbetiDegistir(y, id, { son_mesaj_zamani: simdi(new Date(Date.now() - 8 * 86_400_000)), ozet_zamani: undefined });
    expect(await s.kayitTuruTetikle()).toEqual({});
  });

  it("kayıt turu hafıza değişmezse yalnızca özeti yazar; başarısız tur hemen yeniden denenmez", async () => {
    const { y, s } = kur();
    const { sohbet_id: id } = await s.yeni();
    await s.mesajGonder(id, "Merhaba");
    await bitenYanit(s, id, 1);
    const sessiz = simdi(new Date(Date.now() - 40 * 60_000));
    sohbetiDegistir(y, id, { son_mesaj_zamani: sessiz });
    const satir = (await s.mesajlar(id)).length;

    process.env.SAHTE_SENARYO = "kayit-hata";
    expect(await s.kayitTuruTetikle()).toEqual({ baslatilan: id });
    await s.kayitBitti();
    expect((await s.oku(id)).ozet).toBeUndefined();
    expect(await s.kayitTuruTetikle()).toEqual({}); // bekleme süresi dolmadı

    delete process.env.SAHTE_SENARYO;
    const yeni = new Sohbetler(y, dogrulayici); // yeniden başlatılan çalıştırıcı yeniden dener
    expect(await yeni.kayitTuruTetikle()).toEqual({ baslatilan: id });
    await yeni.kayitBitti();
    const s2 = await yeni.oku(id);
    expect(s2.ozet).toContain("Sahte özet");
    expect(s2.son_mesaj_zamani).toBe(sessiz);
    expect((await yeni.mesajlar(id)).length).toBe(satir);
    sayiTutarli(y, id);
  });

  it("kayıt turu sürerken gelen mesaj turun bitmesini bekler; sohbet.json tutarlı kalır", async () => {
    const { y, s, hafiza } = kur();
    const { sohbet_id: id } = await s.yeni();
    await s.mesajGonder(id, "Merhaba");
    await bitenYanit(s, id, 1);
    sohbetiDegistir(y, id, { son_mesaj_zamani: simdi(new Date(Date.now() - 40 * 60_000)) });
    process.env.SAHTE_HAFIZA = JSON.stringify({ yol: join(hafiza, "kullanici-tercihleri.md"), ek: TERCIH });
    process.env.SAHTE_BEKLEME_MS = "300";
    expect(await s.kayitTuruTetikle()).toEqual({ baslatilan: id });
    expect(await s.kayitTuruTetikle()).toEqual({ suren: id });
    // Tur süreci başlayınca (ortamını almış olur) konuşmaya yeni mesaj gelir.
    const akis = join(y.veriKlasoru, "sohbetler", id, "kayit-turu-akisi.jsonl");
    for (let i = 0; i < 100 && !(existsSync(akis) && readFileSync(akis, "utf8").includes('"init"')); i++) await new Promise((r) => setTimeout(r, 10));
    delete process.env.SAHTE_HAFIZA;
    await s.mesajGonder(id, "Yeni bir şey soracağım");
    const m = await bitenYanit(s, id, 2);
    const turler = m.slice(m.findIndex((x) => x.metin === "Yeni bir şey soracağım")).map((x) => x.tur);
    expect(turler).toEqual(["kullanici", "islem", "islem", "arac", "sef", "bitti"]);
    expect(m.find((x) => x.metin.startsWith("Bu konuşmanın hafıza kaydı bitiyor"))).toBeTruthy();
    expect(m.find((x) => x.metin.startsWith("Kayıt turu: Hafızaya kaydedildi"))).toBeTruthy();
    const son = await s.oku(id);
    expect(son.durum).toBe("hazir");
    expect(son.ozet).toContain("Sahte özet");
    expect(Date.parse(son.son_mesaj_zamani!)).toBeGreaterThan(Date.parse(son.ozet_zamani!) - 1);
    sayiTutarli(y, id);
  });

  it("HTTP: POST /n8n/sohbet-kaydi/tetikle hemen döner", async () => {
    const { y, s } = kur();
    const app = sunucuKur(new Calistirici(y, dogrulayici), dogrulayici, s);
    const r = await app.inject({ method: "POST", url: "/n8n/sohbet-kaydi/tetikle" });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ tamam: true });
    await app.close();
  });

  it("hafızaya yazan araç ve 'kaydettim' sözü tanınır", () => {
    expect(hafizayaYaziyor("Edit", { file_path: "/app/veri/hafiza/hedefler.md" })).toBe(true);
    expect(hafizayaYaziyor("Write", { file_path: "/app/veri/ayarlar.json" })).toBe(false);
    expect(hafizayaYaziyor("Read", { file_path: "/app/veri/hafiza/hedefler.md" })).toBe(false);
    expect(hafizayaYaziyor("Bash", { command: "cat >> veri/hafiza/hedefler.md" })).toBe(true);
    expect(kaydettiginiSoyluyor("Not ettim, hafızaya yazdım.")).toBe(true);
    expect(kaydettiginiSoyluyor("Hafızaya kaydettim: sabah videoları kısa.")).toBe(true);
    expect(kaydettiginiSoyluyor("Hafızaya kaydetmedim, önce sorayım.")).toBe(false);
    expect(kaydettiginiSoyluyor("Sesi Ava olarak kaydettim.")).toBe(false);
    expect(existsSync(SABLON)).toBe(true);
  });
});
