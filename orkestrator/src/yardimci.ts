import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { copyFile, mkdir, readdir, readFile, rename, stat } from "node:fs/promises";
import { basename, dirname, join, relative } from "node:path";
import { atomikYaz, jsonOku, jsonYaz, kilitle, simdi, yerelTarih } from "./dosya.js";
import type { AdimAdi, AdimDurumu, CalistirmaDurumu, Hata } from "./durum.js";
import { KIMLIK_DESENI } from "./kimlik.js";
import { arsivlenecekler, notsuzOnaylariAyir } from "./baglam-ozeti.js";
import { AlanYonetimi, VARSAYILAN_ALAN } from "./alanlar.js";
import { Dogrulayici } from "./sema.js";

/**
 * Defter tutma ve hazırlık işleri: durum.json, araç isteklerinin hazırlanması, altyazı
 * aktarımı, onay listesi (kilitli) ve ajans hafızası. Şef `ajans` komutlarıyla, n8n akışları
 * çalıştırıcının /n8n uçlarıyla kullanır. Kararları şef ve akışlar verir; bunlar yalnızca
 * dosyaları sözleşmeye uygun, atomik ve doğrulanmış biçimde yazar.
 */
export interface Yollar {
  kok: string; // çalışma dizini (/app)
  veri: string;
  sozlesme: string;
  ayarlar: string;
}

export function yollariOku(env: NodeJS.ProcessEnv = process.env): Yollar {
  const kok = env.AJANS_KLASORU ?? "/app";
  return {
    kok,
    veri: env.VERI_KLASORU ?? join(kok, "veri"),
    sozlesme: env.SOZLESME_KLASORU ?? join(kok, "sozlesme"),
    ayarlar: env.AYARLAR_DOSYASI ?? join(kok, "ayarlar.json"),
  };
}

/** Kullanıcının kararları ve tercihleri (veri/hafiza/'ya göreli). */
const TERCIH_DOSYASI = "kullanici-tercihleri.md";
/** Dosyanın 2026-12-23 öncesindeki adı; kurulu sistemlerdeki kayıtlar yeni ada taşınır. */
const ESKI_TERCIH_DOSYASI = "hoca-tercihleri.md";

/** "hoca" → "kullanıcı"; iki sözcük aynı ekleri alır (hocanın → kullanıcının, hocaya → kullanıcıya). */
const yeniAdlandirma = (metin: string) =>
  metin.replaceAll(ESKI_TERCIH_DOSYASI, TERCIH_DOSYASI).replace(/\bhoca/g, "kullanıcı").replace(/\bHoca/g, "Kullanıcı");

const tabloKayitlari = (metin: string) => metin.split("\n").filter((s) => s.startsWith("| ") && !/^\| Tarih \|/.test(s));

/** `yeni`deki kayıtlardan `eski`de olmayanları `eski`nin tablosunun sonuna ekler. */
function kayitlariBirlestir(eski: string, yeni: string): string {
  const satirlar = eski.split("\n");
  const eksik = tabloKayitlari(yeni).filter((s) => !satirlar.includes(s));
  const son = satirlar.findLastIndex((s) => s.startsWith("|"));
  return [...satirlar.slice(0, son + 1), ...eksik, ...satirlar.slice(son + 1)].join("\n");
}

/** Tercihler dosyasının yeni (tablolu) biçimi; bu başlık yoksa dosya eski (madde işaretli) biçimdedir. */
const TERCIH_TABLOSU = /^\| Tarih \| Tercih \|/m;
/** Eski biçim: `- <tarih> · onay|ret · "<not>" → <tercih>` (notsuz onaylarda `→` olmayabilir). */
const ESKI_TERCIH = /^- (.+?) · (onay|ret) · (.*)$/;

export interface KararOzeti {
  video_id: string;
  karar: "onay" | "ret";
  tarih: string;
  not?: string;
}

const hucre = (metin: string) => metin.replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ").trim();

/**
 * Eski biçimdeki tercihler dosyasını şablondaki tabloya kayıpsız çevirir: Her tercih satırı bir
 * tablo satırı olur (dayanağına notu eşleşen kararların video_id'leri eklenir, böylece aynı karar
 * yeniden işlenmez); çevrilemeyen satırlar ayrı bir bölümde aynen korunur.
 */
