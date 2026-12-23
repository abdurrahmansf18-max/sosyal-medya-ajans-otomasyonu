import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { Calistirici } from "../src/calistirici.js";
import type { CalistirmaDurumu } from "../src/durum.js";
import { Dogrulayici } from "../src/sema.js";
import { sunucuKur } from "../src/sunucu.js";
import { sonrakiSaatler, vadesiGelenSaat, yayinSorunu, type YayinTakvimi } from "../src/yayin-takvimi.js";

const BURASI = dirname(fileURLToPath(import.meta.url));
const SOZLESME = process.env.SOZLESME_KLASORU ?? resolve(BURASI, "../../sozlesme");
/** Ekibin varsayılan içerik alanı kartı (ajans/alanlar/bilim.json); çalıştırıcı her içerik çalıştırmasında okur. */
const ALANLAR = process.env.ALANLAR_KLASORU ?? resolve(SOZLESME, "../ajans/alanlar");
const DK = 60_000;
const SAAT = 60 * DK;
const BOS = { pazartesi: [], sali: [], carsamba: [], persembe: [], cuma: [], cumartesi: [], pazar: [] };
const yerel = (gun: number, saat = 0, dk = 0) => new Date(2026, 11, gun, saat, dk); // Aralık 2026; 7'si pazartesi
const takvim = (gunler: Partial<YayinTakvimi["gunler"]>, ek: Partial<YayinTakvimi> = {}): YayinTakvimi => ({
  etkin: true, gunler: { ...BOS, ...gunler }, guncelleme_zamani: yerel(1).toISOString(), ...ek,
});
const oku = (d: string) => JSON.parse(readFileSync(d, "utf8"));

const kapatilacaklar: (() => Promise<unknown> | void)[] = [];
afterEach(async () => {
  for (const k of kapatilacaklar.splice(0)) await k();
});

describe("takvim saatleri", () => {
  const t = takvim({ pazartesi: ["18:30", "09:00"], carsamba: ["12:00"] });

  it("gelmiş saati bir kez verir; tolerans (3 saat) geçince vermez", () => {
    expect(vadesiGelenSaat(t, yerel(7, 18, 29), yerel(7, 9))).toBeUndefined();
    expect(vadesiGelenSaat(t, yerel(7, 18, 30))).toEqual(yerel(7, 18, 30));
    expect(vadesiGelenSaat(t, yerel(7, 18, 31), yerel(7, 18, 30))).toBeUndefined();
    expect(vadesiGelenSaat(t, yerel(7, 21, 30))).toEqual(yerel(7, 18, 30));
    expect(vadesiGelenSaat(t, yerel(7, 21, 31))).toBeUndefined();
  });

  it("gece yarısını aşan gecikmede önceki günün saati bulunur", () => {
    expect(vadesiGelenSaat(takvim({ pazartesi: ["23:30"] }), yerel(8, 1, 0))).toEqual(yerel(7, 23, 30));
  });

  it("kapalıyken ve takvim kaydedilmeden önceki saatler için paylaşım yok", () => {
    expect(vadesiGelenSaat({ ...t, etkin: false }, yerel(7, 18, 30))).toBeUndefined();
    expect(vadesiGelenSaat({ ...t, guncelleme_zamani: yerel(7, 18, 45).toISOString() }, yerel(7, 19))).toBeUndefined();
  });

  it("sonraki saatler gün ve saat sırasıyla gelir", () => {
    expect(sonrakiSaatler(t, yerel(7, 9), 4)).toEqual([yerel(7, 18, 30), yerel(9, 12), yerel(14, 9), yerel(14, 18, 30)]);
    expect(sonrakiSaatler(takvim({}), yerel(7), 3)).toEqual([]);
  });
});

