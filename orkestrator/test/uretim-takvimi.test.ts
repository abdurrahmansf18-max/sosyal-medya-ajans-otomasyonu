import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { AyarYonetimi, farkMetni } from "../src/ayar-yonetimi.js";
import { CalistirmaHatasi, type Calistirici } from "../src/calistirici.js";
import { Dogrulayici } from "../src/sema.js";
import {
  gununSaatleri, sonrakiUretim, UretimTakvimcisi, vadesiGelenAnaliz, vadesiGelenUretim, VARSAYILAN_URETIM_TAKVIMI, type UretimTakvimi,
} from "../src/uretim-takvimi.js";
import type { Yapilandirma } from "../src/yapilandirma.js";

const BURASI = dirname(fileURLToPath(import.meta.url));
const SOZLESME = process.env.SOZLESME_KLASORU ?? resolve(BURASI, "../../sozlesme");
/** Ekibin varsayılan içerik alanı kartı (ajans/alanlar/bilim.json); çalıştırıcı her içerik çalıştırmasında okur. */
const ALANLAR = process.env.ALANLAR_KLASORU ?? resolve(SOZLESME, "../ajans/alanlar");
const dogrulayici = new Dogrulayici(join(SOZLESME, "semalar"));
const yerel = (gun: number, saat = 0, dk = 0) => new Date(2026, 11, gun, saat, dk); // Aralık 2026; 21'i pazartesi, 23'ü çarşamba
const oku = (d: string) => JSON.parse(readFileSync(d, "utf8"));
const takvim = (ek: Partial<UretimTakvimi> = {}): UretimTakvimi => ({
  ...structuredClone(VARSAYILAN_URETIM_TAKVIMI), guncelleme_zamani: yerel(1).toISOString(), ...ek,
});

describe("üretim saatleri", () => {
  it("günün saatleri: tarih > haftanın günü > her gün", () => {
    const t = takvim({ gunler: { "2026-12-23": [{ saat: "16:00" }, { saat: "10:00" }], carsamba: [{ saat: "12:00" }], pazar: [] } });
    expect(gununSaatleri(t, yerel(23)).map((s) => s.saat)).toEqual(["10:00", "16:00"]);
    expect(gununSaatleri(t, yerel(30)).map((s) => s.saat)).toEqual(["12:00"]);
    expect(gununSaatleri(t, yerel(27))).toEqual([]);
    expect(gununSaatleri(t, yerel(24)).map((s) => s.saat)).toEqual(["09:00", "14:30", "20:00"]);
  });

  it("gelmiş saati bir kez verir; tolerans (3 saat) içinde kaçanlardan yalnızca sonuncusu", () => {
    const t = takvim();
    expect(vadesiGelenUretim(t, yerel(23, 8, 59))).toBeUndefined();
    expect(vadesiGelenUretim(t, yerel(23, 9))?.zaman).toEqual(yerel(23, 9));
    expect(vadesiGelenUretim(t, yerel(23, 9, 1), yerel(23, 9))).toBeUndefined();
    expect(vadesiGelenUretim(t, yerel(23, 15), yerel(22, 20))?.zaman).toEqual(yerel(23, 14, 30));
    expect(vadesiGelenUretim(t, yerel(23, 17, 31), yerel(23, 9))).toBeUndefined();
    expect(vadesiGelenUretim(t, yerel(23, 22, 59), yerel(23, 14, 30))?.zaman).toEqual(yerel(23, 20));
    expect(vadesiGelenUretim(takvim({ gunluk: [{ saat: "23:30" }] }), yerel(24, 1))?.zaman).toEqual(yerel(23, 23, 30));
  });

  it("kapalıyken ve takvim kaydedilmeden önceki saatler için üretim yok", () => {
    expect(vadesiGelenUretim(takvim({ etkin: false }), yerel(23, 9))).toBeUndefined();
    expect(vadesiGelenUretim(takvim({ guncelleme_zamani: yerel(23, 9, 5).toISOString() }), yerel(23, 9, 10))).toBeUndefined();
  });

  it("analiz: son analizden bu yana aralık kadar gün geçince; analiz yoksa hiç", () => {
    const t = takvim();
    expect(vadesiGelenAnaliz(t, yerel(23, 9, 30), yerel(22, 9, 30))).toBeUndefined();
    expect(vadesiGelenAnaliz(t, yerel(23, 9, 30), yerel(21, 9, 30))).toEqual(yerel(23, 9, 30));
    expect(vadesiGelenAnaliz({ ...t, analiz: { saat: "09:30", gun_araligi: 1 } }, yerel(23, 9, 30), yerel(22, 9, 30))).toEqual(yerel(23, 9, 30));
    expect(vadesiGelenAnaliz({ ...t, analiz: undefined }, yerel(23, 9, 30))).toBeUndefined();
  });

  it("sıradaki saat boş günleri atlar", () => {
    const t = takvim({ gunler: { "2026-12-24": [], "2026-12-25": [{ saat: "11:00" }] } });
    expect(sonrakiUretim(t, yerel(23, 21))).toEqual(yerel(25, 11));
    expect(sonrakiUretim(takvim({ etkin: false }), yerel(23, 21))).toBeUndefined();
  });
});

