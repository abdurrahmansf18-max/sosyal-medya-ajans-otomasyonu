import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { uygulamaOlustur } from "../src/app.js";
import { AracHatasi } from "../src/hatalar.js";
import { Dogrulayici } from "../src/sema.js";
import type { AcikTunel, TunelAcici } from "../src/tunel.js";

const SOZLESME = process.env.SOZLESME_KLASORU ?? "/app/sozlesme";
const dogrulayici = new Dogrulayici(join(SOZLESME, "semalar"));
const ornek = (ad: string) => JSON.parse(readFileSync(join(SOZLESME, "ornekler", ad), "utf8"));
const ORNEK_ISTEK = ornek("instagram-yayinla-istegi.json");
const VIDEO = "v-2026-12-04-1";
const TOKEN = "GIZLI-DENEME-ANAHTARI-123";
const HESAP = "17841400000000000";
const TUNEL_URL = "https://deneme-adres.trycloudflare.com/0123abcd/video.mp4";
const SABIT_ZAMAN = new Date("2026-12-04T09:05:00.000Z");

let dizin: string;
let ayarDosyasi: string;
let listeYolu: string;
let kayitlar: { bilgi: any; mesaj: string }[];

function ayarla(mod: "sahte" | "gercek" | null) {
  const ayarlar = ornek("ayarlar.json");
  if (mod) ayarlar.instagram.yayin_modu = mod;
  else delete ayarlar.instagram;
  writeFileSync(ayarDosyasi, JSON.stringify(ayarlar));
}

const listeOku = () => JSON.parse(readFileSync(listeYolu, "utf8"));
const kayitBul = (id: string) => listeOku().videolar.find((v: any) => v.video_id === id);

/** Test onay listesi: örnek liste; istenirse bir kaydın durumu değiştirilir (geçerli karar nesnesiyle). */
function listeHazirla(degisiklik: Record<string, string> = {}) {
  const liste = ornek("onay-listesi.json");
  for (const [id, durum] of Object.entries(degisiklik)) {
    const k = liste.videolar.find((v: any) => v.video_id === id);
    k.durum = durum;
    k.karar ??= { karar_veren: "lider-test", zaman: "2026-12-04T08:50:00Z" };
  }
  writeFileSync(listeYolu, JSON.stringify(liste, null, 2) + "\n");
  expect(dogrulayici.dogrula("onay-listesi", liste)).toBeNull();
}

function calistirmaKopyala(klasor = "2026-12-04-1") {
  cpSync(join(SOZLESME, "ornekler/calistirma/2026-12-04-1"), join(dizin, "veri/calistirmalar", klasor), { recursive: true });
  rmSync(join(dizin, "veri/calistirmalar", klasor, "yayin.json"), { force: true });
}

function sahteTunel(): TunelAcici & { acilan: string[]; kapanan: number; ac: any } {
  const t: any = { acilan: [] as string[], kapanan: 0 };
  t.ac = vi.fn(async (yol: string): Promise<AcikTunel> => {
    t.acilan.push(yol);
    return { videoUrl: TUNEL_URL, kapat: async () => void t.kapanan++ };
  });
  return t;
}

type Senaryo = {
  durumlar?: string[];
  olusturmaHatasi?: any;
  permalinkHatasi?: boolean;
  /** Doğrudan yüklemede konteyner yanıtındaki uri (null: uri yok) */
  yuklemeUri?: string | null;
  /** Doğrudan yükleme yanıtı (varsayılan başarılı) */
  yuklemeCevabi?: { durum: number; govde: unknown };
  /** Hesaptaki gönderiler (GET /{hesap}/media); media_publish başarılı veya "yayında ama hata" ise eklenir */
  gonderiler?: { id: string; caption: string; permalink?: string; timestamp: string }[];
  /** media_publish yanıtı: hata döner; `yayinda` ise gönderi yine de yayınlanmıştır */
  yayinHatasi?: { hata: any; yayinda?: boolean };
  listeHatasi?: any;
};

const RUPLOAD = "https://rupload.facebook.com/ig-api-upload/v27.0/konteyner-1";

/** Sahte Instagram Graph API (Reels akışı) ve sahte rupload.facebook.com. Çağrılar kaydedilir. */
function sahteGraph(s: Senaryo = {}) {
  const cagrilar: { yontem: string; yol: string; sorgu: URLSearchParams; govde: URLSearchParams; yetki: string; url: string }[] = [];
  const yuklemeler: { url: string; yetki: string; offset: string; file_size: string; bayt: number }[] = [];
  const durumlar = [...(s.durumlar ?? ["IN_PROGRESS", "FINISHED"])];
  const gonderiler = [...(s.gonderiler ?? [])];
  let aciklama = "";
  const f = vi.fn(async (url: string, init?: any) => {
    const u = new URL(url);
    const cevap = (g: unknown, durum = 200) =>
      new Response(JSON.stringify(g), { status: durum, headers: { "content-type": "application/json" } });
    if (u.hostname === "rupload.facebook.com") {
      const h = init?.headers ?? {};
      yuklemeler.push({ url, yetki: h.Authorization, offset: h.offset, file_size: h.file_size, bayt: init?.body?.length ?? 0 });
      if (h.Authorization !== `OAuth ${TOKEN}`) return cevap({ debug_info: { retriable: false, type: "AuthError", message: "yetkisiz" } }, 400);
      const y = s.yuklemeCevabi ?? { durum: 200, govde: { success: true, message: "Upload Successful." } };
      return cevap(y.govde, y.durum);
    }
    const govde = new URLSearchParams(typeof init?.body === "string" ? init.body : "");
    cagrilar.push({ yontem: init?.method ?? "GET", yol: u.pathname, sorgu: u.searchParams, govde, yetki: init?.headers?.Authorization, url });
    if (init?.headers?.Authorization !== `Bearer ${TOKEN}`) {
      return cevap({ error: { message: "Invalid OAuth access token", code: 190 } }, 400);
    }
    const [, surum, id, alt] = u.pathname.split("/");
    expect(surum).toBe("v27.0");
    if (init?.method === "POST" && id === HESAP && alt === "media") {
      aciklama = govde.get("caption") ?? "";
      if (s.olusturmaHatasi) return cevap({ error: s.olusturmaHatasi }, 400);
      if (govde.get("upload_type") === "resumable") {
        return cevap(s.yuklemeUri === null ? { id: "konteyner-1" } : { id: "konteyner-1", uri: s.yuklemeUri ?? RUPLOAD });
      }
      return cevap({ id: "konteyner-1" });
    }
    if (!alt && id === "konteyner-1") return cevap({ id, status_code: durumlar.length > 1 ? durumlar.shift() : durumlar[0] });
    if (id === HESAP && alt === "media") return s.listeHatasi ? cevap({ error: s.listeHatasi }, 500) : cevap({ data: gonderiler });
    if (init?.method === "POST" && id === HESAP && alt === "media_publish") {
      if (!s.yayinHatasi || s.yayinHatasi.yayinda) {
        gonderiler.unshift({ id: "17900000000000099", caption: aciklama, permalink: "https://www.instagram.com/reel/DENEME/", timestamp: "2026-12-04T09:04:58+0000" });
      }
      return s.yayinHatasi ? cevap({ error: s.yayinHatasi.hata }, 500) : cevap({ id: "17900000000000099" });
    }
    if (!alt && id === "17900000000000099") {
      if (s.permalinkHatasi) return cevap({ error: { message: "geçici", code: 2 } }, 500);
      return cevap({ id, permalink: "https://www.instagram.com/reel/DENEME/" });
    }
    return cevap({ error: { message: "bilinmeyen uç", code: 100 } }, 400);
  });
  return { fetch: f as unknown as typeof fetch, cagrilar, yuklemeler, gonderiler, f };
}