export function eskiTercihleriTasi(eski: string, sablon: string, kararlar: KararOzeti[]): string {
  const satirlar: string[] = [];
  const diger: string[] = [];
  for (const ham of eski.split("\n")) {
    const satir = ham.trimEnd();
    if (!satir.trim() || /^#\s/.test(satir)) continue;
    const m = ESKI_TERCIH.exec(satir.trim());
    if (!m) {
      diger.push(satir);
      continue;
    }
    const [, tarih, karar, geri] = m;
    const ok = geri.indexOf("→");
    const not = ok >= 0 ? geri.slice(0, ok).trim() : "";
    const tercih = ok >= 0 ? geri.slice(ok + 1).trim() : geri.trim();
    const notMetni = not.replace(/^"|"$/g, "").trim();
    const videolar = kararlar
      .filter((k) => k.karar === karar && (notMetni ? k.not?.trim() === notMetni : !k.not?.trim() && tarih.includes(k.tarih)))
      .map((k) => k.video_id);
    const dayanak = [karar, ...(videolar.length ? [videolar.join(", ")] : []), ...(not ? [not] : [])].join(" · ");
    satirlar.push(`| ${hucre(tarih)} | ${hucre(tercih)} | ${hucre(dayanak)} (eski kayıttan taşındı) | aktif | belirtilmemiş (eski kayıt) |`);
  }
  let metin = `${sablon.trimEnd()}\n${satirlar.map((s) => `${s}\n`).join("")}`;
  if (diger.length) {
    metin += `\n## Eski biçimden taşınan diğer satırlar\n\nBu satırlar tabloya çevrilemedi; değiştirilmeden korunur.\n\n${diger.join("\n")}\n`;
  }
  return metin;
}

/** Yaşayan hafızadaki bir dosyanın özeti: içerik özeti ve kayıt sayısı (tablo satırı veya konu). */
export type HafizaOzeti = Record<string, { ozet: string; kayit: number }>;

/** İki hafıza özeti arasındaki fark; olay akışına yazılacak tek cümle. */
export function hafizaFarki(once: HafizaOzeti, sonra: HafizaOzeti): { mesaj: string; degisen: string[] } {
  const degisen = [...new Set([...Object.keys(once), ...Object.keys(sonra)])]
    .sort()
    .filter((d) => once[d]?.ozet !== sonra[d]?.ozet);
  if (!degisen.length) return { mesaj: "Yaşayan hafıza bu çalıştırmada değişmedi.", degisen };
  const parca = degisen.map((d) => {
    if (!once[d]) return `${d} (yeni, ${sonra[d].kayit} kayıt)`;
    if (!sonra[d]) return `${d} (kaldırıldı)`;
    return once[d].kayit === sonra[d].kayit ? `${d} (değişti, ${sonra[d].kayit} kayıt)` : `${d} (${once[d].kayit} → ${sonra[d].kayit} kayıt)`;
  });
  return { mesaj: `Yaşayan hafıza bu çalıştırmada güncellendi: ${parca.join(", ")}.`, degisen };
}

/** Şefin karar türleri (`ajans karar`); olay akışına `ajan_mesaji` + `veri.karar` olarak yazılır. */
export const KARAR_TURLERI = ["yeniden-dene", "geri-gonder", "talep-kabul", "talep-red", "atla", "bitir"] as const;
export type KararTuru = (typeof KARAR_TURLERI)[number];

export interface HafizaHazirligi {
  /** Şablondan oluşturulan dosyalar (veri/hafiza/'ya göreli). */
  olusturulan: string[];
  /** Eski biçimden taşınan dosyalar; taşıma öncesi kopyaları veri/hafiza/eski/ altında. */
  tasinan: string[];
  /** Kapanmış eski kayıtları veri/hafiza/arsiv/ altına taşınan dosyalar ve taşınan satır sayısı. */
  arsivlenen: string[];
  /** Eski kurala göre `aktif` yazılmış notsuz onay satırlarından `bilgi` yapılanların sayısı (yalnızca varsa). */
  bilgiyeCevrilen?: number;
}

/** Kapanmış kayıtlar (değiştirildi, süresi doldu, kaldırıldı...) bu kadar gün sonra arşive taşınır. */
export const ARSIV_GUN = 90;

export const ARAC_ISTEK_SEMALARI: Record<string, string> = {
  "threejs-render": "threejs-render-istegi",
  "wan-uret": "wan-uret-istegi",
  "gorsel-uret": "gorsel-uret-istegi",
  seslendir: "seslendir-istegi",
  kurgu: "kurgu-istegi",
  "instagram-yayinla": "instagram-yayinla-istegi",
  "istatistik-al": "istatistik-al-istegi",
};

/** sozlesme/semalar/arac-isi.schema.json */
export interface AracIsi {
  calistirma_id: string;
  arac: string;
  adres: string;
  istek_dosyasi: string;
  istek: any;
  sahne_no?: number;
  cikti_dosyasi?: string;
  /** Sahnenin (veya seslendirmenin) çıktısı bu istekle zaten üretilmiş; akış yeniden üretmez. */
  hazir?: boolean;
}

/**
 * <K>/istekler/uretim-ozeti.json: her sahne isteğinin (anahtar sahne numarası) ve seslendirme isteğinin
 * (anahtar "seslendirme") özeti ve üretime ilk verildiği an.
 */
type UretimOzeti = Record<string, { ozet: string; zaman: string }>;

/** Anlatım, sahne planını en fazla bu kadar aşabilir; fark kurguda son sahnenin tekrarıyla dolar. */
const ANLATIM_TASMA_SN = 4;

export class YardimciHatasi extends Error {}

export class Yardimci {
  private readonly dogrulayici: Dogrulayici;
  private readonly alanlar: AlanYonetimi;

  constructor(readonly y: Yollar) {
    this.dogrulayici = new Dogrulayici(join(y.sozlesme, "semalar"));
    this.alanlar = new AlanYonetimi({ veriKlasoru: y.veri, ajansKlasoru: y.kok }, this.dogrulayici);
  }

  /** "2026-12-04-1" veya "veri/calistirmalar/2026-12-04-1" kabul eder. */
  kimlik(girdi: string): string {
    const id = basename(girdi.replace(/\/+$/, ""));
    if (!KIMLIK_DESENI.test(id)) throw new YardimciHatasi(`Geçersiz çalıştırma kimliği: ${girdi}`);
    return id;
  }

  klasor(id: string): string {
    return join(this.y.veri, "calistirmalar", id);
  }

  private dogrulaVeyaHata(sema: string, veri: unknown, ne: string): void {
    const hata = this.dogrulayici.dogrula(sema, veri);
    if (hata) throw new YardimciHatasi(`${ne} şemaya uymuyor (${sema}): ${hata}`);
  }

  private async durumYaz(id: string, durum: CalistirmaDurumu): Promise<void> {
    this.dogrulaVeyaHata("calistirma-durumu", durum, "durum.json");
    await jsonYaz(join(this.klasor(id), "durum.json"), durum);
  }

  /** Çalıştırmanın içerik alanını durum.json'a yazar (çalıştırıcı, yürütme başlarken). */
  async icerikAlaniYaz(girdi: string, alanId: string): Promise<void> {
    const id = this.kimlik(girdi);
    const durum = await jsonOku<CalistirmaDurumu>(join(this.klasor(id), "durum.json"));
    await this.durumYaz(id, { ...durum, icerik_alani: alanId });
  }

  /** Çalıştırmanın içerik alanı (durum.json; eski çalıştırmalarda bilim). */
  private async icerikAlaniOku(id: string): Promise<string> {
    const durum = await jsonOku<CalistirmaDurumu>(join(this.klasor(id), "durum.json")).catch(() => undefined);
    return durum?.icerik_alani ?? VARSAYILAN_ALAN;
  }

  async adim(girdi: string, ad: string, yeni: AdimDurumu, ek: { cikti?: string; hata?: Hata } = {}): Promise<CalistirmaDurumu> {
    const id = this.kimlik(girdi);
    const durum = await jsonOku<CalistirmaDurumu>(join(this.klasor(id), "durum.json"));
    const adim = durum.adimlar.find((a) => a.ad === ad);
    if (!adim) throw new YardimciHatasi(`Bu çalıştırmada "${ad}" adımı yok (adımlar: ${durum.adimlar.map((a) => a.ad).join(", ")})`);
    const zaman = simdi();
    adim.durum = yeni;
    if (yeni === "calisiyor") {
      adim.baslangic ??= zaman;
      delete adim.bitis;
      delete adim.hata;
    } else if (yeni !== "bekliyor") {
      adim.baslangic ??= zaman;
      adim.bitis = zaman;
    }
    if (ek.cikti) adim.cikti = ek.cikti;
    if (yeni === "hata") adim.hata = ek.hata ?? { kod: "ADIM_HATASI", mesaj: `${ad} adımı hata verdi.` };
    await this.durumYaz(id, durum);
    return durum;
  }

  async durum(
    girdi: string,
    yeni: "onay_bekliyor" | "tamamlandi" | "hata",
    ek: { videoId?: string; hata?: Hata } = {},
  ): Promise<CalistirmaDurumu> {
    const id = this.kimlik(girdi);
    const durum = await jsonOku<CalistirmaDurumu>(join(this.klasor(id), "durum.json"));
    const zaman = simdi();
    if (yeni === "onay_bekliyor") {
      const videoId = ek.videoId ?? `v-${id}`;
      const liste = await jsonOku<{ videolar: any[] }>(join(this.y.veri, "onay-listesi.json")).catch(() => ({ videolar: [] }));
      if (!liste.videolar.some((v) => v.video_id === videoId)) {
        throw Object.assign(
          new YardimciHatasi(`${videoId} onay listesinde yok; önce onaya sunulmalı (ajans akis onaya-sunma ${id}).`),
          { kod: "ONAY_KAYDI_YOK" },
        );
      }
    }
    durum.durum = yeni;
    durum.bitis = zaman;
    if (yeni === "onay_bekliyor") durum.video_id = ek.videoId ?? `v-${id}`;
    else if (ek.videoId) durum.video_id = ek.videoId;
    if (yeni === "hata") {
      durum.hata = ek.hata ?? { kod: "ORKESTRATOR_HATASI", mesaj: "Çalıştırma hatayla bitti." };
      for (const a of durum.adimlar) {
        if (a.durum === "calisiyor") Object.assign(a, { durum: "hata", hata: durum.hata, bitis: zaman });
      }
    } else {
      delete durum.hata;
    }
    await this.durumYaz(id, durum);
    return durum;
  }

  /** Geçerli ayar dosyası: çalıştırmanın videoya özel ayarı varsa <K>/ayarlar.json, yoksa genel ayarlar. */
  async ayarDosyasi(id?: string): Promise<string> {
    if (!id) return this.y.ayarlar;
    const ozel = join(this.klasor(id), "ayarlar.json");
    return stat(ozel).then(() => ozel, () => this.y.ayarlar);
  }

  private async ayarlar(id?: string): Promise<any> {
    return jsonOku(await this.ayarDosyasi(id));
  }

  async servisAdresi(ad: string): Promise<string> {
    const adres = (await this.ayarlar())?.servisler?.[ad.replace(/-/g, "_")];
    if (!adres) throw new YardimciHatasi(`ayarlar.json → servisler içinde ${ad} adresi yok`);
    return String(adres).replace(/\/$/, "");
  }

  /** Bir araç isteğini doğrular ve n8n'in göndereceği araç işini (arac-isi) hazırlar. */
  private async aracIsi(id: string, arac: string, istekDosyasi: string, istek?: any): Promise<AracIsi> {
    const sema = ARAC_ISTEK_SEMALARI[arac];
    if (!sema) throw new YardimciHatasi(`Bilinmeyen araç: ${arac} (araçlar: ${Object.keys(ARAC_ISTEK_SEMALARI).join(", ")})`);
    const klasor = this.klasor(id);
    const yol = istekDosyasi.startsWith("veri/") ? join(this.y.kok, istekDosyasi) : join(klasor, istekDosyasi);
    istek ??= await jsonOku<any>(yol);
    this.dogrulaVeyaHata(sema, istek, istekDosyasi);
    if ("mod" in istek || "yayin_modu" in istek) {
      throw new YardimciHatasi("Araç isteğine mod veya yayin_modu yazılmaz; seçim ayarlar.json'dan gelir.");
    }
    return {
      calistirma_id: id,
      arac,
      adres: await this.servisAdresi(arac),
      istek_dosyasi: relative(this.y.kok, yol),
      istek,
    };
  }

  /**
   * Three.js ajanının önizlemesi: sahnenin başını, iki ara anını ve son karesini threejs-render'a çizdirir ve
   * yan yana tek görüntü olarak <K>/onizleme/sahne-<n>.jpg'ye yazdırır. Video üretmez (üretim n8n akışındadır);
   * ajan kendi çizimine bakıp kadrajı, ışığı ve hareketi düzeltir. Sahne hatası kodu ve satırıyla döner.
   */
  async onizleme(girdi: string, sahneNo: number): Promise<{ dosya: string; zamanlar: number[]; donanim: string; sure_sn: number }> {
    const id = this.kimlik(girdi);
    if (!Number.isInteger(sahneNo) || sahneNo < 1) throw new YardimciHatasi(`Geçersiz sahne numarası: ${sahneNo}`);
    const is = await this.aracIsi(id, "threejs-render", `istekler/sahne-${sahneNo}.json`);
    const r = is.istek;
    const kare = (t: number) => Math.round(t * r.fps) / r.fps;
    const zamanlar = [0, kare(r.sure * 0.35), kare(r.sure * 0.7), Math.max(0, (Math.round(r.sure * r.fps) - 1) / r.fps)];
    const cikti = `onizleme/sahne-${sahneNo}.jpg`;
    let yanit: Response;
    try {
      yanit = await fetch(`${is.adres}/onizleme`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...r, cikti_dosyasi: cikti, zamanlar }),
        signal: AbortSignal.timeout(300_000),
      });
    } catch (hata) {
      throw new YardimciHatasi(`threejs-render'a ulaşılamadı: ${(hata as Error).message}`);
    }
    const j: any = await yanit.json().catch(() => ({}));
    if (!yanit.ok) {
      const e = new YardimciHatasi(j.mesaj ?? `HTTP ${yanit.status}`);
      (e as any).kod = j.kod ?? "ONIZLEME_HATASI";
      throw e;
    }
    return { dosya: relative(this.y.kok, join(this.klasor(id), cikti)), zamanlar, donanim: j.donanim, sure_sn: j.uretim_suresi_sn };
  }

  /** Çalıştırma klasöründeki bir istek dosyasından araç işi hazırlar (ör. seslendirme, kurgu). */
  async hazirlaIs(girdi: string, arac: string, istekDosyasi: string): Promise<AracIsi> {
    return this.aracIsi(this.kimlik(girdi), arac, istekDosyasi);
  }

  /**
   * Sahne planından üretim işlerini sahne sırasıyla hazırlar. Three.js sahnelerinin kodu
   * (sahne_kodu_dosyasi) yazılmış olmalıdır; yoksa SAHNE_KODU_YOK. Akış yeniden başlatıldığında
   * isteği, kodu ve model ayarı değişmemiş, çıktısı üretilmiş sahneler `hazir: true` döner (Wan ~25 dk).
   * Seslendirme de öyle: metni, isteği ve ses ayarı değişmediyse (ör. kalite kontrolünde yalnızca bir
   * sahnenin görüntüsü düzeltildiyse) ses yeniden üretilmez.
   */
  async hazirlaUretim(girdi: string): Promise<{ calistirma_id: string; isler: AracIsi[]; seslendirme: AracIsi; kurgu_istek_dosyasi: string; gpu_sirali: boolean }> {
    const id = this.kimlik(girdi);
    const klasor = this.klasor(id);
    const plan = await jsonOku<any>(join(klasor, "sahne-plani.json"));
    this.dogrulaVeyaHata("sahne-plani", plan, "sahne-plani.json");
    const ayarlar = await this.ayarlar(id);
    const ozetYolu = join(klasor, "istekler", "uretim-ozeti.json");
    const eski = await jsonOku<UretimOzeti>(ozetYolu, 1).catch((): UretimOzeti => ({}));
    const yeni: UretimOzeti = {};
    const isler: AracIsi[] = [];
    for (const sahne of plan.sahneler) {
      const is = await this.aracIsi(id, sahne.arac, sahne.istek_dosyasi);
      let kod: string | undefined;
      if (sahne.arac === "threejs-render") {
        kod = await readFile(join(klasor, is.istek.sahne_kodu_dosyasi), "utf8").catch(() => undefined);
        if (kod === undefined) {
          throw new YardimciHatasi(`SAHNE_KODU_YOK: Sahne ${sahne.sahne_no} için Three.js kodu yazılmamış (${is.istek.sahne_kodu_dosyasi}).`);
        }
      }
      const model = ayarlar?.[String(sahne.arac).replace(/-/g, "_")] ?? null; // wan_uret, gorsel_uret: başka modelin çıktısı kullanılmaz
      const ozet = createHash("sha256").update(JSON.stringify([sahne.arac, is.istek, kod ?? null, model])).digest("hex");
      const kayit = eski[sahne.sahne_no]?.ozet === ozet ? eski[sahne.sahne_no] : undefined;
      yeni[sahne.sahne_no] = kayit ?? { ozet, zaman: new Date().toISOString() };
      const hazir = Boolean(kayit) && (await this.sonraUretildi(join(klasor, is.istek.cikti_dosyasi), kayit!.zaman));
      isler.push({ ...is, sahne_no: sahne.sahne_no, cikti_dosyasi: sahne.cikti_dosyasi, hazir });
    }
    const ses = await this.aracIsi(id, "seslendir", plan.seslendirme.istek_dosyasi);
    const sesOzeti = createHash("sha256").update(JSON.stringify(["seslendir", ses.istek, ayarlar?.seslendir ?? null])).digest("hex");
    const sesKaydi = eski.seslendirme?.ozet === sesOzeti ? eski.seslendirme : undefined;
    yeni.seslendirme = sesKaydi ?? { ozet: sesOzeti, zaman: new Date().toISOString() };
    // Seslendirme aracı sonucu <çıktı>.json'a değil, uzantısı .json olan dosyaya yazar (ses/anlatim.mp3 → ses/anlatim.json).
    const sesCiktisi = join(klasor, ses.istek.cikti_dosyasi);
    const sesHazir = Boolean(sesKaydi) && (await this.sonraYazildi([sesCiktisi, sesCiktisi.replace(/\.[^./]+$/, "") + ".json"], sesKaydi!.zaman));
    await jsonYaz(ozetYolu, yeni);
    return {
      calistirma_id: id,
      isler,
      seslendirme: { ...ses, hazir: sesHazir },
      kurgu_istek_dosyasi: plan.kurgu_istek_dosyasi,
      // Bilgi: iki ağır araç da yerelse aynı ekran kartını paylaşır; akış sahneleri zaten sırayla üretir.
      // Higgsfield seçiliyken de geçerli: hesap kullanılamazsa wan-uret yerel modele döner.
      gpu_sirali: ["yerel", "higgsfield"].includes(ayarlar?.wan_uret?.mod) && ayarlar?.gorsel_uret?.mod === "yerel",
    };
  }

  /** Çıktı ve araç sonucu (<çıktı>.json) var ve ikisi de `zaman`dan sonra mı yazıldı? */
  private sonraUretildi(cikti: string, zaman: string): Promise<boolean> {
    return this.sonraYazildi([cikti, `${cikti}.json`], zaman);
  }

  /** Dosyaların hepsi var, boş değil ve `zaman`dan sonra mı yazıldı? */
  private async sonraYazildi(yollar: string[], zaman: string): Promise<boolean> {
    const dosyalar = await Promise.all(yollar.map((d) => stat(d).catch(() => undefined)));
    return dosyalar.every((d) => d && d.size > 0 && d.mtimeMs >= Date.parse(zaman));
  }

  /**
   * Seslendirmenin süresini sahneler üretilmeden önce denetler: Uzun anlatım, uzun süren ekran kartı
   * işlerinden sonra değil önce fark edilir. Sığmıyorsa ANLATIM_UZUN (mesajda izin verilen kelime sayısı).
   * Sahte seslendirme örnek dosyadır; denetlenmez.
   */
  async anlatimDenetle(girdi: string): Promise<{ sure: number; plan_suresi: number; kelime_sayisi: number; denetlendi: boolean }> {
    const klasor = this.klasor(this.kimlik(girdi));
    const ses = await jsonOku<any>(join(klasor, "ses", "anlatim.json"));
    this.dogrulaVeyaHata("ses-sonucu", ses, "ses/anlatim.json");
    const plan = await jsonOku<any>(join(klasor, "sahne-plani.json"));
    const planSuresi = Math.round(plan.sahneler.reduce((t: number, s: any) => t + s.sure, 0) * 10) / 10;
    const sonuc = { sure: ses.sure, plan_suresi: planSuresi, kelime_sayisi: ses.kelimeler.length, denetlendi: ses.saglayici !== "sahte" };
    if (!sonuc.denetlendi) return sonuc;
    const azami = (await jsonOku<any>(join(this.y.sozlesme, "semalar", "senaryo.schema.json"))).properties.toplam_sure.maximum;
    const sinir = Math.min(azami, planSuresi + ANLATIM_TASMA_SN);
    if (ses.sure > sinir) {
      const tr = (n: number) => n.toFixed(1).replace(".", ",");
      throw new YardimciHatasi(
        `ANLATIM_UZUN: Anlatım ${tr(ses.sure)} sn sürdü (${sonuc.kelime_sayisi} kelime); ${tr(planSuresi)} sn'lik planda en fazla ${tr(sinir)} sn olabilir. ` +
        `Seslendirme metni toplam en fazla ${Math.floor((sonuc.kelime_sayisi * sinir) / ses.sure) - 1} kelimeye indirilmeli.`,
      );
    }
    return sonuc;
  }

  /** Yayın akışı için onay kaydının durumu (onay kontrolünün kararını akış verir; araç ayrıca kodla denetler). */
  async hazirlaYayin(girdi: string, videoId: string): Promise<{ video_id: string; kayit_durumu: string; uygun: boolean }> {
    this.kimlik(girdi);
    let liste: { videolar: any[] } = { videolar: [] };
    try {
      liste = await jsonOku(join(this.y.veri, "onay-listesi.json"));
    } catch (hata) {
      if ((hata as NodeJS.ErrnoException).code !== "ENOENT") throw hata;
    }
    const durum = liste.videolar.find((v) => v.video_id === videoId)?.durum ?? "yok";
    return { video_id: videoId, kayit_durumu: durum, uygun: durum === "onaylandi" || durum === "yayin_hatasi" };
  }

  /**
   * İstatistik akışı için yayınlanmış kayıtların medya kimlikleri (gerçek modda sahte- kimlikler hariç)
   * ve çıktı dosyası (veri/istatistik/<tarih>.json).
   */
  async hazirlaIstatistik(girdi: string): Promise<{ medya_idleri: string[]; uygun_sayisi: number; cikti_dosyasi: string }> {
    this.kimlik(girdi);
    let liste: { videolar: any[] } = { videolar: [] };
    try {
      liste = await jsonOku(join(this.y.veri, "onay-listesi.json"));
    } catch (hata) {
      if ((hata as NodeJS.ErrnoException).code !== "ENOENT") throw hata;
    }
    const gercek = (await this.ayarlar())?.instagram?.yayin_modu === "gercek";
    const medyaIdleri = liste.videolar
      .filter((v) => v.durum === "yayinlandi" && v.yayin?.medya_id)
      .map((v) => String(v.yayin.medya_id))
      .filter((m) => !(gercek && m.startsWith("sahte-")));
    return { medya_idleri: medyaIdleri, uygun_sayisi: medyaIdleri.length, cikti_dosyasi: `veri/istatistik/${yerelTarih()}.json` };
  }

  /** Aracın isteğini doğrulayıp <K>/istekler/<arac>.json olarak yazar (yayın ve istatistik akışları). */
  async istekYaz(girdi: string, arac: string, istek: any): Promise<AracIsi> {
    const id = this.kimlik(girdi);
    const dosya = join(this.klasor(id), "istekler", `${arac}.json`);
    const is = await this.aracIsi(id, arac, relative(this.y.kok, dosya), istek);
    await mkdir(dirname(dosya), { recursive: true });
    await jsonYaz(dosya, istek);
    return is;
  }

  /** ses/anlatim.json → istekler/kurgu.json altyazi.kelimeler (seslendirmeden sonra, kurgudan önce). */
  async altyaziAktar(girdi: string): Promise<number> {
    const klasor = this.klasor(this.kimlik(girdi));
    const ses = await jsonOku<any>(join(klasor, "ses", "anlatim.json"));
    this.dogrulaVeyaHata("ses-sonucu", ses, "ses/anlatim.json");
    const kurguYolu = join(klasor, "istekler", "kurgu.json");
    const kurgu = await jsonOku<any>(kurguYolu);
    kurgu.altyazi = {
      ...kurgu.altyazi,
      kelimeler: ses.kelimeler.map((k: any) => ({ kelime: k.kelime, baslangic: k.baslangic, bitis: k.bitis })),
    };
    this.dogrulaVeyaHata("kurgu-istegi", kurgu, "istekler/kurgu.json");
    await jsonYaz(kurguYolu, kurgu);
    return kurgu.altyazi.kelimeler.length;
  }

  /** veri/onay-listesi.json'u sözleşmedeki kilit kuralıyla değiştirir. */
  async onayListesiniDegistir<T>(degistir: (liste: { videolar: any[] }) => T): Promise<T> {
    const dosya = join(this.y.veri, "onay-listesi.json");
    return kilitle(this.y.veri, "onay-listesi", "Onay listesi", async () => {
      let liste: { videolar: any[] };
      try {
        liste = await jsonOku(dosya); // kilit alındıktan sonra yeniden okunur
      } catch (hata) {
        if ((hata as NodeJS.ErrnoException).code !== "ENOENT") throw hata;
        liste = { videolar: [] };
      }
      const sonuc = degistir(liste);
      this.dogrulaVeyaHata("onay-listesi", liste, "veri/onay-listesi.json");
      await jsonYaz(dosya, liste);
      return sonuc;
    });
  }

  /**
   * Sahte araçlarla mı üretildi (deneme): seslendirme veya bir sahne sahte modda. Sahte çıktı sözleşmedeki örnek
   * dosyanın kopyasıdır; kalite denetimi anlamsızdır, kapı uygulanmaz.
   */
  private async sahteUretim(klasor: string): Promise<boolean> {
    const ses = await jsonOku<any>(join(klasor, "ses", "anlatim.json")).catch(() => undefined);
    if (ses?.saglayici === "sahte") return true;
    const plan = await jsonOku<any>(join(klasor, "sahne-plani.json")).catch(() => undefined);
    for (const s of plan?.sahneler ?? []) {
      if (typeof s?.cikti_dosyasi !== "string") continue;
      const sonuc = await jsonOku<any>(join(klasor, `${s.cikti_dosyasi}.json`)).catch(() => undefined);
      if (sonuc?.uretici === "sahte") return true;
    }
    return false;
  }

  /**
   * <K>/kalite-raporu.json (kurgu yazar; sozlesme/README.md → "Kalite denetimi"). Rapor şimdiki videoya ait
   * değilse (video sonradan değiştiyse) eski sayılır. Rapor yoksa undefined.
   */
  async kaliteRaporu(girdi: string): Promise<{ rapor: any; yol: string; guncel: boolean } | undefined> {
    const klasor = this.klasor(this.kimlik(girdi));
    const yol = join(klasor, "kalite-raporu.json");
    let rapor: any;
    try {
      rapor = await jsonOku<any>(yol);
    } catch (hata) {
      if ((hata as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw hata;
    }
    this.dogrulaVeyaHata("kalite-raporu", rapor, "kalite-raporu.json");
    const video = join(klasor, rapor.video_dosyasi);
    let ozet = "";
    try {
      ozet = createHash("sha256").update(await readFile(video)).digest("hex");
    } catch (hata) {
      if ((hata as NodeJS.ErrnoException).code !== "ENOENT") throw hata;
    }
    return { rapor, yol, guncel: ozet === rapor.video_ozeti };
  }

  /**
   * Şefin kalite incelemesini (`ajans kalite <id> gecti|kaldi --not "..."`) rapora yazar. Otomatik denetimde
   * hata varken "geçti" denemez: o bulgu ya düzeltilir ya da video Hatalı olur.
   */
  async kaliteIncele(girdi: string, sonuc: string, not: string): Promise<{ sonuc: string; otomatik: string; hatalar: string[]; uyarilar: string[] }> {
    const id = this.kimlik(girdi);
    if (sonuc !== "gecti" && sonuc !== "kaldi") throw new YardimciHatasi(`GECERSIZ_ISTEK: Sonuç gecti veya kaldi olmalı: ${sonuc}`);
    if (!not.trim()) throw new YardimciHatasi("GECERSIZ_ISTEK: --not ile ne gördüğünü yaz (kaldi ise hangi sahnede hangi kusur).");
    const k = await this.kaliteRaporu(id);
    if (!k) throw new YardimciHatasi("KALITE_RAPORU_YOK: Kalite raporu yok; önce üretim ve kurgu akışı videoyu kurgulamalı.");
    if (!k.guncel) throw new YardimciHatasi("KALITE_RAPORU_ESKI: Kalite raporu şimdiki videoya ait değil; üretim ve kurgu akışını yeniden başlat.");
    const hatalar = k.rapor.bulgular.filter((b: any) => b.seviye === "hata").map((b: any) => b.mesaj);
    if (sonuc === "gecti" && hatalar.length) {
      throw new YardimciHatasi(`KALITE_KONTROLU: Otomatik denetimde hata var, "gecti" denemez: ${hatalar.join(" ")} Düzeltme turunu yaptır ya da hakkın bittiyse çalıştırmayı KALITE_KONTROLU ile bitir.`);
    }
    k.rapor.sef_incelemesi = { sonuc, not: not.trim().slice(0, 1000), zaman: simdi() };
    this.dogrulaVeyaHata("kalite-raporu", k.rapor, "kalite-raporu.json");
    await jsonYaz(k.yol, k.rapor);
    return { sonuc, otomatik: k.rapor.sonuc, hatalar, uyarilar: k.rapor.bulgular.filter((b: any) => b.seviye === "uyari").map((b: any) => b.mesaj) };
  }

  /**
   * Onay listesine yalnızca kalite denetiminden geçen video girer: kurgunun otomatik denetiminde `hata` yok ve
   * şef kareleri inceleyip "gecti" dedi; ikisi de şimdiki videoya ait. Sahte araçlarla yapılan denemede uygulanmaz.
   */
  private async kaliteKapisi(id: string, videoDosyasi: string): Promise<void> {
    const klasor = this.klasor(id);
    if (await this.sahteUretim(klasor)) return;
    const k = await this.kaliteRaporu(id);
    const red = (neden: string) => new YardimciHatasi(`KALITE_KONTROLU: Video onaya sunulamaz: ${neden}`);
    if (!k) throw red("kalite raporu yok (video kalite denetiminden geçmedi).");
    if (k.rapor.video_dosyasi !== videoDosyasi || !k.guncel) throw red("kalite raporu şimdiki videoya ait değil; üretim ve kurgu akışı yeniden çalışmalı.");
    const hatalar = k.rapor.bulgular.filter((b: any) => b.seviye === "hata");
    if (hatalar.length) throw red(`otomatik denetimde hata var: ${hatalar.map((b: any) => b.mesaj).join(" ")}`);
    if (k.rapor.sef_incelemesi?.sonuc !== "gecti") {
      throw red(k.rapor.sef_incelemesi ? `şefin incelemesinde kaldı: ${k.rapor.sef_incelemesi.not}` : `şef kontrol karelerine bakıp "ajans kalite ${id} gecti --not ..." yazmadı.`);
    }
  }

  /** Son videoyu, yayın ajanının yazdığı paylaşım metniyle onay listesine `bekliyor` olarak ekler. */
  async onayaSun(girdi: string): Promise<any> {
    const id = this.kimlik(girdi);
    const klasor = this.klasor(id);
    const sonVideo = await jsonOku<any>(join(klasor, "son-video.json"));
    this.dogrulaVeyaHata("son-video", sonVideo, "son-video.json");
    const metin = await jsonOku<any>(join(klasor, "paylasim-metni.json"));
    this.dogrulaVeyaHata("paylasim-metni", metin, "paylasim-metni.json");
    await this.kaliteKapisi(id, sonVideo.dosya);
    const senaryo = await jsonOku<any>(join(klasor, "senaryo.json")).catch(() => undefined);
    const konu = await jsonOku<any>(join(klasor, "konu.json")).catch(() => undefined);
    // Alan ve hesap onaya sunulduğu anki karttan yazılır; yayın aracı hesabı olmayan kaydı yayınlamaz.
    const icerikAlani = await this.icerikAlaniOku(id);
    const hesap = (await this.alanlar.kartBul(icerikAlani).catch(() => undefined))?.hesap;
    const kayit = {
      video_id: `v-${id}`,
      calistirma_klasoru: `veri/calistirmalar/${id}`,
      icerik_alani: icerikAlani,
      ...(hesap ? { hesap } : {}),
      video_dosyasi: sonVideo.dosya,
      baslik: senaryo?.baslik ?? konu?.baslik ?? `Video ${id}`,
      aciklama_metni: metin.aciklama_metni,
      etiketler: metin.etiketler,
      durum: "bekliyor",
      olusturma_zamani: simdi(),
    };
    return this.onayListesiniDegistir((liste) => {
      if (liste.videolar.some((v) => v.video_id === kayit.video_id)) {
        throw new YardimciHatasi(`${kayit.video_id} zaten onay listesinde; kayıt değiştirilmedi.`);
      }
      liste.videolar.push(kayit);
      return kayit;
    });
  }

  private async konuGecmisi(): Promise<{ dosya: string; gecmis: { konular: any[] } }> {
    const dosya = join(this.y.veri, "hafiza", "konu-gecmisi.json");
    try {
      return { dosya, gecmis: await jsonOku(dosya) };
    } catch (hata) {
      if ((hata as NodeJS.ErrnoException).code !== "ENOENT") throw hata;
      await mkdir(join(this.y.veri, "hafiza"), { recursive: true });
      return { dosya, gecmis: { konular: [] } };
    }
  }

  /**
   * Şefin kararını denetler (`ajans karar`): çalıştırma var mı, tür geçerli mi, gerekçe yazılmış mı.
   * Dosyaya yazmaz; kararı olay akışına çalıştırıcı, komutun kendisinden yazar.
   */
  async karar(girdi: string, tur: string, gerekce: string, ek: { kimden?: string; kime?: string } = {}) {
    const id = this.kimlik(girdi);
    if (!(KARAR_TURLERI as readonly string[]).includes(tur)) {
      throw Object.assign(new YardimciHatasi(`Geçersiz karar türü: ${tur} (geçerli: ${KARAR_TURLERI.join(", ")})`), { kod: "GECERSIZ_KARAR" });
    }
    if (!gerekce.trim()) throw Object.assign(new YardimciHatasi("Kararın gerekçesi yazılmadı."), { kod: "GECERSIZ_KARAR" });
    try {
      await stat(join(this.klasor(id), "durum.json"));
    } catch {
      throw Object.assign(new YardimciHatasi(`Çalıştırma bulunamadı: ${id}`), { kod: "CALISTIRMA_YOK" });
    }
    return { calistirma_id: id, tur: tur as KararTuru, gerekce: gerekce.trim(), ...ek, zaman: simdi() };
  }

  /** Onay listesindeki kararlar (eski tercihleri taşırken hangi kararların işlendiğini bulmak için). */
  private async kararlar(): Promise<KararOzeti[]> {
    let liste: { videolar: any[] } = { videolar: [] };
    try {
      liste = await jsonOku(join(this.y.veri, "onay-listesi.json"));
    } catch (hata) {
      if ((hata as NodeJS.ErrnoException).code !== "ENOENT") throw hata;
    }
    return liste.videolar
      .filter((v) => v.karar)
      .map((v) => ({
        video_id: v.video_id,
        karar: v.durum === "reddedildi" ? "ret" : "onay",
        tarih: yerelTarih(new Date(v.karar.zaman)),
        not: v.karar.not,
      }));
  }

  /** veri/hafiza/ altındaki dosyanın içeriği; dosya yoksa undefined. */
  private async hafizaMetni(goreli: string): Promise<string | undefined> {
    try {
      return await readFile(join(this.y.veri, "hafiza", goreli), "utf8");
    } catch (hata) {
      if ((hata as NodeJS.ErrnoException).code !== "ENOENT") throw hata;
    }
  }

  /** Dosyanın değişiklik öncesi kopyasını veri/hafiza/eski/ altına koyar. */
  private async hafizaYedekle(goreli: string): Promise<void> {
    const klasor = join(this.y.veri, "hafiza");
    const zaman = new Date().toISOString().replace(/[-:.]/g, "");
    await mkdir(join(klasor, "eski"), { recursive: true });
    await copyFile(join(klasor, goreli), join(klasor, "eski", `${basename(goreli, ".md")}-${zaman}.md`), constants.COPYFILE_EXCL);
  }

  /**
   * "Hoca" adlandırmasıyla kurulmuş hafızayı bir kez "kullanıcı" adlandırmasına taşır. Kayıtlara (tablo
   * satırlarına) dokunulmaz; yalnızca açıklamalar, harita ve tercihler dosyasının adı değişir. Yeni adlı
   * dosya da varsa (eski sürüm onu şablondan oluşturmuş olabilir) kayıtlar birleştirilir.
   */
  private async hafizaAdlariniTasi(): Promise<boolean> {
    const klasor = join(this.y.veri, "hafiza");
    if ((await this.hafizaMetni(ESKI_TERCIH_DOSYASI)) === undefined) return false;
    for (const goreli of ["README.md", "hedefler.md", "ekip-talepleri.md", join("kaynaklar", "kaynak-indeksi.md"), ESKI_TERCIH_DOSYASI]) {
      const metin = await this.hafizaMetni(goreli);
      if (metin === undefined) continue;
      // README yalnızca haritadır, bütünüyle çevrilir; diğerlerinde ilk tablodan önceki açıklama.
      const sinir = goreli === "README.md" ? metin.length : Math.max(0, metin.search(/^\|/m));
      const cevrilmis = yeniAdlandirma(metin.slice(0, sinir)) + metin.slice(sinir);
      if (cevrilmis === metin) continue;
      await this.hafizaYedekle(goreli);
      await atomikYaz(join(klasor, goreli), cevrilmis);
    }
    const yeni = await this.hafizaMetni(TERCIH_DOSYASI);
    if (yeni !== undefined) {
      await this.hafizaYedekle(TERCIH_DOSYASI);
      const eski = (await this.hafizaMetni(ESKI_TERCIH_DOSYASI)) ?? "";
      await atomikYaz(join(klasor, ESKI_TERCIH_DOSYASI), kayitlariBirlestir(eski, yeni));
    }
    // En son: yarıda kalırsa bir sonraki hazırlıkta baştan denenir.
    await rename(join(klasor, ESKI_TERCIH_DOSYASI), join(klasor, TERCIH_DOSYASI));
    return true;
  }

  /**
   * Yaşayan hafızayı hazırlar (çalıştırıcı açılırken ve içerik çalıştırmasının başında): Eski biçimdeki
   * tercihleri kayıpsız tabloya, eski adlı dosyayı yeni adına taşır (öncesinin kopyası veri/hafiza/eski/),
   * şablondaki (hafiza-sablonu/) eksik dosyaları oluşturur. Var olan kayıtları silmez.
   */
  async hafizaHazirla(): Promise<HafizaHazirligi> {
    const sablon = join(this.y.kok, "hafiza-sablonu");
    const klasor = join(this.y.veri, "hafiza");
    const sonuc: HafizaHazirligi = { olusturulan: [], tasinan: [], arsivlenen: [] };
    await mkdir(klasor, { recursive: true });

    for (const ad of [ESKI_TERCIH_DOSYASI, TERCIH_DOSYASI]) {
      const eski = await this.hafizaMetni(ad);
      if (eski === undefined || TERCIH_TABLOSU.test(eski)) continue;
      await this.hafizaYedekle(ad);
      const baslik = await readFile(join(sablon, TERCIH_DOSYASI), "utf8");
      await atomikYaz(join(klasor, ad), eskiTercihleriTasi(eski, baslik, await this.kararlar()));
      sonuc.tasinan.push(ad);
    }
    if (await this.hafizaAdlariniTasi()) sonuc.tasinan.push(`${ESKI_TERCIH_DOSYASI} → ${TERCIH_DOSYASI}`);

    for (const goreli of (await readdir(sablon, { recursive: true })).sort()) {
      const kaynak = join(sablon, goreli);
      if (!(await stat(kaynak)).isFile()) continue;
      const hedef = join(klasor, goreli);
      try {
        await stat(hedef);
        continue;
      } catch (hata) {
        if ((hata as NodeJS.ErrnoException).code !== "ENOENT") throw hata;
      }
      await mkdir(dirname(hedef), { recursive: true });
      await copyFile(kaynak, hedef, constants.COPYFILE_EXCL);
      sonuc.olusturulan.push(goreli);
    }
    await this.aciklamalariTamamla(sablon);
    const tercihler = await this.hafizaMetni(TERCIH_DOSYASI);
    const ayrilan = tercihler === undefined ? undefined : notsuzOnaylariAyir(tercihler);
    if (ayrilan?.degisen) {
      await atomikYaz(join(klasor, TERCIH_DOSYASI), ayrilan.metin);
      sonuc.bilgiyeCevrilen = ayrilan.degisen;
    }
    sonuc.arsivlenen = await this.hafizaArsivle();
    return sonuc;
  }

  /**
   * Şablona sonradan eklenen açıklama satırlarını (yeni durum değerleri, arşiv klasörü) önceden
   * oluşturulmuş dosyalara ekler. Yalnızca satır ekler; kayıtlara ve diğer satırlara dokunmaz.
   */
  private async aciklamalariTamamla(sablon: string): Promise<void> {
    const EKLER: { dosya: string; sonrasina: string; satirlar: string[] }[] = [
      { dosya: TERCIH_DOSYASI, sonrasina: "- `doğrulanmamış`", satirlar: ["- `kaldırıldı", "- `bilgi`", "- `ekip talebi`"] },
      { dosya: "README.md", sonrasina: "- `veri/hafiza/kaynaklar/kaynak-indeksi.md`", satirlar: ["- `veri/hafiza/kaynaklar/kaynaklar.json`", "- `veri/hafiza/arsiv/`", "- `veri/sohbetler/<sohbet_id>/sohbet.json`"] },
      { dosya: "README.md", sonrasina: "| `kaynaklar/kaynak-indeksi.md` |", satirlar: ["| `kaynaklar/kaynaklar.json` |"] },
      { dosya: "README.md", sonrasina: "| `eski/` |", satirlar: ["| `arsiv/` |"] },
    ];
    for (const { dosya, sonrasina, satirlar } of EKLER) {
      const metin = await this.hafizaMetni(dosya);
      const ornek = await readFile(join(sablon, dosya), "utf8").catch(() => "");
      if (metin === undefined || !ornek) continue;
      const satir = metin.split("\n");
      if (satir.findIndex((s) => s.startsWith(sonrasina)) < 0) continue;
      const sablonSatirlari = ornek.split("\n");
      let degisti = false;
      // Her eksik satır şablondaki önceki satırın arkasına girer (o da yoksa `sonrasina`nın arkasına): sıra şablonla aynı kalır.
      for (const b of satirlar) {
        if (satir.some((s) => s.startsWith(b))) continue;
        const i = sablonSatirlari.findIndex((s) => s.startsWith(b));
        if (i < 0) continue;
        const onceki = i > 0 ? satir.indexOf(sablonSatirlari[i - 1]) : -1;
        const yer = onceki >= 0 ? onceki : satir.findIndex((s) => s.startsWith(sonrasina));
        satir.splice(yer + 1, 0, sablonSatirlari[i]);
        degisti = true;
      }
      if (degisti) await atomikYaz(join(this.y.veri, "hafiza", dosya), satir.join("\n"));
    }
  }

  /**
   * Kapanmış ve ARSIV_GUN günden eski kayıtları veri/hafiza/arsiv/<dosya> altına taşır; böylece şefe ve
   * ajanlara verilen dosyalar zamanla şişmez. Önce arşiv yazılır: yarıda kalırsa kayıt kaybolmaz, en
   * kötü ihtimalle iki yerde görünür.
   */
  async hafizaArsivle(an = new Date()): Promise<string[]> {
    const sinir = yerelTarih(new Date(an.getTime() - ARSIV_GUN * 24 * 3600_000));
    const klasor = join(this.y.veri, "hafiza");
    const arsivlenen: string[] = [];
    for (const ad of ["hedefler.md", TERCIH_DOSYASI, "ekip-talepleri.md"]) {
      const metin = await this.hafizaMetni(ad);
      if (metin === undefined) continue;
      const { kalan, tasinan, baslik } = arsivlenecekler(metin, sinir);
      if (!tasinan.length) continue;
      const eski = await this.hafizaMetni(join("arsiv", ad));
      const giris = `# Arşiv: ${ad}\n\nKapanmış ve ${ARSIV_GUN} günden eski kayıtlar (çalıştırıcı taşır). Ajanlar okumaz; panelin Hafıza ekranında "Geçmiş" altında görünür.\n\n${baslik ?? ""}\n`;
      await mkdir(join(klasor, "arsiv"), { recursive: true });
      await atomikYaz(join(klasor, "arsiv", ad), `${(eski ?? giris).trimEnd()}\n${tasinan.join("\n")}\n`);
      await atomikYaz(join(klasor, ad), kalan);
      arsivlenen.push(`${ad} (${tasinan.length} kayıt)`);
    }
    return arsivlenen;
  }

  /** veri/hafiza/ dosyalarının özeti (eski/ hariç); şef oturumundan önce ve sonra alınıp karşılaştırılır. */
  async hafizaOzeti(): Promise<HafizaOzeti> {
    const klasor = join(this.y.veri, "hafiza");
    const ozet: HafizaOzeti = {};
    let dosyalar: string[] = [];
    try {
      dosyalar = await readdir(klasor, { recursive: true });
    } catch (hata) {
      if ((hata as NodeJS.ErrnoException).code !== "ENOENT") throw hata;
    }
    for (const goreli of dosyalar.sort()) {
      if (goreli.split(/[\\/]/)[0] === "eski") continue;
      const tam = join(klasor, goreli);
      if (!(await stat(tam)).isFile()) continue;
      const icerik = await readFile(tam);
      let kayit = 0;
      if (goreli.endsWith(".json")) {
        try {
          kayit = (JSON.parse(icerik.toString("utf8")).konular ?? []).length;
        } catch {
          kayit = 0;
        }
      } else if (goreli.endsWith(".md")) {
        // Tablo satırları; başlık ve ayırıcı satırı sayılmaz.
        kayit = icerik.toString("utf8").split("\n").filter((l) => l.startsWith("| ") && !/^\| (Tarih|Kaynak) \|/.test(l)).length;
      }
      ozet[goreli] = { ozet: createHash("sha256").update(icerik).digest("hex"), kayit };
    }
    return ozet;
  }

  /** Konu geçmişini kilitle değiştirir: yayın, üretimle aynı anda yürüyebilir ve ikisi de bu dosyayı yazar. */
  private konuGecmisiKilidi<T>(is: () => Promise<T>): Promise<T> {
    return kilitle(this.y.veri, "konu-gecmisi", "Konu geçmişi", is);
  }

  /** Konu geçmişindeki onay durumlarını onay listesiyle eşitler (her çalıştırmanın başında). */
  async hafizaEsitle(): Promise<number> {
    return this.konuGecmisiKilidi(() => this.hafizaEsitleKilitli());
  }

  private async hafizaEsitleKilitli(): Promise<number> {
    const { dosya, gecmis } = await this.konuGecmisi();
    let liste: { videolar: any[] } = { videolar: [] };
    try {
      liste = await jsonOku(join(this.y.veri, "onay-listesi.json"));
    } catch (hata) {
      if ((hata as NodeJS.ErrnoException).code !== "ENOENT") throw hata;
    }
    let degisen = 0;
    for (const k of gecmis.konular) {
      const kayit = k.video_id && liste.videolar.find((v) => v.video_id === k.video_id);
      if (kayit && k.onay_durumu !== kayit.durum) {
        k.onay_durumu = kayit.durum;
        degisen++;
      }
    }
    this.dogrulaVeyaHata("konu-gecmisi", gecmis, "veri/hafiza/konu-gecmisi.json");
    await jsonYaz(dosya, gecmis);
    return degisen;
  }

  /** Çalıştırmanın konusunu konu geçmişine ekler (aynı konu_id varsa günceller). */
  async konuEkle(girdi: string, videoId?: string): Promise<any> {
    return this.konuGecmisiKilidi(() => this.konuEkleKilitli(girdi, videoId));
  }

  private async konuEkleKilitli(girdi: string, videoId?: string): Promise<any> {
    const id = this.kimlik(girdi);
    const konu = await jsonOku<any>(join(this.klasor(id), "konu.json"));
    this.dogrulaVeyaHata("konu", konu, "konu.json");
    const { dosya, gecmis } = await this.konuGecmisi();
    const kayit: any = { konu_id: konu.konu_id, icerik_alani: await this.icerikAlaniOku(id), alan: konu.alan, baslik: konu.baslik, tarih: yerelTarih() };
    // Konunun dayandığı kullanıcı kaynakları kaynak notundan: konu ajanı en az kullanılan kaynağı seçebilsin, panel sayabilsin.
    const not = await jsonOku<any>(join(this.klasor(id), "kaynak-notu.json")).catch(() => undefined);
    const kaynaklar = [...new Set<string>(
      (Array.isArray(not?.kaynaklar) ? not.kaynaklar : [])
        .filter((k: any) => k?.tur === "kullanici" && typeof k.kaynak_id === "string" && /^kyn-[a-z0-9]+(-[a-z0-9]+)*$/.test(k.kaynak_id))
        .map((k: any) => k.kaynak_id),
    )];
    if (kaynaklar.length) kayit.kaynaklar = kaynaklar;
    if (videoId) Object.assign(kayit, { video_id: videoId, onay_durumu: "bekliyor" });
    const i = gecmis.konular.findIndex((k) => k.konu_id === konu.konu_id);
    if (i >= 0) gecmis.konular[i] = { ...gecmis.konular[i], ...kayit };
    else gecmis.konular.push(kayit);
    this.dogrulaVeyaHata("konu-gecmisi", gecmis, "veri/hafiza/konu-gecmisi.json");
    await jsonYaz(dosya, gecmis);
    return kayit;
  }
}

export type { AdimAdi };
