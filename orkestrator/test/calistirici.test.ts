import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AkisCevirici, altAjanCiktisi, kabukSozcukleri } from "../src/akis.js";
import { Calistirici, gunlukVideoPlanla } from "../src/calistirici.js";
import { simdi as simdiIso } from "../src/dosya.js";
import { ilkDurum } from "../src/durum.js";
import { yeniCalistirma } from "../src/kimlik.js";
import { Dogrulayici } from "../src/sema.js";
import { sunucuKur } from "../src/sunucu.js";
import { claudeOrtam, yapilandirmaOku, type Yapilandirma } from "../src/yapilandirma.js";

const BURASI = dirname(fileURLToPath(import.meta.url));
const SAHTE_CLAUDE = join(BURASI, "sahte-claude.mjs");
const SOZLESME = process.env.SOZLESME_KLASORU ?? resolve(BURASI, "../../sozlesme");
/** Ekibin varsayılan içerik alanı kartı (ajans/alanlar/bilim.json); çalıştırıcı her içerik çalıştırmasında okur. */
const ALANLAR = process.env.ALANLAR_KLASORU ?? resolve(SOZLESME, "../ajans/alanlar");
const PYTHON = process.env.PYTHON ?? "python3";
const CLI = resolve(BURASI, "../dist/ajans-cli.js");
const sessiz = { log: () => {}, warn: () => {}, error: () => {} };

/** Sözleşmedeki "şemaya uygun" tanımı: dogrula.py çıkış kodu 0. */
function semayaUygun(sema: string, dosya: string): void {
  execFileSync(PYTHON, [join(SOZLESME, "dogrula.py"), sema, dosya], { stdio: "pipe" });
}

const kapatilacaklar: (() => Promise<unknown> | void)[] = [];
afterEach(async () => {
  for (const k of kapatilacaklar.splice(0)) await k();
  vi.unstubAllEnvs();
});

const oku = (d: string) => JSON.parse(readFileSync(d, "utf8"));
const post = (adres: string, yol: string, govde: unknown) =>
  fetch(`${adres}${yol}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(govde) })
    .then(async (r) => ({ kod: r.status, govde: (await r.json()) as any }));

type Davranis = (g: any, yurutmeId: string, kok: string) => Promise<unknown>;

/**
 * Akışları taklit eden sahte n8n: /healthz, POST /webhook/<akis>. Akış, gerçek n8n akışları gibi
 * çalıştırıcının /n8n uçlarını (defter, hazırlık, olay, sonuç) çağırır.
 */
const AKISLAR: Record<string, Davranis> = {
  async yayin(g) {
    const b = { calistirma_id: g.calistirma_id, akis: "yayin" };
    const o = g.orkestrator;
    await post(o, "/n8n/defter/adim", { ...b, adim: "yayin", durum: "calisiyor" });
    const h = (await post(o, "/n8n/hazirla/yayin", { ...b, video_id: g.video_id })).govde;
    if (!h.uygun) {
      const hata = { kod: "ONAY_YOK", mesaj: `${g.video_id} onaylı değil (${h.kayit_durumu}); yayın başlatılmadı.` };
      await post(o, "/n8n/defter/adim", { ...b, adim: "yayin", durum: "hata", hata });
      return post(o, "/n8n/akis-sonucu", { akis_is_id: g.akis_is_id, durum: "hata", hata });
    }
    const is = (await post(o, "/n8n/defter/istek-yaz", { ...b, arac: "instagram-yayinla", istek: { video_id: g.video_id } })).govde;
    await post(o, "/n8n/olay", { ...b, akis_is_id: g.akis_is_id, tur: "arac_cagrisi", adim: "yayin", mesaj: "Instagram'a yayın başlatıldı.", veri: { arac: is.arac, is_id: "is-1" } });
    await post(o, "/n8n/olay", { ...b, akis_is_id: g.akis_is_id, tur: "arac_sonucu", adim: "yayin", mesaj: "Yayınlandı (sahte).", veri: { arac: is.arac, is_id: "is-1", durum: "tamamlandi" } });
    await post(o, "/n8n/defter/adim", { ...b, adim: "yayin", durum: "tamamlandi" });
    return post(o, "/n8n/akis-sonucu", { akis_is_id: g.akis_is_id, durum: "tamamlandi", sonuc: { medya_id: `sahte-${g.video_id}` } });
  },
  async istatistik(g, _id, kok) {
    const b = { calistirma_id: g.calistirma_id, akis: "istatistik" };
    const o = g.orkestrator;
    await post(o, "/n8n/defter/adim", { ...b, adim: "analiz", durum: "calisiyor" });
    const h = (await post(o, "/n8n/hazirla/istatistik", b)).govde;
    if (h.uygun_sayisi === 0) {
      await post(o, "/n8n/defter/adim", { ...b, adim: "analiz", durum: "atlandi" });
      return post(o, "/n8n/akis-sonucu", { akis_is_id: g.akis_is_id, durum: "tamamlandi", sonuc: { atlandi: true } });
    }
    await post(o, "/n8n/defter/istek-yaz", { ...b, arac: "istatistik-al", istek: { medya_idleri: h.medya_idleri, cikti_dosyasi: h.cikti_dosyasi } });
    mkdirSync(join(kok, "veri", "istatistik"), { recursive: true });
    cpSync(join(SOZLESME, "ornekler", "istatistik.json"), join(kok, h.cikti_dosyasi));
    return post(o, "/n8n/akis-sonucu", { akis_is_id: g.akis_is_id, durum: "tamamlandi", sonuc: { istatistik_dosyasi: h.cikti_dosyasi } });
  },
  async "uretim-ve-kurgu"(g) {
    const b = { calistirma_id: g.calistirma_id, akis: "uretim-ve-kurgu" };
    const o = g.orkestrator;
    for (const adim of ["seslendirme", "uretim", "kurgu"]) {
      await post(o, "/n8n/defter/adim", { ...b, adim, durum: "calisiyor" });
      await new Promise((r) => setTimeout(r, 1200)); // izleyici her değişikliği görsün
      await post(o, "/n8n/defter/adim", { ...b, adim, durum: "tamamlandi" });
    }
    return post(o, "/n8n/akis-sonucu", { akis_is_id: g.akis_is_id, durum: "tamamlandi", sonuc: { son_video: "son-video.json" } });
  },
  /** Akış bir kutuda çöker; n8n'in hata akışı ("Akış hatası") yürütme kimliğiyle bildirir. */
  async cokme(g, yurutmeId) {
    return post(g.orkestrator, "/n8n/akis-sonucu", { yurutme_id: yurutmeId, durum: "hata", hata: { kod: "N8N_AKIS_HATASI", mesaj: "\"Aracı başlat\" kutusu hata verdi." } });
  },
};

async function sahteN8n(kok: string) {
  const app = Fastify();
  const gelen: any[] = [];
  const davranis: Record<string, Davranis> = { ...AKISLAR };
  let yurutme = 0;
  app.get("/healthz", async () => ({ status: "ok" }));
  app.post<{ Params: { akis: string } }>("/webhook/:akis", async (istek, yanit) => {
    const g: any = istek.body;
    gelen.push(g);
    const d = davranis[istek.params.akis];
    if (!d) return yanit.code(404).send({ code: 404, message: `The requested webhook "POST ${istek.params.akis}" is not registered.` });
    const id = String(++yurutme);
    setTimeout(() => void d(g, id, kok).catch((h) => console.error(h)), 20);
    return { akis_is_id: g.akis_is_id, yurutme_id: id };
  });
  await app.listen({ host: "127.0.0.1", port: 0 });
  kapatilacaklar.push(() => app.close());
  return { adres: `http://127.0.0.1:${(app.server.address() as { port: number }).port}`, gelen, davranis };
}

async function dinle(app: ReturnType<typeof sunucuKur>): Promise<string> {
  await app.listen({ host: "127.0.0.1", port: 0 });
  const adres = app.server.address();
  if (!adres || typeof adres === "string") throw new Error("adres yok");
  return `http://127.0.0.1:${adres.port}`;
}

async function kur(ek: Partial<Yapilandirma> = {}, secenek: { n8n?: boolean } = {}) {
  const kok = mkdtempSync(join(tmpdir(), "calistirici-"));
  cpSync(ALANLAR, join(kok, "alanlar"), { recursive: true });
  mkdirSync(join(kok, "veri"));
  const n8n = secenek.n8n === false ? undefined : await sahteN8n(kok);
  // Analiz çalıştırmasında yalnızca analiz ajanı başlatılır; tanımı buradan okunur.
  mkdirSync(join(kok, ".claude", "agents"), { recursive: true });
  writeFileSync(join(kok, ".claude", "agents", "analiz.md"), "---\nname: analiz\ndescription: Test analiz ajanı\ntools: Read, Write, Bash\nmodel: sonnet\n---\n\nTest analiz ajanı.\n");
  const y: Yapilandirma = {
    port: 0,
    ajansKlasoru: kok,
    veriKlasoru: join(kok, "veri"),
    ayarlarDosyasi: join(kok, "ayarlar.json"),
    sozlesmeKlasoru: SOZLESME,
    izinDosyasi: join(kok, ".claude", "settings.json"),
    claudeKomutu: SAHTE_CLAUDE,
    claudeModeli: "opus",
    izinModu: "dontAsk",
    enUzunSureDk: 5,
    n8nAdresi: n8n?.adres ?? "http://127.0.0.1:9",
    n8nDenemeSayisi: 2,
    n8nDenemeAraligiMs: 50,
    ...ek,
  };
  const dogrulayici = new Dogrulayici(join(SOZLESME, "semalar"));
  const c = new Calistirici(y, dogrulayici, sessiz);
  const app = sunucuKur(c, dogrulayici);
  kapatilacaklar.push(() => c.durdur(), () => app.close());
  const adres = await dinle(app);
  const ayarlar = oku(join(SOZLESME, "ornekler", "ayarlar.json"));
  ayarlar.servisler.orkestrator = adres;
  writeFileSync(y.ayarlarDosyasi, JSON.stringify(ayarlar));
  return { kok, y, c, app, adres, n8n };
}

/** Onay listesine (örnekteki beş kayıt) yazar; `degistir` ile kayıtlar ayarlanır. */
function onayListesi(kok: string, degistir: (v: any[]) => void = () => {}) {
  const liste = oku(join(SOZLESME, "ornekler", "onay-listesi.json"));
  degistir(liste.videolar);
  writeFileSync(join(kok, "veri", "onay-listesi.json"), JSON.stringify(liste, null, 2));
  return join(kok, "veri", "onay-listesi.json");
}

function olaylar(kok: string, id: string): any[] {
  return readFileSync(join(kok, "veri", "calistirmalar", id, "olaylar.jsonl"), "utf8")
    .trim().split("\n").map((s) => JSON.parse(s));
}

