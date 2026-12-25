import { Resolver } from "node:dns/promises";
import { readFile } from "node:fs/promises";
import { isIP } from "node:net";
import { ayarlariOku } from "./ayarlar";
import { bildirimOzeti, type BildirimOzeti } from "./bildirim";
import { calistirmalar, videoBilgileriEkle } from "./calistirici";
import { tabloOku } from "./hafiza";
import { veriYolu } from "./dosya";
import { n8nYapilandirma } from "./n8n";
import { onayListesiOku } from "./onay";
import { bekleyenOneriler } from "./oneriler";
import { hataliMi } from "./tipler";
import { yapilandirma } from "./yapilandirma";

export interface ServisSaglik {
  anahtar: string;
  ad: string;
  grup: "orkestrasyon" | "uretim" | "yayin";
  adres: string;
  durum: "ok" | "hata";
  mod?: string;
  gecikme_ms: number;
  hata?: string;
}

export interface HafizaKaydi {
  metin: string;
  durum: string;
  ek?: string;
}

export interface HafizaOzeti {
  mevcut: boolean;
  konu_sayisi: number;
  son_konular: { baslik: string; alan: string; durum?: string }[];
  hedefler: HafizaKaydi[];
  tercihler: HafizaKaydi[];
  ekip_talepleri: HafizaKaydi[];
}

export interface SistemOzeti {
  zaman: string;
  ayarlar_ozeti: {
    wan_mod: string;
    wan_model: string;
    gorsel_mod: string;
    ses_saglayici: string;
    ses_varsayilan: string;
    instagram_mod: string;
    video_turu: string;
  };
  servisler: ServisSaglik[];
  sayilar: {
    onay_bekleyen: number;
    oneri_bekleyen: number;
    yayina_hazir: number;
    yayinlandi: number;
    yayin_hatasi: number;
    reddedildi: number;
    toplam_video: number;
    aktif_calistirma: number;
    /** Önceki iş bitince başlayacak, sırada bekleyen çalıştırmalar. */
    sirada_calistirma: number;
    hatali_calistirma: number;
    toplam_calistirma: number;
    saglikli_servis: number;
    toplam_servis: number;
  };
  hafiza: HafizaOzeti;
  /** Onay bekleyen videolar ve duran üretimler: panel açıkken "Video hazır" bildirimi bunlardan çıkar. */
  bildirim: BildirimOzeti;
}

const SERVIS_META: Record<string, { ad: string; grup: ServisSaglik["grup"] }> = {
  orkestrator: { ad: "Orkestratör", grup: "orkestrasyon" },
  n8n: { ad: "n8n Otomasyon", grup: "orkestrasyon" },
  wan_uret: { ad: "Wan Video", grup: "uretim" },
  threejs_render: { ad: "Three.js Render", grup: "uretim" },
  gorsel_uret: { ad: "Görsel Üret", grup: "uretim" },
  seslendir: { ad: "Seslendir", grup: "uretim" },
  kurgu: { ad: "Kurgu (FFmpeg)", grup: "uretim" },
  instagram_yayinla: { ad: "Instagram Yayınla", grup: "yayin" },
  istatistik_al: { ad: "İstatistik Al", grup: "yayin" },
};

const SERVIS_SIRASI = [
  "orkestrator",
  "n8n",
  "wan_uret",
  "threejs_render",
  "gorsel_uret",
  "seslendir",
  "kurgu",
  "instagram_yayinla",
  "istatistik_al",
];

async function hedefUrlCoz(adres: string): Promise<{ url: string; hostBaslik?: string }> {
  const u = new URL(adres);
  const host = u.hostname;
  if (!host || host === "localhost" || isIP(host)) return { url: adres };
  const cozumleyici = new Resolver({ timeout: 400, tries: 1 });
  const ipler = await cozumleyici.resolve4(host);
  if (!ipler.length) throw Object.assign(new Error("ENOTFOUND"), { code: "ENOTFOUND" });
  const origHost = u.host;
  u.hostname = ipler[0];
  return { url: u.toString(), hostBaslik: origHost };
}