/** Çalıştırıcının yalnızca takvimcinin kullandığı iki yöntemi. */
function sahteCalistirici() {
  const baslatilan: any[] = [];
  const c = {
    analizSuruyor: false,
    hata: undefined as string | undefined,
    baslatilan,
    async baslat(istek: any) {
      await new Promise((r) => setTimeout(r, 5));
      if (c.hata) throw new CalistirmaHatasi("GECERSIZ_DEGER", c.hata, 422);
      baslatilan.push(istek);
      return { calistirma_id: `2026-12-23-${baslatilan.length}` };
    },
    aktifVeyaSirada: (tur: string) => tur === "analiz" && c.analizSuruyor,
  };
  return c;
}

describe("takvimin tetiklenmesi", () => {
  let veri: string;
  let an: Date;
  beforeEach(() => {
    veri = join(mkdtempSync(join(tmpdir(), "uretim-takvimi-")), "veri");
    mkdirSync(veri);
  });
  const kur = (t?: UretimTakvimi) => {
    if (t) writeFileSync(join(veri, "uretim-takvimi.json"), JSON.stringify(t));
    const c = sahteCalistirici();
    return { c, u: new UretimTakvimcisi(c as unknown as Calistirici, veri, dogrulayici, () => an) };
  };

  it("ilk tetiklemede geriye dönük üretim yok; sonra her saat bir kez, saate özel ayar ve notla", async () => {
    const { c, u } = kur(takvim({ gunler: { "2026-12-23": [{ saat: "09:00" }, { saat: "13:00", ayarlar: { "seslendir.varsayilan_ses": "ava" }, not: "Kış konusu." }] } }));
    an = yerel(23, 9, 2);
    expect(await u.tetikle()).toEqual([]);
    expect(oku(join(veri, "uretim-takvimi-durumu.json")).icerik).toBe(yerel(23, 9, 2).toISOString().replace(".000", ""));
    an = yerel(23, 12, 59);
    expect(await u.tetikle()).toEqual([]);
    an = yerel(23, 13);
    const [a, b] = await Promise.all([u.tetikle(), u.tetikle()]);
    expect([...a, ...b]).toEqual([{ tur: "icerik", saat: "13:00", calistirma_id: "2026-12-23-1" }]);
    expect(c.baslatilan).toEqual([{ tur: "icerik", not: "Üretim takvimi (13:00). Kış konusu.", ayarlar: { "seslendir.varsayilan_ses": "ava" } }]);
    expect(dogrulayici.dogrula("uretim-takvimi-durumu", oku(join(veri, "uretim-takvimi-durumu.json")))).toBeNull();
  });

  it("analiz sürüyorsa ikincisi başlatılmaz; başlatılamayan saat planda hatasıyla görünür ve yinelenmez", async () => {
    const { c, u } = kur(takvim({ analiz: { saat: "09:30", gun_araligi: 1 } }));
    writeFileSync(join(veri, "uretim-takvimi-durumu.json"), JSON.stringify({ icerik: yerel(23, 9).toISOString(), analiz: yerel(22, 9, 30).toISOString(), baslatilanlar: [] }));
    c.analizSuruyor = true;
    an = yerel(23, 9, 30);
    expect(await u.tetikle()).toEqual([]);
    c.hata = "Ses için \"zeynep\" seçilemez.";
    an = yerel(23, 14, 30);
    expect(await u.tetikle()).toEqual([{ tur: "icerik", saat: "14:30", hata: c.hata }]);
    an = yerel(23, 14, 31);
    expect(await u.tetikle()).toEqual([]);

    const plan = await u.plan();
    expect(dogrulayici.dogrula("uretim-plani", plan)).toBeNull();
    expect(plan.bugun.map((s) => [s.saat, s.gecti, s.hata ?? s.calistirma_id ?? null])).toEqual([
      ["09:00", true, null], ["14:30", true, c.hata], ["20:00", false, null],
    ]);
    expect(plan).toMatchObject({ etkin: true, sonraki: yerel(23, 20).toISOString().replace(".000", ""), zamanlayici_calisiyor: true });
    expect(plan.analiz?.sonraki).toBe(yerel(24, 9, 30).toISOString().replace(".000", ""));
  });

  it("takvim dosyası bozuksa üretim başlamaz, plan nedenini söyler", async () => {
    const { c, u } = kur();
    writeFileSync(join(veri, "uretim-takvimi.json"), JSON.stringify({ etkin: "evet" }));
    an = yerel(23, 9);
    await expect(u.tetikle()).rejects.toThrow(/şemaya uymuyor/);
    expect(c.baslatilan).toEqual([]);
    expect((await u.plan()).takvim_hatasi).toMatch(/şemaya uymuyor/);
  });
});

