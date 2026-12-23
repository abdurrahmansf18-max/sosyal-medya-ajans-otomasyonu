/**
 * Sahte çalıştırıcı — YALNIZCA panel testleri için (gerçek orkestratör çalıştırıcısının yerine geçmez).
 *
 * sozlesme/README.md → "Panel ↔ orkestratör çalıştırıcısı" bölümündeki uç noktaları sunar:
 *   POST /calistir                      calistir-istegi → 202 calistir-yaniti (gövde şemayla doğrulanır; 422 GECERSIZ_ISTEK)
 *   GET  /calistirmalar                 calistirma-durumu dizisi (veri/calistirmalar/*\/durum.json)
 *   GET  /calistirmalar/{id}            calistirma-durumu (404 CALISTIRMA_BULUNAMADI)
 *   GET  /calistirmalar/{id}/olaylar    SSE: "data: <olay>" satırları; geçmiş baştan, sonra yeni olaylar; "bitis" sonrası kapanır
 *   POST /calistirmalar/{id}/iptal      yürüyen veya sıradaki çalıştırmayı KULLANICI_IPTAL ile bitirir
 *   GET  /kuyruk                        kuyruk şeması: yürüyen ve sıradaki işler
 *   GET  /alanlar                       içerik alanları (salt okunur): kısa bir Bilim kartı + varsa veri/alanlar.json
 *   GET  /kaynaklar[?alan=]             kullanıcının kaynakları (salt okunur): varsa veri/hafiza/kaynaklar/kaynaklar.json
 *
 * Aldığı her POST /calistir gövdesini ISTEK_KAYDI dosyasına (JSON satırları) yazar. Yeni çalıştırma için
 * klasör açar ve adımları SAHTE_OLAY_SN aralıklarla ilerletip olay yazar (Claude Code çağrılmaz). Gerçek
 * çalıştırıcı gibi iki şerit vardır (üretim: içerik + analiz; yayın): aynı şeritte yalnızca bir iş yürür,
 * sonrakiler `sirada` bekler. Sıra yalnızca bu sürecin başlattığı işleri kapsar (hazır kayıtlar sıraya girmez).
 *
 * Node 22 tür ayıklamasıyla doğrudan çalışır: node sahte-calistirici/sunucu.ts
 */