async function servisYokla(anahtar: string, adres: string, yol: string, zamanAsimiMs = 2000): Promise<ServisSaglik> {
  const meta = SERVIS_META[anahtar] ?? { ad: anahtar, grup: "uretim" as const };
  const bas = Date.now();
  const temiz = adres.replace(/\/$/, "");
  try {
    const hedef = await hedefUrlCoz(`${temiz}${yol}`);
    const headers: Record<string, string> = { accept: "application/json" };
    if (hedef.hostBaslik) headers.host = hedef.hostBaslik;
    const yanit = await fetch(hedef.url, {
      signal: AbortSignal.timeout(zamanAsimiMs),
      headers,
    });
    const gecikme_ms = Date.now() - bas;
    if (!yanit.ok) {
      return { anahtar, ad: meta.ad, grup: meta.grup, adres: temiz, durum: "hata", gecikme_ms, hata: `HTTP ${yanit.status}` };
    }
    const govde: any = await yanit.json().catch(() => ({}));
    const mod = typeof govde?.mod === "string" && govde.mod !== "yok" ? govde.mod : undefined;
    return { anahtar, ad: meta.ad, grup: meta.grup, adres: temiz, durum: "ok", mod, gecikme_ms };
  } catch (e: any) {
    const kod = e?.code ?? e?.cause?.code ?? e?.name ?? "bağlantı yok";
    const mesaj =
      kod === "ENOTFOUND" || kod === "ETIMEOUT" || kod === "EAI_AGAIN" || kod === "ESERVFAIL" || kod === "ECONNREFUSED"
        ? "servis kapalı"
        : kod;
    return {
      anahtar,
      ad: meta.ad,
      grup: meta.grup,
      adres: temiz,
      durum: "hata",
      gecikme_ms: Date.now() - bas,
      hata: mesaj,
    };
  }
}

/** Markdown tablo satırlarından özet kayıt çıkarır (yalnızca okuma; dosya yoksa boş dizi). */
export function markdownTabloOku(icerik: string): string[][] {
  const satirlar: string[][] = [];
  for (const ham of icerik.split("\n")) {
    const s = ham.trim();
    if (!s.startsWith("|") || !s.endsWith("|")) continue;
    const hucreler = s
      .slice(1, -1)
      .split("|")
      .map((h) => h.trim());
    if (hucreler.every((h) => /^:?-{2,}:?$/.test(h))) continue;
    satirlar.push(hucreler);
  }
  return satirlar.slice(1); // başlık satırını atla
}

async function metinOku(goreliYol: string): Promise<string | null> {
  const tam = veriYolu(yapilandirma().calismaDizini, goreliYol);
  if (!tam) return null;
  try {
    return await readFile(tam, "utf8");
  } catch {
    return null;
  }
}

export async function hafizaOzetiOku(): Promise<HafizaOzeti> {
  const [hedefMetin, tercihMetin, talepMetin, konuMetin] = await Promise.all([
    metinOku("veri/hafiza/hedefler.md"),
    metinOku("veri/hafiza/kullanici-tercihleri.md"),
    metinOku("veri/hafiza/ekip-talepleri.md"),
    metinOku("veri/hafiza/konu-gecmisi.json"),
  ]);

  const mevcut = Boolean(hedefMetin || tercihMetin || talepMetin || konuMetin);

  // Sütunlar başlık adıyla okunur; listelerde en yeni kayıtlar önce gelir.
  const kayitlar = (metin: string | null, sutun: string, ek: string, sinir: number): HafizaKaydi[] =>
    tabloOku(metin ?? "")
      .filter((s) => s[sutun])
      .map((s) => ({ metin: s[sutun], durum: (s.Durum || "aktif").toLocaleLowerCase("tr"), ek: s[ek] || undefined }))
      .slice(-sinir)
      .reverse();
  const hedefler = kayitlar(hedefMetin, "Hedef", "Geçerlilik", 8);
  const tercihler = kayitlar(tercihMetin, "Tercih", "Dayanak", 8);
  const ekip_talepleri = kayitlar(talepMetin, "Talep", "Tarih", 6);

  let konu_sayisi = 0;
  let son_konular: HafizaOzeti["son_konular"] = [];
  if (konuMetin) {
    try {
      const veri = JSON.parse(konuMetin);
      const liste = Array.isArray(veri?.konular) ? veri.konular : [];
      konu_sayisi = liste.length;
      son_konular = liste.slice(-5).reverse().map((k: any) => ({
        baslik: String(k?.baslik ?? k?.konu ?? "—"),
        alan: String(k?.alan ?? "bilim"),
        durum: typeof k?.durum === "string" ? k.durum : undefined,
      }));
    } catch {
      // geçersiz JSON görmezden gelinir
    }
  }

  return { mevcut, konu_sayisi, son_konular, hedefler, tercihler, ekip_talepleri };
}