describe("şef: üretim ve paylaşım saatlerini değiştirme", () => {
  let y: Yapilandirma;
  const an = yerel(23, 11);
  beforeEach(() => {
    const kok = mkdtempSync(join(tmpdir(), "takvim-ayar-"));
    cpSync(ALANLAR, join(kok, "alanlar"), { recursive: true });
    mkdirSync(join(kok, "veri"));
    y = { veriKlasoru: join(kok, "veri"), ayarlarDosyasi: join(kok, "ayarlar.json"), sozlesmeKlasoru: SOZLESME } as Yapilandirma;
    const ayar = oku(join(SOZLESME, "ornekler", "ayarlar.json"));
    Object.assign(ayar.seslendir, { saglayici: "edge-tts", varsayilan_ses: "emma" });
    writeFileSync(y.ayarlarDosyasi, JSON.stringify(ayar));
  });
  const uretimDosyasi = () => oku(join(y.veriKlasoru, "uretim-takvimi.json"));

  it("\"bugün 4 video, şu saatlerde\": o güne özel liste, geçmiş saat için uyarı, dosya şemaya uygun", async () => {
    const a = new AyarYonetimi(y, dogrulayici);
    const fark = await a.degistir({ "uretim.bugun": "10:00, 13:00,16.00,20:00" }, an);
    expect(farkMetni(fark)).toBe(
      "Üretim saatleri (23 Aralık Çarşamba): her zamanki (09:00, 14:30, 20:00) → 10:00, 13:00, 16:00, 20:00 (Bugün 10:00 geçti; o saatte üretim yapılmaz.)",
    );
    const t = uretimDosyasi();
    expect(t.gunler).toEqual({ "2026-12-23": [{ saat: "10:00" }, { saat: "13:00" }, { saat: "16:00" }, { saat: "20:00" }] });
    expect(t.gunluk).toEqual(VARSAYILAN_URETIM_TAKVIMI.gunluk);
    expect(dogrulayici.dogrula("uretim-takvimi", t)).toBeNull();
    expect(existsSync(join(y.veriKlasoru, "yayin-takvimi.json"))).toBe(false);
  });

  it("\"yarın 13:00'teki video Ava'nın sesiyle\": yalnızca o saate ayar; geçersiz değer ve olmayan saat reddedilir", async () => {
    const a = new AyarYonetimi(y, dogrulayici);
    await expect(a.degistir({ "uretim.yarin.13:00.seslendir.varsayilan_ses": "ava" }, an)).rejects.toMatchObject({ kod: "GECERSIZ_DEGER" });
    const fark = await a.degistir({ "uretim.yarin": "09:00,13:00,20:00", "uretim.yarin.13:00.seslendir.varsayilan_ses": "ava", "uretim.yarin.13:00.not": "Kış gündönümü" }, an);
    expect(fark.map((f) => f.ad)).toEqual(["Üretim saatleri (24 Aralık Perşembe)", "24 Aralık Perşembe 13:00 videosu: Ses", "24 Aralık Perşembe 13:00 videosu: Not"]);
    expect(uretimDosyasi().gunler["2026-12-24"][1]).toEqual({ saat: "13:00", ayarlar: { "seslendir.varsayilan_ses": "ava" }, not: "Kış gündönümü" });
    await expect(a.degistir({ "uretim.yarin.13:00.seslendir.varsayilan_ses": "zeynep" }, an)).rejects.toMatchObject({ kod: "GECERSIZ_DEGER" });
    await expect(a.degistir({ "uretim.yarin.13:00.servisler.kurgu": "http://x" }, an)).rejects.toMatchObject({ kod: "BILINMEYEN_AYAR" });
    // Günün saatleri değişince aynı saatin ayarı korunur; "varsayilan" günü her zamanki saatlere döndürür.
    await a.degistir({ "uretim.yarin": "13:00,18:00" }, an);
    expect(uretimDosyasi().gunler["2026-12-24"][0].ayarlar).toEqual({ "seslendir.varsayilan_ses": "ava" });
    await a.degistir({ "uretim.2026-12-24": "varsayilan" }, an);
    expect(uretimDosyasi().gunler).toEqual({});
  });

  it("her gün, otomatik üretim, analiz, geçmiş gün ve anlaşılmayan anahtar", async () => {
    const a = new AyarYonetimi(y, dogrulayici);
    const fark = await a.degistir({ "uretim.her_gun": "09:00,20:00", "uretim.analiz_araligi": "3", "uretim.pazar": "yok" }, an);
    expect(farkMetni(fark)).toBe(
      "Üretim saatleri (her gün): 09:00, 14:30, 20:00 → 09:00, 20:00 · Otomatik analiz: 09:30, 2 günde bir → 09:30, 3 günde bir · Üretim saatleri (Pazar günleri): her zamanki (09:00, 20:00) → yok",
    );
    expect(farkMetni(await a.degistir({ "uretim.otomatik": "kapali" }, an))).toBe("Otomatik üretim: Açık → Kapalı");
    expect((await a.degistir({ "uretim.bugun": "21:00" }, an))[0].uyari).toMatch(/Otomatik üretim kapalı/);
    for (const [k, d] of [["uretim.2026-12-20", "10:00"], ["uretim.her_gun", "25:00"], ["uretim.yarin_aksam", "10:00"], ["uretim.otomatik", "evet"], ["uretim.her_gun", Array.from({ length: 11 }, (_, i) => `1${i % 10}:0${i % 6}`).join(",")]]) {
      await expect(a.degistir({ [k]: d }, an)).rejects.toMatchObject({ kod: "GECERSIZ_DEGER" });
    }
    const takvim = await a.takvim(an);
    expect(takvim.uretim).toMatchObject({ otomatik: "Kapalı", her_gun: "09:00, 20:00", bugun: "21:00", analiz: "09:30, 3 günde bir" });
  });

  it("paylaşım saatleri: gün kümeleri, açmak için saat gerekir, paylaşım takvimi şemaya uygun", async () => {
    const a = new AyarYonetimi(y, dogrulayici);
    await expect(a.degistir({ "yayin.otomatik": "acik" }, an)).rejects.toMatchObject({ kod: "GECERSIZ_DEGER" });
    const fark = await a.degistir({ "yayin.hafta_ici": "18:30", "yayin.hafta_sonu": "12:00,20:00", "yayin.otomatik": "acik" }, an);
    expect(fark.map((f) => `${f.ad}: ${f.yeni}`)).toEqual(["Paylaşım saatleri (hafta içi): 18:30", "Paylaşım saatleri (hafta sonu): 12:00, 20:00", "Otomatik paylaşım: Açık"]);
    const t = oku(join(y.veriKlasoru, "yayin-takvimi.json"));
    expect(t).toMatchObject({ etkin: true, gunler: { pazartesi: ["18:30"], cuma: ["18:30"], cumartesi: ["12:00", "20:00"], pazar: ["12:00", "20:00"] } });
    expect(dogrulayici.dogrula("yayin-takvimi", t)).toBeNull();
    expect(farkMetni(await a.degistir({ "yayin.cuma": "yok" }, an))).toBe("Paylaşım saatleri (Cuma): 18:30 → yok");
  });

  it("öneri: bugün/yarın tarihe çevrilerek saklanır, onaylanınca o tarihe uygulanır", async () => {
    const a = new AyarYonetimi(y, dogrulayici);
    const o = await a.oner({ "uretim.yarin": "11:00" }, "Sabah videoları daha çok izleniyor.", "calistirma", an);
    expect(o.degisiklikler).toEqual({ "uretim.2026-12-24": "11:00" });
    expect(o.ozet[0]).not.toHaveProperty("uyari");
    expect(dogrulayici.dogrula("oneriler", oku(join(y.veriKlasoru, "oneriler.json")))).toBeNull();
    expect(existsSync(join(y.veriKlasoru, "uretim-takvimi.json"))).toBe(false);
    await a.oneriKarari(o.oneri_id, "onay", an);
    expect(uretimDosyasi().gunler).toEqual({ "2026-12-24": [{ saat: "11:00" }] });
  });
});