/** `yontem` verilmezse tünel yolu sınanır (mevcut testler); null: ortam değişkeni hiç verilmez (varsayılan). */
function uygulama(
  s: { token?: string; hesap?: string; fetch?: typeof fetch; tunel?: TunelAcici; kilitBeklemeMs?: number; yontem?: "dogrudan" | "tunel" | null } = {},
) {
  const yontem = s.yontem === undefined ? "tunel" : s.yontem;
  return uygulamaOlustur({
    env: {
      SOZLESME_KLASORU: SOZLESME,
      AYARLAR_DOSYASI: ayarDosyasi,
      INSTAGRAM_ACCESS_TOKEN: s.token ?? "",
      INSTAGRAM_USER_ID: s.hesap ?? HESAP,
      ...(yontem ? { INSTAGRAM_YUKLEME_YONTEMI: yontem } : {}),
    },
    calismaDizini: dizin,
    fetch: s.fetch ?? (vi.fn(async () => { throw new Error("internete istek gitmemeli"); }) as any),
    tunel: s.tunel ?? sahteTunel(),
    simdi: () => SABIT_ZAMAN,
    bekle: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 5))),
    kayit: (bilgi, mesaj) => kayitlar.push({ bilgi, mesaj }),
    kilitBeklemeMs: s.kilitBeklemeMs,
  });
}

async function isBaslat(app: ReturnType<typeof uygulama>, govde: unknown) {
  const y = await app.inject({ method: "POST", url: "/isler", payload: govde as any });
  expect(y.statusCode).toBe(202);
  expect(dogrulayici.dogrula("is-baslatildi", y.json())).toBeNull();
  return y.json().is_id as string;
}

