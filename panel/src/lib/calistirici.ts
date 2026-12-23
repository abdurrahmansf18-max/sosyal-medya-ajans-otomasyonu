import { open, readdir } from "node:fs/promises";
import { join } from "node:path";
import { ayarlariOku } from "./ayarlar";
import { jsonOku, veriYolu } from "./dosya";
import { PanelHatasi } from "./hata";
import { dogrula } from "./sema";
import type { CalistirmaDurumu, ClaudeKota, KuyrukDurumu, KuyrukOgesi, Olay } from "./tipler";
import { onayListesiOku } from "./onay";
import { CALISTIRMALAR, KIMLIK_DESENI, yapilandirma } from "./yapilandirma";

/** Çalıştırıcının adresi her istekte ayarlar.json → servisler.orkestrator'dan okunur. */
export async function calistiriciAdresi(): Promise<string> {
  const a = await ayarlariOku();
  const adres = a?.servisler?.orkestrator;
  if (typeof adres !== "string" || !adres) throw new PanelHatasi("AYARLAR_EKSIK", "ayarlar.json → servisler.orkestrator tanımlı değil.", 500);
  return adres.replace(/\/$/, "");
}

export function calistirmaKlasoru(id: string): string | null {
  if (!KIMLIK_DESENI.test(id)) return null;
  return veriYolu(yapilandirma().calismaDizini, `${CALISTIRMALAR}/${id}`);
}

/** Veri klasöründen durum.json (çalıştırıcıya ulaşılamadığında ve ayrıntı ekranında). */
export async function durumDosyadan(id: string): Promise<CalistirmaDurumu | null> {
  const k = calistirmaKlasoru(id);
  if (!k) return null;
  try {
    return await jsonOku<CalistirmaDurumu>(join(k, "durum.json"));
  } catch {
    return null;
  }
}

/** Gerçek çalıştırıcıyla aynı sıralama: en yeni başlangıç önce, eşitse kimlik (sayısal) büyük olan önce. */
export function sirala(liste: CalistirmaDurumu[]): CalistirmaDurumu[] {
  return liste.sort(
    (a, b) => b.baslangic.localeCompare(a.baslangic) || b.calistirma_id.localeCompare(a.calistirma_id, undefined, { numeric: true }),
  );
}

export async function listeDosyadan(): Promise<CalistirmaDurumu[]> {
  const kok = veriYolu(yapilandirma().calismaDizini, `${CALISTIRMALAR}/x`)!.replace(/\/x$/, "");
  let adlar: string[] = [];
  try {
    adlar = await readdir(kok);
  } catch {
    return [];
  }
  const liste: CalistirmaDurumu[] = [];
  for (const id of adlar.filter((a) => KIMLIK_DESENI.test(a))) {
    const d = await durumDosyadan(id);
    if (d) liste.push(d);
  }
  return sirala(liste);
}

export async function istek(yol: string, init?: RequestInit): Promise<Response> {
  const adres = await calistiriciAdresi();
  try {
    return await fetch(adres + yol, { ...init, signal: init?.signal ?? AbortSignal.timeout(yapilandirma().calistiriciZamanAsimiMs) });
  } catch (e: any) {
    throw new PanelHatasi("CALISTIRICI_ERISILEMIYOR", `Çalıştırıcıya ulaşılamıyor (${adres}): ${e?.cause?.code ?? e?.name ?? "bağlantı hatası"}`, 502);
  }
}

/**
 * Çalıştırmalar listesi: önce çalıştırıcıdan; ulaşılamazsa veri klasöründen (sayfa çökmez,
 * ekranda uyarı gösterilir).
 */
export async function calistirmalar(): Promise<{ liste: CalistirmaDurumu[]; calistirici: { erisilebilir: boolean; adres?: string; hata?: string } }> {
  let adres: string | undefined;
  try {
    adres = await calistiriciAdresi();
    const y = await istek("/calistirmalar");
    if (!y.ok) throw new PanelHatasi("CALISTIRICI_HATASI", `Çalıştırıcı HTTP ${y.status} döndü.`, 502);
    const liste = (await y.json()) as CalistirmaDurumu[];
    return { liste: sirala(liste), calistirici: { erisilebilir: true, adres } };
  } catch (e: any) {
    return { liste: await listeDosyadan(), calistirici: { erisilebilir: false, adres, hata: e?.mesaj ?? String(e?.message ?? e) } };
  }
}

export { gorunurCalistirmaDurumu } from "./tipler";