describe("yeniden deneme kuralı", () => {
  const yayin = (n: number, bas: Date, kod?: string): CalistirmaDurumu => ({
    calistirma_id: `2026-12-07-${n}`, tur: "yayin", video_id: "v", baslangic: bas.toISOString(), bitis: new Date(bas.getTime() + DK).toISOString(),
    durum: kod ? "hata" : "tamamlandi", adimlar: [], ...(kod ? { hata: { kod, mesaj: "m" } } : {}),
  });

  it("geçici hatada 5, 20, 60 dk sonra denenir; 4. başarısız denemeden sonra durur", () => {
    const d = [yayin(1, yerel(7, 9), "INSTAGRAM_HATASI")];
    expect(yayinSorunu(d)).toMatchObject({ deneme: 1, sonrakiDeneme: yerel(7, 9, 6) });
    d.push(yayin(2, yerel(7, 9, 6), "ARAC_ULASILAMIYOR"));
    expect(yayinSorunu(d)).toMatchObject({ deneme: 2, sonrakiDeneme: yerel(7, 9, 27) });
    d.push(yayin(3, yerel(7, 9, 27), "INSTAGRAM_HATASI"));
    expect(yayinSorunu(d)).toMatchObject({ deneme: 3, sonrakiDeneme: yerel(7, 10, 28) });
    d.push(yayin(4, yerel(7, 10, 28), "INSTAGRAM_HATASI"));
    expect(yayinSorunu(d)?.deneme).toBe(4);
    expect(yayinSorunu(d)?.sonrakiDeneme).toBeUndefined();
  });

  it("kalıcı hata denenmez; paylaşım sınırı en az 3 saat bekler; kullanıcının durdurduğu yayın sorun sayılmaz", () => {
    const kalici = yayinSorunu([yayin(1, yerel(7, 9), "ANAHTAR_YOK")]);
    expect(kalici?.deneme).toBe(1);
    expect(kalici?.sonrakiDeneme).toBeUndefined();
    expect(yayinSorunu([yayin(1, yerel(7, 9), "PAYLASIM_SINIRI")])?.sonrakiDeneme).toEqual(yerel(7, 12, 1));
    expect(yayinSorunu([yayin(1, yerel(7, 9), "INSTAGRAM_HATASI"), yayin(2, yerel(7, 9, 6), "KULLANICI_IPTAL")])).toBeUndefined();
    expect(yayinSorunu([yayin(1, yerel(7, 9), "INSTAGRAM_HATASI"), yayin(2, yerel(7, 9, 6))])).toBeUndefined();
  });

  it("bir günden uzun aradan sonraki hata yeni bir zincirdir", () => {
    expect(yayinSorunu([yayin(1, yerel(5, 9), "INSTAGRAM_HATASI"), yayin(2, yerel(7, 9), "INSTAGRAM_HATASI")])?.deneme).toBe(1);
  });
});