async function bitmesiniBekle(kok: string, id: string, sureMs = 15_000): Promise<any[]> {
  const son = Date.now() + sureMs;
  while (Date.now() < son) {
    try {
      const o = olaylar(kok, id);
      if (o.at(-1)?.tur === "bitis") return o;
    } catch {
      // henüz yok
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`${id} zamanında bitmedi`);
}

async function baslat(app: ReturnType<typeof sunucuKur>, govde: unknown) {
  const yanit = await app.inject({ method: "POST", url: "/calistir", payload: govde as any });
  return { kod: yanit.statusCode, govde: yanit.json() };
}

describe("POST /calistir ve çalıştırma yaşam döngüsü", () => {
  it("içerik çalıştırması: 202, durum.json ve olaylar.jsonl şemaya uygun, olay akışı bitis ile kapanır", async () => {
    vi.stubEnv("SAHTE_BEKLEME_MS", "150");
    const { kok, app } = await kur();
    const argDosyasi = join(kok, "argumanlar.json");
    vi.stubEnv("SAHTE_ARG_DOSYASI", argDosyasi);

    const { kod, govde } = await baslat(app, { tur: "icerik", not: "Robotik olsun." });
    expect(kod).toBe(202);
    const yanitDosyasi = join(kok, "yanit.json");
    writeFileSync(yanitDosyasi, JSON.stringify(govde));
    semayaUygun("calistir-yaniti", yanitDosyasi);
    expect(govde.calistirma_klasoru).toBe(`veri/calistirmalar/${govde.calistirma_id}`);

    const o = await bitmesiniBekle(kok, govde.calistirma_id);
    const klasor = join(kok, govde.calistirma_klasoru);
    semayaUygun("calistirma-durumu", join(klasor, "durum.json"));
    semayaUygun("olay", join(klasor, "olaylar.jsonl"));

    const durum = JSON.parse(readFileSync(join(klasor, "durum.json"), "utf8"));
    expect(durum.durum).toBe("onay_bekliyor");
    expect(durum.bitis).toBeTruthy();

    expect(o[0].tur).toBe("baslangic");
    expect(o[0].mesaj).toContain("Robotik olsun.");
    expect(o.at(-1)).toMatchObject({ tur: "bitis", mesaj: `Video onaya sunuldu: v-${govde.calistirma_id}.` });
    expect(o.filter((x) => x.tur === "bitis")).toHaveLength(1);
    expect(o).toContainEqual(expect.objectContaining({ tur: "adim", adim: "konu", veri: { durum: "calisiyor" } }));
    expect(o).toContainEqual(expect.objectContaining({ tur: "adim", adim: "onaya_sunma", veri: { durum: "tamamlandi" } }));
    expect(o).toContainEqual(expect.objectContaining({ tur: "ajan_mesaji", veri: expect.objectContaining({ model: "claude-opus-5-5", izin_modu: "dontAsk" }) }));
    expect(o).toContainEqual(expect.objectContaining({ tur: "ajan_mesaji", ajan: "konu", mesaj: "Konu seçildi." }));
    expect(o).toContainEqual(expect.objectContaining({ tur: "arac_cagrisi", veri: expect.objectContaining({ arac: "wan-uret" }) }));
    expect(o).toContainEqual(expect.objectContaining({ tur: "arac_sonucu", veri: expect.objectContaining({ arac: "wan-uret", is_id: "is-7f3a" }) }));
    expect(o).toContainEqual(expect.objectContaining({ tur: "uyari", veri: { arac: "Bash", izin_reddi: true } }));

    const { argv, cwd } = JSON.parse(readFileSync(argDosyasi, "utf8"));
    expect(cwd).toBe(kok);
    const arg = (ad: string) => argv[argv.indexOf(ad) + 1];
    expect(arg("--permission-mode")).toBe("dontAsk");
    expect(arg("--model")).toBe("opus");
    expect(arg("--effort")).toBe("high");
    expect(arg("--settings")).toBe(join(kok, ".claude", "settings.json"));
    expect(arg("--output-format")).toBe("stream-json");
    expect(arg("--max-turns")).toBe("90");
    expect(arg("-p")).toContain(`calistirma_id=${govde.calistirma_id}`);
    expect(arg("-p")).toContain("Kullanıcı notu: Robotik olsun.");
    expect(arg("-p")).toContain("Ayarlar dosyası: ayarlar.json.");
    expect(arg("-p")).toContain("Hazır Bağlam Özeti");
  });

  it("yayın çalıştırması: durum.json video_id taşır ve tek adımı yayin'dır", async () => {
    const { kok, app } = await kur();
    onayListesi(kok, (v) => Object.assign(v[0], { durum: "onaylandi", karar: { karar_veren: "lider-test", zaman: "2026-12-04T09:00:00Z" } }));
    const { kod, govde } = await baslat(app, { tur: "yayin", video_id: "v-2026-12-04-1" });
    expect(kod).toBe(202);
    await bitmesiniBekle(kok, govde.calistirma_id);
    const durum = JSON.parse(readFileSync(join(kok, govde.calistirma_klasoru, "durum.json"), "utf8"));
    expect(durum).toMatchObject({ tur: "yayin", video_id: "v-2026-12-04-1", durum: "tamamlandi" });
    expect(durum.adimlar.map((a: any) => a.ad)).toEqual(["yayin"]);
  });

  it("şemaya uymayan veya okunamayan gövde: HTTP 422 GECERSIZ_ISTEK, çalıştırma açılmaz", async () => {
    const { kok, app } = await kur();
    for (const govde of [{}, { tur: "yayin" }, { tur: "baska" }, { tur: "icerik", fazla: 1 }]) {
      const { kod, govde: yanit } = await baslat(app, govde);
      expect(kod).toBe(422);
      expect(yanit.kod).toBe("GECERSIZ_ISTEK");
    }
    const bozuk = await app.inject({ method: "POST", url: "/calistir", headers: { "content-type": "application/json" }, payload: "{bozuk" });
    expect(bozuk.statusCode).toBe(422);
    expect(bozuk.json().kod).toBe("GECERSIZ_ISTEK");
    const liste = await app.inject({ method: "GET", url: "/calistirmalar" });
    expect(liste.json()).toEqual([]);
    expect(() => olaylar(kok, "x")).toThrow();
  });

  it("bilinmeyen kimlik: HTTP 404 CALISTIRMA_BULUNAMADI", async () => {
    const { app } = await kur();
    for (const url of ["/calistirmalar/2026-01-01-9", "/calistirmalar/2026-01-01-9/olaylar", "/calistirmalar/..%2F..%2Fetc"]) {
      const yanit = await app.inject({ method: "GET", url });
      expect(yanit.statusCode).toBe(404);
      expect(yanit.json().kod).toBe("CALISTIRMA_BULUNAMADI");
    }
  });

  it("GET /calistirmalar ve /calistirmalar/{id}: şemaya uygun durumlar", async () => {
    const { kok, app } = await kur();
    const { govde } = await baslat(app, { tur: "analiz" });
    await bitmesiniBekle(kok, govde.calistirma_id);
    const liste = (await app.inject({ method: "GET", url: "/calistirmalar" })).json();
    expect(liste).toHaveLength(1);
    const tek = (await app.inject({ method: "GET", url: `/calistirmalar/${govde.calistirma_id}` })).json();
    expect(tek).toEqual(liste[0]);
    const dosya = join(kok, "tek.json");
    writeFileSync(dosya, JSON.stringify(tek));
    semayaUygun("calistirma-durumu", dosya);
  });

  it("aynı anda iki başlatma farklı calistirma_id alır; ikincisi sırada bekler", async () => {
    const { kok, app } = await kur();
    const [a, b] = await Promise.all([baslat(app, { tur: "icerik" }), baslat(app, { tur: "icerik" })]);
    expect(a.kod).toBe(202);
    expect(b.kod).toBe(202);
    expect(a.govde.calistirma_id).not.toBe(b.govde.calistirma_id);
    const oa = await bitmesiniBekle(kok, a.govde.calistirma_id);
    const ob = await bitmesiniBekle(kok, b.govde.calistirma_id);
    const sirada = [oa, ob].filter((o) => o.some((x) => x.tur === "uyari" && x.mesaj.includes("sırada")));
    expect(sirada).toHaveLength(1);
  });

  it("aynı anda iki video: ikincisi 'sirada' bekler, kuyrukta görünür, sırası gelince başlar; süre beklemeyi saymaz", async () => {
    vi.stubEnv("SAHTE_BEKLEME_MS", "150");
    const { kok, app } = await kur();
    const yanitlar = await Promise.all([baslat(app, { tur: "icerik", not: "Birinci" }), baslat(app, { tur: "icerik", not: "İkinci" })]);
    const [ilk, ikinci] = yanitlar.sort((x, y) => x.govde.sira - y.govde.sira);
    expect([ilk.govde.sira, ikinci.govde.sira]).toEqual([0, 1]);
    const yanitDosyasi = join(kok, "yanit.json");
    writeFileSync(yanitDosyasi, JSON.stringify(ikinci.govde));
    semayaUygun("calistir-yaniti", yanitDosyasi);

    const durumDosyasi = (id: string) => join(kok, "veri", "calistirmalar", id, "durum.json");
    const bekleyen = oku(durumDosyasi(ikinci.govde.calistirma_id));
    expect(bekleyen).toMatchObject({ durum: "sirada", siraya_alinma: expect.any(String) });
    semayaUygun("calistirma-durumu", durumDosyasi(ikinci.govde.calistirma_id));
    expect(oku(durumDosyasi(ilk.govde.calistirma_id)).durum).toBe("calisiyor");

    const kuyruk = (await app.inject({ method: "GET", url: "/kuyruk" })).json();
    expect(kuyruk.ogeler.map((o: any) => [o.calistirma_id, o.durum, o.sira, o.serit])).toEqual([
      [ilk.govde.calistirma_id, "calisiyor", 0, "uretim"],
      [ikinci.govde.calistirma_id, "sirada", 1, "uretim"],
    ]);
    expect(kuyruk.ogeler.map((o: any) => o.not).sort()).toEqual(["Birinci", "İkinci"]);
    const kuyrukDosyasi = join(kok, "kuyruk.json");
    writeFileSync(kuyrukDosyasi, JSON.stringify(kuyruk));
    semayaUygun("kuyruk", kuyrukDosyasi);

    await bitmesiniBekle(kok, ilk.govde.calistirma_id);
    const o = await bitmesiniBekle(kok, ikinci.govde.calistirma_id);
    expect(o[0]).toMatchObject({ tur: "baslangic", mesaj: expect.stringContaining("sıraya alındı") });
    expect(o.find((x) => x.tur === "uyari")).toMatchObject({ veri: { sira: 1 } });
    expect(o.find((x) => x.tur === "ajan_mesaji" && x.mesaj.startsWith("Sıra geldi"))).toBeTruthy();
    const [d1, d2] = [oku(durumDosyasi(ilk.govde.calistirma_id)), oku(durumDosyasi(ikinci.govde.calistirma_id))];
    expect(d1.siraya_alinma).toBeUndefined(); // hiç beklemedi
    expect(d2.durum).toBe("onay_bekliyor");
    expect(Date.parse(d2.baslangic)).toBeGreaterThanOrEqual(Date.parse(d1.bitis) - 1000); // önceki bitince başladı
    expect(Date.parse(d2.siraya_alinma)).toBeLessThan(Date.parse(d2.baslangic));
    semayaUygun("calistirma-durumu", durumDosyasi(ikinci.govde.calistirma_id));
    expect((await app.inject({ method: "GET", url: "/kuyruk" })).json().ogeler).toEqual([]);
  });

  it("orkestratör hatayı kendisi yazarsa: durum hata, önce hata sonra bitis olayı", async () => {
    vi.stubEnv("SAHTE_SENARYO", "hata");
    const { kok, app } = await kur();
    const { govde } = await baslat(app, { tur: "icerik" });
    const o = await bitmesiniBekle(kok, govde.calistirma_id);
    expect(o.at(-2)).toMatchObject({ tur: "hata", veri: { kod: "DOGRULAMA_RED" } });
    expect(o.at(-1).tur).toBe("bitis");
    semayaUygun("calistirma-durumu", join(kok, govde.calistirma_klasoru, "durum.json"));
  });
});

describe("çökme ve zorla durdurma", () => {
  it("Claude Code süreci zorla durdurulduğunda durum.json hata olur ve olay akışı bitis ile kapanır", async () => {
    vi.stubEnv("SAHTE_SENARYO", "asili");
    const { kok, app } = await kur();
    const argDosyasi = join(kok, "argumanlar.json");
    vi.stubEnv("SAHTE_ARG_DOSYASI", argDosyasi);
    const { govde } = await baslat(app, { tur: "icerik" });
    const son = Date.now() + 5000;
    while (Date.now() < son) {
      try {
        if (olaylar(kok, govde.calistirma_id).some((x) => x.tur === "adim" && x.adim === "konu")) break;
      } catch {
        // henüz yok
      }
      await new Promise((r) => setTimeout(r, 50));
    }
    const { pid } = JSON.parse(readFileSync(argDosyasi, "utf8"));
    process.kill(pid, "SIGKILL");

    const o = await bitmesiniBekle(kok, govde.calistirma_id);
    const klasor = join(kok, govde.calistirma_klasoru);
    const durum = JSON.parse(readFileSync(join(klasor, "durum.json"), "utf8"));
    expect(durum.durum).toBe("hata");
    expect(durum.hata.kod).toBe("ORKESTRATOR_DURDU");
    expect(durum.hata.mesaj).toContain("SIGKILL");
    expect(durum.adimlar[0]).toMatchObject({ ad: "konu", durum: "hata" });
    expect(o.at(-2).tur).toBe("hata");
    expect(o.at(-1).tur).toBe("bitis");
    semayaUygun("calistirma-durumu", join(klasor, "durum.json"));
    semayaUygun("olay", join(klasor, "olaylar.jsonl"));
  });

  it("süreç durum yazmadan çıkarsa (çıkış kodu 3) çalıştırma hata olur", async () => {
    vi.stubEnv("SAHTE_SENARYO", "cokme");
    const { kok, app } = await kur();
    const { govde } = await baslat(app, { tur: "icerik" });
    const o = await bitmesiniBekle(kok, govde.calistirma_id);
    expect(o.at(-2)).toMatchObject({ tur: "hata", veri: { kod: "ORKESTRATOR_DURDU" } });
    expect(o.at(-2).mesaj).toContain("çıkış kodu 3");
  });

  it("Claude Code başlatılamazsa çalıştırma hata olur", async () => {
    const { kok, app } = await kur({ claudeKomutu: "/yok/claude" });
    const { govde } = await baslat(app, { tur: "icerik" });
    const o = await bitmesiniBekle(kok, govde.calistirma_id);
    expect(o.at(-2).mesaj).toContain("başlatılamadı");
  });

  it("çalıştırıcı yeniden başlayınca yarım kalan çalıştırma hata olarak kapatılır", async () => {
    const { kok, c } = await kur();
    const klasor = join(kok, "veri", "calistirmalar", "2026-12-02-1");
    mkdirSync(klasor, { recursive: true });
    const d = ilkDurum("2026-12-02-1", "icerik");
    d.adimlar[0].durum = "calisiyor";
    writeFileSync(join(klasor, "durum.json"), JSON.stringify(d));
    writeFileSync(join(klasor, "olaylar.jsonl"), JSON.stringify({ zaman: d.baslangic, tur: "baslangic", mesaj: "başladı" }) + "\n");
    expect(await c.kurtar()).toEqual(["2026-12-02-1"]);
    expect(await c.kurtar()).toEqual([]);
    const o = olaylar(kok, "2026-12-02-1");
    expect(o.at(-1).tur).toBe("bitis");
    semayaUygun("calistirma-durumu", join(klasor, "durum.json"));
    semayaUygun("olay", join(klasor, "olaylar.jsonl"));
  });
});

describe("canlı olay akışı (SSE)", () => {
  it("geçmiş olayları baştan, yenileri geldikçe gönderir; event: alanı yok; bitis sonrası kapanır", async () => {
    vi.stubEnv("SAHTE_BEKLEME_MS", "250");
    const { kok, app, adres } = await kur();
    const { govde } = await baslat(app, { tur: "icerik" });

    const alinan: { zaman: number; ham: string }[] = [];
    const yanit = await fetch(`${adres}/calistirmalar/${govde.calistirma_id}/olaylar`);
    expect(yanit.headers.get("content-type")).toContain("text/event-stream");
    const cozucu = new TextDecoder();
    let tampon = "";
    for await (const parca of yanit.body as unknown as AsyncIterable<Uint8Array>) {
      tampon += cozucu.decode(parca, { stream: true });
      let i: number;
      while ((i = tampon.indexOf("\n\n")) >= 0) {
        alinan.push({ zaman: Date.now(), ham: tampon.slice(0, i) });
        tampon = tampon.slice(i + 2);
      }
    }
    const veri = alinan.filter((m) => !m.ham.startsWith(":"));
    expect(veri.every((m) => m.ham.startsWith("data: ") && !m.ham.includes("\nevent:"))).toBe(true);
    const turler = veri.map((m) => JSON.parse(m.ham.slice(6)).tur);
    expect(turler[0]).toBe("baslangic");
    expect(turler.at(-1)).toBe("bitis");
    expect(veri.at(-1)!.zaman - veri[0].zaman).toBeGreaterThan(1000); // canlı geldi, hepsi birden değil
    expect(veri).toHaveLength(olaylar(kok, govde.calistirma_id).length);

    // Bitmiş çalıştırmaya yeniden bağlanınca bütün geçmiş gelir ve akış kapanır.
    const tekrar = await (await fetch(`${adres}/calistirmalar/${govde.calistirma_id}/olaylar`)).text();
    expect(tekrar.trim().split("\n\n")).toHaveLength(veri.length);
  });
});

describe("çalıştırma kimliği", () => {
  it("aynı anda 20 başlatma 20 farklı, sıralı kimlik alır", async () => {
    const kok = mkdtempSync(join(tmpdir(), "kimlik-"));
    cpSync(ALANLAR, join(kok, "alanlar"), { recursive: true });
    const sonuc = await Promise.all(Array.from({ length: 20 }, () => yeniCalistirma(kok, "2026-12-04")));
    const kimlikler = sonuc.map((s) => s.id).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    expect(new Set(kimlikler).size).toBe(20);
    expect(kimlikler[0]).toBe("2026-12-04-1");
    expect(kimlikler[19]).toBe("2026-12-04-20");
  });
});

describe("stream-json → olay çevirisi", () => {
  it("alt ajan çıktısındaki iç bilgiler temizlenir", () => {
    const ham = "[Subagent hand-back] The text below...\nselam, alt ajan çalışıyor\nagentId: a7f5 (use SendMessage ...)\n<usage>subagent_tokens: 2356</usage>";
    expect(altAjanCiktisi(ham)).toBe("selam, alt ajan çalışıyor");
    const araclarla = "  <tools-used-before-summary>Write</tools-used-before-summary>\n  \n[Subagent hand-back] The text below...\n  Konu: robotik";
    expect(altAjanCiktisi(araclarla)).toBe("Konu: robotik");
  });

  it("hafıza dosyalarının okunması olay akışına yazılır", () => {
    const c = new AkisCevirici();
    const sonuc = ["/app/context/README.md", "veri/hafiza/konu-gecmisi.json", "/app/veri/onay-listesi.json", "/app/sozlesme/README.md"]
      .flatMap((f, i) => c.cevir({ type: "assistant", message: { content: [{ type: "tool_use", id: `r${i}`, name: "Read", input: { file_path: f } }] } }));
    expect(sonuc.map((o) => o.mesaj)).toEqual([
      "Hafıza okunuyor: context/README.md",
      "Hafıza okunuyor: veri/hafiza/konu-gecmisi.json",
      "Hafıza okunuyor: veri/onay-listesi.json",
    ]);
  });

  it("şefin kararı (ajans karar) olay akışına ajan_mesaji + veri.karar olarak yazılır; başarılı yanıtı ayrıca yazılmaz", () => {
    expect(kabukSozcukleri(`ajans karar 2026-12-03-1 geri-gonder "Sahne 2 \\"gerçek\\" görüntü istiyor" --kime 'senaryo'`)).toEqual([
      "ajans", "karar", "2026-12-03-1", "geri-gonder", 'Sahne 2 "gerçek" görüntü istiyor', "--kime", "senaryo",
    ]);
    const c = new AkisCevirici();
    const sonuc = [
      { type: "assistant", message: { content: [{ type: "tool_use", id: "k1", name: "Bash", input: { command: 'ajans karar 2026-12-03-1 talep-kabul "Konu tek bakışta gösterilemiyor." --kimden senaryo --kime konu', description: "Karar" } }] } },
      { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "k1", content: '{"tamam":true,"karar":{}}' }] } },
      { type: "assistant", message: { content: [{ type: "tool_use", id: "k2", name: "Bash", input: { command: "ajans karar 2026-12-03-1 bitir 'Talep çözülemedi.'" } }] } },
    ].flatMap((o) => c.cevir(o));
    expect(sonuc).toEqual([
      { tur: "ajan_mesaji", ajan: "orkestrator", mesaj: "Karar (talep-kabul) [senaryo → konu]: Konu tek bakışta gösterilemiyor.", veri: { calistirma_id: "2026-12-03-1", karar: "talep-kabul", kimden: "senaryo", kime: "konu" } },
      { tur: "ajan_mesaji", ajan: "orkestrator", mesaj: "Karar (bitir): Talep çözülemedi.", veri: { calistirma_id: "2026-12-03-1", karar: "bitir" } },
    ]);
  });

  it("beceri kullanımı (hafıza becerisi) olay akışına yazılır", () => {
    const c = new AkisCevirici();
    const [o] = c.cevir({ type: "assistant", message: { content: [{ type: "tool_use", id: "s1", name: "Skill", input: { skill: "hafiza", args: "hafızayı güncelle" } }] } });
    expect(o).toMatchObject({ tur: "arac_cagrisi", ajan: "orkestrator", mesaj: "Beceri kullanılıyor: hafiza (hafızayı güncelle)", veri: { arac: "Skill", beceri: "hafiza" } });
  });

  it("araç adı yalnızca araç iş API'sine giden komutta araç çağrısı sayılır", () => {
    const c = new AkisCevirici();
    const komutlar = ["python3 sozlesme/dogrula.py wan-uret-istegi veri/x.json", "jq .seslendir veri/ayarlar.test.json", "curl -s -X POST http://kurgu:8000/isler -d @x.json", "ajans akis uretim-ve-kurgu 2026-12-03-8"];
    const sonuc = komutlar.flatMap((command, i) => c.cevir({ type: "assistant", message: { content: [{ type: "tool_use", id: `b${i}`, name: "Bash", input: { command } }] } }));
    expect(sonuc.map((o) => o.veri?.arac)).toEqual(["bash", "bash", "kurgu", "n8n"]);
    expect(sonuc[3].veri).toMatchObject({ akis: "uretim-ve-kurgu" });
  });

  it("izin reddi tek uyarı olarak yazılır; okuma araçları sessizdir", () => {
    const c = new AkisCevirici();
    const sonuc = [
      { type: "assistant", message: { content: [{ type: "tool_use", id: "r1", name: "Read", input: { file_path: "/app/CLAUDE.md" } }] } },
      { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "r1", content: "..." }] } },
      { type: "assistant", message: { content: [{ type: "tool_use", id: "w1", name: "Write", input: { file_path: "/app/b.txt" } }] } },
      { type: "system", subtype: "permission_denied", tool_name: "Write", tool_use_id: "w1" },
      { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "w1", is_error: true, content: "denied" }] } },
    ].flatMap((o) => c.cevir(o));
    expect(sonuc.map((o) => o.tur)).toEqual(["arac_cagrisi", "uyari"]);
    expect(sonuc[1].veri).toEqual({ arac: "Write", izin_reddi: true });
  });
});