async function isBekle(app: ReturnType<typeof uygulama>, is_id: string) {
  for (let i = 0; i < 500; i++) {
    const d = (await app.inject({ method: "GET", url: `/isler/${is_id}` })).json();
    expect(dogrulayici.dogrula("is-durumu", d)).toBeNull();
    if (d.durum === "tamamlandi" || d.durum === "hata") return d;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error("iş bitmedi");
}

const isBitir = async (app: ReturnType<typeof uygulama>, govde: unknown) => isBekle(app, await isBaslat(app, govde));
const bekle = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeEach(() => {
  dizin = mkdtempSync(join(tmpdir(), "instagram-yayinla-"));
  mkdirSync(join(dizin, "veri/calistirmalar"), { recursive: true });
  ayarDosyasi = join(dizin, "veri/ayarlar.test.json");
  listeYolu = join(dizin, "veri/onay-listesi.json");
  kayitlar = [];
  ayarla("sahte");
  listeHazirla();
  calistirmaKopyala();
});

describe("HTTP API", () => {
  it("/saglik saglik şemasına uyar; mod ayarlardan her istekte yeniden okunur", async () => {
    const app = uygulama();
    const al = async () => (await app.inject({ method: "GET", url: "/saglik" })).json();
    const s = await al();
    expect(dogrulayici.dogrula("saglik", s)).toBeNull();
    expect(s).toEqual({ durum: "ok", arac: "instagram-yayinla", surum: "1.0.0", mod: "sahte" });
    ayarla("gercek");
    expect((await al()).mod).toBe("yok");
    ayarla(null); // ayarda instagram.yayin_modu yok → sahte
    expect((await al()).mod).toBe("sahte");
    rmSync(ayarDosyasi); // okunamıyor → sahte
    expect((await al()).mod).toBe("sahte");
  });

  it("şemaya uymayan gövde → 422 GECERSIZ_ISTEK; bilinmeyen is_id → 404 IS_BULUNAMADI", async () => {
    const app = uygulama();
    for (const govde of [{}, { video_id: "" }, { video_id: VIDEO, fazla: 1 }, { video_id: VIDEO, yayin_modu: "canli" }]) {
      const y = await app.inject({ method: "POST", url: "/isler", payload: govde });
      expect(y.statusCode).toBe(422);
      expect(y.json().kod).toBe("GECERSIZ_ISTEK");
    }
    const bozuk = await app.inject({ method: "POST", url: "/isler", payload: "{bozuk", headers: { "content-type": "application/json" } });
    expect(bozuk.statusCode).toBe(422);
    expect(bozuk.json().kod).toBe("GECERSIZ_ISTEK");
    const y = await app.inject({ method: "GET", url: "/isler/is-yok" });
    expect(y.statusCode).toBe(404);
    expect(y.json()).toEqual({ kod: "IS_BULUNAMADI", mesaj: expect.any(String) });
  });
});

describe("Onay kontrolü (kodla)", () => {
  it("örnek istek + örnek liste (bekliyor) → ONAY_YOK; is-durumu-hata örneğiyle aynı biçim", async () => {
    const d = await isBitir(uygulama(), ORNEK_ISTEK);
    const beklenen = ornek("is-durumu-hata.json");
    expect(Object.keys(d).sort()).toEqual(Object.keys(beklenen).sort());
    expect(d).toMatchObject({ arac: "instagram-yayinla", durum: "hata", hata: { kod: "ONAY_YOK" } });
    expect(d.hata.mesaj).toContain("bekliyor");
  });

  it("reddedildi, yayinlandi ve listede olmayan video → ONAY_YOK; liste birebir aynı, Instagram'a/tünele istek yok", async () => {
    const graph = sahteGraph();
    const tunel = sahteTunel();
    ayarla("gercek"); // gerçek modda bile onaysız video için hiçbir dış istek yapılmaz
    const app = uygulama({ token: TOKEN, fetch: graph.fetch, tunel });
    const once = readFileSync(listeYolu);
    for (const video_id of [VIDEO, "v-2026-11-29-1", "v-2026-11-28-1", "v-listede-yok"]) {
      const d = await isBitir(app, { video_id });
      expect(d.hata.kod).toBe("ONAY_YOK");
    }
    expect(readFileSync(listeYolu).equals(once)).toBe(true);
    expect(graph.f).not.toHaveBeenCalled();
    expect(tunel.ac).not.toHaveBeenCalled();
    expect(existsSync(join(dizin, "veri/onay-listesi.kilit"))).toBe(false);
    expect(existsSync(join(dizin, "veri/calistirmalar/2026-12-04-1/yayin.json"))).toBe(false);
  });

  it("bağlı hesabı olmayan içerik alanının onaylı videosu → HESAP_YOK; liste aynı, dış istek yok; Bilim ve hesap: ana yayınlanır", async () => {
    listeHazirla({ [VIDEO]: "onaylandi" });
    const liste = listeOku();
    const kayit = liste.videolar.find((v: any) => v.video_id === VIDEO);
    kayit.icerik_alani = "yemek-tarifleri";
    writeFileSync(listeYolu, JSON.stringify(liste, null, 2) + "\n");
    expect(dogrulayici.dogrula("onay-listesi", liste)).toBeNull();
    const graph = sahteGraph();
    const tunel = sahteTunel();
    ayarla("gercek");
    const app = uygulama({ token: TOKEN, fetch: graph.fetch, tunel });
    const once = readFileSync(listeYolu);
    const d = await isBitir(app, { video_id: VIDEO });
    expect(d.hata.kod).toBe("HESAP_YOK");
    expect(d.hata.mesaj).toContain("yemek-tarifleri");
    expect(readFileSync(listeYolu).equals(once)).toBe(true);
    expect(graph.f).not.toHaveBeenCalled();
    expect(tunel.ac).not.toHaveBeenCalled();

    // Kayıtta başka bir hesap yazıyorsa da yayınlanmaz (bu araç yalnızca ana hesaba paylaşır).
    kayit.icerik_alani = "bilim";
    kayit.hesap = "ikinci";
    writeFileSync(listeYolu, JSON.stringify(liste, null, 2) + "\n");
    expect((await isBitir(uygulama(), { video_id: VIDEO })).hata.kod).toBe("HESAP_YOK");

    // Bilim alanı (veya hesap: ana) sahte modda yayınlanır.
    calistirmaKopyala();
    kayit.hesap = "ana";
    writeFileSync(listeYolu, JSON.stringify(liste, null, 2) + "\n");
    ayarla("sahte");
    const tamam = await isBitir(uygulama(), { video_id: VIDEO });
    expect(tamam.durum).toBe("tamamlandi");
    expect(kayitBul(VIDEO)).toMatchObject({ durum: "yayinlandi", hesap: "ana", icerik_alani: "bilim" });
  });

  it("onay listesi okunamazsa ONAY_LISTESI_OKUNAMADI; veri/ dışı liste yolu GECERSIZ_YOL", async () => {
    const app = uygulama();
    rmSync(listeYolu);
    expect((await isBitir(app, { video_id: VIDEO })).hata.kod).toBe("ONAY_LISTESI_OKUNAMADI");
    expect((await isBitir(app, { video_id: VIDEO, onay_listesi_dosyasi: "../disari.json" })).hata.kod).toBe("GECERSIZ_YOL");
    expect((await isBitir(app, { video_id: VIDEO, onay_listesi_dosyasi: "veri/../../disari.json" })).hata.kod).toBe("GECERSIZ_YOL");
  });
});

describe("Sahte yayın", () => {
  it("onaylı video yayınlanır: sonuç, onay kaydı ve yayin.json; diğer kayıtlar değişmez; ikinci kez ONAY_YOK", async () => {
    listeHazirla({ [VIDEO]: "onaylandi" });
    const once = listeOku();
    const app = uygulama();
    const d = await isBitir(app, ORNEK_ISTEK);
    expect(d.durum).toBe("tamamlandi");
    expect(d.ilerleme).toBe(1);
    expect(dogrulayici.dogrula("yayin-sonucu", d.sonuc)).toBeNull();
    expect(d.sonuc).toEqual({ video_id: VIDEO, medya_id: `sahte-${VIDEO}`, yayin_zamani: "2026-12-04T09:05:00Z", yayin_modu: "sahte" });

    const sonra = listeOku();
    expect(dogrulayici.dogrula("onay-listesi", sonra)).toBeNull();
    const k = sonra.videolar.find((v: any) => v.video_id === VIDEO);
    expect(k.durum).toBe("yayinlandi");
    expect(k.yayin).toEqual({ medya_id: `sahte-${VIDEO}`, zaman: "2026-12-04T09:05:00Z" });
    const { durum: _d, yayin: _y, ...kalanSonra } = k;
    const { durum: _d2, ...kalanOnce } = once.videolar.find((v: any) => v.video_id === VIDEO);
    expect(kalanSonra).toEqual(kalanOnce); // açıklama, etiketler, karar değişmedi
    expect(sonra.videolar.filter((v: any) => v.video_id !== VIDEO)).toEqual(once.videolar.filter((v: any) => v.video_id !== VIDEO));

    const yayinJson = JSON.parse(readFileSync(join(dizin, "veri/calistirmalar/2026-12-04-1/yayin.json"), "utf8"));
    expect(dogrulayici.dogrula("yayin-sonucu", yayinJson)).toBeNull();
    expect(yayinJson).toEqual(d.sonuc);
    expect(existsSync(join(dizin, "veri/onay-listesi.kilit"))).toBe(false);

    const ikinci = await isBitir(app, ORNEK_ISTEK);
    expect(ikinci.hata.kod).toBe("ONAY_YOK");
    expect(ikinci.hata.mesaj).toContain("yayinlandi");
  });

  it("istekte ve ayarda mod yokken sahte çalışır; istekteki yayin_modu ayarı geçersiz kılar", async () => {
    listeHazirla({ [VIDEO]: "onaylandi" });
    ayarla(null);
    const app = uygulama({ token: TOKEN });
    expect((await app.inject({ method: "GET", url: "/saglik" })).json().mod).toBe("sahte");
    expect((await isBitir(app, { video_id: VIDEO })).sonuc.yayin_modu).toBe("sahte");

    // Ayar gercek, istek sahte → sahte (internete istek yok)
    listeHazirla({ [VIDEO]: "onaylandi" });
    ayarla("gercek");
    expect((await isBitir(app, { video_id: VIDEO, yayin_modu: "sahte" })).sonuc.yayin_modu).toBe("sahte");

    // Ayar sahte, istek gercek → gerçek akış (sahte Graph ile)
    listeHazirla({ [VIDEO]: "onaylandi" });
    ayarla("sahte");
    const graph = sahteGraph();
    const d = await isBitir(uygulama({ token: TOKEN, fetch: graph.fetch }), { video_id: VIDEO, yayin_modu: "gercek" });
    expect(d.sonuc.yayin_modu).toBe("gercek");
  });

  it("video dosyası yoksa VIDEO_BULUNAMADI; kayıt yayin_hatasi + hata, yayin.json yazılmaz", async () => {
    listeHazirla({ [VIDEO]: "onaylandi" });
    rmSync(join(dizin, "veri/calistirmalar/2026-12-04-1/son-video.mp4"));
    const d = await isBitir(uygulama(), { video_id: VIDEO });
    expect(d.hata.kod).toBe("VIDEO_BULUNAMADI");
    const k = kayitBul(VIDEO);
    expect(k.durum).toBe("yayin_hatasi");
    expect(k.hata.kod).toBe("VIDEO_BULUNAMADI");
    expect(dogrulayici.dogrula("onay-listesi", listeOku())).toBeNull();
    expect(existsSync(join(dizin, "veri/calistirmalar/2026-12-04-1/yayin.json"))).toBe(false);
  });

  it("yayin_hatasi kaydı yeniden yayınlanabilir; başarıda yayinlandi olur ve hata kaldırılır", async () => {
    calistirmaKopyala("2026-11-27-1");
    expect(kayitBul("v-2026-11-27-1").durum).toBe("yayin_hatasi");
    const d = await isBitir(uygulama(), { video_id: "v-2026-11-27-1" });
    expect(d.durum).toBe("tamamlandi");
    const k = kayitBul("v-2026-11-27-1");
    expect(k.durum).toBe("yayinlandi");
    expect(k.hata).toBeUndefined();
    expect(k.yayin.medya_id).toBe("sahte-v-2026-11-27-1");
    expect(dogrulayici.dogrula("onay-listesi", listeOku())).toBeNull();
  });

  it("yapay zekâ etiketi: wan-uret/gorsel-uret sahnesi varsa is_ai_generated eklenir, yoksa eklenmez", async () => {
    const parametre = () => kayitlar.filter((k) => k.mesaj.startsWith("sahte mod")).at(-1)!.bilgi.parametreler;
    const plan = join(dizin, "veri/calistirmalar/2026-12-04-1/sahne-plani.json");

    listeHazirla({ [VIDEO]: "onaylandi" });
    await isBitir(uygulama(), { video_id: VIDEO }); // örnek plan: wan-uret + threejs-render + gorsel-uret
    expect(parametre()).toEqual({
      media_type: "REELS",
      caption: `${kayitBul(VIDEO).aciklama_metni}\n\n#robotik #mühendislik #bilim #dişli`,
      share_to_feed: "true",
      is_ai_generated: "true",
    });

    const p = JSON.parse(readFileSync(plan, "utf8"));
    p.sahneler = p.sahneler.filter((s: any) => s.arac === "threejs-render");
    writeFileSync(plan, JSON.stringify(p));
    listeHazirla({ [VIDEO]: "onaylandi" });
    await isBitir(uygulama(), { video_id: VIDEO });
    expect(parametre()).not.toHaveProperty("is_ai_generated");

    rmSync(plan); // plan okunamıyorsa güvenli taraf: etiket eklenir
    listeHazirla({ [VIDEO]: "onaylandi" });
    await isBitir(uygulama(), { video_id: VIDEO });
    expect(parametre().is_ai_generated).toBe("true");
  });
});

describe("onay-listesi.json kilit kuralı", () => {
  const kilit = () => join(dizin, "veri/onay-listesi.kilit");

  it("kilit varken bekler; kilit altında dosyayı yeniden okur (başkasının değişikliği korunur); sonra kilidi siler", async () => {
    listeHazirla({ [VIDEO]: "onaylandi" });
    mkdirSync(kilit()); // başka bir yazıcı (ör. panel) kilidi tutuyor
    const app = uygulama();
    const is_id = await isBaslat(app, { video_id: VIDEO });
    await bekle(300);
    expect((await app.inject({ method: "GET", url: `/isler/${is_id}` })).json().durum).toBe("calisiyor");

    // Panel kilit altında başka bir kaydı değiştirir (ret kararı) ve kilidi bırakır.
    const liste = listeOku();
    const diger = liste.videolar.find((v: any) => v.video_id === "v-2026-11-30-1");
    diger.durum = "reddedildi";
    diger.karar = { karar_veren: "kullanici", zaman: "2026-12-04T09:00:00Z", not: "kilit testi" };
    writeFileSync(listeYolu, JSON.stringify(liste, null, 2));
    rmSync(kilit(), { recursive: true });

    const d = await isBekle(app, is_id);
    expect(d.durum).toBe("tamamlandi");
    const son = listeOku();
    expect(son.videolar.find((v: any) => v.video_id === VIDEO).durum).toBe("yayinlandi");
    expect(son.videolar.find((v: any) => v.video_id === "v-2026-11-30-1").karar.not).toBe("kilit testi"); // yeniden okundu
    expect(existsSync(kilit())).toBe(false);
  });

  it("30 sn'den eski (bayat) kilit kaldırılır ve yazma yapılır", async () => {
    listeHazirla({ [VIDEO]: "onaylandi" });
    mkdirSync(kilit());
    const eski = new Date(Date.now() - 60_000);
    utimesSync(kilit(), eski, eski);
    const d = await isBitir(uygulama(), { video_id: VIDEO });
    expect(d.durum).toBe("tamamlandi");
    expect(kayitBul(VIDEO).durum).toBe("yayinlandi");
    expect(existsSync(kilit())).toBe(false);
  });

  it("kilit süresinde alınamazsa KILIT_ALINAMADI; liste değişmez ve yayin.json geri alınır", async () => {
    listeHazirla({ [VIDEO]: "onaylandi" });
    const once = readFileSync(listeYolu);
    mkdirSync(kilit());
    const d = await isBitir(uygulama({ kilitBeklemeMs: 200 }), { video_id: VIDEO });
    expect(d.hata.kod).toBe("KILIT_ALINAMADI");
    expect(readFileSync(listeYolu).equals(once)).toBe(true);
    expect(existsSync(join(dizin, "veri/calistirmalar/2026-12-04-1/yayin.json"))).toBe(false);
    expect(existsSync(kilit())).toBe(true); // başkasının kilidine dokunulmadı
  });
});

describe("Gerçek yayın akışı (sahte Graph API ve sahte tünel ile)", () => {
  beforeEach(() => {
    listeHazirla({ [VIDEO]: "onaylandi" });
    ayarla("gercek");
  });

  it("Reels: konteyner → durum FINISHED → media_publish → permalink; tünel açılır ve kapanır", async () => {
    const graph = sahteGraph();
    const tunel = sahteTunel();
    const app = uygulama({ token: TOKEN, fetch: graph.fetch, tunel });
    const d = await isBitir(app, { video_id: VIDEO });
    expect(d.durum).toBe("tamamlandi");
    expect(d.sonuc).toEqual({
      video_id: VIDEO,
      medya_id: "17900000000000099",
      permalink: "https://www.instagram.com/reel/DENEME/",
      yayin_zamani: "2026-12-04T09:05:00Z",
      yayin_modu: "gercek",
    });
    expect(tunel.acilan).toEqual([join(dizin, "veri/calistirmalar/2026-12-04-1/son-video.mp4")]);
    expect(tunel.kapanan).toBe(1);

    const olustur = graph.cagrilar[0];
    expect(olustur.yontem).toBe("POST");
    expect(olustur.yol).toBe(`/v27.0/${HESAP}/media`);
    expect(Object.fromEntries(olustur.govde)).toEqual({
      media_type: "REELS",
      caption: `${kayitBul(VIDEO).aciklama_metni}\n\n#robotik #mühendislik #bilim #dişli`,
      share_to_feed: "true",
      is_ai_generated: "true",
      video_url: TUNEL_URL,
    });
    expect(graph.cagrilar.map((c) => `${c.yontem} ${c.yol}`)).toEqual([
      `POST /v27.0/${HESAP}/media`,
      "GET /v27.0/konteyner-1",
      "GET /v27.0/konteyner-1",
      `POST /v27.0/${HESAP}/media_publish`,
      "GET /v27.0/17900000000000099",
    ]);
    expect(graph.cagrilar[3].govde.get("creation_id")).toBe("konteyner-1");
    for (const c of graph.cagrilar) {
      expect(c.yetki).toBe(`Bearer ${TOKEN}`);
      expect(c.url).not.toContain(TOKEN);
      expect(c.govde.toString()).not.toContain(TOKEN);
    }

    const k = kayitBul(VIDEO);
    expect(k.durum).toBe("yayinlandi");
    expect(k.yayin).toEqual({ medya_id: "17900000000000099", permalink: "https://www.instagram.com/reel/DENEME/", zaman: "2026-12-04T09:05:00Z" });
    const yayinJson = JSON.parse(readFileSync(join(dizin, "veri/calistirmalar/2026-12-04-1/yayin.json"), "utf8"));
    expect(yayinJson).toEqual(d.sonuc);
  });

  it("Instagram videoyu işleyemezse (ERROR) yayin_hatasi + INSTAGRAM_HATASI; tünel kapanır; yayin.json yok", async () => {
    const graph = sahteGraph({ durumlar: ["IN_PROGRESS", "ERROR"] });
    const tunel = sahteTunel();
    const d = await isBitir(uygulama({ token: TOKEN, fetch: graph.fetch, tunel }), { video_id: VIDEO });
    expect(d.hata.kod).toBe("INSTAGRAM_HATASI");
    expect(d.hata.mesaj).toContain("status_code: ERROR");
    expect(tunel.kapanan).toBe(1);
    expect(graph.cagrilar.some((c) => c.yol.endsWith("media_publish"))).toBe(false);
    const k = kayitBul(VIDEO);
    expect(k).toMatchObject({ durum: "yayin_hatasi", hata: { kod: "INSTAGRAM_HATASI" } });
    expect(k.yayin).toBeUndefined();
    expect(existsSync(join(dizin, "veri/calistirmalar/2026-12-04-1/yayin.json"))).toBe(false);

    // Yeniden deneme başarılı olunca hata kaldırılır.
    const d2 = await isBitir(uygulama({ token: TOKEN, fetch: sahteGraph().fetch, tunel }), { video_id: VIDEO });
    expect(d2.durum).toBe("tamamlandi");
    expect(kayitBul(VIDEO).hata).toBeUndefined();
  });

  it("INSTAGRAM_ACCESS_TOKEN boş → ANAHTAR_YOK; Instagram'a ve tünele istek yok; servis çalışmaya devam eder", async () => {
    const graph = sahteGraph();
    const tunel = sahteTunel();
    const app = uygulama({ token: "", fetch: graph.fetch, tunel });
    const d = await isBitir(app, { video_id: VIDEO });
    expect(d.hata.kod).toBe("ANAHTAR_YOK");
    expect(graph.f).not.toHaveBeenCalled();
    expect(tunel.ac).not.toHaveBeenCalled();
    expect((await app.inject({ method: "GET", url: "/saglik" })).statusCode).toBe(200);
    expect(kayitBul(VIDEO)).toMatchObject({ durum: "yayin_hatasi", hata: { kod: "ANAHTAR_YOK" } });
  });

  it("INSTAGRAM_USER_ID boş → HESAP_KIMLIGI_YOK", async () => {
    const d = await isBitir(uygulama({ token: TOKEN, hesap: "", fetch: sahteGraph().fetch }), { video_id: VIDEO });
    expect(d.hata.kod).toBe("HESAP_KIMLIGI_YOK");
  });

  it("Instagram hataları: geçersiz anahtar → ANAHTAR_GECERSIZ, yayın sınırı → PAYLASIM_SINIRI, yetki → YETKI_YOK", async () => {
    const d1 = await isBitir(uygulama({ token: "YANLIS", fetch: sahteGraph().fetch }), { video_id: VIDEO });
    expect(d1.hata.kod).toBe("ANAHTAR_GECERSIZ");
    for (const [hata, kod] of [
      [{ message: "Application request limit reached", code: 9, error_subcode: 2207042 }, "PAYLASIM_SINIRI"],
      [{ message: "Permissions error", code: 10 }, "YETKI_YOK"],
      [{ message: "Invalid parameter", code: 100, error_user_msg: "Video biçimi desteklenmiyor" }, "INSTAGRAM_HATASI"],
    ] as const) {
      listeHazirla({ [VIDEO]: "onaylandi" });
      const tunel = sahteTunel();
      const d = await isBitir(uygulama({ token: TOKEN, fetch: sahteGraph({ olusturmaHatasi: hata }).fetch, tunel }), { video_id: VIDEO });
      expect(d.hata.kod).toBe(kod);
      expect(tunel.kapanan).toBe(1);
    }
  });

  it("tünel açılamazsa TUNEL_ACILAMADI; Instagram'a istek gitmez", async () => {
    const graph = sahteGraph();
    const tunel: TunelAcici = { ac: async () => { throw new AracHatasi("TUNEL_ACILAMADI", "deneme"); } };
    const d = await isBitir(uygulama({ token: TOKEN, fetch: graph.fetch, tunel }), { video_id: VIDEO });
    expect(d.hata.kod).toBe("TUNEL_ACILAMADI");
    expect(graph.f).not.toHaveBeenCalled();
    expect(kayitBul(VIDEO).durum).toBe("yayin_hatasi");
  });

  it("permalink alınamazsa yayın yine başarılıdır (permalink isteğe bağlı)", async () => {
    const d = await isBitir(uygulama({ token: TOKEN, fetch: sahteGraph({ permalinkHatasi: true }).fetch }), { video_id: VIDEO });
    expect(d.durum).toBe("tamamlandi");
    expect(d.sonuc.permalink).toBeUndefined();
    expect(kayitBul(VIDEO).yayin.medya_id).toBe("17900000000000099");
  });

  it("aynı video için ikinci iş, ilki sürerken YAYIN_SURUYOR alır (çift gönderi yok)", async () => {
    let birak!: () => void;
    const tunel: TunelAcici = {
      ac: async () => {
        await new Promise<void>((r) => (birak = r));
        return { videoUrl: TUNEL_URL, kapat: async () => {} };
      },
    };
    const app = uygulama({ token: TOKEN, fetch: sahteGraph().fetch, tunel });
    const ilk = await isBaslat(app, { video_id: VIDEO });
    await bekle(50);
    const ikinci = await isBitir(app, { video_id: VIDEO });
    expect(ikinci.hata.kod).toBe("YAYIN_SURUYOR");
    expect(kayitBul(VIDEO).durum).toBe("onaylandi");
    birak();
    expect((await isBekle(app, ilk)).durum).toBe("tamamlandi");
  });

  it("Instagram'da yayınlandıktan sonra kayıt yazılamazsa YAYIN_KAYDEDILEMEDI; kayıt yayin_hatasi YAPILMAZ", async () => {
    const tunel: TunelAcici = {
      ac: async () => ({ videoUrl: TUNEL_URL, kapat: async () => void mkdirSync(join(dizin, "veri/onay-listesi.kilit")) }),
    };
    const d = await isBitir(uygulama({ token: TOKEN, fetch: sahteGraph().fetch, tunel, kilitBeklemeMs: 200 }), { video_id: VIDEO });
    expect(d.hata.kod).toBe("YAYIN_KAYDEDILEMEDI");
    expect(d.hata.mesaj).toContain("17900000000000099");
    expect(kayitBul(VIDEO).durum).toBe("onaylandi"); // yeniden deneme çift gönderi açmasın
  });

  it("anahtar hiçbir yanıtta ve kayıtta (log) geçmez", async () => {
    const app = uygulama({ token: TOKEN, fetch: sahteGraph().fetch });
    const yanitlar = [JSON.stringify(await isBitir(app, { video_id: VIDEO }))];
    listeHazirla({ [VIDEO]: "onaylandi" });
    yanitlar.push(JSON.stringify(await isBitir(uygulama({ token: TOKEN, fetch: sahteGraph({ durumlar: ["ERROR"] }).fetch }), { video_id: VIDEO })));
    yanitlar.push((await app.inject({ method: "GET", url: "/saglik" })).body);
    expect(kayitlar.length).toBeGreaterThan(0);
    expect(yanitlar.join("\n") + JSON.stringify(kayitlar)).not.toContain(TOKEN);
  });
});

describe("Doğrudan yükleme (varsayılan; sahte Graph API ve sahte rupload ile)", () => {
  const VIDEO_YOLU = () => join(dizin, "veri/calistirmalar/2026-12-04-1/son-video.mp4");

  beforeEach(() => {
    listeHazirla({ [VIDEO]: "onaylandi" });
    ayarla("gercek");
  });

  it("ortam değişkeni yokken doğrudan yükler: resumable konteyner → rupload → FINISHED → media_publish; tünel açılmaz", async () => {
    const graph = sahteGraph();
    const tunel = sahteTunel();
    const d = await isBitir(uygulama({ token: TOKEN, fetch: graph.fetch, tunel, yontem: null }), { video_id: VIDEO });
    expect(d.durum).toBe("tamamlandi");
    expect(d.sonuc).toMatchObject({ video_id: VIDEO, medya_id: "17900000000000099", permalink: "https://www.instagram.com/reel/DENEME/" });
    expect(tunel.ac).not.toHaveBeenCalled();

    expect(Object.fromEntries(graph.cagrilar[0].govde)).toEqual({
      media_type: "REELS",
      caption: `${kayitBul(VIDEO).aciklama_metni}\n\n#robotik #mühendislik #bilim #dişli`,
      share_to_feed: "true",
      is_ai_generated: "true",
      upload_type: "resumable",
    });
    expect(graph.cagrilar[0].govde.has("video_url")).toBe(false);

    const boyut = readFileSync(VIDEO_YOLU()).length;
    expect(graph.yuklemeler).toEqual([{ url: RUPLOAD, yetki: `OAuth ${TOKEN}`, offset: "0", file_size: String(boyut), bayt: boyut }]);
    expect(graph.cagrilar.map((c) => `${c.yontem} ${c.yol}`)).toEqual([
      `POST /v27.0/${HESAP}/media`,
      "GET /v27.0/konteyner-1",
      "GET /v27.0/konteyner-1",
      `POST /v27.0/${HESAP}/media_publish`,
      "GET /v27.0/17900000000000099",
    ]);
    expect(kayitBul(VIDEO).durum).toBe("yayinlandi");
    expect(existsSync(join(dizin, "veri/calistirmalar/2026-12-04-1/yayin.json"))).toBe(true);
  });

  it("konteyner yanıtında uri yoksa varsayılan rupload adresi kullanılır", async () => {
    const graph = sahteGraph({ yuklemeUri: null });
    const d = await isBitir(uygulama({ token: TOKEN, fetch: graph.fetch, yontem: "dogrudan" }), { video_id: VIDEO });
    expect(d.durum).toBe("tamamlandi");
    expect(graph.yuklemeler.map((y) => y.url)).toEqual([RUPLOAD]);
  });

  it("yükleme reddedilirse INSTAGRAM_HATASI + yayin_hatasi; media_publish yok; yeniden deneme başarılı olur", async () => {
    const graph = sahteGraph({
      yuklemeCevabi: { durum: 400, govde: { debug_info: { retriable: false, type: "ProcessingFailedError", message: "bozuk dosya" } } },
    });
    const d = await isBitir(uygulama({ token: TOKEN, fetch: graph.fetch, yontem: "dogrudan" }), { video_id: VIDEO });
    expect(d.hata.kod).toBe("INSTAGRAM_HATASI");
    expect(d.hata.mesaj).toContain("bozuk dosya");
    expect(graph.cagrilar.some((c) => c.yol.endsWith("media_publish"))).toBe(false);
    expect(kayitBul(VIDEO)).toMatchObject({ durum: "yayin_hatasi", hata: { kod: "INSTAGRAM_HATASI" } });
    expect(existsSync(join(dizin, "veri/calistirmalar/2026-12-04-1/yayin.json"))).toBe(false);

    const d2 = await isBitir(uygulama({ token: TOKEN, fetch: sahteGraph().fetch, yontem: "dogrudan" }), { video_id: VIDEO });
    expect(d2.durum).toBe("tamamlandi");
    expect(kayitBul(VIDEO).hata).toBeUndefined();
  });

  it("Instagram rupload dışında bir yükleme adresi döndürürse video ve anahtar gönderilmez", async () => {
    const graph = sahteGraph({ yuklemeUri: "https://baska-adres.example.com/yukle" });
    const d = await isBitir(uygulama({ token: TOKEN, fetch: graph.fetch, yontem: "dogrudan" }), { video_id: VIDEO });
    expect(d.hata.kod).toBe("INSTAGRAM_HATASI");
    expect(graph.yuklemeler).toEqual([]);
    expect(graph.f.mock.calls.some(([url]) => String(url).includes("baska-adres"))).toBe(false);
  });

  it("anahtar URL'de, yanıtlarda ve kayıtlarda geçmez", async () => {
    const graph = sahteGraph();
    const d = await isBitir(uygulama({ token: TOKEN, fetch: graph.fetch, yontem: "dogrudan" }), { video_id: VIDEO });
    for (const y of graph.yuklemeler) expect(y.url).not.toContain(TOKEN);
    expect(JSON.stringify(d) + JSON.stringify(kayitlar)).not.toContain(TOKEN);
  });
});

describe("Çift paylaşım koruması (yeniden deneme)", () => {
  const DENEME = () => join(dizin, "veri/calistirmalar/2026-12-04-1/yayin-denemesi.json");
  const GECICI = { message: "An unexpected error has occurred. Please retry your request later.", code: 2 };
  const ACIKLAMA = () => `${kayitBul(VIDEO).aciklama_metni}\n\n#robotik #mühendislik #bilim #dişli`;
  const deneme = () => JSON.parse(readFileSync(DENEME(), "utf8"));
  const denemeKur = (ek: object) =>
    writeFileSync(DENEME(), JSON.stringify({ video_id: VIDEO, konteyner_id: "konteyner-1", asama: "yayin_istendi", zaman: new Date().toISOString(), ...ek }));
  const say = (g: ReturnType<typeof sahteGraph>, son: string, yontem = "POST") => g.cagrilar.filter((c) => c.yontem === yontem && c.yol.endsWith(son)).length;
  const yayinla = (g: ReturnType<typeof sahteGraph>) => isBitir(uygulama({ token: TOKEN, fetch: g.fetch, yontem: "dogrudan" }), { video_id: VIDEO });

  beforeEach(() => {
    listeHazirla({ [VIDEO]: "onaylandi" });
    ayarla("gercek");
  });

  it("yayın isteği ve sonucu yayin-denemesi.json'a yazılır; ilk denemede hesaptaki gönderilere bakılmaz", async () => {
    const g = sahteGraph();
    expect((await yayinla(g)).durum).toBe("tamamlandi");
    expect(dogrulayici.dogrula("yayin-denemesi", deneme())).toBeNull();
    expect(deneme()).toMatchObject({ video_id: VIDEO, konteyner_id: "konteyner-1", asama: "yayinlandi", medya_id: "17900000000000099" });
    expect(say(g, "/media", "GET")).toBe(0);
  });

  it("sahte modda deneme kaydı yazılmaz", async () => {
    ayarla("sahte");
    expect((await yayinla(sahteGraph())).durum).toBe("tamamlandi");
    expect(existsSync(DENEME())).toBe(false);
  });

  it("media_publish hata dönse de gönderi yayındaysa başarı sayılır; ikinci istek gitmez", async () => {
    const g = sahteGraph({ yayinHatasi: { hata: GECICI, yayinda: true } });
    const d = await yayinla(g);
    expect(d.durum).toBe("tamamlandi");
    expect(d.sonuc).toMatchObject({ medya_id: "17900000000000099", permalink: "https://www.instagram.com/reel/DENEME/", yayin_zamani: "2026-12-04T09:04:58Z" });
    expect(say(g, "/media_publish")).toBe(1);
    expect(kayitBul(VIDEO).durum).toBe("yayinlandi");
  });

  it("media_publish gerçekten başarısızsa yeniden deneme aynı konteyneri kullanır; video yeniden yüklenmez", async () => {
    const d1 = await yayinla(sahteGraph({ yayinHatasi: { hata: GECICI } }));
    expect(d1.hata.kod).toBe("INSTAGRAM_HATASI");
    expect(kayitBul(VIDEO).durum).toBe("yayin_hatasi");
    expect(deneme().asama).toBe("yayin_istendi");

    const g = sahteGraph({ durumlar: ["FINISHED"] });
    expect((await yayinla(g)).durum).toBe("tamamlandi");
    expect(say(g, "/media")).toBe(0); // yeni konteyner yok
    expect(g.yuklemeler).toEqual([]);
    expect(say(g, "/media_publish")).toBe(1);
  });

  it("gönderi sonradan hesapta görünürse yeniden deneme yayınlamaz, yalnızca kaydeder", async () => {
    await yayinla(sahteGraph({ yayinHatasi: { hata: GECICI } }));
    const g = sahteGraph({ gonderiler: [{ id: "17900000000000055", caption: ACIKLAMA() + " ", permalink: "https://www.instagram.com/reel/ONCEKI/", timestamp: "2026-12-04T09:03:00+0000" }] });
    const d = await yayinla(g);
    expect(d.sonuc).toMatchObject({ medya_id: "17900000000000055", permalink: "https://www.instagram.com/reel/ONCEKI/", yayin_zamani: "2026-12-04T09:03:00Z" });
    expect(say(g, "/media_publish")).toBe(0);
    expect(say(g, "/media")).toBe(0);
    expect(kayitBul(VIDEO)).toMatchObject({ durum: "yayinlandi", yayin: { medya_id: "17900000000000055" } });
  });

  it("deneme kaydı olmayan eski yayin_hatasi kaydında da önce hesaba bakılır", async () => {
    listeHazirla({ [VIDEO]: "onaylandi" });
    const l = listeOku();
    Object.assign(l.videolar.find((v: any) => v.video_id === VIDEO), { durum: "yayin_hatasi", hata: { kod: "INSTAGRAM_HATASI", mesaj: "kod 2" } });
    writeFileSync(listeYolu, JSON.stringify(l));
    const g = sahteGraph({ gonderiler: [{ id: "17900000000000056", caption: ACIKLAMA(), timestamp: "2026-12-04T09:00:00+0000" }] });
    expect((await yayinla(g)).sonuc.medya_id).toBe("17900000000000056");
    expect(say(g, "/media_publish")).toBe(0);
  });

  it("önceki yayının sonucu öğrenilemezse yayınlamaz: liste okunamıyor, konteyner PUBLISHED ama gönderi yok, kayıt bozuk", async () => {
    denemeKur({});
    const g1 = sahteGraph({ listeHatasi: GECICI });
    expect((await yayinla(g1)).hata.kod).toBe("INSTAGRAM_HATASI");
    const g2 = sahteGraph({ durumlar: ["PUBLISHED"] });
    expect((await yayinla(g2)).hata.kod).toBe("YAYIN_DOGRULANAMADI");
    writeFileSync(DENEME(), "{bozuk");
    const g3 = sahteGraph();
    expect((await yayinla(g3)).hata.kod).toBe("DENEME_KAYDI_OKUNAMADI");
    for (const g of [g1, g2, g3]) expect(say(g, "/media_publish") + say(g, "/media")).toBe(0);
  });

  it("önceki konteynerin süresi dolmuşsa (EXPIRED) ve gönderi hesapta yoksa yeni konteyner açılır", async () => {
    denemeKur({ konteyner_id: "konteyner-1" });
    const g = sahteGraph({ durumlar: ["EXPIRED", "FINISHED"] });
    expect((await yayinla(g)).durum).toBe("tamamlandi");
    expect(say(g, "/media")).toBe(1);
    expect(say(g, "/media_publish")).toBe(1);
  });

  it("artık okunamayan konteyner: 24 saatten eskiyse yenisi açılır, yeniyse yayınlanmaz", async () => {
    denemeKur({ konteyner_id: "silinmis" });
    const yeni = sahteGraph();
    expect((await yayinla(yeni)).hata.kod).toBe("INSTAGRAM_HATASI");
    expect(say(yeni, "/media_publish")).toBe(0);
    denemeKur({ konteyner_id: "silinmis", zaman: "2026-12-01T09:00:00Z" });
    const eski = sahteGraph();
    expect((await yayinla(eski)).durum).toBe("tamamlandi");
    expect(say(eski, "/media_publish")).toBe(1);
  });

  it("YAYIN_KAYDEDILEMEDI sonrası yeniden deneme gönderiyi ikinci kez paylaşmaz, kaydı tamamlar", async () => {
    const kilit = join(dizin, "veri/onay-listesi.kilit");
    const tunel: TunelAcici = { ac: async () => ({ videoUrl: TUNEL_URL, kapat: async () => void mkdirSync(kilit) }) };
    const d1 = await isBitir(uygulama({ token: TOKEN, fetch: sahteGraph().fetch, tunel, kilitBeklemeMs: 200 }), { video_id: VIDEO });
    expect(d1.hata.kod).toBe("YAYIN_KAYDEDILEMEDI");
    rmSync(kilit, { recursive: true });
    const g = sahteGraph();
    const d2 = await yayinla(g);
    expect(d2.sonuc).toMatchObject({ medya_id: "17900000000000099", permalink: "https://www.instagram.com/reel/DENEME/" });
    expect(say(g, "/media_publish") + say(g, "/media")).toBe(0);
    expect(kayitBul(VIDEO).durum).toBe("yayinlandi");
  });
});