/** Yayın akışını taklit eden n8n: `hata` boşsa kaydı yayınlandı yapar, doluysa akış o hatayla biter. */
async function kur(videolar: Record<string, { durum: string; karar?: Date; icerik_alani?: string }>) {
  const kok = mkdtempSync(join(tmpdir(), "yayin-takvimi-"));
  cpSync(ALANLAR, join(kok, "alanlar"), { recursive: true });
  mkdirSync(join(kok, "veri"));
  const liste = join(kok, "veri", "onay-listesi.json");
  const kayit = (video_id: string, durum: string, karar?: Date, icerik_alani?: string) => ({
    video_id, calistirma_klasoru: `veri/calistirmalar/${video_id.slice(2)}`, video_dosyasi: "son-video.mp4", baslik: `Başlık ${video_id}`,
    aciklama_metni: "m", etiketler: [], durum, olusturma_zamani: yerel(1).toISOString(),
    ...(durum === "bekliyor" ? {} : { karar: { karar_veren: "kullanici", zaman: (karar ?? yerel(2)).toISOString() } }),
    ...(durum === "yayin_hatasi" ? { hata: { kod: "INSTAGRAM_HATASI", mesaj: "kod 2" } } : {}),
    ...(icerik_alani ? { icerik_alani } : {}),
  });
  writeFileSync(liste, JSON.stringify({ videolar: Object.entries(videolar).map(([id, v]) => kayit(id, v.durum, v.karar, v.icerik_alani)) }));

  const n8n = Fastify();
  const durum = { hata: undefined as { kod: string; mesaj: string } | undefined, bekle: false, yayinlar: [] as string[] };
  n8n.get("/healthz", async () => ({ status: "ok" }));
  n8n.post("/webhook/yayin", async (istek) => {
    const g: any = istek.body;
    durum.yayinlar.push(g.video_id);
    if (!durum.bekle) {
      setTimeout(async () => {
        const l = oku(liste);
        const v = l.videolar.find((x: any) => x.video_id === g.video_id);
        if (durum.hata) Object.assign(v, { durum: "yayin_hatasi", hata: durum.hata });
        else {
          Object.assign(v, { durum: "yayinlandi", yayin: { medya_id: "1", zaman: yerel(7).toISOString() } });
          delete v.hata;
        }
        writeFileSync(liste, JSON.stringify(l));
        await fetch(`${g.orkestrator}/n8n/akis-sonucu`, {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ akis_is_id: g.akis_is_id, ...(durum.hata ? { durum: "hata", hata: durum.hata } : { durum: "tamamlandi", sonuc: {} }) }),
        });
      }, 10);
    }
    return { akis_is_id: g.akis_is_id, yurutme_id: String(durum.yayinlar.length) };
  });
  await n8n.listen({ host: "127.0.0.1", port: 0 });

  const dogrulayici = new Dogrulayici(join(SOZLESME, "semalar"));
  const c = new Calistirici({
    port: 0, ajansKlasoru: kok, veriKlasoru: join(kok, "veri"), ayarlarDosyasi: join(kok, "ayarlar.json"), sozlesmeKlasoru: SOZLESME,
    izinDosyasi: join(kok, "settings.json"), claudeKomutu: join(BURASI, "sahte-claude.mjs"), claudeModeli: "opus", izinModu: "dontAsk", enUzunSureDk: 5,
    n8nAdresi: `http://127.0.0.1:${(n8n.server.address() as any).port}`, n8nDenemeSayisi: 1, n8nDenemeAraligiMs: 10,
  }, dogrulayici, { log: () => {}, warn: () => {}, error: () => {} });
  const saat = { an: yerel(7, 9) };
  const app = sunucuKur(c, dogrulayici, undefined, () => saat.an);
  await app.listen({ host: "127.0.0.1", port: 0 });
  kapatilacaklar.push(() => c.durdur(), () => app.close(), () => n8n.close());
  const ayarlar = oku(join(SOZLESME, "ornekler", "ayarlar.json"));
  ayarlar.servisler.orkestrator = `http://127.0.0.1:${(app.server.address() as any).port}`;
  writeFileSync(join(kok, "ayarlar.json"), JSON.stringify(ayarlar));

  const tetikle = async () => {
    const y = (await app.inject({ method: "POST", url: "/n8n/yayin-takvimi/tetikle", payload: {} })).json();
    expect(dogrulayici.dogrula("yayin-tetikleme-yaniti", y)).toBeNull();
    return y.baslatilan as { video_id: string; calistirma_id: string; neden: string }[];
  };
  const plan = async () => {
    const p = (await app.inject({ url: "/yayin-plani" })).json();
    expect(dogrulayici.dogrula("yayin-plani", p)).toBeNull();
    return p;
  };
  const bitsin = async (id: string) => {
    for (let i = 0; i < 200; i++) {
      if ((await c.durumOku(id))?.durum !== "calisiyor" && !c.aktifVeyaSirada("yayin")) return;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error(`${id} bitmedi`);
  };
  /** Çalıştırmanın gerçek saatle yazılan zamanlarını testin saatine taşır. */
  const zamanla = (id: string, an: Date) => {
    const d = join(kok, "veri", "calistirmalar", id, "durum.json");
    writeFileSync(d, JSON.stringify({ ...oku(d), baslangic: an.toISOString(), bitis: an.toISOString() }));
  };
  const takvimYaz = (t: unknown) => writeFileSync(join(kok, "veri", "yayin-takvimi.json"), typeof t === "string" ? t : JSON.stringify(t));
  const video = (id: string) => oku(liste).videolar.find((v: any) => v.video_id === id);
  return { kok, c, app, durum, saat, tetikle, plan, bitsin, zamanla, takvimYaz, video };
}