/** Çalıştırma kayıtlarından kuyruk (çalıştırıcıya ulaşılamadığında): yürüyenler, sonra sıradakiler eklenme sırasıyla. */
export function kuyrukKayitlardan(liste: CalistirmaDurumu[]): KuyrukDurumu {
  const ogeler: KuyrukOgesi[] = [];
  for (const serit of ["uretim", "yayin"] as const) {
    const bu = liste.filter((c) => (c.tur === "yayin" ? "yayin" : "uretim") === serit);
    const oge = (c: CalistirmaDurumu, sira: number): KuyrukOgesi => ({
      calistirma_id: c.calistirma_id, tur: c.tur, serit, durum: sira ? "sirada" : "calisiyor", sira,
      siraya_alinma: c.siraya_alinma ?? c.baslangic, ...(sira ? {} : { baslangic: c.baslangic }), ...(c.video_id ? { video_id: c.video_id } : {}),
      ...(sira && c.en_erken_baslama ? { en_erken_baslama: c.en_erken_baslama } : {}),
      ...(c.yeniden_deneme ? { onceki_calistirma: c.yeniden_deneme.onceki } : {}),
    });
    const yuruyen = bu.find((c) => c.durum === "calisiyor");
    if (yuruyen) ogeler.push(oge(yuruyen, 0));
    bu.filter((c) => c.durum === "sirada")
      .sort((a, b) => (a.siraya_alinma ?? a.baslangic).localeCompare(b.siraya_alinma ?? b.baslangic) || a.calistirma_id.localeCompare(b.calistirma_id, undefined, { numeric: true }))
      .forEach((c, i) => ogeler.push(oge(c, i + 1)));
  }
  // Sınırı bekleyen iş varsa şerit o ana kadar bekler (kayıtlardan görülebilen kadarı).
  const bekleyen = ogeler.find((o) => o.en_erken_baslama && Date.parse(o.en_erken_baslama) > Date.now());
  const bekleme = bekleyen ? { neden: "claude_siniri" as const, serit: bekleyen.serit, acilis: bekleyen.en_erken_baslama! } : undefined;
  return { ogeler, en_fazla_sirada: 10, dosyadan: true, ...(bekleme ? { bekleme } : {}) };
}

/**
 * Çalıştırma kuyruğu (GET /kuyruk): çalıştırıcıdan; ulaşılamazsa veya eski sürümse kayıtlardan.
 * `liste` verilirse kayıtlar yeniden okunmaz.
 */
export async function kuyrukOku(liste?: CalistirmaDurumu[], erisilebilir = true): Promise<KuyrukDurumu> {
  if (erisilebilir) {
    try {
      const y = await istek("/kuyruk");
      if (y.ok) {
        const k = (await y.json()) as KuyrukDurumu;
        if (Array.isArray(k?.ogeler)) return k;
      }
    } catch {
      // kayıtlardan
    }
  }
  return kuyrukKayitlardan(liste ?? (await listeDosyadan()));
}

/**
 * Claude kullanım kotası (GET /claude-kota): çalıştırıcıdan; ulaşılamazsa veya eski sürümse veri klasöründeki
 * son kayıttan (veri/claude-kota.json); o da yoksa boş.
 */
export async function claudeKotaOku(): Promise<ClaudeKota> {
  try {
    const y = await istek("/claude-kota");
    if (y.ok) {
      const k = (await y.json()) as ClaudeKota;
      if (k && typeof k.pencereler === "object" && k.pencereler) return k;
    }
  } catch {
    // dosyadan
  }
  const dosya = veriYolu(yapilandirma().calismaDizini, "veri/claude-kota.json");
  const k = dosya ? await jsonOku<ClaudeKota>(dosya).catch(() => null) : null;
  return k && typeof k.pencereler === "object" && k.pencereler ? k : { pencereler: {} };
}

/** Videosu henüz onaya çıkmamış üretimin başlığı, seçilen konudan okunur. */
async function konuBasligi(id: string): Promise<string | undefined> {
  const k = calistirmaKlasoru(id);
  const konu = k && (await jsonOku<{ baslik?: unknown }>(join(k, "konu.json")).catch(() => null));
  return konu && typeof konu.baslik === "string" ? konu.baslik : undefined;
}

/** Çalıştırmalara videonun başlığını ve onay listesindeki güncel durumunu ekler. */
export async function videoBilgileriEkle(liste: CalistirmaDurumu[]): Promise<CalistirmaDurumu[]> {
  const onay = await onayListesiOku().catch(() => ({ videolar: [] }));
  const videolar = new Map(onay.videolar.map((v) => [v.video_id, v]));
  return Promise.all(
    liste.map(async (c) => {
      const v = c.video_id ? videolar.get(c.video_id) : undefined;
      if (v) return { ...c, video_durumu: v.durum, video_basligi: v.baslik };
      const baslik = c.tur === "icerik" ? await konuBasligi(c.calistirma_id) : undefined;
      return baslik ? { ...c, video_basligi: baslik } : c;
    }),
  );
}