import { randomBytes } from "node:crypto";
import { appendFile, mkdir, open, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const Ajv2020 = require("ajv/dist/2020").default;
const formatlariEkle = require("ajv-formats").default;

// PORT değil: imajdaki PORT=3000 panelindir.
const PORT = Number(process.env.SAHTE_PORT || 8000);
const VERI = process.env.VERI_KLASORU || "/app/veri";
const SOZLESME = process.env.SOZLESME_KLASORU || "/app/sozlesme";
const ISTEK_KAYDI = process.env.ISTEK_KAYDI || join(VERI, "sahte-calistirici", "istekler.jsonl");
const OLAY_ARALIGI_MS = Number(process.env.SAHTE_OLAY_SN || 1) * 1000;
const KIMLIK = /^\d{4}-\d{2}-\d{2}-\d+$/;
const CALISTIRMALAR = join(VERI, "calistirmalar");

const ajv = new Ajv2020({ allErrors: true, strict: false });
formatlariEkle(ajv);
const semalar = new Map<string, any>();
async function dogrula(ad: string, veri: unknown): Promise<string | null> {
  let f = semalar.get(ad);
  if (!f) {
    const s = JSON.parse(await readFile(join(SOZLESME, "semalar", `${ad}.schema.json`), "utf8"));
    delete s.$id;
    f = ajv.compile(s);
    semalar.set(ad, f);
  }
  return f(veri) ? null : (f.errors ?? []).map((h: any) => `${h.instancePath || "(kök)"} ${h.message}`).join("; ");
}

const simdi = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
const bekle = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function atomikYaz(yol: string, veri: unknown) {
  const gecici = `${yol}.${randomBytes(4).toString("hex")}.tmp`;
  await writeFile(gecici, JSON.stringify(veri, null, 2) + "\n");
  await rename(gecici, yol);
}

async function durumOku(id: string): Promise<any | null> {
  if (!KIMLIK.test(id)) return null;
  try {
    return JSON.parse(await readFile(join(CALISTIRMALAR, id, "durum.json"), "utf8"));
  } catch {
    return null;
  }
}

async function liste(): Promise<any[]> {
  let adlar: string[] = [];
  try {
    adlar = await readdir(CALISTIRMALAR);
  } catch {
    return [];
  }
  const l: any[] = [];
  for (const id of adlar.filter((a) => KIMLIK.test(a))) {
    const d = await durumOku(id);
    if (d) l.push(d);
  }
  return l.sort((a, b) => b.baslangic.localeCompare(a.baslangic) || b.calistirma_id.localeCompare(a.calistirma_id, undefined, { numeric: true }));
}

const ADIMLAR: Record<string, string[]> = {
  icerik: ["konu", "senaryo", "dogrulama", "sahne_plani", "seslendirme", "uretim", "kurgu", "onaya_sunma"],
  yayin: ["yayin"],
  analiz: ["analiz"],
};

let kimlikKilidi = Promise.resolve();
/** calistirma_id: bugünün tarihi + sıradaki numara (tek süreç içinde sırayla üretilir). */
function yeniKimlik(): Promise<string> {
  const sonuc = kimlikKilidi.then(async () => {
    const gun = new Date().toISOString().slice(0, 10);
    await mkdir(CALISTIRMALAR, { recursive: true });
    const sira = (await readdir(CALISTIRMALAR)).filter((a) => a.startsWith(gun + "-")).map((a) => Number(a.slice(11)) || 0);
    const id = `${gun}-${Math.max(0, ...sira) + 1}`;
    await mkdir(join(CALISTIRMALAR, id));
    return id;
  });
  kimlikKilidi = sonuc.then(() => undefined, () => undefined);
  return sonuc;
}

type Serit = "uretim" | "yayin";
interface Is {
  id: string;
  tur: string;
  serit: Serit;
  not?: string;
  video_id?: string;
  siraya_alinma: string;
  baslangic?: string;
  iptal?: boolean;
}
const seritBul = (tur: string): Serit => (tur === "yayin" ? "yayin" : "uretim");
const yuruyen = new Map<Serit, Is>();
const kuyruk: Is[] = [];
const EN_FAZLA_SIRADA = 10;

const olayYaz = (id: string, o: Record<string, unknown>) =>
  appendFile(join(CALISTIRMALAR, id, "olaylar.jsonl"), JSON.stringify({ zaman: simdi(), ...o }) + "\n");

/** Şerit boşsa sıradaki işi başlatır. */
function sonraki(serit: Serit) {
  if (yuruyen.has(serit)) return;
  const i = kuyruk.findIndex((x) => x.serit === serit);
  if (i < 0) return;
  const [is] = kuyruk.splice(i, 1);
  yuruyen.set(serit, is);
  void (async () => {
    const durum = (await durumOku(is.id))!;
    is.baslangic = simdi();
    if (durum.durum === "sirada") {
      Object.assign(durum, { durum: "calisiyor", baslangic: is.baslangic });
      await atomikYaz(join(CALISTIRMALAR, is.id, "durum.json"), durum);
      const bekleme_sn = Math.max(0, Math.round((Date.parse(is.baslangic) - Date.parse(is.siraya_alinma)) / 1000));
      await olayYaz(is.id, { tur: "ajan_mesaji", ajan: "calistirici", mesaj: "Sıra geldi; çalıştırma başladı (sahte).", veri: { bekleme_sn } });
    }
    await ilerlet(is);
  })()
    .catch((e) => console.error("ilerleme hatası", is.id, e))
    .finally(() => {
      yuruyen.delete(serit);
      sonraki(serit);
    });
}

/** Sahte ilerleme: her adım çalışıyor → tamamlandı; aralarda olay satırları yazılır. İptalde adım arasında durur. */
async function ilerlet(is: Is) {
  const id = is.id;
  const klasor = join(CALISTIRMALAR, id);
  const olay = (o: Record<string, unknown>) => olayYaz(id, o);
  const durum = (await durumOku(id))!;
  const bekleVeIptal = async () => {
    await bekle(OLAY_ARALIGI_MS);
    return Boolean(is.iptal);
  };
  for (const adim of durum.adimlar) {
    if (await bekleVeIptal()) return;
    adim.durum = "calisiyor";
    adim.baslangic = simdi();
    await atomikYaz(join(klasor, "durum.json"), durum);
    await olay({ tur: "adim", adim: adim.ad, ajan: "orkestrator", mesaj: `${adim.ad} adımı başladı (sahte).` });
    if (await bekleVeIptal()) return;
    await olay({ tur: "ajan_mesaji", adim: adim.ad, ajan: adim.ad, mesaj: `${adim.ad} ajanı çalışıyor (sahte çıktı).` });
    if (await bekleVeIptal()) return;
    adim.durum = "tamamlandi";
    adim.bitis = simdi();
    await atomikYaz(join(klasor, "durum.json"), durum);
    await olay({ tur: "arac_sonucu", adim: adim.ad, ajan: "orkestrator", mesaj: `${adim.ad} adımı tamamlandı (sahte).` });
  }
  durum.durum = "tamamlandi";
  durum.bitis = simdi();
  await atomikYaz(join(klasor, "durum.json"), durum);
  await olay({ tur: "bitis", mesaj: `Sahte çalıştırma tamamlandı (${id}); onay listesine video eklenmedi.` });
}

const seritteki = (serit: Serit) => (yuruyen.has(serit) ? 1 : 0) + kuyruk.filter((x) => x.serit === serit).length;

let calistirKilidi: Promise<unknown> = Promise.resolve();
/** Aynı anda gelen istekler sırayla işlenir; böylece sıra numarası çakışmaz. */
function calistir(govde: any) {
  const sonuc = calistirKilidi.then(() => siraya(govde));
  calistirKilidi = sonuc.catch(() => undefined);
  return sonuc;
}

async function siraya(govde: any) {
  const serit = seritBul(govde.tur);
  if (kuyruk.filter((x) => x.serit === serit).length >= EN_FAZLA_SIRADA) {
    return { kod: 409, govde: { kod: "KUYRUK_DOLU", mesaj: `Sırada zaten ${EN_FAZLA_SIRADA} iş var.` } };
  }
  const id = await yeniKimlik();
  const klasor = join(CALISTIRMALAR, id);
  const sira = seritteki(serit);
  const an = simdi();
  const durum: any = { calistirma_id: id, tur: govde.tur, baslangic: an, durum: sira ? "sirada" : "calisiyor", adimlar: ADIMLAR[govde.tur].map((ad) => ({ ad, durum: "bekliyor" })) };
  if (sira) durum.siraya_alinma = an;
  if (govde.tur === "yayin") durum.video_id = govde.video_id;
  await writeFile(join(klasor, "calistir-istegi.json"), JSON.stringify(govde, null, 2) + "\n");
  await atomikYaz(join(klasor, "durum.json"), durum);
  const tur = { icerik: "İçerik", yayin: "Yayın", analiz: "Analiz" }[govde.tur as string];
  await olayYaz(id, { tur: "baslangic", mesaj: `${tur} çalıştırması ${sira ? "sıraya alındı" : "başladı"} (${id}, sahte).${govde.not ? ` Not: ${govde.not}` : ""}` });
  if (sira) await olayYaz(id, { tur: "uyari", ajan: "calistirici", mesaj: `Önceki çalıştırma bitene kadar sırada bekliyor (önünde ${sira} iş var).`, veri: { sira } });
  kuyruk.push({ id, tur: govde.tur, serit, not: govde.not, video_id: govde.video_id, siraya_alinma: an });
  sonraki(serit);
  return { kod: 202, govde: { calistirma_id: id, calistirma_klasoru: `veri/calistirmalar/${id}`, sira } };
}

async function iptalEt(id: string) {
  const durum = await durumOku(id);
  if (!durum) return { kod: 404, govde: { kod: "CALISTIRMA_BULUNAMADI", mesaj: `Çalıştırma bulunamadı: ${id}` } };
  if (durum.durum !== "calisiyor" && durum.durum !== "sirada") {
    return { kod: 409, govde: { kod: "CALISTIRMA_BITMIS", mesaj: `Bu çalıştırma zaten bitmiş (${durum.durum}).` } };
  }
  const i = kuyruk.findIndex((x) => x.id === id);
  if (i >= 0) kuyruk.splice(i, 1);
  const aktif = [...yuruyen.values()].find((is) => is.id === id);
  if (aktif) aktif.iptal = true;
  const bitis = simdi();
  const mesaj = durum.durum === "sirada" ? "Çalıştırma sıradayken kullanıcı tarafından iptal edildi." : "Çalıştırma kullanıcı tarafından durduruldu.";
  const hata = { kod: "KULLANICI_IPTAL", mesaj };
  Object.assign(durum, { durum: "hata", hata, bitis });
  for (const a of durum.adimlar) if (a.durum === "calisiyor") Object.assign(a, { durum: "hata", hata, bitis });
  await atomikYaz(join(CALISTIRMALAR, id, "durum.json"), durum);
  await olayYaz(id, { tur: "hata", mesaj, veri: hata });
  await olayYaz(id, { tur: "bitis", mesaj: "Çalıştırma bitti (hata)." });
  // Gerçek çalıştırıcı gibi: yürüyen iş şeritten çıkana kadar bekle (sonraki iş hemen başlayabilsin).
  for (let n = 0; n < 60 && aktif && yuruyen.get(aktif.serit) === aktif; n++) await bekle(50);
  return { kod: 200, govde: durum };
}

/** GET /kuyruk: yürüyen (sira 0) ve sıradaki (1, 2, …) işler; sahte sürelerle tahmin verilmez. */
function kuyrukDurumu() {
  const ogeler: any[] = [];
  for (const serit of ["uretim", "yayin"] as Serit[]) {
    const y = yuruyen.get(serit);
    if (y) ogeler.push(oge(y, "calisiyor", 0));
    kuyruk.filter((x) => x.serit === serit).forEach((x, n) => ogeler.push(oge(x, "sirada", n + 1)));
  }
  return { ogeler, en_fazla_sirada: EN_FAZLA_SIRADA };
}
function oge(x: Is, durum: "calisiyor" | "sirada", sira: number) {
  return {
    calistirma_id: x.id, tur: x.tur, serit: x.serit, durum, sira, siraya_alinma: x.siraya_alinma,
    ...(x.baslangic && durum === "calisiyor" ? { baslangic: x.baslangic } : {}),
    ...(x.video_id ? { video_id: x.video_id } : {}),
    ...(x.not ? { not: x.not } : {}),
  };
}

function json(y: ServerResponse, kod: number, govde: unknown) {
  y.writeHead(kod, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify(govde));
}

async function govdeOku(i: IncomingMessage): Promise<string> {
  const parcalar: Buffer[] = [];
  for await (const p of i) parcalar.push(p as Buffer);
  return Buffer.concat(parcalar).toString("utf8");
}

async function olaylar(id: string, i: IncomingMessage, y: ServerResponse) {
  y.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache", connection: "keep-alive" });
  let kapandi = false;
  i.on("close", () => (kapandi = true));
  const dosya = join(CALISTIRMALAR, id, "olaylar.jsonl");
  let konum = 0;
  let artik = "";
  while (!kapandi) {
    let yeni = "";
    try {
      const fh = await open(dosya, "r");
      const { size } = await fh.stat();
      if (size > konum) {
        const t = Buffer.alloc(size - konum);
        await fh.read(t, 0, t.length, konum);
        konum = size;
        yeni = t.toString("utf8");
      }
      await fh.close();
    } catch {}
    if (yeni) {
      artik += yeni;
      let n: number;
      while ((n = artik.indexOf("\n")) >= 0) {
        const satir = artik.slice(0, n).trim();
        artik = artik.slice(n + 1);
        if (!satir) continue;
        y.write(`data: ${satir}\n\n`);
        try {
          if (JSON.parse(satir).tur === "bitis") kapandi = true;
        } catch {}
        if (kapandi) break;
      }
      continue;
    }
    await bekle(200);
  }
  y.end();
}

// Gerçek çalıştırıcının GET /alanlar yanıtının biçimi; taslak kararları ve kart değişiklikleri burada yoktur.
async function alanlar() {
  const bilim = {
    alan_id: "bilim",
    ad: "Bilim",
    surum: 1,
    aciklama: "Matematik, robotik ve bilim konularında kısa, Türkçe Instagram Reels videoları.",
    amac: "Her videoda tek bir kavramı doğru biçimde anlatmak.",
    hedef_kitle: "Meraklı öğrenciler ve genel izleyici.",
    konu_alanlari: [
      { ad: "matematik", baslik: "Matematik" },
      { ad: "robotik", baslik: "Robotik" },
      { ad: "bilim", baslik: "Bilim" },
    ],
    dogruluk: "Ders kitabı veya güvenilir kaynak düzeyinde doğrulanabilir.",
    gorsel_uslup: "Koyu sinematik ışık, laboratuvar ortamı.",
    anlatim_uslubu: "Sade ve merak uyandıran.",
  };
  let d: any = {};
  try {
    d = JSON.parse(await readFile(join(VERI, "alanlar.json"), "utf8"));
  } catch {
    /* dosya yoksa yalnızca Bilim */
  }
  return {
    varsayilan: "bilim",
    alanlar: [{ kart: bilim, durum: "acik", onay_zamani: "", ekip_yonetir: true }, ...(d.alanlar ?? [])],
    taslaklar: (d.taslaklar ?? []).filter((t: any) => t.durum === "bekliyor"),
  };
}

// Gerçek çalıştırıcının GET /kaynaklar yanıtının biçimi; ekleme ve kaldırma burada yoktur.
async function kaynaklar(alan: string | null) {
  let d: any = {};
  try {
    d = JSON.parse(await readFile(join(VERI, "hafiza", "kaynaklar", "kaynaklar.json"), "utf8"));
  } catch {
    /* dosya yoksa kaynak yok */
  }
  return {
    kaynaklar: (d.kaynaklar ?? [])
      .filter((k: any) => !alan || k.icerik_alani === alan)
      .map((k: any) => ({ ...k, kullanim: { sayi: 0 } })),
  };
}

const sunucu = createServer(async (i, y) => {
  try {
    const url = new URL(i.url ?? "/", "http://x");
    const p = url.pathname.split("/").filter(Boolean);
    if (i.method === "GET" && url.pathname === "/saglik") return json(y, 200, { durum: "ok", arac: "sahte-calistirici", surum: "1.0.0", mod: "sahte" });
    if (i.method === "POST" && url.pathname === "/calistir") {
      const ham = await govdeOku(i);
      let govde: unknown;
      try {
        govde = JSON.parse(ham);
      } catch {
        return json(y, 422, { kod: "GECERSIZ_ISTEK", mesaj: "Gövde JSON değil." });
      }
      // Testte doğrulansın diye her gövde (geçerli/geçersiz) kaydedilir.
      await mkdir(join(ISTEK_KAYDI, ".."), { recursive: true });
      await appendFile(ISTEK_KAYDI, JSON.stringify({ zaman: simdi(), govde }) + "\n");
      const hata = await dogrula("calistir-istegi", govde);
      if (hata) return json(y, 422, { kod: "GECERSIZ_ISTEK", mesaj: `İstek şemaya uymuyor: ${hata}` });
      const sonuc = await calistir(govde);
      return json(y, sonuc.kod, sonuc.govde);
    }
    if (i.method === "GET" && url.pathname === "/kuyruk") return json(y, 200, kuyrukDurumu());
    if (i.method === "POST" && p[0] === "calistirmalar" && p.length === 3 && p[2] === "iptal") {
      const sonuc = await iptalEt(decodeURIComponent(p[1]));
      return json(y, sonuc.kod, sonuc.govde);
    }
    if (i.method === "GET" && url.pathname === "/alanlar") return json(y, 200, await alanlar());
    if (i.method === "GET" && url.pathname === "/kaynaklar") return json(y, 200, await kaynaklar(url.searchParams.get("alan")));
    if (i.method === "GET" && p[0] === "calistirmalar") {
      if (p.length === 1) return json(y, 200, await liste());
      const id = decodeURIComponent(p[1]);
      if (!(await durumOku(id))) return json(y, 404, { kod: "CALISTIRMA_BULUNAMADI", mesaj: `Çalıştırma bulunamadı: ${id}` });
      if (p.length === 2) return json(y, 200, await durumOku(id));
      if (p.length === 3 && p[2] === "olaylar") return await olaylar(id, i, y);
    }
    json(y, 404, { kod: "BULUNAMADI", mesaj: "Bilinmeyen uç nokta." });
  } catch (e: any) {
    console.error(e);
    if (!y.headersSent) json(y, 500, { kod: "SUNUCU_HATASI", mesaj: String(e?.message ?? e) });
  }
});

sunucu.listen(PORT, "0.0.0.0", () => {
  const port = (sunucu.address() as { port: number }).port; // SAHTE_PORT=0 → rastgele (testler)
  console.log(`sahte-calistirici dinliyor :${port} (veri: ${VERI}, kayıt: ${ISTEK_KAYDI})`);
});