describe("takvimle paylaşım", () => {
  it("yalnızca onaylı videolar, önce onaylanan önce, her saatte bir video; aynı saat iki kez işlenmez", async () => {
    const o = await kur({
      "v-2026-12-01-1": { durum: "bekliyor" },
      "v-2026-12-01-2": { durum: "reddedildi" },
      "v-2026-12-01-3": { durum: "onaylandi", karar: yerel(4) },
      "v-2026-12-01-4": { durum: "onaylandi", karar: yerel(3) },
      "v-2026-12-01-5": { durum: "yayinlandi" },
      "v-2026-12-01-6": { durum: "onaylandi", karar: yerel(7, 18, 35) },
    });
    o.takvimYaz(takvim({ pazartesi: ["18:30"], sali: ["12:00"], carsamba: ["12:00"] }));
    expect(await o.tetikle()).toEqual([]); // saat gelmedi
    expect((await o.plan()).sira.map((s: any) => [s.video_id, s.zaman])).toEqual([
      ["v-2026-12-01-4", yerel(7, 18, 30).toISOString().replace(".000", "")],
      ["v-2026-12-01-3", yerel(8, 12).toISOString().replace(".000", "")],
      ["v-2026-12-01-6", yerel(9, 12).toISOString().replace(".000", "")],
    ]);

    o.saat.an = yerel(7, 18, 30);
    const [ilk, ...diger] = (await Promise.all([o.tetikle(), o.tetikle(), o.tetikle()])).flat();
    expect(diger).toEqual([]);
    expect(ilk).toMatchObject({ video_id: "v-2026-12-01-4", neden: "takvim" });
    await o.bitsin(ilk.calistirma_id);
    expect(o.video("v-2026-12-01-4").durum).toBe("yayinlandi");
    expect(readFileSync(join(o.kok, "veri/calistirmalar", ilk.calistirma_id, "olaylar.jsonl"), "utf8")).toContain("Paylaşım takvimi (18:30).");
    o.saat.an = yerel(7, 18, 31);
    expect(await o.tetikle()).toEqual([]);

    o.saat.an = yerel(8, 12);
    const [ikinci] = await o.tetikle();
    expect(ikinci.video_id).toBe("v-2026-12-01-3");
    await o.bitsin(ikinci.calistirma_id);
    expect(o.durum.yayinlar).toEqual(["v-2026-12-01-4", "v-2026-12-01-3"]);
  });

  it("bağlı hesabı olmayan içerik alanının onaylı videosu sıraya ve sorunlara girmez, paylaşılmaz", async () => {
    const o = await kur({
      "v-2026-12-01-1": { durum: "onaylandi", karar: yerel(3), icerik_alani: "yemek-tarifleri" },
      "v-2026-12-01-2": { durum: "yayin_hatasi", karar: yerel(3), icerik_alani: "yemek-tarifleri" },
      "v-2026-12-01-3": { durum: "onaylandi", karar: yerel(4), icerik_alani: "bilim" },
    });
    o.takvimYaz(takvim({ pazartesi: ["18:30"], sali: ["12:00"] }));
    const p = await o.plan();
    expect(p.sira.map((s: any) => s.video_id)).toEqual(["v-2026-12-01-3"]);
    expect(p.sorunlar).toEqual([]);
    o.saat.an = yerel(7, 18, 30);
    const [ilk] = await o.tetikle();
    expect(ilk.video_id).toBe("v-2026-12-01-3");
    await o.bitsin(ilk.calistirma_id);
    o.saat.an = yerel(8, 12);
    expect(await o.tetikle()).toEqual([]);
    expect(o.durum.yayinlar).toEqual(["v-2026-12-01-3"]);
  });

  it("saat geldikten sonra onaylanan video bir sonraki saate kalır", async () => {
    const o = await kur({ "v-2026-12-01-1": { durum: "onaylandi", karar: yerel(7, 18, 31) } });
    o.takvimYaz(takvim({ pazartesi: ["18:30"], sali: ["09:00"] }));
    o.saat.an = yerel(7, 18, 32);
    expect(await o.tetikle()).toEqual([]);
    o.saat.an = yerel(8, 9);
    expect(await o.tetikle()).toHaveLength(1);
  });

  it("takvim yoksa, kapalıysa veya bozuksa hiçbir şey paylaşılmaz; bozuk takvim planda bildirilir", async () => {
    const o = await kur({ "v-2026-12-01-1": { durum: "onaylandi" } });
    o.saat.an = yerel(7, 18, 30);
    expect(await o.tetikle()).toEqual([]);
    expect(await o.plan()).toMatchObject({ etkin: false, sira: [{ video_id: "v-2026-12-01-1" }] });
    o.takvimYaz(takvim({ pazartesi: ["18:30"] }, { etkin: false }));
    expect(await o.tetikle()).toEqual([]);
    o.takvimYaz({ ...takvim({ pazartesi: ["25:99"] }) });
    expect(await o.tetikle()).toEqual([]);
    expect((await o.plan()).takvim_hatasi).toContain("şemaya uymuyor");
    o.takvimYaz(takvim({ pazartesi: ["18:30"] }));
    writeFileSync(join(o.kok, "veri/yayin-takvimi-durumu.json"), "{bozuk");
    expect(await o.tetikle()).toEqual([]);
    expect(o.durum.yayinlar).toEqual([]);
  });

  it("n8n 5 dakikadır tetiklemediyse plan zamanlayıcının çalışmadığını bildirir", async () => {
    const o = await kur({});
    expect((await o.plan()).zamanlayici_calisiyor).toBe(true);
    o.saat.an = yerel(7, 9, 6);
    expect((await o.plan()).zamanlayici_calisiyor).toBe(false);
    await o.tetikle();
    expect((await o.plan()).zamanlayici_calisiyor).toBe(true);
  });
});