describe("n8n köprüsü: çalıştırma türüne göre yönlendirme", () => {
  /** Sahte Claude'un başlatılıp başlatılmadığı (argüman dosyası yazılır mı). */
  function claudeIzle(kok: string) {
    const dosya = join(kok, "claude-argumanlari.json");
    vi.stubEnv("SAHTE_ARG_DOSYASI", dosya);
    return { basladi: () => existsSync(dosya), argv: (): string[] => oku(dosya).argv };
  }

  it("yayın: Claude başlamaz; n8n Yayın akışı onaylı videoyu yayınlar; n8n işleri olay akışında ayırt edilir", async () => {
    const { kok, app } = await kur();
    const claude = claudeIzle(kok);
    onayListesi(kok, (v) => Object.assign(v[0], { durum: "onaylandi", karar: { karar_veren: "lider-test", zaman: "2026-12-04T09:00:00Z" } }));
    const { govde } = await baslat(app, { tur: "yayin", video_id: "v-2026-12-04-1" });
    const o = await bitmesiniBekle(kok, govde.calistirma_id);
    const klasor = join(kok, govde.calistirma_klasoru);

    expect(claude.basladi()).toBe(false);
    expect(o.some((x) => x.veri?.model)).toBe(false); // Claude oturumu açılmadı
    expect(oku(join(klasor, "durum.json"))).toMatchObject({ durum: "tamamlandi", adimlar: [{ ad: "yayin", durum: "tamamlandi" }] });
    semayaUygun("calistirma-durumu", join(klasor, "durum.json"));
    semayaUygun("olay", join(klasor, "olaylar.jsonl"));
    semayaUygun("instagram-yayinla-istegi", join(klasor, "istekler", "instagram-yayinla.json"));
    expect(o).toContainEqual(expect.objectContaining({ tur: "arac_cagrisi", ajan: "n8n", veri: expect.objectContaining({ arac: "n8n", akis: "yayin", yurutme_id: "1" }) }));
    expect(o).toContainEqual(expect.objectContaining({ tur: "arac_sonucu", ajan: "n8n", adim: "yayin", veri: expect.objectContaining({ akis: "yayin", arac: "instagram-yayinla" }) }));
    expect(o).toContainEqual(expect.objectContaining({ tur: "adim", adim: "yayin", ajan: "n8n", veri: { durum: "tamamlandi", akis: "yayin" } }));
    expect(o).toContainEqual(expect.objectContaining({ tur: "arac_sonucu", ajan: "n8n", mesaj: 'n8n "Yayın" akışı tamamlandı.' }));
    expect(o.at(-1)).toMatchObject({ tur: "bitis", mesaj: "Yayın çalıştırması tamamlandı." });
  });

  it("yayın: onaysız videoda ONAY_YOK; onay listesi birebir aynı kalır; Claude başlamaz", async () => {
    const { kok, app } = await kur();
    const claude = claudeIzle(kok);
    const liste = onayListesi(kok);
    const once = readFileSync(liste, "utf8");
    const { govde } = await baslat(app, { tur: "yayin", video_id: "v-2026-12-04-1" }); // örnekte "bekliyor"
    const o = await bitmesiniBekle(kok, govde.calistirma_id);
    expect(claude.basladi()).toBe(false);
    expect(readFileSync(liste, "utf8")).toBe(once);
    const durum = oku(join(kok, govde.calistirma_klasoru, "durum.json"));
    expect(durum).toMatchObject({ durum: "hata", hata: { kod: "ONAY_YOK" }, adimlar: [{ ad: "yayin", durum: "hata" }] });
    expect(existsSync(join(kok, govde.calistirma_klasoru, "istekler", "instagram-yayinla.json"))).toBe(false);
    expect(o.at(-2)).toMatchObject({ tur: "hata", veri: { kod: "ONAY_YOK" } });
    semayaUygun("olay", join(kok, govde.calistirma_klasoru, "olaylar.jsonl"));
  });

  it("analiz: istatistik n8n akışıyla toplanır; yorum için yalnızca analiz ajanı çalışır", async () => {
    const { kok, app } = await kur();
    const claude = claudeIzle(kok);
    onayListesi(kok); // örnekte bir "yayinlandi" kaydı var
    const { govde } = await baslat(app, { tur: "analiz" });
    const o = await bitmesiniBekle(kok, govde.calistirma_id);
    const klasor = join(kok, govde.calistirma_klasoru);

    const argv = claude.argv();
    const arg = (ad: string) => argv[argv.indexOf(ad) + 1];
    expect(arg("--agent")).toBe("analiz");
    expect(arg("--setting-sources")).toBe("user"); // şefin talimatı (CLAUDE.md) yüklenmez
    expect(Object.keys(JSON.parse(arg("--agents")))).toEqual(["analiz"]);
    expect(argv).not.toContain("--model"); // model ajan tanımından (ayarlardaki seçimle)
    expect(JSON.parse(arg("--agents")).analiz).toMatchObject({ model: "sonnet", effort: "medium" });
    expect(arg("--effort")).toBe("medium");
    expect(o).toContainEqual(expect.objectContaining({ mesaj: "Ajan modelleri (Karma): analiz sonnet/medium." }));
    expect(arg("-p")).toMatch(/İstatistik dosyası: veri\/istatistik\/\d{4}-\d{2}-\d{2}\.json/);

    const giris = o.find((x) => x.veri?.model);
    expect(giris).toMatchObject({ ajan: "analiz", veri: { ana_ajan: "analiz", model: "claude-sonnet-5-5", alt_ajanlar: [] } });
    expect(o.some((x) => x.ajan === "orkestrator")).toBe(false);
    expect(oku(join(klasor, "durum.json"))).toMatchObject({ durum: "tamamlandi", adimlar: [{ ad: "analiz", durum: "tamamlandi" }] });
    semayaUygun("istatistik-al-istegi", join(klasor, "istekler", "istatistik-al.json"));
    const rapor = /Çıktı yolu: (\S+)/.exec(arg("-p"))![1];
    semayaUygun("analiz-raporu", join(kok, rapor));
    semayaUygun("calistirma-durumu", join(klasor, "durum.json"));
    semayaUygun("olay", join(klasor, "olaylar.jsonl"));
  });

  it("analiz: yayınlanmış kayıt yoksa adım atlandi, Claude başlamaz", async () => {
    const { kok, app } = await kur();
    const claude = claudeIzle(kok);
    onayListesi(kok, (v) => v.forEach((k) => k.durum === "yayinlandi" && Object.assign(k, { durum: "onaylandi", yayin: undefined })));
    const { govde } = await baslat(app, { tur: "analiz" });
    await bitmesiniBekle(kok, govde.calistirma_id);
    expect(claude.basladi()).toBe(false);
    expect(oku(join(kok, govde.calistirma_klasoru, "durum.json"))).toMatchObject({ durum: "tamamlandi", adimlar: [{ ad: "analiz", durum: "atlandi" }] });
  });

  it("analiz: ajan raporu yazmazsa ANALIZ_RAPORU_YOK", async () => {
    vi.stubEnv("SAHTE_SENARYO", "rapor-yok");
    const { kok, app } = await kur();
    onayListesi(kok);
    const { govde } = await baslat(app, { tur: "analiz" });
    await bitmesiniBekle(kok, govde.calistirma_id);
    expect(oku(join(kok, govde.calistirma_klasoru, "durum.json"))).toMatchObject({ durum: "hata", hata: { kod: "ANALIZ_RAPORU_YOK" } });
  });

  it("n8n kapalıyken içerik, yayın ve analiz N8N_ULASILAMIYOR ile biter; Claude başlamaz; hiçbiri calisiyor kalmaz", async () => {
    const { kok, app, c } = await kur({}, { n8n: false });
    const claude = claudeIzle(kok);
    onayListesi(kok, (v) => Object.assign(v[0], { durum: "onaylandi", karar: { karar_veren: "lider-test", zaman: "2026-12-04T09:00:00Z" } }));
    const kimlikler = [];
    for (const g of [{ tur: "icerik" }, { tur: "yayin", video_id: "v-2026-12-04-1" }, { tur: "analiz" }]) {
      kimlikler.push((await baslat(app, g)).govde.calistirma_id);
    }
    for (const id of kimlikler) {
      const o = await bitmesiniBekle(kok, id);
      const durum = oku(join(kok, "veri", "calistirmalar", id, "durum.json"));
      expect(durum.durum).toBe("hata");
      expect(durum.hata.kod).toBe("N8N_ULASILAMIYOR");
      expect(o.at(-2)).toMatchObject({ tur: "hata", veri: { kod: "N8N_ULASILAMIYOR" } });
      expect(o.some((x) => x.tur === "arac_cagrisi")).toBe(false); // hiçbir araç işi başlatılmadı
      semayaUygun("olay", join(kok, "veri", "calistirmalar", id, "olaylar.jsonl"));
    }
    expect(claude.basladi()).toBe(false);
    expect((await c.liste()).every((d) => d.durum !== "calisiyor")).toBe(true);
  });

  it("n8n akışı çökerse (hata akışı yürütme kimliğiyle bildirir) çalıştırma gerekçeli hata ile biter", async () => {
    const { kok, app, n8n } = await kur();
    n8n!.davranis.yayin = AKISLAR.cokme;
    onayListesi(kok, (v) => Object.assign(v[0], { durum: "onaylandi", karar: { karar_veren: "lider-test", zaman: "2026-12-04T09:00:00Z" } }));
    const { govde } = await baslat(app, { tur: "yayin", video_id: "v-2026-12-04-1" });
    const o = await bitmesiniBekle(kok, govde.calistirma_id);
    expect(oku(join(kok, govde.calistirma_klasoru, "durum.json"))).toMatchObject({ durum: "hata", hata: { kod: "N8N_AKIS_HATASI" } });
    expect(o).toContainEqual(expect.objectContaining({ tur: "uyari", ajan: "n8n", veri: expect.objectContaining({ akis: "yayin", durum: "hata" }) }));
  });

  it("akış n8n'de yüklü değilse N8N_AKIS_YOK", async () => {
    const { kok, app, n8n } = await kur();
    delete n8n!.davranis.istatistik;
    const { govde } = await baslat(app, { tur: "analiz" });
    await bitmesiniBekle(kok, govde.calistirma_id);
    expect(oku(join(kok, govde.calistirma_klasoru, "durum.json"))).toMatchObject({ durum: "hata", hata: { kod: "N8N_AKIS_YOK" } });
  });
});