export async function sistemOzeti(zamanAsimiMs = 2000): Promise<SistemOzeti> {
  const [ayarlarSonuc, onaySonuc, calistirmaSonuc, hafiza, oneriler] = await Promise.all([
    ayarlariOku().catch(() => null),
    onayListesiOku().catch(() => ({ videolar: [] })),
    calistirmalar().catch(() => ({ liste: [], calistirici: { erisilebilir: false } })),
    hafizaOzetiOku(),
    bekleyenOneriler().catch(() => []),
  ]);

  const servisAdresleri: Record<string, string> = ayarlarSonuc?.servisler ?? {};
  const n8nAdres = n8nYapilandirma().adres;

  const yoklamalar: Promise<ServisSaglik>[] = [];
  for (const anahtar of SERVIS_SIRASI) {
    if (anahtar === "n8n") {
      yoklamalar.push(servisYokla("n8n", n8nAdres, "/healthz", zamanAsimiMs));
    } else if (servisAdresleri[anahtar]) {
      yoklamalar.push(servisYokla(anahtar, servisAdresleri[anahtar], "/saglik", zamanAsimiMs));
    }
  }
  const servisler = await Promise.all(yoklamalar);

  const videolar = onaySonuc.videolar ?? [];
  const calListe = calistirmaSonuc.liste ?? [];

  const sayVideo = (d: string) => videolar.filter((v) => v.durum === d).length;
  const bildirim = await basliklarla(bildirimOzeti(videolar, calListe), calListe);
  const saglikli = servisler.filter((s) => s.durum === "ok").length;

  return {
    zaman: new Date().toISOString(),
    ayarlar_ozeti: {
      wan_mod: ayarlarSonuc?.wan_uret?.mod ?? "bilinmiyor",
      wan_model: ayarlarSonuc?.wan_uret?.yerel_model ?? "—",
      gorsel_mod: ayarlarSonuc?.gorsel_uret?.mod ?? "bilinmiyor",
      ses_saglayici: ayarlarSonuc?.seslendir?.saglayici ?? "—",
      ses_varsayilan: ayarlarSonuc?.seslendir?.varsayilan_ses ?? "—",
      instagram_mod: ayarlarSonuc?.instagram?.yayin_modu ?? "bilinmiyor",
      video_turu: ayarlarSonuc?.video_turu ?? "otomatik",
    },
    servisler,
    sayilar: {
      onay_bekleyen: sayVideo("bekliyor"),
      oneri_bekleyen: oneriler.length,
      yayina_hazir: sayVideo("onaylandi") + sayVideo("yayin_hatasi"),
      yayinlandi: sayVideo("yayinlandi"),
      yayin_hatasi: sayVideo("yayin_hatasi"),
      reddedildi: sayVideo("reddedildi"),
      toplam_video: videolar.length,
      aktif_calistirma: calListe.filter((c) => c.durum === "calisiyor").length,
      sirada_calistirma: calListe.filter((c) => c.durum === "sirada").length,
      hatali_calistirma: calListe.filter(hataliMi).length,
      toplam_calistirma: calListe.length,
      saglikli_servis: saglikli,
      toplam_servis: servisler.length,
    },
    hafiza,
    bildirim,
  };
}

/** Duran üretimin videosu henüz onaya çıkmadığı için başlığı seçilen konudan okunur (yalnızca listedekiler için). */
async function basliklarla(ozet: BildirimOzeti, liste: Parameters<typeof videoBilgileriEkle>[0]): Promise<BildirimOzeti> {
  const eksik = new Set(ozet.duran.filter((d) => !d.baslik).map((d) => d.calistirma_id));
  if (!eksik.size) return ozet;
  const adlar = new Map(
    (await videoBilgileriEkle(liste.filter((c) => eksik.has(c.calistirma_id))).catch(() => [])).map((c) => [c.calistirma_id, c.video_basligi]),
  );
  return { ...ozet, duran: ozet.duran.map((d) => (adlar.get(d.calistirma_id) ? { ...d, baslik: adlar.get(d.calistirma_id) } : d)) };
}