describe("başarısız paylaşım", () => {
  it("takvim kapalı olsa da yeniden denenir ve başarılı olunca sorun kalkar", async () => {
    const o = await kur({ "v-2026-12-01-1": { durum: "onaylandi" } });
    o.durum.hata = { kod: "INSTAGRAM_HATASI", mesaj: "kod 2" };
    const ilk = (await o.app.inject({ method: "POST", url: "/calistir", payload: { tur: "yayin", video_id: "v-2026-12-01-1" } })).json();
    await o.bitsin(ilk.calistirma_id);
    o.zamanla(ilk.calistirma_id, yerel(7, 9));
    expect((await o.plan())).toMatchObject({
      sira: [],
      sorunlar: [{ video_id: "v-2026-12-01-1", kod: "INSTAGRAM_HATASI", deneme: 1, azami_deneme: 4, sonraki_deneme: yerel(7, 9, 5).toISOString().replace(".000", "") }],
    });
    o.saat.an = yerel(7, 9, 4);
    expect(await o.tetikle()).toEqual([]);
    o.saat.an = yerel(7, 9, 5);
    o.durum.hata = undefined;
    const [d] = await o.tetikle();
    expect(d).toMatchObject({ video_id: "v-2026-12-01-1", neden: "yeniden_deneme" });
    await o.bitsin(d.calistirma_id);
    expect((await o.plan()).sorunlar).toEqual([]);
    expect(o.video("v-2026-12-01-1").durum).toBe("yayinlandi");
  });

  it("bir günden eski hata kendiliğinden denenmez, yalnızca bildirilir", async () => {
    const o = await kur({ "v-2026-12-01-1": { durum: "yayin_hatasi" } });
    o.durum.hata = { kod: "INSTAGRAM_HATASI", mesaj: "kod 2" };
    const ilk = (await o.app.inject({ method: "POST", url: "/calistir", payload: { tur: "yayin", video_id: "v-2026-12-01-1" } })).json();
    await o.bitsin(ilk.calistirma_id);
    o.zamanla(ilk.calistirma_id, yerel(5, 9));
    expect(await o.tetikle()).toEqual([]);
    const [s] = (await o.plan()).sorunlar;
    expect(s).toMatchObject({ deneme: 1 });
    expect(s.sonraki_deneme).toBeUndefined();
  });

  it("kullanıcı aynı anda elle yayınlarsa ikinci yayın başlamaz", async () => {
    const o = await kur({ "v-2026-12-01-1": { durum: "onaylandi" } });
    o.takvimYaz(takvim({ pazartesi: ["18:30"] }));
    o.saat.an = yerel(7, 18, 30);
    const elle = () => o.app.inject({ method: "POST", url: "/calistir", payload: { tur: "yayin", video_id: "v-2026-12-01-1" } });
    const [a, b, t] = await Promise.all([elle(), elle(), o.tetikle()]);
    expect([a.statusCode, b.statusCode].filter((k) => k === 202).length + t.length).toBe(1);
    await new Promise((r) => setTimeout(r, 200));
    expect(o.durum.yayinlar).toHaveLength(1);
  });
});

describe("yayın şeridi", () => {
  it("yayın, süren içerik üretimini beklemez; ikinci yayın birincisini bekler", async () => {
    process.env.SAHTE_BEKLEME_MS = "60000";
    kapatilacaklar.push(() => void delete process.env.SAHTE_BEKLEME_MS);
    const o = await kur({ "v-2026-12-01-1": { durum: "onaylandi" }, "v-2026-12-01-2": { durum: "onaylandi" } });
    o.durum.bekle = true;
    const { calistirma_id: icerik } = await o.c.baslat({ tur: "icerik" });
    await o.c.baslat({ tur: "yayin", video_id: "v-2026-12-01-1" });
    const { calistirma_id: ikinci } = await o.c.baslat({ tur: "yayin", video_id: "v-2026-12-01-2" });
    for (let i = 0; i < 100 && !o.durum.yayinlar.length; i++) await new Promise((r) => setTimeout(r, 20));
    await new Promise((r) => setTimeout(r, 200));
    expect(o.durum.yayinlar).toEqual(["v-2026-12-01-1"]);
    expect((await o.c.durumOku(icerik))?.durum).toBe("calisiyor");
    expect(readFileSync(join(o.kok, "veri/calistirmalar", ikinci, "olaylar.jsonl"), "utf8")).toContain("sırada bekliyor");
    expect(await o.c.iptalEt(icerik)).toMatchObject({ hata: { kod: "KULLANICI_IPTAL" } });
    expect(o.c.yayinAktifVeyaSirada("v-2026-12-01-1")).toBe(true); // yalnızca içerik durdu
  });
});