/** POST /calistir: gövde önce calistir-istegi şemasıyla doğrulanır; yanıt calistir-yaniti (`sira`: önündeki iş sayısı). */
export async function calistir(govde: unknown): Promise<{ calistirma_id: string; calistirma_klasoru: string; sira?: number; en_erken_baslama?: string }> {
  const hata = dogrula("calistir-istegi", govde);
  if (hata) throw new PanelHatasi("GECERSIZ_ISTEK", `İstek calistir-istegi şemasına uymuyor: ${hata}`, 422);
  const y = await istek("/calistir", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(govde) });
  const cevap: any = await y.json().catch(() => ({}));
  if (y.status !== 202 && !y.ok) {
    throw new PanelHatasi(cevap?.kod ?? "CALISTIRICI_HATASI", cevap?.mesaj ?? `Çalıştırıcı HTTP ${y.status} döndü.`, y.status >= 400 ? y.status : 502);
  }
  return cevap;
}

/** POST /calistirmalar/{id}/iptal: yürüyen veya sıradaki çalıştırmayı durdurur. */
export async function calistirmaIptal(id: string): Promise<CalistirmaDurumu> {
  if (!KIMLIK_DESENI.test(id)) throw new PanelHatasi("CALISTIRMA_BULUNAMADI", `Çalıştırma bulunamadı: ${id}`, 404);
  const y = await istek(`/calistirmalar/${encodeURIComponent(id)}/iptal`, { method: "POST" });
  const cevap: any = await y.json().catch(() => ({}));
  if (!y.ok) {
    throw new PanelHatasi(cevap?.kod ?? "CALISTIRICI_HATASI", cevap?.mesaj ?? `Çalıştırıcı HTTP ${y.status} döndü.`, y.status >= 400 ? y.status : 502);
  }
  return cevap;
}

/** olaylar.jsonl'den `konum` baytından sonrasını okur. */
async function okuDan(dosya: string, konum: number): Promise<Buffer> {
  let fh;
  try {
    fh = await open(dosya, "r");
  } catch {
    return Buffer.alloc(0);
  }
  try {
    const { size } = await fh.stat();
    if (size <= konum) return Buffer.alloc(0);
    const tampon = Buffer.alloc(size - konum);
    await fh.read(tampon, 0, tampon.length, konum);
    return tampon;
  } finally {
    await fh.close();
  }
}

/**
 * Canlı olay akışı (SSE, sözleşmedeki biçim: `data: <olay JSON'u>`). Önce çalıştırıcının akışı
 * aktarılır; çalıştırıcıya ulaşılamazsa aynı akış `olaylar.jsonl` dosyasından üretilir
 * (geçmiş olaylar baştan, sonra yeni satırlar; `tur: bitis` sonrası kapanır).
 */
export async function olayAkisi(id: string, iptal: AbortSignal): Promise<ReadableStream<Uint8Array>> {
  const klasor = calistirmaKlasoru(id);
  if (!klasor) throw new PanelHatasi("CALISTIRMA_BULUNAMADI", `Çalıştırma bulunamadı: ${id}`, 404);
  try {
    const adres = await calistiriciAdresi();
    const y = await fetch(`${adres}/calistirmalar/${encodeURIComponent(id)}/olaylar`, {
      signal: AbortSignal.any([iptal, AbortSignal.timeout(24 * 3600_000)]),
      headers: { accept: "text/event-stream" },
    });
    if (y.ok && y.body) return y.body;
    if (y.status === 404 && !(await durumDosyadan(id))) throw new PanelHatasi("CALISTIRMA_BULUNAMADI", `Çalıştırma bulunamadı: ${id}`, 404);
  } catch (e) {
    if (e instanceof PanelHatasi) throw e;
    // çalıştırıcı yok → dosyadan
  }
  if (!(await durumDosyadan(id))) throw new PanelHatasi("CALISTIRMA_BULUNAMADI", `Çalıştırma bulunamadı: ${id}`, 404);
  return dosyadanOlayAkisi(join(klasor, "olaylar.jsonl"), iptal);
}

export function dosyadanOlayAkisi(dosya: string, iptal: AbortSignal, aralikMs = 300): ReadableStream<Uint8Array> {
  const kodla = new TextEncoder();
  return new ReadableStream({
    async start(denetci) {
      let konum = 0;
      let artik = Buffer.alloc(0);
      let son = Date.now();
      let bitti = false;
      try {
        while (!iptal.aborted && !bitti) {
          const yeni = await okuDan(dosya, konum);
          if (yeni.length) {
            konum += yeni.length;
            artik = Buffer.concat([artik, yeni]);
            let i: number;
            while ((i = artik.indexOf(0x0a)) >= 0) {
              const satir = artik.subarray(0, i).toString("utf8").trim();
              artik = artik.subarray(i + 1);
              if (!satir) continue;
              denetci.enqueue(kodla.encode(`data: ${satir}\n\n`));
              try {
                if ((JSON.parse(satir) as Olay).tur === "bitis") bitti = true;
              } catch {}
              if (bitti) break;
            }
            continue;
          }
          if (Date.now() - son > 15_000) {
            denetci.enqueue(kodla.encode(": canli\n\n"));
            son = Date.now();
          }
          await new Promise((r) => setTimeout(r, aralikMs));
        }
      } finally {
        try {
          denetci.close();
        } catch {}
      }
    },
  });
}