describe("n8n köprüsü: şefin akış başlatması (ajans akis) ve n8n uçları", () => {
  function ajans(kok: string, adres: string, ...arg: string[]): Promise<{ kod: number | null; cikti: any }> {
    const env = { ...process.env, AJANS_KLASORU: kok, VERI_KLASORU: join(kok, "veri"), SOZLESME_KLASORU: SOZLESME, AYARLAR_DOSYASI: join(kok, "ayarlar.json"), CALISTIRICI_ADRESI: adres };
    return new Promise((coz) => {
      const p = spawn("node", [CLI, ...arg], { env });
      let cikti = "";
      p.stdout.on("data", (d) => (cikti += d));
      p.on("close", (kod) => coz({ kod, cikti: JSON.parse(cikti || "{}") }));
    });
  }

  it("ajans akis: akışı başlatır, bitene kadar bekler; n8n'in yürüttüğü adımlar olay akışında n8n olarak görünür", async () => {
    vi.stubEnv("SAHTE_SENARYO", "asili"); // şef konu adımında beklerken akış çalışır
    const { kok, app, adres } = await kur();
    const { govde } = await baslat(app, { tur: "icerik" });
    const id = govde.calistirma_id;
    const sonuc = await ajans(kok, adres, "akis", "uretim-ve-kurgu", id);
    expect(sonuc.kod).toBe(0);
    expect(sonuc.cikti).toMatchObject({ akis: "uretim-ve-kurgu", calistirma_id: id, durum: "tamamlandi", yurutme_id: "1", sonuc: { son_video: "son-video.json" } });
    const yanitDosyasi = join(kok, "akis-durumu.json");
    writeFileSync(yanitDosyasi, JSON.stringify(sonuc.cikti));
    semayaUygun("akis-durumu", yanitDosyasi);
    await new Promise((r) => setTimeout(r, 1500));
    const o = olaylar(kok, id);
    for (const adim of ["seslendirme", "uretim", "kurgu"]) {
      expect(o).toContainEqual(expect.objectContaining({ tur: "adim", adim, ajan: "n8n", veri: { durum: "tamamlandi", akis: "uretim-ve-kurgu" } }));
    }
    expect(o).toContainEqual(expect.objectContaining({ tur: "adim", adim: "konu", ajan: "orkestrator" }));
    semayaUygun("olay", join(kok, "veri", "calistirmalar", id, "olaylar.jsonl"));
  });

  it("ajans akis: n8n kapalıysa kısa yeniden denemeden sonra N8N_ULASILAMIYOR (çıkış 1)", async () => {
    const { kok, app, adres } = await kur({}, { n8n: false });
    const klasor = join(kok, "veri", "calistirmalar", "2026-12-05-1");
    mkdirSync(klasor, { recursive: true });
    writeFileSync(join(klasor, "durum.json"), JSON.stringify(ilkDurum("2026-12-05-1", "icerik")));
    const sonuc = await ajans(kok, adres, "akis", "uretim-ve-kurgu", "2026-12-05-1");
    expect(sonuc.kod).toBe(1);
    expect(sonuc.cikti).toMatchObject({ tamam: false, kod: "N8N_ULASILAMIYOR" });
    expect(olaylar(kok, "2026-12-05-1")).toContainEqual(expect.objectContaining({ tur: "uyari", ajan: "n8n", veri: expect.objectContaining({ hata: expect.objectContaining({ kod: "N8N_ULASILAMIYOR" }) }) }));
    void app;
  });

  it("defter uçları ajans komutlarıyla aynı sonucu verir (durum, altyazı, onay kaydı, hafıza)", async () => {
    const { kok, adres } = await kur();
    const ornek = join(SOZLESME, "ornekler", "calistirma", "2026-12-04-1");
    for (const id of ["2026-12-05-1", "2026-12-05-2"]) {
      const k = join(kok, "veri", "calistirmalar", id);
      cpSync(ornek, k, { recursive: true });
      writeFileSync(join(k, "durum.json"), JSON.stringify(ilkDurum(id, "icerik")));
      const kurgu = oku(join(k, "istekler", "kurgu.json"));
      kurgu.altyazi.kelimeler = [];
      kurgu.calistirma_klasoru = `veri/calistirmalar/${id}`;
      writeFileSync(join(k, "istekler", "kurgu.json"), JSON.stringify(kurgu));
    }
    // 1: ajans komutları (şefin kullandığı yol)
    for (const arg of [["adim", "2026-12-05-1", "uretim", "tamamlandi", "--cikti", "sahneler/sahne-3.png"], ["altyazi-aktar", "2026-12-05-1"], ["onaya-sun", "2026-12-05-1"], ["konu-ekle", "2026-12-05-1", "--video-id", "v-2026-12-05-1"], ["hafiza-esitle"]]) {
      expect((await ajans(kok, adres, ...arg)).kod).toBe(0);
    }
    // 2: n8n defter uçları
    const b = { calistirma_id: "2026-12-05-2", akis: "uretim-ve-kurgu" };
    for (const [yol, g] of [["adim", { ...b, adim: "uretim", durum: "tamamlandi", cikti: "sahneler/sahne-3.png" }], ["altyazi-aktar", b], ["onaya-sun", b], ["konu-ekle", { ...b, video_id: "v-2026-12-05-2" }], ["hafiza-esitle", b]] as const) {
      const y = await post(adres, `/n8n/defter/${yol}`, g);
      expect(y.kod, JSON.stringify(y.govde)).toBe(200);
      expect(y.govde.tamam).toBe(true);
    }
    const k1 = join(kok, "veri", "calistirmalar", "2026-12-05-1");
    const k2 = join(kok, "veri", "calistirmalar", "2026-12-05-2");
    const adim = (k: string) => oku(join(k, "durum.json")).adimlar.map(({ baslangic: _b, bitis: _s, ...a }: any) => a);
    expect(adim(k2)).toEqual(adim(k1));
    expect(oku(join(k2, "istekler", "kurgu.json")).altyazi).toEqual(oku(join(k1, "istekler", "kurgu.json")).altyazi);
    const liste = oku(join(kok, "veri", "onay-listesi.json")).videolar;
    const kayit = (vid: string) => {
      const { video_id: _v, calistirma_klasoru: _c, olusturma_zamani: _o, ...geri } = liste.find((v: any) => v.video_id === vid);
      return geri;
    };
    expect(kayit("v-2026-12-05-2")).toEqual(kayit("v-2026-12-05-1"));
    expect(liste.find((v: any) => v.video_id === "v-2026-12-05-2").durum).toBe("bekliyor");
    semayaUygun("onay-listesi", join(kok, "veri", "onay-listesi.json"));
    semayaUygun("konu-gecmisi", join(kok, "veri", "hafiza", "konu-gecmisi.json"));
    expect(existsSync(join(kok, "veri", "onay-listesi.kilit"))).toBe(false);
    // Defter işleri olay akışına n8n kaynağıyla yazılır.
    expect(olaylar(kok, "2026-12-05-2")).toContainEqual(expect.objectContaining({ ajan: "n8n", mesaj: expect.stringContaining("Altyazı aktarıldı"), veri: expect.objectContaining({ akis: "uretim-ve-kurgu" }) }));
  });

  it("kalite: kurgu bitince otomatik denetimin özeti olaya yazılır; ajans kalite şefin incelemesini rapora ve olaya yazar", async () => {
    const { kok, adres } = await kur();
    const id = "2026-12-05-3";
    const k = join(kok, "veri", "calistirmalar", id);
    cpSync(join(SOZLESME, "ornekler", "calistirma", "2026-12-04-1"), k, { recursive: true });
    writeFileSync(join(k, "durum.json"), JSON.stringify(ilkDurum(id, "icerik")));
    const rapor = oku(join(k, "kalite-raporu.json"));
    delete rapor.sef_incelemesi;
    rapor.sonuc = "kaldi";
    rapor.bulgular = [{ tur: "anlasilmayan_ses", seviye: "hata", sahne_no: 2, baslangic: 6.2, bitis: 8.4, mesaj: "6,2–8,4 sn arası anlaşılmıyor: “küçük dişli dört tur” duyulmadı." }];
    writeFileSync(join(k, "kalite-raporu.json"), JSON.stringify(rapor));

    expect((await post(adres, "/n8n/defter/adim", { calistirma_id: id, akis: "uretim-ve-kurgu", adim: "kurgu", durum: "tamamlandi", cikti: "son-video.mp4" })).kod).toBe(200);
    expect(olaylar(kok, id)).toContainEqual(expect.objectContaining({ tur: "uyari", ajan: "n8n", adim: "kurgu", mesaj: "Otomatik kalite denetimi: 1 sorun. 6,2–8,4 sn arası anlaşılmıyor: “küçük dişli dört tur” duyulmadı." }));

    const red = await ajans(kok, adres, "kalite", id, "gecti", "--not", "Bence iyi");
    expect(red.kod).toBe(1);
    expect(JSON.stringify(red)).toMatch(/gecti\\?" denemez/);
    expect((await ajans(kok, adres, "kalite", id, "kaldi", "--not", "2. sahnede anlatım anlaşılmıyor.")).kod).toBe(0);
    expect(oku(join(k, "kalite-raporu.json")).sef_incelemesi).toMatchObject({ sonuc: "kaldi", not: "2. sahnede anlatım anlaşılmıyor." });
    expect(olaylar(kok, id)).toContainEqual(expect.objectContaining({ tur: "ajan_mesaji", ajan: "orkestrator", adim: "onaya_sunma", mesaj: "Kalite incelemesi: kaldı. 2. sahnede anlatım anlaşılmıyor." }));
  });

  it("hazırlık uçları: sahne planından araç işleri; Three.js kodu yoksa SAHNE_KODU_YOK; mod yazılmış istek reddedilir", async () => {
    const { kok, adres } = await kur();
    const k = join(kok, "veri", "calistirmalar", "2026-12-05-1");
    cpSync(join(SOZLESME, "ornekler", "calistirma", "2026-12-04-1"), k, { recursive: true });
    writeFileSync(join(k, "durum.json"), JSON.stringify(ilkDurum("2026-12-05-1", "icerik")));

    const plan = await post(adres, "/n8n/hazirla/uretim", { calistirma_id: "2026-12-05-1" });
    expect(plan.kod).toBe(200);
    expect(plan.govde.isler.map((i: any) => [i.sahne_no, i.arac])).toEqual([[1, "wan-uret"], [2, "threejs-render"], [3, "gorsel-uret"]]);
    expect(plan.govde.seslendirme.arac).toBe("seslendir");
    expect(plan.govde.gpu_sirali).toBe(true); // örnek ayarlarda iki ağır araç da yerel
    // Higgsfield hesabı kullanılamazsa yerel modele dönülür; uzak modda ekran kartı kullanılmaz.
    const ayarDosyasi = join(kok, "ayarlar.json");
    for (const [mod, beklenen] of [["higgsfield", true], ["uzak", false], ["yerel", true]] as const) {
      const ayar = oku(ayarDosyasi);
      writeFileSync(ayarDosyasi, JSON.stringify({ ...ayar, wan_uret: { ...ayar.wan_uret, mod } }));
      expect((await post(adres, "/n8n/hazirla/uretim", { calistirma_id: "2026-12-05-1" })).govde.gpu_sirali).toBe(beklenen);
    }
    for (const [i, is] of plan.govde.isler.entries()) {
      const dosya = join(kok, `arac-isi-${i}.json`);
      writeFileSync(dosya, JSON.stringify(is));
      semayaUygun("arac-isi", dosya);
    }

    // Akış yeniden başlatılınca yalnızca isteği, kodu veya model ayarı değişen sahne yeniden üretilir.
    const hazirlar = async () => (await post(adres, "/n8n/hazirla/uretim", { calistirma_id: "2026-12-05-1" })).govde.isler.map((i: any) => i.hazir);
    const uret = (ad: string) => { for (const e of ["", ".json"]) writeFileSync(join(k, "sahneler", ad + e), "yeni çıktı"); };
    expect(await hazirlar()).toEqual([false, false, false]); // örnekteki çıktılar bu istekten önce yazılmış sayılır
    uret("sahne-1.mp4");
    uret("sahne-3.png");
    expect(await hazirlar()).toEqual([true, false, true]);
    uret("sahne-2.mp4");
    const istekYolu = join(k, "istekler", "sahne-3.json");
    writeFileSync(istekYolu, JSON.stringify({ ...oku(istekYolu), tohum: 99 }));
    expect(await hazirlar()).toEqual([true, true, false]);
    expect(await hazirlar()).toEqual([true, true, false]); // yeni istekle üretilene kadar eski çıktı kullanılmaz
    const kod = join(k, "sahneler", "sahne-2.js");
    appendFileSync(kod, "\n// düzeltme\n");
    const ayar = oku(ayarDosyasi);
    writeFileSync(ayarDosyasi, JSON.stringify({ ...ayar, wan_uret: { ...ayar.wan_uret, mod: "uzak" } }));
    expect(await hazirlar()).toEqual([false, false, false]);

    // Seslendirme de metni, isteği ve ses ayarı değişmediyse yeniden üretilmez (ör. yalnızca bir sahne düzeltildi).
    const sesHazir = async () => (await post(adres, "/n8n/hazirla/uretim", { calistirma_id: "2026-12-05-1" })).govde.seslendirme.hazir;
    // Gerçek araç saniyeler sürer; dosya saati çekirdeğin kaba saatinden gelir ve Date.now()'un birkaç ms gerisinde kalabilir.
    const seslendir = async () => {
      await new Promise((r) => setTimeout(r, 20));
      for (const d of ["anlatim.mp3", "anlatim.json"]) writeFileSync(join(k, "ses", d), "yeni ses");
    };
    expect(await sesHazir()).toBe(false); // örnekteki ses bu istekten önce yazılmış sayılır
    await seslendir();
    expect(await sesHazir()).toBe(true);
    const sesIstegi = join(k, "istekler", "seslendirme.json");
    writeFileSync(sesIstegi, JSON.stringify({ ...oku(sesIstegi), metin: "Kısaltılmış anlatım metni." }));
    expect(await sesHazir()).toBe(false);
    await seslendir();
    expect(await sesHazir()).toBe(true);
    const sesAyari = oku(ayarDosyasi);
    writeFileSync(ayarDosyasi, JSON.stringify({ ...sesAyari, seslendir: { ...sesAyari.seslendir, varsayilan_ses: "ava" } }));
    expect(await sesHazir()).toBe(false);
    rmSync(join(k, "ses", "anlatim.json"));
    await seslendir();
    rmSync(join(k, "ses", "anlatim.json"));
    expect(await sesHazir()).toBe(false); // sonucu eksik ses kullanılmaz

    rmSync(kod);
    const eksik = await post(adres, "/n8n/hazirla/uretim", { calistirma_id: "2026-12-05-1" });
    expect(eksik.kod).toBe(422);
    expect(eksik.govde.kod).toBe("SAHNE_KODU_YOK");

    const modlu = await post(adres, "/n8n/defter/istek-yaz", { calistirma_id: "2026-12-05-1", arac: "instagram-yayinla", istek: { video_id: "v-2026-12-04-1", yayin_modu: "gercek" } });
    expect(modlu.kod).toBe(422);
    const bozuk = await post(adres, "/n8n/defter/adim", { calistirma_id: "2026-12-05-1", adim: "yok", durum: "tamamlandi" });
    expect(bozuk.kod).toBe(422);
    expect(bozuk.govde.kod).toBe("GECERSIZ_ISTEK");
  });

  it("anlatım denetimi: sahneler üretilmeden önce süreyi plana göre denetler; sahte seslendirme denetlenmez", async () => {
    const { kok, adres } = await kur();
    const k = join(kok, "veri", "calistirmalar", "2026-12-05-1");
    cpSync(join(SOZLESME, "ornekler", "calistirma", "2026-12-04-1"), k, { recursive: true });
    const denetle = () => post(adres, "/n8n/hazirla/anlatim", { calistirma_id: "2026-12-05-1", akis: "uretim-ve-kurgu", adim: "seslendirme" });
    const sesYolu = join(k, "ses", "anlatim.json");
    const ses = { ...oku(sesYolu), saglayici: "edge-tts" };
    const sesYaz = (ek: object) => writeFileSync(sesYolu, JSON.stringify({ ...ses, ...ek }));

    sesYaz({ sure: 20.2 }); // plan 16,3 sn; en fazla 4 sn aşabilir
    expect((await denetle()).govde).toMatchObject({ sure: 20.2, plan_suresi: 16.3, denetlendi: true });
    expect(olaylar(kok, "2026-12-05-1").at(-1)).toMatchObject({ ajan: "n8n", adim: "seslendirme", mesaj: expect.stringContaining("planına sığıyor") });
    sesYaz({ sure: 21 });
    const uzun = await denetle();
    expect(uzun.kod).toBe(422);
    const sinir = Math.floor((ses.kelimeler.length * 20.3) / 21) - 1;
    expect(uzun.govde).toEqual({ kod: "ANLATIM_UZUN", mesaj: expect.stringMatching(new RegExp(`Anlatım 21,0 sn .*en fazla 20,3 sn .*en fazla ${sinir} kelimeye`)) });
    sesYaz({ sure: 40, saglayici: "sahte" });
    expect((await denetle()).govde).toMatchObject({ denetlendi: false });
  });

  it("zamanlama hazırlığı: aynı türden çalıştırma sürüyorsa bildirir (çift tetikleme yok)", async () => {
    vi.stubEnv("SAHTE_SENARYO", "asili");
    const { app, adres } = await kur();
    expect((await post(adres, "/n8n/hazirla/zamanlama", { tur: "icerik" })).govde).toEqual({ tur: "icerik", calisan_veya_sirada: false });
    await baslat(app, { tur: "icerik" });
    expect((await post(adres, "/n8n/hazirla/zamanlama", { tur: "icerik" })).govde).toEqual({ tur: "icerik", calisan_veya_sirada: true });
    expect((await post(adres, "/n8n/hazirla/zamanlama", { tur: "analiz" })).govde).toEqual({ tur: "analiz", calisan_veya_sirada: false });
    expect((await post(adres, "/n8n/hazirla/zamanlama", { tur: "baska" })).kod).toBe(422);
  });

  it("n8n ilerleme bildirimi olay akışına ajan n8n ve akış adıyla yazılır; şemaya uymayan bildirim reddedilir", async () => {
    const { kok, adres } = await kur();
    const k = join(kok, "veri", "calistirmalar", "2026-12-05-1");
    mkdirSync(k, { recursive: true });
    writeFileSync(join(k, "durum.json"), JSON.stringify(ilkDurum("2026-12-05-1", "icerik")));
    const iyi = await post(adres, "/n8n/olay", { calistirma_id: "2026-12-05-1", akis: "uretim-ve-kurgu", akis_is_id: "2026-12-05-1-uretim-ve-kurgu-1", tur: "arac_cagrisi", adim: "uretim", mesaj: "Sahne 1 üretimi başladı (wan-uret).", veri: { arac: "wan-uret", is_id: "is-1" } });
    expect(iyi.kod).toBe(200);
    expect((await post(adres, "/n8n/olay", { calistirma_id: "2026-12-05-1", akis: "x", tur: "bitis", mesaj: "?" })).kod).toBe(422);
    expect(olaylar(kok, "2026-12-05-1")).toEqual([expect.objectContaining({ tur: "arac_cagrisi", ajan: "n8n", adim: "uretim", veri: { arac: "wan-uret", is_id: "is-1", akis: "uretim-ve-kurgu", akis_is_id: "2026-12-05-1-uretim-ve-kurgu-1" } })]);
    semayaUygun("olay", join(k, "olaylar.jsonl"));
  });
});

describe("sertleştirme: iptal, yinelenen yayın, token/maliyet ve kimlik modu", () => {
  it("POST /calistirmalar/:id/iptal çalışan ve sıradaki çalıştırmaları KULLANICI_IPTAL ile kapatır", async () => {
    vi.stubEnv("SAHTE_SENARYO", "asili");
    const { kok, app } = await kur();
    const birinci = await baslat(app, { tur: "icerik" });
    const ikinci = await baslat(app, { tur: "icerik", not: "Sırada bekliyor" });

    // 1) Sıradaki çalıştırmayı iptal et
    const iptalSirada = await app.inject({ method: "POST", url: `/calistirmalar/${ikinci.govde.calistirma_id}/iptal` });
    expect(iptalSirada.statusCode).toBe(200);
    expect(iptalSirada.json()).toMatchObject({ durum: "hata", hata: { kod: "KULLANICI_IPTAL" } });
    expect(olaylar(kok, ikinci.govde.calistirma_id).at(-1)?.tur).toBe("bitis");

    // 2) Çalışan çalıştırmayı iptal et
    const iptalAktif = await app.inject({ method: "POST", url: `/calistirmalar/${birinci.govde.calistirma_id}/iptal` });
    expect(iptalAktif.statusCode).toBe(200);
    expect(iptalAktif.json()).toMatchObject({ durum: "hata", hata: { kod: "KULLANICI_IPTAL" } });
    const oa = await bitmesiniBekle(kok, birinci.govde.calistirma_id);
    expect(oa.at(-2)).toMatchObject({ tur: "hata", veri: { kod: "KULLANICI_IPTAL" } });

    // 3) Bitmiş çalıştırmada 409 CALISTIRMA_BITMIS, olmayan kimlikte 404
    const bitmis = await app.inject({ method: "POST", url: `/calistirmalar/${birinci.govde.calistirma_id}/iptal` });
    expect(bitmis.statusCode).toBe(409);
    expect(bitmis.json().kod).toBe("CALISTIRMA_BITMIS");
    expect((await app.inject({ method: "POST", url: "/calistirmalar/2026-01-01-9/iptal" })).statusCode).toBe(404);
  });

  it("yeniden başlatmada sıradaki işler aynı sırayla ve notlarıyla geri alınır; yürüyen hata olarak kapanır", async () => {
    vi.stubEnv("SAHTE_SENARYO", "asili");
    const { kok, y, c, app } = await kur();
    const r1 = (await baslat(app, { tur: "icerik" })).govde;
    const r2 = (await baslat(app, { tur: "icerik", not: "İkinci" })).govde;
    const r3 = (await baslat(app, { tur: "analiz" })).govde;
    expect([r1.sira, r2.sira, r3.sira]).toEqual([0, 1, 2]);
    await c.durdur(); // konteyner duruyor
    const durum = (id: string) => oku(join(kok, "veri", "calistirmalar", id, "durum.json"));
    expect(durum(r1.calistirma_id).durum).toBe("hata");
    expect([durum(r2.calistirma_id).durum, durum(r3.calistirma_id).durum]).toEqual(["sirada", "sirada"]);
    semayaUygun("calistir-istegi", join(kok, "veri", "calistirmalar", r2.calistirma_id, "calistir-istegi.json"));

    vi.stubEnv("SAHTE_SENARYO", "basarili");
    const dogrulayici = new Dogrulayici(join(SOZLESME, "semalar"));
    const yeni = new Calistirici(y, dogrulayici, sessiz);
    const yeniApp = sunucuKur(yeni, dogrulayici);
    kapatilacaklar.push(() => yeni.durdur(), () => yeniApp.close());
    const ayarlar = oku(y.ayarlarDosyasi);
    ayarlar.servisler.orkestrator = await dinle(yeniApp); // n8n akışları sonucu yeni sürece bildirir
    writeFileSync(y.ayarlarDosyasi, JSON.stringify(ayarlar));
    const geriAlinan: string[] = [];
    expect(await yeni.kurtar(geriAlinan)).toEqual([]);
    expect(geriAlinan).toEqual([r2.calistirma_id, r3.calistirma_id]);
    const k = await yeni.kuyrukDurumu();
    expect(k.ogeler.map((o) => [o.calistirma_id, o.not])).toEqual([[r2.calistirma_id, "İkinci"], [r3.calistirma_id, undefined]]);
    expect(await yeni.kurtar()).toEqual([]); // ikinci kez çağrılınca yeniden eklenmez

    const o2 = await bitmesiniBekle(kok, r2.calistirma_id);
    await bitmesiniBekle(kok, r3.calistirma_id);
    expect(o2.some((x) => x.tur === "uyari" && x.mesaj.includes("yeniden sıraya alındı"))).toBe(true);
    expect(durum(r2.calistirma_id).durum).toBe("onay_bekliyor");
    expect(durum(r3.calistirma_id).durum).toBe("tamamlandi");
    expect(Date.parse(durum(r3.calistirma_id).baslangic)).toBeGreaterThanOrEqual(Date.parse(durum(r2.calistirma_id).bitis) - 1000);
  });

  it("isteği okunamayan sıradaki iş yeniden başlatmada hata olarak kapanır", async () => {
    const { kok, c } = await kur();
    const klasor = join(kok, "veri", "calistirmalar", "2026-12-02-4");
    mkdirSync(klasor, { recursive: true });
    writeFileSync(join(klasor, "durum.json"), JSON.stringify({ ...ilkDurum("2026-12-02-4", "icerik"), durum: "sirada", siraya_alinma: "2026-12-02T08:00:00Z" }));
    const geriAlinan: string[] = [];
    expect(await c.kurtar(geriAlinan)).toEqual(["2026-12-02-4"]);
    expect(geriAlinan).toEqual([]);
    expect(oku(join(klasor, "durum.json"))).toMatchObject({ durum: "hata", hata: { kod: "SIRA_GERI_ALINAMADI" } });
    expect(olaylar(kok, "2026-12-02-4").at(-1).tur).toBe("bitis");
  });

  it("sırada en çok 10 iş bekler (409 KUYRUK_DOLU); sıradan çıkarılan iş kuyruktan düşer, arkasındakiler öne geçer", async () => {
    vi.stubEnv("SAHTE_SENARYO", "asili");
    const { kok, app } = await kur();
    const ids: string[] = [];
    for (let i = 0; i < 11; i++) {
      const r = await baslat(app, { tur: "icerik", not: `Video ${i + 1}` });
      expect([r.kod, r.govde.sira]).toEqual([202, i]);
      ids.push(r.govde.calistirma_id);
    }
    const dolu = await baslat(app, { tur: "icerik" });
    expect([dolu.kod, dolu.govde.kod]).toEqual([409, "KUYRUK_DOLU"]);
    // Yayın kendi şeridindedir; üretim kuyruğu dolu diye beklemez.
    onayListesi(kok, (v) => Object.assign(v[0], { durum: "onaylandi", karar: { karar_veren: "lider-test", zaman: "2026-12-04T09:00:00Z" } }));
    const yayin = await baslat(app, { tur: "yayin", video_id: "v-2026-12-04-1" });
    expect([yayin.kod, yayin.govde.sira]).toEqual([202, 0]);

    const iptal = await app.inject({ method: "POST", url: `/calistirmalar/${ids[2]}/iptal` });
    expect(iptal.json()).toMatchObject({ durum: "hata", hata: { kod: "KULLANICI_IPTAL" } });
    const k = (await app.inject({ method: "GET", url: "/kuyruk" })).json();
    const uretim = k.ogeler.filter((o: any) => o.serit === "uretim");
    expect(uretim.map((o: any) => o.calistirma_id)).toEqual(ids.filter((_, i) => i !== 2));
    expect(uretim.map((o: any) => o.sira)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(k.en_fazla_sirada).toBe(10);
    expect((await baslat(app, { tur: "icerik" })).kod).toBe(202); // yer açıldı
  });

  it("kuyruk tahmini: son başarılı üretimlerin ortanca süresinden yaklaşık başlama saati", async () => {
    vi.stubEnv("SAHTE_SENARYO", "asili");
    const { kok, app } = await kur();
    for (const [i, dk] of [[1, 30], [2, 40], [3, 20]] as const) {
      const id = `2026-12-01-${i}`;
      const klasor = join(kok, "veri", "calistirmalar", id);
      mkdirSync(klasor, { recursive: true });
      const bas = new Date(Date.UTC(2026, 11, 1, 8, 0, 0));
      writeFileSync(join(klasor, "durum.json"), JSON.stringify({ ...ilkDurum(id, "icerik"), baslangic: bas.toISOString(), bitis: new Date(bas.getTime() + dk * 60_000).toISOString(), durum: "onay_bekliyor" }));
    }
    const once = Date.now();
    await baslat(app, { tur: "icerik" });
    await baslat(app, { tur: "icerik" });
    await baslat(app, { tur: "analiz" }); // analizin geçmişi yok: tahmin yine verilir (öndekiler bilindiği için)
    const k = (await app.inject({ method: "GET", url: "/kuyruk" })).json();
    const [yuruyen, ikinci, analiz] = k.ogeler;
    const dk = (iso: string) => (Date.parse(iso) - once) / 60_000;
    expect(dk(yuruyen.tahmini_bitis)).toBeGreaterThan(29);
    expect(dk(yuruyen.tahmini_bitis)).toBeLessThan(31);
    expect(dk(ikinci.tahmini_baslama)).toBeCloseTo(dk(yuruyen.tahmini_bitis), 1);
    expect(dk(analiz.tahmini_baslama)).toBeGreaterThan(59);
    expect(dk(analiz.tahmini_baslama)).toBeLessThan(61);
  });

  it("aynı video için çift yayın isteği 409 YAYIN_SURUYOR ile reddedilir", async () => {
    const { kok, app } = await kur();
    onayListesi(kok, (v) => Object.assign(v[0], { durum: "onaylandi", karar: { karar_veren: "lider-test", zaman: "2026-12-04T09:00:00Z" } }));
    const r1 = await baslat(app, { tur: "yayin", video_id: "v-2026-12-04-1" });
    expect(r1.kod).toBe(202);
    const r2 = await baslat(app, { tur: "yayin", video_id: "v-2026-12-04-1" });
    expect(r2.kod).toBe(409);
    expect(r2.govde.kod).toBe("YAYIN_SURUYOR");
    await bitmesiniBekle(kok, r1.govde.calistirma_id);
  });

  it("stream-json result içindeki usage, total_cost_usd ve rate_limit yenilenmesi olaylara yazılır", () => {
    const c = new AkisCevirici();
    const [limit, sonuc] = [
      { type: "rate_limit_event", rate_limit_info: { status: "rejected", rateLimitType: "five_hour", resetsAt: "2026-12-07T02:10:00Z" } },
      {
        type: "result",
        subtype: "success",
        is_error: false,
        duration_ms: 12400,
        num_turns: 9,
        total_cost_usd: 0.4215,
        usage: { input_tokens: 1500, output_tokens: 320, cache_read_input_tokens: 4000, cache_creation_input_tokens: 600 },
        permission_denials: [],
      },
    ].flatMap((o) => c.cevir(o));

    expect(limit.mesaj).toContain("2026-12-07T02:10:00Z");
    expect(sonuc.veri).toMatchObject({
      sure_sn: 12,
      tur_sayisi: 9,
      izin_reddi_sayisi: 0,
      maliyet_usd: 0.4215,
      token: { girdi: 1500, cikti: 320, onbellek_okuma: 4000, onbellek_yazma: 600 },
    });
  });

  it("CLAUDE_KIMLIK_MODU abonelik ve api modlarında doğru anahtarı tutar; tur sınırlarını okur", () => {
    vi.stubEnv("CLAUDE_CODE_OAUTH_TOKEN", "oauth-1");
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-1");

    vi.stubEnv("CLAUDE_KIMLIK_MODU", "abonelik");
    const y0 = yapilandirmaOku();
    expect(y0.sefAzamiTur).toBe(90);
    expect(y0.analizAzamiTur).toBe(25);
    expect(y0.sohbetAzamiTur).toBe(30);

    vi.stubEnv("CLAUDE_SEF_AZAMI_TUR", "90");
    const y1 = yapilandirmaOku();
    const e1 = claudeOrtam(y1);
    expect(y1.sefAzamiTur).toBe(90);
    expect(e1.CLAUDE_CODE_OAUTH_TOKEN).toBe("oauth-1");
    expect(e1.ANTHROPIC_API_KEY).toBeUndefined();

    vi.stubEnv("CLAUDE_KIMLIK_MODU", "api");
    const y2 = yapilandirmaOku();
    const e2 = claudeOrtam(y2);
    expect(e2.ANTHROPIC_API_KEY).toBe("sk-ant-1");
    expect(e2.CLAUDE_CODE_OAUTH_TOKEN).toBeUndefined();
  });

  it("gunlukVideoPlanla günlük 3 farklı alan ve 2 gerçek + 1 animasyon dağılımını seçer", () => {
    const p1 = gunlukVideoPlanla("otomatik", [], []);
    expect(p1.hedefTur).toBe("gercek");
    expect(p1.kalanAlanlar).toEqual(["robotik", "matematik", "bilim"]);

    const p2 = gunlukVideoPlanla("otomatik", ["robotik"], ["gercek"]);
    expect(p2.hedefTur).toBe("animasyon");
    expect(p2.kalanAlanlar).toEqual(["matematik", "bilim"]);

    const p3 = gunlukVideoPlanla("otomatik", ["robotik", "matematik"], ["gercek", "animasyon"]);
    expect(p3.hedefTur).toBe("gercek");
    expect(p3.kalanAlanlar).toEqual(["bilim"]);

    expect(gunlukVideoPlanla("gercek", ["robotik"], ["gercek"]).hedefTur).toBe("gercek");
    expect(gunlukVideoPlanla("animasyon", [], []).hedefTur).toBe("animasyon");
  });

  it("içerik çalıştırması en güncel analiz raporunu ve konu önerilerini 0 token ile şef istemine ekler", async () => {
    const { kok, app } = await kur();
    const argDosyasi = join(kok, "claude-arg.json");
    vi.stubEnv("SAHTE_ARG_DOSYASI", argDosyasi);
    mkdirSync(join(kok, "veri", "analiz"), { recursive: true });
    writeFileSync(
      join(kok, "veri", "analiz", "2026-12-08.json"),
      JSON.stringify({ rapor_zamani: "2026-12-08T09:30:00Z", donem: "2026-12-07 / 2026-12-08", ozet: "Eski rapor.", konu_onerileri: [{ alan: "bilim", oneri: "Eski konu", gerekce: "eski" }] }),
    );
    writeFileSync(
      join(kok, "veri", "analiz", "2026-12-09.json"),
      JSON.stringify({
        rapor_zamani: "2026-12-09T16:20:09Z",
        donem: "2026-12-07 / 2026-12-09",
        ozet: "Fibonacci 206 izlenme ile öne çıktı.",
        konu_onerileri: [{ alan: "bilim", oneri: "Mıknatısın kutupları neden iter?", gerekce: "Bilim eksik" }],
      }),
    );

    const { govde } = await baslat(app, { tur: "icerik" });
    await bitmesiniBekle(kok, govde.calistirma_id);
    const argv: string[] = oku(argDosyasi).argv;
    const istem = argv[argv.indexOf("-p") + 1];
    expect(istem).toContain("Son analiz raporu (veri/analiz/2026-12-09.json, dönem 2026-12-07 / 2026-12-09): Fibonacci 206 izlenme ile öne çıktı.");
    expect(istem).toContain("Analiz konu önerileri (konu ajanına ilet): bilim: Mıknatısın kutupları neden iter?.");
    expect(istem).not.toContain("Eski rapor.");
  });

  it("içerik çalıştırması aktif hedefleri, işlenmemiş kararları ve son ret nedenlerini şef istemine ekler", async () => {
    const { kok, app } = await kur();
    const argDosyasi = join(kok, "claude-arg.json");
    vi.stubEnv("SAHTE_ARG_DOSYASI", argDosyasi);
    const hafiza = join(kok, "veri", "hafiza");
    mkdirSync(hafiza, { recursive: true });
    writeFileSync(join(hafiza, "hedefler.md"), "| Tarih | Hedef | Kaynak | Geçerlilik | Durum |\n|---|---|---|---|---|\n| 2026-12-01 | Robotik ağırlıklı | konuşma | süresiz | aktif |\n| 2026-01-01 | Eski hedef | konuşma | 2026-01-07 | aktif |\n");
    writeFileSync(join(hafiza, "kullanici-tercihleri.md"), "| Tarih | Tercih | Dayanak | Durum | Etkilediği alanlar |\n|---|---|---|---|---|\n| 2026-12-01 | İlk sahne hareketli | ret · v-2026-11-29-11 | aktif | senaryo |\n");
    const video = (video_id: string, not: string) => ({
      video_id, calistirma_klasoru: `veri/calistirmalar/${video_id.slice(2)}`, video_dosyasi: "son-video.mp4", baslik: "Deneme", aciklama_metni: "Deneme.", etiketler: ["#a", "#b", "#c"],
      durum: "reddedildi", olusturma_zamani: "2026-11-29T07:00:00Z", karar: { karar_veren: "kullanici", zaman: "2026-11-29T09:00:00Z", not },
    });
    writeFileSync(join(kok, "veri", "onay-listesi.json"), JSON.stringify({ videolar: [video("v-2026-11-29-11", "işlendi"), video("v-2026-11-29-1", "Giriş yavaş")] }));
    const eski = join(kok, "veri", "calistirmalar", "2026-11-29-1");
    mkdirSync(eski, { recursive: true });
    writeFileSync(join(eski, "dogrulama-1.json"), JSON.stringify({ konu_id: "x", tur_no: 1, sonuc: "reddedildi", kontrol_edilenler: ["oran"], gerekceler: [{ sorun: "Dişli yönü ters.", oneri: "Düzelt." }] }));

    const { govde } = await baslat(app, { tur: "icerik" });
    await bitmesiniBekle(kok, govde.calistirma_id);
    const argv: string[] = oku(argDosyasi).argv;
    const istem = argv[argv.indexOf("-p") + 1];
    expect(istem).toContain("Aktif kullanıcı hedefleri: Robotik ağırlıklı (geçerlilik: süresiz).");
    expect(istem).toContain("hafiza becerisiyle kapat): Eski hedef (2026-01-07).");
    expect(istem).toContain("Aktif kullanıcı tercihleri: İlk sahne hareketli.");
    expect(istem).toContain('İşlenmemiş onay/ret kararı: 1 → v-2026-11-29-1 ret (2026-11-29) "Deneme" not: "Giriş yavaş".');
    expect(istem).toContain("aynı hata yinelenmesin): Dişli yönü ters..");
  });
});

describe("Claude kotası", () => {
  it("üretimde ve analizde gelen kota olayı GET /claude-kota'da görünür, şemaya uygundur", async () => {
    const { kok, app } = await kur();
    onayListesi(kok);
    vi.stubEnv("SAHTE_KOTA", "0.61,0.3");
    const r = (await baslat(app, { tur: "icerik" })).govde;
    await bitmesiniBekle(kok, r.calistirma_id);
    let k = (await app.inject({ method: "GET", url: "/claude-kota" })).json();
    expect(k.pencereler).toMatchObject({ bes_saat: { kullanim_yuzde: 61, durum: "normal" }, haftalik: { kullanim_yuzde: 30, durum: "normal" } });
    expect(Date.now() - Date.parse(k.son_okuma)).toBeLessThan(60_000);
    semayaUygun("claude-kota", join(kok, "veri", "claude-kota.json"));

    vi.stubEnv("SAHTE_KOTA", "0.64,0.31");
    const a = (await baslat(app, { tur: "analiz" })).govde;
    await bitmesiniBekle(kok, a.calistirma_id);
    k = (await app.inject({ method: "GET", url: "/claude-kota" })).json();
    expect(k.pencereler).toMatchObject({ bes_saat: { kullanim_yuzde: 64 }, haftalik: { kullanim_yuzde: 31 } });
  });
});

describe("Claude kullanım sınırı", () => {
  const sinirOrtami = (kok: string, acilisSn: number) => {
    vi.stubEnv("SAHTE_SENARYO", "sinir");
    vi.stubEnv("SAHTE_SINIR_DOSYASI", join(kok, "sinir-doldu"));
    vi.stubEnv("SAHTE_SINIR_ACILIS", String(Math.floor(Date.now() / 1000) + acilisSn));
  };
  const durum = (kok: string, id: string) => oku(join(kok, "veri", "calistirmalar", id, "durum.json"));
  const calistirmalar = (kok: string) => execFileSync("ls", [join(kok, "veri", "calistirmalar")]).toString().trim().split("\n");

  it("sınıra takılan üretim sade nedenle biter; şerit açılışa kadar bekler, iş bir kez sıranın başında yeniden denenir", async () => {
    const { kok, app } = await kur({ sinirPayiMs: 0 });
    sinirOrtami(kok, 3);
    const r1 = (await baslat(app, { tur: "icerik", not: "Kara delikler" })).govde;
    const r2 = (await baslat(app, { tur: "icerik", not: "Fibonacci" })).govde;
    expect([r1.sira, r2.sira]).toEqual([0, 1]);
    const o1 = await bitmesiniBekle(kok, r1.calistirma_id);
    const d1 = durum(kok, r1.calistirma_id);
    expect(d1).toMatchObject({ durum: "hata", hata: { kod: "CLAUDE_SINIRI" } });
    expect(d1.hata.mesaj).toMatch(/^Claude kullanım sınırı doldu; \d{2}:\d{2}'(de|da|te|ta) açılıyor\. Bu video \d{2}:\d{2}'(de|da|te|ta) kendiliğinden bir kez yeniden başlayacak\.$/);
    expect(o1.find((o) => o.tur === "hata").mesaj).toBe(d1.hata.mesaj);
    // Kota: beş saatlik pencere dolu görünür.
    expect((await app.inject({ method: "GET", url: "/claude-kota" })).json().pencereler.bes_saat).toMatchObject({ kullanim_yuzde: 100, durum: "dolu" });

    // Yeniden deneme: yeni çalıştırma, aynı istek, sıranın başında; sıradaki ikinci iş de sınır açılana kadar bekler.
    const kuyruk = (await app.inject({ method: "GET", url: "/kuyruk" })).json();
    const kuyrukDosyasi = join(kok, "kuyruk.json");
    writeFileSync(kuyrukDosyasi, JSON.stringify(kuyruk));
    semayaUygun("kuyruk", kuyrukDosyasi);
    expect(kuyruk.bekleme).toMatchObject({ neden: "claude_siniri", serit: "uretim" });
    const [ilk, ikinci] = kuyruk.ogeler;
    expect(ikinci).toMatchObject({ calistirma_id: r2.calistirma_id, durum: "sirada", sira: 2 });
    expect(ilk).toMatchObject({ durum: "sirada", sira: 1, not: "Kara delikler", onceki_calistirma: r1.calistirma_id, en_erken_baslama: kuyruk.bekleme.acilis });
    const yeni = ilk.calistirma_id;
    const dy = durum(kok, yeni);
    expect(dy).toMatchObject({ durum: "sirada", yeniden_deneme: { onceki: r1.calistirma_id, neden: "claude_siniri" }, siraya_alinma: d1.siraya_alinma ?? d1.baslangic });
    semayaUygun("calistirma-durumu", join(kok, "veri", "calistirmalar", yeni, "durum.json"));
    semayaUygun("calistir-istegi", join(kok, "veri", "calistirmalar", yeni, "calistir-istegi.json"));

    // Sınır dolu iken başlatılan iş de sıraya girer ve ne zaman başlayacağı yanıtta yazar.
    const r3 = await baslat(app, { tur: "analiz" });
    expect(r3.govde).toMatchObject({ sira: 2, en_erken_baslama: kuyruk.bekleme.acilis });
    const yanitDosyasi = join(kok, "yanit.json");
    writeFileSync(yanitDosyasi, JSON.stringify(r3.govde));
    semayaUygun("calistir-yaniti", yanitDosyasi);

    const oy = await bitmesiniBekle(kok, yeni, 20_000);
    await bitmesiniBekle(kok, r2.calistirma_id);
    await bitmesiniBekle(kok, r3.govde.calistirma_id);
    expect(durum(kok, yeni).durum).toBe("onay_bekliyor");
    expect(durum(kok, r2.calistirma_id).durum).toBe("onay_bekliyor");
    expect(Date.parse(durum(kok, yeni).baslangic)).toBeGreaterThanOrEqual(Date.parse(kuyruk.bekleme.acilis) - 1000);
    expect(Date.parse(durum(kok, r2.calistirma_id).baslangic)).toBeGreaterThanOrEqual(Date.parse(durum(kok, yeni).bitis) - 1000);
    expect(durum(kok, yeni).en_erken_baslama).toBeUndefined();
    expect(oy.map((o) => o.mesaj).join("\n")).toMatch(/yeniden deneme olarak sıraya alındı[\s\S]*sınır açılınca[\s\S]*Sıra geldi/);
    // Tek yeniden deneme: üç istek, dört çalıştırma.
    expect(calistirmalar(kok)).toHaveLength(4);
  }, 40_000);

  it("yeniden deneme de sınıra takılırsa bir daha denenmez; sıradan çıkarılan yeniden deneme de geri gelmez", async () => {
    const { kok, app } = await kur({ sinirPayiMs: 0 });
    vi.stubEnv("SAHTE_SENARYO", "sinir"); // her çağrı sınıra takılır
    vi.stubEnv("SAHTE_SINIR_ACILIS", String(Math.floor(Date.now() / 1000) + 1));
    const r1 = (await baslat(app, { tur: "icerik" })).govde;
    await bitmesiniBekle(kok, r1.calistirma_id);
    const yeni = calistirmalar(kok).find((id) => id !== r1.calistirma_id)!;
    await bitmesiniBekle(kok, yeni, 20_000);
    expect(durum(kok, yeni)).toMatchObject({ durum: "hata", hata: { kod: "CLAUDE_SINIRI" }, yeniden_deneme: { onceki: r1.calistirma_id } });
    expect(durum(kok, yeni).hata.mesaj).toMatch(/zaten bir yeniden denemeydi; bir daha denenmeyecek/);
    expect(calistirmalar(kok)).toHaveLength(2);

    // Kullanıcı sıradaki yeniden denemeyi çıkarırsa iş biter, yenisi açılmaz.
    vi.stubEnv("SAHTE_SINIR_ACILIS", String(Math.floor(Date.now() / 1000) + 60));
    onayListesi(kok); // yayınlanmış bir video var: analiz, yorum için Claude'u başlatır
    const r2 = (await baslat(app, { tur: "analiz" })).govde;
    await bitmesiniBekle(kok, r2.calistirma_id);
    const k = (await app.inject({ method: "GET", url: "/kuyruk" })).json();
    expect(k.ogeler).toHaveLength(1);
    const iptal = await app.inject({ method: "POST", url: `/calistirmalar/${k.ogeler[0].calistirma_id}/iptal` });
    expect(iptal.json()).toMatchObject({ durum: "hata", hata: { kod: "KULLANICI_IPTAL" } });
    expect(calistirmalar(kok)).toHaveLength(4);
    // Sınır hâlâ dolu: yeni iş açılışı bekler.
    expect((await baslat(app, { tur: "icerik" })).govde.en_erken_baslama).toBeTruthy();
  }, 40_000);

  it("yeniden başlatmada sınırı bekleyen yeniden deneme bekleme anıyla geri alınır ve o anda başlar", async () => {
    const { kok, y, c, app } = await kur({ sinirPayiMs: 0 });
    sinirOrtami(kok, 4);
    const r1 = (await baslat(app, { tur: "icerik", not: "Kara delikler" })).govde;
    await bitmesiniBekle(kok, r1.calistirma_id);
    const yeni = calistirmalar(kok).find((id) => id !== r1.calistirma_id)!;
    const acilis = durum(kok, yeni).en_erken_baslama;
    expect(acilis).toBeTruthy();
    await c.durdur();
    expect(durum(kok, yeni).durum).toBe("sirada");

    const dogrulayici = new Dogrulayici(join(SOZLESME, "semalar"));
    const ikinci = new Calistirici(y, dogrulayici, sessiz);
    const ikinciApp = sunucuKur(ikinci, dogrulayici);
    kapatilacaklar.push(() => ikinci.durdur(), () => ikinciApp.close());
    const ayarlar = oku(y.ayarlarDosyasi);
    ayarlar.servisler.orkestrator = await dinle(ikinciApp);
    writeFileSync(y.ayarlarDosyasi, JSON.stringify(ayarlar));
    const geriAlinan: string[] = [];
    await ikinci.kurtar(geriAlinan);
    expect(geriAlinan).toEqual([yeni]);
    const k = await ikinci.kuyrukDurumu();
    expect(k.bekleme?.acilis).toBe(acilis);
    expect(k.ogeler[0]).toMatchObject({ calistirma_id: yeni, onceki_calistirma: r1.calistirma_id, en_erken_baslama: acilis });
    await bitmesiniBekle(kok, yeni, 20_000);
    expect(durum(kok, yeni).durum).toBe("onay_bekliyor");
    expect(Date.parse(durum(kok, yeni).baslangic)).toBeGreaterThanOrEqual(Date.parse(acilis) - 1000);
    expect(calistirmalar(kok)).toHaveLength(2);
  }, 40_000);
});

describe("Claude hesabını panelden değiştirme", () => {
  const ESKI = "sk-ant-oat01-eski-hesap-anahtari-0000000000";
  const YENI = "sk-ant-oat01-yeni-hesap-anahtari-1111111111";
  const durum = (kok: string, id: string) => oku(join(kok, "veri", "calistirmalar", id, "durum.json"));
  const calistirmalar = (kok: string) => execFileSync("ls", [join(kok, "veri", "calistirmalar")]).toString().trim().split("\n");
  const hesapKur = async (ek: Partial<Yapilandirma> = {}) => {
    vi.stubEnv("CLAUDE_CODE_OAUTH_TOKEN", ESKI);
    const hesapKlasoru = mkdtempSync(join(tmpdir(), "claude-hesap-"));
    const k = await kur({ claudeHesapKlasoru: hesapKlasoru, sinirPayiMs: 0, ...ek });
    const argDosyasi = join(k.kok, "argumanlar.json");
    vi.stubEnv("SAHTE_ARG_DOSYASI", argDosyasi);
    const degistir = (anahtar: unknown) => k.app.inject({ method: "PUT", url: "/claude-hesap", payload: { anahtar } as any });
    return { ...k, hesapKlasoru, argDosyasi, degistir };
  };
  const yanitUygun = (kok: string, govde: unknown, sema = "claude-hesap") => {
    const dosya = join(kok, `${sema}-yaniti.json`);
    writeFileSync(dosya, JSON.stringify(govde));
    semayaUygun(sema, dosya);
  };

  it("çalışan anahtar denenip kaydedilir; sonraki işler yeni hesapla, süren iş eskisiyle biter; anahtar hiçbir yanıtta yok", async () => {
    vi.stubEnv("SAHTE_BEKLEME_MS", "400");
    const { kok, app, hesapKlasoru, argDosyasi, degistir } = await hesapKur();
    const ilk = (await app.inject({ method: "GET", url: "/claude-hesap" })).json();
    expect(ilk).toEqual({ kimlik_modu: "abonelik", kaynak: "kurulum", deneniyor: false });
    yanitUygun(kok, ilk);

    // Süren üretim: eski anahtarla başladı.
    const r1 = (await baslat(app, { tur: "icerik" })).govde;
    for (let i = 0; i < 100 && !existsSync(argDosyasi); i++) await new Promise((r) => setTimeout(r, 20));
    expect(oku(argDosyasi).anahtar).toBe(ESKI);

    // Kopyalarken bölünmüş anahtar: boşluk ve satır sonu atılır.
    vi.stubEnv("SAHTE_KOTA", "0.07,0.02");
    const y = await degistir(`  ${YENI.slice(0, 20)}\n${YENI.slice(20)} \n`);
    expect(y.statusCode).toBe(200);
    const g = y.json();
    expect(g).toMatchObject({ kimlik_modu: "abonelik", kaynak: "panel", deneniyor: false, degistirilme: expect.any(String) });
    expect(g.mesaj).toBe("Yeni Claude hesabı kaydedildi. Bundan sonraki işler bu hesapla yapılır. Şu an süren üretim eski hesapla bitecek.");
    expect(y.body).not.toContain(YENI.slice(14));
    yanitUygun(kok, g);
    // Deneme: Haiku, araçsız, tek tur, boş klasörde (CLAUDE.md yüklenmez), oturum saklanmadan.
    const deneme = oku(argDosyasi);
    expect(deneme.anahtar).toBe(YENI);
    expect(deneme.argv).toEqual(expect.arrayContaining(["--model", "haiku", "--max-turns", "1", "--tools", "", "--no-session-persistence"]));
    expect(deneme.cwd).not.toBe(kok);
    expect(existsSync(deneme.cwd)).toBe(false); // deneme klasörü silindi

    const kayit = join(hesapKlasoru, "hesap.json");
    expect(oku(kayit)).toEqual({ anahtar: YENI, degistirilme: g.degistirilme });
    expect(statSync(kayit).mode & 0o777).toBe(0o600);
    expect((await app.inject({ method: "GET", url: "/claude-hesap" })).json()).toEqual({ kimlik_modu: "abonelik", kaynak: "panel", degistirilme: g.degistirilme, deneniyor: false });

    // Kota: eski hesabın kullanımı silindi, yeni hesabın denemede okunan kullanımı yazıldı.
    const kota = (await app.inject({ method: "GET", url: "/claude-kota" })).json();
    expect(kota.pencereler).toMatchObject({ bes_saat: { kullanim_yuzde: 7 }, haftalik: { kullanim_yuzde: 2 } });
    expect(Date.parse(kota.hesap_degisimi)).toBeGreaterThanOrEqual(Date.parse(g.degistirilme));
    semayaUygun("claude-kota", join(kok, "veri", "claude-kota.json"));

    await bitmesiniBekle(kok, r1.calistirma_id);
    expect(durum(kok, r1.calistirma_id).durum).toBe("onay_bekliyor");
    const r2 = (await baslat(app, { tur: "icerik" })).govde;
    await bitmesiniBekle(kok, r2.calistirma_id);
    expect(oku(argDosyasi).anahtar).toBe(YENI);
    for (const id of [r1.calistirma_id, r2.calistirma_id]) {
      const klasor = join(kok, "veri", "calistirmalar", id);
      for (const ad of ["olaylar.jsonl", "claude-akisi.jsonl", "durum.json"]) expect(readFileSync(join(klasor, ad), "utf8")).not.toContain("hesap-anahtari");
    }

    // Aynı anahtar yeniden girilirse hesap değişmiş sayılmaz (kota silinmez).
    const ayni = (await degistir(YENI)).json();
    expect(ayni.mesaj).toBe("Anahtar çalışıyor; bu hesap zaten kullanılıyordu.");
    expect((await app.inject({ method: "GET", url: "/claude-kota" })).json().hesap_degisimi).toBe(kota.hesap_degisimi);
  }, 30_000);

  it("çalışmayan anahtar kaydedilmez ve çalışan hesap bozulmaz; neden sade yazılır, anahtar geri gösterilmez", async () => {
    const { kok, app, hesapKlasoru, argDosyasi, degistir } = await hesapKur();
    const kota = { pencereler: { bes_saat: { kullanim_yuzde: 40, yenilenme: "2099-01-01T00:00:00Z", durum: "normal", okunma: "2026-12-23T12:00:00Z" } }, son_okuma: "2026-12-23T12:00:00Z" };
    writeFileSync(join(kok, "veri", "claude-kota.json"), JSON.stringify(kota));

    const gecersiz = await degistir("sk-ant-oat01-gecersiz-anahtar-2222222222");
    expect(gecersiz.statusCode).toBe(422);
    expect(gecersiz.json()).toEqual({ kod: "ANAHTAR_CALISMADI", mesaj: "Anahtar geçersiz, süresi dolmuş veya iptal edilmiş. claude setup-token komutuyla yeni bir anahtar alıp yeniden deneyin." });

    const agsiz = await degistir("sk-ant-oat01-agsiz-anahtar-3333333333");
    expect(agsiz.json()).toMatchObject({ kod: "ANAHTAR_CALISMADI", mesaj: expect.stringMatching(/^Claude'a ulaşılamadı/) });

    const api = await degistir("sk-ant-api03-bir-api-anahtari-4444444444");
    expect(api.statusCode).toBe(422);
    expect(api.json()).toMatchObject({ kod: "API_ANAHTARI" });
    expect(api.body).not.toContain("4444444444");

    for (const bozuk of ["kisa", "sk-ant-oat01-<script>-5555555555", 42, undefined]) {
      const y = await degistir(bozuk);
      expect(y.statusCode).toBe(422);
      expect(y.json().kod).toMatch(/^(GECERSIZ_ANAHTAR|GECERSIZ_ISTEK)$/);
    }

    expect(existsSync(join(hesapKlasoru, "hesap.json"))).toBe(false);
    expect((await app.inject({ method: "GET", url: "/claude-hesap" })).json().kaynak).toBe("kurulum");
    expect(oku(join(kok, "veri", "claude-kota.json"))).toEqual(kota);
    const r = (await baslat(app, { tur: "icerik" })).govde;
    await bitmesiniBekle(kok, r.calistirma_id);
    expect(oku(argDosyasi).anahtar).toBe(ESKI);
  }, 30_000);

  it("eski hesabın kullanım sınırını bekleyen iş, hesap değişince beklemeden başlar", async () => {
    const { kok, app, degistir } = await hesapKur();
    vi.stubEnv("SAHTE_SENARYO", "sinir");
    vi.stubEnv("SAHTE_SINIR_DOSYASI", join(kok, "sinir-doldu"));
    vi.stubEnv("SAHTE_SINIR_ACILIS", String(Math.floor(Date.now() / 1000) + 3600));
    const r1 = (await baslat(app, { tur: "icerik", not: "Kara delikler" })).govde;
    await bitmesiniBekle(kok, r1.calistirma_id);
    const k1 = (await app.inject({ method: "GET", url: "/kuyruk" })).json();
    expect(k1.bekleme).toMatchObject({ neden: "claude_siniri", serit: "uretim" });
    const yeni = k1.ogeler[0].calistirma_id;
    expect(durum(kok, yeni).en_erken_baslama).toBeTruthy();

    const g = (await degistir(YENI)).json();
    expect(g.mesaj).toBe("Yeni Claude hesabı kaydedildi. Bundan sonraki işler bu hesapla yapılır. Eski hesabın kullanım sınırını bekleyen iş artık beklemeden başlayacak.");
    const o = await bitmesiniBekle(kok, yeni);
    expect(durum(kok, yeni).durum).toBe("onay_bekliyor");
    expect(durum(kok, yeni).en_erken_baslama).toBeUndefined();
    expect(o.map((x) => x.mesaj).join("\n")).toMatch(/Claude hesabı değiştirildi; iş eski hesabın sınırını beklemeden sırası gelince başlar\.[\s\S]*Sıra geldi/);
    semayaUygun("olay", join(kok, "veri", "calistirmalar", yeni, "olaylar.jsonl"));
    const k2 = (await app.inject({ method: "GET", url: "/kuyruk" })).json();
    expect(k2.bekleme).toBeUndefined();
  }, 30_000);

  it("süren iş eski hesabın sınırına takılırsa yeni hesapla hemen bir kez yeniden denenir", async () => {
    const { kok, app, argDosyasi, degistir } = await hesapKur();
    vi.stubEnv("SAHTE_SENARYO", "sinir");
    vi.stubEnv("SAHTE_SINIR_DOSYASI", join(kok, "sinir-doldu"));
    vi.stubEnv("SAHTE_SINIR_BEKLEME_MS", "600");
    vi.stubEnv("SAHTE_SINIR_ACILIS", String(Math.floor(Date.now() / 1000) + 3600));
    const r1 = (await baslat(app, { tur: "icerik" })).govde;
    for (let i = 0; i < 100 && !existsSync(join(kok, "sinir-doldu")); i++) await new Promise((r) => setTimeout(r, 20));
    expect((await degistir(YENI)).statusCode).toBe(200);
    await bitmesiniBekle(kok, r1.calistirma_id);
    const d1 = durum(kok, r1.calistirma_id);
    expect(d1).toMatchObject({ durum: "hata", hata: { kod: "CLAUDE_SINIRI" } });
    expect(d1.hata.mesaj).toBe("Claude kullanım sınırı doldu (eski hesabın sınırı; Claude hesabı bu sırada değiştirildi). Bu video yeni hesapla hemen bir kez yeniden başlayacak.");
    expect((await app.inject({ method: "GET", url: "/kuyruk" })).json().bekleme).toBeUndefined();
    const yeni = calistirmalar(kok).find((id) => id !== r1.calistirma_id)!;
    await bitmesiniBekle(kok, yeni);
    expect(durum(kok, yeni)).toMatchObject({ durum: "onay_bekliyor", yeniden_deneme: { onceki: r1.calistirma_id } });
    expect(durum(kok, yeni).en_erken_baslama).toBeUndefined();
    expect(oku(argDosyasi).anahtar).toBe(YENI);
    // Eski hesabın sınır satırı kota kaydına yazılmadı (süreç değişimden önce başlamıştı).
    expect((await app.inject({ method: "GET", url: "/claude-kota" })).json().pencereler.bes_saat).toMatchObject({ kullanim_yuzde: 54, durum: "normal" });
  }, 30_000);

  it("yeni hesabın sınırı da doluysa anahtar kaydedilir, üretim o hesabın açılışını bekler", async () => {
    const { kok, app, hesapKlasoru, degistir } = await hesapKur();
    const acilis = Math.floor(Date.now() / 1000) + 3600;
    vi.stubEnv("SAHTE_SINIR_ACILIS", String(acilis));
    const y = await degistir("sk-ant-oat01-sinirli-hesap-6666666666");
    expect(y.statusCode).toBe(200);
    const g = y.json();
    expect(g.sinir_acilis).toBe(new Date(acilis * 1000).toISOString());
    expect(g.mesaj).toMatch(/^Yeni Claude hesabı kaydedildi\. Bundan sonraki işler bu hesapla yapılır\. Bu hesabın kullanım sınırı şu an dolu; \d{2}:\d{2}'(de|da|te|ta) açılıyor\. Üretim sınır açılınca başlar\.$/);
    yanitUygun(kok, g);
    expect(existsSync(join(hesapKlasoru, "hesap.json"))).toBe(true);
    expect((await app.inject({ method: "GET", url: "/claude-kota" })).json().pencereler.bes_saat).toMatchObject({ durum: "dolu" });
    const r = await baslat(app, { tur: "icerik" });
    expect(r.govde.en_erken_baslama).toBe(simdiIso(new Date(acilis * 1000)));
    await app.inject({ method: "POST", url: `/calistirmalar/${r.govde.calistirma_id}/iptal` });
  }, 30_000);

  it("aynı anda ikinci deneme beklemez (409); API modunda abonelik anahtarı değiştirilemez", async () => {
    vi.stubEnv("SAHTE_BEKLEME_MS", "500");
    const { degistir } = await hesapKur();
    const [a, b] = await Promise.all([degistir("sk-ant-oat01-yavas-hesap-7777777777"), new Promise((r) => setTimeout(r, 100)).then(() => degistir(YENI))]);
    expect(a.statusCode).toBe(200);
    expect(b.statusCode).toBe(409);
    expect(b.json().kod).toBe("DENEME_SURUYOR");

    const api = await hesapKur({ claudeKimlikModu: "api" });
    const y = await api.degistir(YENI);
    expect(y.statusCode).toBe(409);
    expect(y.json().kod).toBe("API_MODU");
    expect((await api.app.inject({ method: "GET", url: "/claude-hesap" })).json().kimlik_modu).toBe("api");
  }, 30_000);

  it("klasöre yazılamazsa anahtar çalışsa da kaydedilmez, hesap değişmiş sayılmaz ve ne yapılacağı yazılır", async () => {
    const { kok, app, degistir } = await hesapKur({ claudeHesapKlasoru: join(tmpdir(), "olmayan-klasor-" + Date.now(), "claude") });
    const y = await degistir(YENI);
    expect(y.statusCode).toBe(500);
    expect(y.json()).toMatchObject({ kod: "HESAP_YAZILAMADI", mesaj: expect.stringMatching(/gizli\/claude/) });
    expect(y.body).not.toContain("hesap-anahtari");
    expect((await app.inject({ method: "GET", url: "/claude-hesap" })).json()).toMatchObject({ kaynak: "kurulum", deneniyor: false });
    expect(existsSync(join(kok, "veri", "claude-kota.json"))).toBe(false);
  }, 30_000);

  it("claudeOrtam: panelden girilen anahtar .env'dekinin yerine geçer; API modunda kullanılmaz", () => {
    const klasor = mkdtempSync(join(tmpdir(), "claude-hesap-"));
    vi.stubEnv("CLAUDE_CODE_OAUTH_TOKEN", ESKI);
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-api-1");
    expect(claudeOrtam({ claudeKimlikModu: "abonelik", claudeHesapKlasoru: klasor }).CLAUDE_CODE_OAUTH_TOKEN).toBe(ESKI);
    writeFileSync(join(klasor, "hesap.json"), JSON.stringify({ anahtar: YENI, degistirilme: "2026-12-23T17:45:12Z" }));
    expect(claudeOrtam({ claudeKimlikModu: "abonelik", claudeHesapKlasoru: klasor }).CLAUDE_CODE_OAUTH_TOKEN).toBe(YENI);
    const api = claudeOrtam({ claudeKimlikModu: "api", claudeHesapKlasoru: klasor });
    expect(api.CLAUDE_CODE_OAUTH_TOKEN).toBeUndefined();
    expect(api.ANTHROPIC_API_KEY).toBe("sk-ant-api-1");
    // Bozuk dosya: .env'deki anahtarla devam edilir.
    writeFileSync(join(klasor, "hesap.json"), "{bozuk");
    expect(claudeOrtam({ claudeKimlikModu: "abonelik", claudeHesapKlasoru: klasor }).CLAUDE_CODE_OAUTH_TOKEN).toBe(ESKI);
    expect(yapilandirmaOku({ CLAUDE_HESAP_KLASORU: "/x" }).claudeHesapKlasoru).toBe("/x");
  });
});
