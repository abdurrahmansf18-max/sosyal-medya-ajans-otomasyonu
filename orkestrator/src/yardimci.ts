import { mkdir, readFile, rmdir, stat } from "node:fs/promises";
import { basename, dirname, join, relative } from "node:path";
import { jsonOku, jsonYaz, simdi, yerelTarih } from "./dosya.js";
import type { AdimAdi, AdimDurumu, CalistirmaDurumu, Hata } from "./durum.js";
import { KIMLIK_DESENI } from "./kimlik.js";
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
}

export class YardimciHatasi extends Error {}

export class Yardimci {
  private readonly dogrulayici: Dogrulayici;

  constructor(readonly y: Yollar) {
    this.dogrulayici = new Dogrulayici(join(y.sozlesme, "semalar"));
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

  private async ayarlar(): Promise<any> {
    return JSON.parse(await readFile(this.y.ayarlar, "utf8"));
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

  /** Çalıştırma klasöründeki bir istek dosyasından araç işi hazırlar (ör. seslendirme, kurgu). */
  async hazirlaIs(girdi: string, arac: string, istekDosyasi: string): Promise<AracIsi> {
    return this.aracIsi(this.kimlik(girdi), arac, istekDosyasi);
  }

  /**
   * Sahne planından üretim işlerini sahne sırasıyla hazırlar. Three.js sahnelerinin kodu
   * (sahne_kodu_dosyasi) yazılmış olmalıdır; yoksa SAHNE_KODU_YOK.
   */
  async hazirlaUretim(girdi: string): Promise<{ calistirma_id: string; isler: AracIsi[]; seslendirme: AracIsi; kurgu_istek_dosyasi: string; gpu_sirali: boolean }> {
    const id = this.kimlik(girdi);
    const klasor = this.klasor(id);
    const plan = await jsonOku<any>(join(klasor, "sahne-plani.json"));
    this.dogrulaVeyaHata("sahne-plani", plan, "sahne-plani.json");
    const isler: AracIsi[] = [];
    for (const sahne of plan.sahneler) {
      const is = await this.aracIsi(id, sahne.arac, sahne.istek_dosyasi);
      if (sahne.arac === "threejs-render") {
        const kod = join(klasor, is.istek.sahne_kodu_dosyasi);
        if (!(await stat(kod).catch(() => undefined))) {
          throw new YardimciHatasi(`SAHNE_KODU_YOK: Sahne ${sahne.sahne_no} için Three.js kodu yazılmamış (${is.istek.sahne_kodu_dosyasi}).`);
        }
      }
      isler.push({ ...is, sahne_no: sahne.sahne_no, cikti_dosyasi: sahne.cikti_dosyasi });
    }
    const ayarlar = await this.ayarlar();
    return {
      calistirma_id: id,
      isler,
      seslendirme: await this.aracIsi(id, "seslendir", plan.seslendirme.istek_dosyasi),
      kurgu_istek_dosyasi: plan.kurgu_istek_dosyasi,
      // Bilgi: iki ağır araç da yerelse aynı ekran kartını paylaşır; akış sahneleri zaten sırayla üretir.
      gpu_sirali: ayarlar?.wan_uret?.mod === "yerel" && ayarlar?.gorsel_uret?.mod === "yerel",
    };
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
    const kilit = join(this.y.veri, "onay-listesi.kilit");
    const sinir = Date.now() + 60_000;
    for (;;) {
      try {
        await mkdir(kilit);
        break;
      } catch (hata) {
        if ((hata as NodeJS.ErrnoException).code !== "EEXIST") throw hata;
        const bilgi = await stat(kilit).catch(() => undefined);
        if (bilgi && Date.now() - bilgi.mtimeMs > 30_000) {
          await rmdir(kilit).catch(() => undefined); // bayat kilit
          continue;
        }
        if (Date.now() > sinir) throw new YardimciHatasi("Onay listesi kilidi 60 sn içinde alınamadı.");
        await new Promise((r) => setTimeout(r, 200));
      }
    }
    try {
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
    } finally {
      await rmdir(kilit).catch(() => undefined);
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
    const senaryo = await jsonOku<any>(join(klasor, "senaryo.json")).catch(() => undefined);
    const konu = await jsonOku<any>(join(klasor, "konu.json")).catch(() => undefined);
    const kayit = {
      video_id: `v-${id}`,
      calistirma_klasoru: `veri/calistirmalar/${id}`,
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

  /** Konu geçmişindeki onay durumlarını onay listesiyle eşitler (her çalıştırmanın başında). */
  async hafizaEsitle(): Promise<number> {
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
    const id = this.kimlik(girdi);
    const konu = await jsonOku<any>(join(this.klasor(id), "konu.json"));
    this.dogrulaVeyaHata("konu", konu, "konu.json");
    const { dosya, gecmis } = await this.konuGecmisi();
    const kayit: any = { konu_id: konu.konu_id, alan: konu.alan, baslik: konu.baslik, tarih: yerelTarih() };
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
