/**
 * Sahte çalıştırıcı — YALNIZCA panel testleri için (gerçek orkestratör çalıştırıcısının yerine geçmez).
 *
 * sozlesme/README.md → "Panel ↔ orkestratör çalıştırıcısı" bölümündeki dört uç noktayı sunar:
 *   POST /calistir                      calistir-istegi → 202 calistir-yaniti (gövde şemayla doğrulanır; 422 GECERSIZ_ISTEK)
 *   GET  /calistirmalar                 calistirma-durumu dizisi (veri/calistirmalar/*\/durum.json)
 *   GET  /calistirmalar/{id}            calistirma-durumu (404 CALISTIRMA_BULUNAMADI)
 *   GET  /calistirmalar/{id}/olaylar    SSE: "data: <olay>" satırları; geçmiş baştan, sonra yeni olaylar; "bitis" sonrası kapanır
 *   GET  /alanlar                       içerik alanları (salt okunur): kısa bir Bilim kartı + varsa veri/alanlar.json
 *   GET  /kaynaklar[?alan=]             kullanıcının kaynakları (salt okunur): varsa veri/hafiza/kaynaklar/kaynaklar.json
 *
 * Aldığı her POST /calistir gövdesini ISTEK_KAYDI dosyasına (JSON satırları) yazar. Yeni çalıştırma için
 * klasör açar ve adımları SAHTE_OLAY_SN aralıklarla ilerletip olay yazar (Claude Code çağrılmaz).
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

/** Sahte ilerleme: her adım çalışıyor → tamamlandı; aralarda olay satırları yazılır. */
async function ilerlet(id: string, istek: { tur: string; video_id?: string; not?: string }) {
  const klasor = join(CALISTIRMALAR, id);
  const olay = (o: Record<string, unknown>) => appendFile(join(klasor, "olaylar.jsonl"), JSON.stringify({ zaman: simdi(), ...o }) + "\n");
  const durum = (await durumOku(id))!;
  for (const adim of durum.adimlar) {
    await bekle(OLAY_ARALIGI_MS);
    adim.durum = "calisiyor";
    adim.baslangic = simdi();
    await atomikYaz(join(klasor, "durum.json"), durum);
    await olay({ tur: "adim", adim: adim.ad, ajan: "orkestrator", mesaj: `${adim.ad} adımı başladı (sahte).` });
    await bekle(OLAY_ARALIGI_MS);
    await olay({ tur: "ajan_mesaji", adim: adim.ad, ajan: adim.ad, mesaj: `${adim.ad} ajanı çalışıyor (sahte çıktı).` });
    await bekle(OLAY_ARALIGI_MS);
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

async function calistir(govde: any) {
  const id = await yeniKimlik();
  const klasor = join(CALISTIRMALAR, id);
  const durum: any = { calistirma_id: id, tur: govde.tur, baslangic: simdi(), durum: "calisiyor", adimlar: ADIMLAR[govde.tur].map((ad) => ({ ad, durum: "bekliyor" })) };
  if (govde.tur === "yayin") durum.video_id = govde.video_id;
  await atomikYaz(join(klasor, "durum.json"), durum);
  const tur = { icerik: "İçerik", yayin: "Yayın", analiz: "Analiz" }[govde.tur as string];
  await appendFile(
    join(klasor, "olaylar.jsonl"),
    JSON.stringify({ zaman: simdi(), tur: "baslangic", mesaj: `${tur} çalıştırması başladı (${id}, sahte).${govde.not ? ` Not: ${govde.not}` : ""}` }) + "\n",
  );
  void ilerlet(id, govde).catch((e) => console.error("ilerleme hatası", id, e));
  return { calistirma_id: id, calistirma_klasoru: `veri/calistirmalar/${id}` };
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
      return json(y, 202, await calistir(govde));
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
