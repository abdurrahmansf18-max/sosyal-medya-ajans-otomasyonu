import { spawn } from "node:child_process";
import { createWriteStream, watch } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { createInterface } from "node:readline";
import { ajanModelleriOku, ajanTanimi, modelOzeti, sefModelArgumanlari, type AjanModelleri, type AjanSecimi } from "./ajan-modelleri.js";
import { AkisCevirici } from "./akis.js";
import { saatte, type ClaudeSiniri } from "./claude-siniri.js";
import { claudeKotasi } from "./claude-kota.js";
import { ClaudeHesabi } from "./claude-hesabi.js";
import {
  AlanYonetimi, VARSAYILAN_ALAN, alanaUygun, analizKapali, ekipOzeti, hesapBagliMi, sefKartMetni, threejsKapali, type AlanKarti,
} from "./alanlar.js";
import { AyarHatasi, AyarYonetimi, secimMetni, type AyarSecimleri } from "./ayar-yonetimi.js";
import { acikSorular, hedefleriOku, islenmemisKararlar, tercihleriOku } from "./baglam-ozeti.js";
import { jsonOku, jsonYaz, simdi, yerelTarih } from "./dosya.js";
import {
  ADIM_ADLARI, TUR_ADLARI, bitmedi, ilkDurum,
  type Adim, type CalistirmaDurumu, type CalistirmaTuru, type Hata,
} from "./durum.js";
import { KaynakYonetimi, kaynakKullanimi, type KaynakKullanimSayisi, type KullaniciKaynagi } from "./kaynaklar.js";
import { KIMLIK_DESENI, yeniCalistirma } from "./kimlik.js";
import { type AkisIsi, N8nHatasi, N8nKoprusu } from "./n8n.js";
import { kisalt, OlayYazici, type OlayGirdisi } from "./olaylar.js";
import type { Dogrulayici } from "./sema.js";
import { claudeOrtam, type Yapilandirma } from "./yapilandirma.js";
import { hafizaFarki, Yardimci } from "./yardimci.js";
import { araDosyalariTemizle, boyutMetni } from "./temizlik.js";

export class CalistirmaHatasi extends Error {
  constructor(readonly kod: string, mesaj: string, readonly http: number) {
    super(mesaj);
  }
}

/** Geçersiz videoya özel ayar, çalıştırma isteğinin hatasıdır. */
function ayarHatasi(hata: unknown): never {
  if (hata instanceof AyarHatasi) throw new CalistirmaHatasi(hata.kod, hata.message, hata.http);
  throw hata;
}

const GUNLUK_ALANLAR = ["robotik", "matematik", "bilim"] as const;
export type VideoTuruSecimi = "otomatik" | "gercek" | "animasyon";
export type HedefVideoTuru = "gercek" | "animasyon";

/**
 * Günlük video kuralı (token harcamadan çalışır):
 * - Aynı gün içindeki videolar içerik alanının farklı konu alanlarından seçilir (Bilim: robotik, matematik, bilim).
 * - video_turu="otomatik" iken günlük 2 insanlı gerçek + 1 animasyon (Gerçek → Animasyon → Gerçek) hedeflenir.
 * - Alanda Three.js kapalıysa (`animasyonKapali`) tür her zaman gerçektir.
 */
export function gunlukVideoPlanla(
  ayarVideoTuru: string | undefined,
  bugunAlanlar: string[],
  bugunTurler: HedefVideoTuru[],
  konuAlanlari: readonly string[] = GUNLUK_ALANLAR,
  animasyonKapali = false,
): { hedefTur: HedefVideoTuru; kalanAlanlar: string[]; bugunGercek: number; bugunAnimasyon: number } {
  const kalan = konuAlanlari.filter((a) => !bugunAlanlar.includes(a));
  const kalanAlanlar = kalan.length > 0 ? [...kalan] : [...konuAlanlari];
  const bugunGercek = bugunTurler.filter((t) => t === "gercek").length;
  const bugunAnimasyon = bugunTurler.filter((t) => t === "animasyon").length;
  let hedefTur: HedefVideoTuru;
  if (animasyonKapali) {
    hedefTur = "gercek";
  } else if (ayarVideoTuru === "gercek" || ayarVideoTuru === "animasyon") {
    hedefTur = ayarVideoTuru;
  } else if (bugunGercek === 0) {
    hedefTur = "gercek";
  } else if (bugunAnimasyon === 0) {
    hedefTur = "animasyon";
  } else if (bugunGercek < 2) {
    hedefTur = "gercek";
  } else {
    hedefTur = bugunGercek <= bugunAnimasyon * 2 ? "gercek" : "animasyon";
  }
  return { hedefTur, kalanAlanlar, bugunGercek, bugunAnimasyon };
}

export interface CalistirIstegi {
  tur: CalistirmaTuru;
  video_id?: string;
  not?: string;
  /** Yalnızca bu videoya özel seçimler (ör. {"seslendir.varsayilan_ses": "ava"}); genel ayarı değiştirmez. */
  ayarlar?: AyarSecimleri;
}

interface Is {
  id: string;
  klasor: string;
  istek: CalistirIstegi;
  olaylar: OlayYazici;
  /** Videoya özel seçimlerin okunur hâli ("Ses: Ava · Video türü: Animasyon (3B)"). */
  ozelAyar?: string;
  /** Kuyruğa girdiği an. */
  sirayaAlinma: string;
  /** Başka bir işin bitmesini bekledi (veya yeniden başlatmada sıraya geri alındı). */
  bekledi?: boolean;
  /** İsteğin ve ilk durum.json'un yazılması; iş bundan önce başlamaz, iptal edilmez. */
  hazir?: Promise<unknown>;
  /** İçerik çalıştırmasında kullanıcının bu alana verdiği kaynak sayısı (şefin istemi için). */
  kaynakSayisi?: number;
  /** Bu andan önce başlamaz (Claude kullanım sınırının açılması). */
  enErken?: string;
  /** Claude sınırına takılan çalıştırmanın kendiliğinden yeniden denemesi. */
  yenidenDeneme?: YenidenDeneme;
  /** Bu çalıştırmanın son Claude sürecinin başladığı an (ms); hesap ondan sonra değiştiyse sınır eski hesabındır. */
  claudeBaslangic?: number;
}

interface YenidenDeneme {
  onceki: string;
  neden: "claude_siniri";
}

/**
 * Çalıştırma şeridi. Abonelik limiti ve tek ekran kartı nedeniyle içerik ve analiz sırayla yürür;
 * yayın ikisini de kullanmaz, bu yüzden saatler süren bir üretimi beklemeden kendi şeridinde yürür.
 */
export type Serit = "uretim" | "yayin";
const SERITLER: Serit[] = ["uretim", "yayin"];
const seritBul = (is: Pick<Is, "istek">): Serit => (is.istek.tur === "yayin" ? "yayin" : "uretim");

/** Sıraya geri almak için isteğin kendisi çalıştırma klasöründe saklanır (yeniden başlatmada sıra kaybolmasın). */
export const ISTEK_DOSYASI = "calistir-istegi.json";
/** Bir şeritte yürüyenin arkasında en çok bu kadar iş bekler (yanlışlıkla onlarca video başlatılıp abonelik tükenmesin). */
export const EN_FAZLA_SIRADA = 10;
/** Kuyruktaki tahminler için son kaç başarılı çalıştırmanın süresine bakılır. */
const TAHMIN_ORNEGI = 10;
/** Açılış saati okunamazsa sınırın açılması için beklenen süre. */
const SINIR_VARSAYILAN_BEKLEME_MS = 60 * 60_000;

/** POST /calistir yanıtı (şema `calistir-yaniti`). */
export interface CalistirYaniti {
  calistirma_id: string;
  calistirma_klasoru: string;
  /** Önündeki iş sayısı; 0: hemen başladı (veya Claude sınırı açılınca ilk başlayacak). */
  sira: number;
  /** Claude kullanım sınırı dolu: iş bu andan önce başlamaz. */
  en_erken_baslama?: string;
}

/** GET /kuyruk öğesi (şema `kuyruk`). */
export interface KuyrukOgesi {
  calistirma_id: string;
  tur: CalistirmaTuru;
  serit: Serit;
  durum: "calisiyor" | "sirada";
  /** 0: yürüyor; 1: sıradaki ilk iş… */
  sira: number;
  siraya_alinma: string;
  baslangic?: string;
  video_id?: string;
  not?: string;
  ozel_ayar?: string;
  /** Yaklaşık başlama (sıradakiler) veya bitiş (yürüyen) anı; son başarılı çalıştırmaların süresinden. */
  tahmini_baslama?: string;
  tahmini_bitis?: string;
  /** Bu andan önce başlamaz (Claude kullanım sınırı). */
  en_erken_baslama?: string;
  /** İş, Claude sınırına takılan bu çalıştırmanın yeniden denemesi. */
  onceki_calistirma?: string;
}

export interface KuyrukDurumu {
  ogeler: KuyrukOgesi[];
  /** Yeniden başlatmadan sonra n8n hazır olana kadar kuyruk bekletiliyor. */
  bekletiliyor?: boolean;
  /** Claude kullanım sınırı doldu; şerit `acilis` anına kadar bekliyor. */
  bekleme?: { neden: "claude_siniri"; serit: Serit; acilis: string };
  en_fazla_sirada: number;
}

const uyu = (ms: number) => new Promise((r) => setTimeout(r, ms));
const dakikaMetni = (ms: number) => {
  if (ms < 60_000) return `${Math.max(0, Math.round(ms / 1000))} sn`;
  const dk = Math.round(ms / 60_000);
  return dk < 60 ? `${dk} dk` : `${Math.floor(dk / 60)} sa${dk % 60 ? ` ${dk % 60} dk` : ""}`;
};
const ortanca = (liste: number[]) => {
  const s = [...liste].sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)] : undefined;
};

/** Yürütülen çalıştırma; yürütme başladıktan sonra izleyici ve durdurma işlevi de atanır. */
interface Aktif {
  is: Is;
  izleyici?: DurumIzleyici;
  iptalEdildi?: boolean;
  durdur?: () => void;
}

interface SurecSonu {
  kod?: number | null;
  sinyal?: NodeJS.Signals | null;
  baslatmaHatasi?: string;
  sureAsildi?: boolean;
  iptalEdildi?: boolean;
  /** Durum hâlâ `calisiyor` ise yazılacak hata (ör. N8N_ULASILAMIYOR). */
  hata?: Hata;
  neden?: string;
  /** Claude Code kullanım sınırı yüzünden durdu. */
  claudeSiniri?: ClaudeSiniri;
}

function adimMesaji(a: Adim): string {
  const ad = ADIM_ADLARI[a.ad] ?? a.ad;
  switch (a.durum) {
    case "calisiyor": return `${ad} adımı başladı.`;
    case "tamamlandi": return `${ad} adımı tamamlandı${a.cikti ? ` (${a.cikti})` : ""}.`;
    case "hata": return `${ad} adımı hata verdi${a.hata ? `: ${a.hata.mesaj}` : "."}`;
    case "atlandi": return `${ad} adımı atlandı.`;
    default: return `${ad} adımı bekliyor.`;
  }
}

function bitisMesaji(d: CalistirmaDurumu): string {
  switch (d.durum) {
    case "onay_bekliyor": return `Video onaya sunuldu: ${d.video_id ?? `v-${d.calistirma_id}`}.`;
    case "tamamlandi": return `${TUR_ADLARI[d.tur]} çalıştırması tamamlandı.`;
    default: return `${TUR_ADLARI[d.tur]} çalıştırması hatayla bitti.`;
  }
}

/**
 * durum.json'u izler; adımların durumu değiştikçe `adim` olayı yazar. Olayın `ajan` alanı adımı
 * kimin yürüttüğünü gösterir: n8n'in defter uçlarıyla yazılan adımlar "n8n" (veri.akis ile),
 * diğerleri çalıştırmanın varsayılanı (içerikte şef: "orkestrator", yayın ve analizde "calistirici").
 */
class DurumIzleyici {
  private readonly onceki = new Map<string, string>();
  private readonly kaynaklar = new Map<string, { ajan: string; veri?: Record<string, unknown> }>();
  private zincir: Promise<void> = Promise.resolve();

  constructor(private readonly dosya: string, private readonly olaylar: OlayYazici, private readonly varsayilanAjan = "orkestrator") {}

  kaynak(adim: string, ajan: string, veri?: Record<string, unknown>): void {
    this.kaynaklar.set(adim, { ajan, veri });
  }

  kontrol(): Promise<void> {
    this.zincir = this.zincir.then(() => this.kontrolEt()).catch(() => undefined);
    return this.zincir;
  }

  private async kontrolEt(): Promise<void> {
    let durum: CalistirmaDurumu;
    try {
      durum = await jsonOku<CalistirmaDurumu>(this.dosya, 1);
    } catch {
      return; // o an yazılıyor olabilir; bir sonraki kontrolde okunur
    }
    for (const a of durum.adimlar ?? []) {
      const eski = this.onceki.get(a.ad);
      if (eski === a.durum) continue;
      this.onceki.set(a.ad, a.durum);
      if (eski === undefined && a.durum === "bekliyor") continue;
      const kaynak = this.kaynaklar.get(a.ad);
      const veri: Record<string, unknown> = { durum: a.durum, ...kaynak?.veri };
      if (a.cikti) veri.cikti = a.cikti;
      if (a.hata) veri.hata = a.hata;
      await this.olaylar.yaz({ tur: "adim", adim: a.ad, ajan: kaynak?.ajan ?? this.varsayilanAjan, mesaj: adimMesaji(a), veri });
    }
  }
}

/**
 * Çalıştırıcı: çalıştırma klasörünü açar, çalıştırmayı türüne göre yürütür ve
 * süreç nasıl biterse bitsin olay akışını kapatır (olaylar.jsonl'nin tek yazıcısı):
 * - icerik: şefi (Claude Code) başlatır; şef sabit işleri n8n akışlarına verir.
 * - yayin: Claude'u başlatmaz; n8n "Yayın" akışını yürütür.
 * - analiz: n8n "İstatistik" akışından sonra yalnızca analiz ajanını (Claude) başlatır.
 * n8n'e ulaşılamazsa sabit iş başka yoldan yapılmaz; çalıştırma N8N_ULASILAMIYOR ile biter.
 * İçerik ve analiz çalıştırmaları sırayla yürütülür (abonelik limiti ve tek ekran kartı nedeniyle);
 * yayınlar kendi aralarında sıralıdır ve üretimi beklemez.
 */
export class Calistirici {
  readonly calistirmalarKlasoru: string;
  readonly yardimci: Yardimci;
  readonly ayarYonetimi: AyarYonetimi;
  readonly alanYonetimi: AlanYonetimi;
  readonly kaynakYonetimi: KaynakYonetimi;
  readonly n8n: N8nKoprusu;
  private readonly kuyruk: Is[] = [];
  private readonly aktifler = new Map<Serit, Aktif>();
  /** Klasörü o an açılan yayınlar; aynı video için eş zamanlı iki istek iki çalıştırma açmasın. */
  private readonly acilanYayinlar = new Set<string>();
  /** Yeniden başlatmada sıraya geri alınan işler, n8n hazır olana kadar başlatılmaz (hepsi N8N_ULASILAMIYOR ile düşmesin). */
  private bekletiliyor = false;
  /** Claude sınırı nedeniyle şeridin yeniden başlayacağı an (ms) ve o ana kurulan zamanlayıcı. */
  private readonly seritAcilisi = new Map<Serit, number>();
  private readonly acilisZamanlayicisi = new Map<Serit, { an: number; z: NodeJS.Timeout }>();
  /** Claude hesabının panelden en son değiştirildiği an (ms). */
  private hesapDegisimi = 0;
  private sureOnbellegi?: { zaman: number; sureler: Partial<Record<CalistirmaTuru, number>> };
  /** Ajanların Claude aboneliği: panelden değiştirme (`GET`/`PUT /claude-hesap`). */
  readonly claudeHesabi: ClaudeHesabi;

  constructor(
    private readonly y: Yapilandirma,
    private readonly dogrulayici: Dogrulayici,
    private readonly gunluk: Pick<Console, "log" | "warn" | "error"> = console,
  ) {
    this.claudeHesabi = new ClaudeHesabi(y, this, gunluk);
    this.calistirmalarKlasoru = join(y.veriKlasoru, "calistirmalar");
    this.yardimci = new Yardimci({ kok: y.ajansKlasoru, veri: y.veriKlasoru, sozlesme: y.sozlesmeKlasoru, ayarlar: y.ayarlarDosyasi });
    this.alanYonetimi = new AlanYonetimi(y, dogrulayici);
    this.kaynakYonetimi = new KaynakYonetimi(y, dogrulayici);
    this.ayarYonetimi = new AyarYonetimi(y, dogrulayici, () => this.alanYonetimi.alanSecenekleri());
    this.n8n = new N8nKoprusu(
      { adres: y.n8nAdresi, denemeSayisi: y.n8nDenemeSayisi, denemeAraligiMs: y.n8nDenemeAraligiMs, enUzunDk: y.enUzunSureDk },
      (id, olay) => this.olayYaz(id, olay),
    );
  }

  /** Bir çalıştırmanın olay kaydına yazar (n8n bildirimleri dahil; yürüyen çalıştırmanın yazıcısı kullanılır). */
  async olayYaz(calistirmaId: string, olay: OlayGirdisi): Promise<void> {
    const yazici = this.aktifBul(calistirmaId)?.is.olaylar ?? new OlayYazici(join(this.klasor(calistirmaId), "olaylar.jsonl"));
    await yazici.yaz(olay);
  }

  /** Bir adımı kimin yürüttüğünü (ör. n8n akışı) olay kaydına geçirmek için, adım yazılmadan önce çağrılır. */
  adimKaynagi(calistirmaId: string, adim: string, ajan: string, veri?: Record<string, unknown>): void {
    this.aktifBul(calistirmaId)?.izleyici?.kaynak(adim, ajan, veri);
  }

  private aktifBul(id: string): Aktif | undefined {
    return [...this.aktifler.values()].find((a) => a.is.id === id);
  }

  /** Yürüyen ve sıradaki çalıştırmalar. */
  private bekleyenler(): Is[] {
    return [...[...this.aktifler.values()].map((a) => a.is), ...this.kuyruk];
  }

  klasor(id: string): string {
    return join(this.calistirmalarKlasoru, id);
  }

  aktifVeyaSirada(tur: CalistirmaTuru): boolean {
    return this.bekleyenler().some((i) => i.istek.tur === tur);
  }

  yayinAktifVeyaSirada(videoId: string): boolean {
    return this.acilanYayinlar.has(videoId) || this.bekleyenler().some((i) => i.istek.tur === "yayin" && i.istek.video_id === videoId);
  }

  async baslat(istek: CalistirIstegi): Promise<CalistirYaniti> {
    // Hesap denetimi beklemeli olduğu için önce yapılır: sonraki "sürüyor mu" denetimi ile işaretleme arasında bekleme olmamalı.
    if (istek.tur === "yayin" && istek.video_id) await this.hesapDenetle(istek.video_id);
    if (istek.tur === "yayin" && istek.video_id && this.yayinAktifVeyaSirada(istek.video_id)) {
      throw new CalistirmaHatasi("YAYIN_SURUYOR", `Bu video için yayın zaten sürüyor veya sırada: ${istek.video_id}`, 409);
    }
    const videoId = istek.tur === "yayin" ? istek.video_id : undefined;
    if (videoId) this.acilanYayinlar.add(videoId);
    try {
      return await this.siraya(istek, videoId);
    } finally {
      if (videoId) this.acilanYayinlar.delete(videoId);
    }
  }

  /**
   * Bağlı Instagram hesabı olmayan içerik alanının videosu yayına gönderilmez (araç da ayrıca reddeder: HESAP_YOK).
   * Kayıt bulunamazsa karar yayın akışına ve araca kalır (ONAY_YOK).
   */
  private async hesapDenetle(videoId: string): Promise<void> {
    const liste = await jsonOku<{ videolar: any[] }>(join(this.y.veriKlasoru, "onay-listesi.json")).catch(() => ({ videolar: [] }));
    const kayit = liste.videolar.find((v) => v.video_id === videoId);
    if (kayit && !hesapBagliMi(kayit)) {
      const ad = (await this.alanYonetimi.butunAdlar()).get(kayit.icerik_alani) ?? kayit.icerik_alani;
      throw new CalistirmaHatasi("HESAP_YOK", `"${ad}" alanının bağlı Instagram hesabı yok; video yayınlanmaz (indirilebilir).`, 409);
    }
  }

  /** Bir şeritte yürüyen ve bekleyen iş sayısı. */
  private seritteki(serit: Serit): number {
    return this.bekleyenler().filter((i) => seritBul(i) === serit).length;
  }

  /**
   * Çalıştırma klasörünü açar ve işi kuyruğa ekler. Şerit boşsa hemen başlar; doluysa `sirada` durumunda bekler
   * ve önceki iş bitince kendiliğinden başlar (sozlesme/README.md → "Çalıştırma kuyruğu").
   */
  private async siraya(istek: CalistirIstegi, videoId?: string): Promise<CalistirYaniti> {
    // Geçersiz seçim klasör açılmadan reddedilir.
    if (istek.ayarlar && istek.tur !== "icerik") throw new CalistirmaHatasi("GECERSIZ_ISTEK", "Videoya özel ayar yalnızca içerik çalıştırmasında kullanılır.", 422);
    const ozelAyar = istek.ayarlar ? secimMetni(await this.ayarYonetimi.videoSecimleri(istek.ayarlar).catch(ayarHatasi)) : undefined;
    const serit = seritBul({ istek });
    if (this.kuyruk.filter((is) => seritBul(is) === serit).length >= EN_FAZLA_SIRADA) {
      throw new CalistirmaHatasi("KUYRUK_DOLU", `Sırada zaten ${EN_FAZLA_SIRADA} iş bekliyor; yenisi eklenmedi. Biri bitince veya sıradan çıkarılınca yeniden deneyin.`, 409);
    }
    const { id, klasor } = await yeniCalistirma(this.calistirmalarKlasoru);
    const sirayaAlinma = simdi();
    const olaylar = new OlayYazici(join(klasor, "olaylar.jsonl"));
    const is: Is = { id, klasor, istek, olaylar, sirayaAlinma, ...(ozelAyar ? { ozelAyar } : {}) };
    // Yeri beklemeden ayrılır; ilk durum, o anda sırada iş olup olmamasına göre yazılır (iş hiç "çalışıyor" görünüp beklemesin).
    const durum = (sirada: boolean) =>
      jsonYaz(join(klasor, ISTEK_DOSYASI), istek).then(() =>
        jsonYaz(join(klasor, "durum.json"), {
          ...ilkDurum(id, istek.tur, videoId), baslangic: sirayaAlinma,
          ...(sirada ? { durum: "sirada", siraya_alinma: sirayaAlinma } : {}),
        }));
    const sira = await this.kuyrugaEkle(is, false, durum);
    const acilis = this.acilisAni(serit);
    return {
      calistirma_id: id, calistirma_klasoru: relative(this.y.ajansKlasoru, klasor), sira,
      ...(acilis > Date.now() ? { en_erken_baslama: simdi(new Date(acilis)) } : {}),
    };
  }

  /**
   * İşi kuyruğun sonuna ekler ve önündeki iş sayısını döner. Sıra, ekleme ile aynı anda (beklemeden) hesaplanır;
   * ilk olaylar da eklemeden önce yazma sırasına girer, yürütmenin olayları onlardan sonra gelir.
   */
  private async kuyrugaEkle(is: Is, geriAlindi = false, ilkDurumYaz?: (sirada: boolean) => Promise<unknown>): Promise<number> {
    const serit = seritBul(is);
    const onunde = this.seritteki(serit);
    const sinirAcilisi = this.acilisAni(serit);
    const sinirBekliyor = sinirAcilisi > Date.now();
    const bekleyecek = onunde > 0 || this.bekletiliyor || sinirBekliyor;
    if (ilkDurumYaz) is.hazir = ilkDurumYaz(bekleyecek);
    const { tur, not } = is.istek;
    const yazilan: Promise<unknown>[] = is.hazir ? [is.hazir] : [];
    if (!geriAlindi) {
      let mesaj = `${TUR_ADLARI[tur]} çalıştırması ${bekleyecek ? "sıraya alındı" : "başladı"} (${is.id}).`;
      if (is.istek.video_id) mesaj += ` Video: ${is.istek.video_id}.`;
      if (not) mesaj += ` Not: ${not}${/[.!?]$/.test(not) ? "" : "."}`;
      if (is.ozelAyar) mesaj += ` Bu videoya özel: ${is.ozelAyar}.`;
      const veri = { ...(not ? { not } : {}), ...(is.istek.ayarlar ? { ayarlar: is.istek.ayarlar } : {}) };
      yazilan.push(is.olaylar.yaz({ tur: "baslangic", mesaj, veri: Object.keys(veri).length ? veri : undefined }));
    }
    if (bekleyecek || geriAlindi) {
      is.bekledi = true;
      const ne = geriAlindi
        ? "Çalıştırıcı yeniden başladı; iş sıradaki yerini koruyarak yeniden sıraya alındı"
        : onunde ? "Önceki çalıştırma bitene kadar sırada bekliyor"
        : sinirBekliyor ? `Claude kullanım sınırı doldu; sınır açılınca (${saatte(simdi(new Date(sinirAcilisi)))}) başlar`
        : "Çalıştırıcı yeni açıldı; n8n hazır olunca başlar";
      const veri = { sira: onunde, ...(sinirBekliyor ? { en_erken_baslama: simdi(new Date(sinirAcilisi)) } : {}) };
      yazilan.push(is.olaylar.yaz({ tur: "uyari", ajan: "calistirici", mesaj: `${ne} (önünde ${onunde} iş var).`, veri }));
    }
    this.kuyruk.push(is);
    void this.sonraki(serit);
    await Promise.all(yazilan);
    return onunde;
  }

  private async sonraki(serit: Serit): Promise<void> {
    if (this.bekletiliyor || this.aktifler.has(serit)) return;
    const i = this.kuyruk.findIndex((k) => seritBul(k) === serit);
    if (i < 0) return;
    const acilis = this.acilisAni(serit, this.kuyruk[i]);
    if (acilis > Date.now()) return this.acilisaKur(serit, acilis);
    this.seritAcilisi.delete(serit);
    const [is] = this.kuyruk.splice(i, 1);
    this.aktifler.set(serit, { is });
    try {
      await is.hazir;
      await this.siradanCik(is);
      await this.yurut(is);
    } catch (hata) {
      this.gunluk.error(`[${is.id}] çalıştırıcı hatası:`, hata);
    } finally {
      this.aktifler.delete(serit);
      void this.sonraki(serit);
    }
  }

  /** Şeridin (ve sıradaki ilk işin) başlayabileceği en erken an (ms); beklemiyorsa 0. */
  private acilisAni(serit: Serit, ilk?: Is): number {
    const isin = ilk?.enErken ? Date.parse(ilk.enErken) : 0;
    return Math.max(this.seritAcilisi.get(serit) ?? 0, Number.isFinite(isin) ? isin : 0);
  }

  /** Claude sınırı açılınca şeridi yeniden yürütür. */
  private acilisaKur(serit: Serit, an: number): void {
    const var_ = this.acilisZamanlayicisi.get(serit);
    if (var_?.an === an) return;
    if (var_) clearTimeout(var_.z);
    const z = setTimeout(() => {
      this.acilisZamanlayicisi.delete(serit);
      void this.sonraki(serit);
    }, Math.min(Math.max(an - Date.now(), 0) + 50, 2 ** 31 - 1));
    z.unref?.();
    this.acilisZamanlayicisi.set(serit, { an, z });
  }

  /** Sırası gelen iş: durum `calisiyor`, başlangıç şimdi (süre bekleme olmadan ölçülsün). */
  private async siradanCik(is: Is): Promise<void> {
    const dosya = join(is.klasor, "durum.json");
    const d = await jsonOku<CalistirmaDurumu>(dosya).catch(() => ilkDurum(is.id, is.istek.tur, is.istek.tur === "yayin" ? is.istek.video_id : undefined));
    const bas = simdi();
    d.durum = "calisiyor";
    d.baslangic = bas;
    if (is.bekledi) d.siraya_alinma = is.sirayaAlinma;
    else delete d.siraya_alinma;
    delete d.en_erken_baslama;
    await jsonYaz(dosya, d);
    if (is.bekledi) {
      const bekleme = Date.parse(bas) - Date.parse(is.sirayaAlinma);
      await is.olaylar.yaz({ tur: "ajan_mesaji", ajan: "calistirici", mesaj: `Sıra geldi; çalıştırma başladı (${dakikaMetni(bekleme)} sırada bekledi).`, veri: { bekleme_sn: Math.max(0, Math.round(bekleme / 1000)) } });
    }
  }

  private async calistirmaOzetiHazirla(is: Is, kart: AlanKarti): Promise<string> {
    const bugun = yerelTarih();
    const buAlan = (alan: unknown) => (typeof alan === "string" ? alan : VARSAYILAN_ALAN) === kart.alan_id;
    const ayar = await jsonOku<any>(await this.yardimci.ayarDosyasi(is.id)).catch(() => ({}));
    const ayarVideoTuru: string = ayar?.video_turu ?? "otomatik";
    const bugunAlanlar: string[] = [];
    const bugunTurler: HedefVideoTuru[] = [];

    const adlar = (await readdir(this.calistirmalarKlasoru).catch(() => [])).filter((a) => a.startsWith(`${bugun}-`) && a !== is.id).sort();
    for (const id of adlar) {
      const k = this.klasor(id);
      const d = await jsonOku<CalistirmaDurumu>(join(k, "durum.json")).catch(() => null);
      if (!d || d.tur !== "icerik" || d.durum === "hata" || !buAlan(d.icerik_alani)) continue;
      const konu = await jsonOku<any>(join(k, "konu.json")).catch(() => null);
      if (typeof konu?.alan === "string") bugunAlanlar.push(konu.alan);
      const neden = String(konu?.neden_secildi ?? "");
      if (/\[Video türü:\s*animasyon\]/i.test(neden)) {
        bugunTurler.push("animasyon");
      } else if (/\[Video türü:\s*gercek\]/i.test(neden)) {
        bugunTurler.push("gercek");
      } else {
        const plan = await jsonOku<any>(join(k, "sahne-plani.json")).catch(() => null);
        const araclar: string[] = Array.isArray(plan?.sahneler) ? plan.sahneler.map((s: any) => String(s?.arac ?? "")) : [];
        if (araclar.length > 0) {
          bugunTurler.push(araclar.includes("wan-uret") || !araclar.includes("threejs-render") ? "gercek" : "animasyon");
        }
      }
    }

    const animasyonKapali = threejsKapali(kart);
    const plan = gunlukVideoPlanla(ayarVideoTuru, bugunAlanlar, bugunTurler, kart.konu_alanlari.map((k) => k.ad), animasyonKapali);
    const [hedefMd, tercihMd, tercihArsivi, konuGecmisi, onayListesi, analizAdlari] = await Promise.all([
      readFile(join(this.y.veriKlasoru, "hafiza", "hedefler.md"), "utf8").catch(() => ""),
      readFile(join(this.y.veriKlasoru, "hafiza", "kullanici-tercihleri.md"), "utf8").catch(() => ""),
      readFile(join(this.y.veriKlasoru, "hafiza", "arsiv", "kullanici-tercihleri.md"), "utf8").catch(() => ""),
      jsonOku<any>(join(this.y.veriKlasoru, "hafiza", "konu-gecmisi.json")).catch(() => ({ konular: [] })),
      jsonOku<any>(join(this.y.veriKlasoru, "onay-listesi.json")).catch(() => ({ videolar: [] })),
      readdir(join(this.y.veriKlasoru, "analiz")).catch(() => []),
    ]);

    const sonAnalizAd = analizKapali(kart) ? undefined : analizAdlari.filter((a) => a.endsWith(".json")).sort().reverse()[0];
    const sonAnaliz = sonAnalizAd
      ? await jsonOku<any>(join(this.y.veriKlasoru, "analiz", sonAnalizAd)).catch(() => null)
      : null;

    // "[Alan: <kimlik>]" etiketli hedef ve tercihler yalnızca o alanda geçerlidir; etiketsizler her alanda.
    const uygun = (liste: string[]) => liste.filter((m) => alanaUygun(m, kart.alan_id));
    const hedefOzeti = hedefleriOku(hedefMd, bugun);
    const hedefler = { gecerli: uygun(hedefOzeti.gecerli), suresiDolan: hedefOzeti.suresiDolan };
    const tercihOzeti = tercihleriOku(tercihMd);
    const tercihler = { aktif: uygun(tercihOzeti.aktif), celiskili: uygun(tercihOzeti.celiskili) };
    const dogrulanmamis = acikSorular(hedefMd, tercihMd)
      .filter((s) => s.includes("doğrulanmamış") && alanaUygun(s.replace(/^(Hedef|Tercih): /, ""), kart.alan_id))
      .slice(0, 6);
    const sonKonular = (Array.isArray(konuGecmisi?.konular) ? konuGecmisi.konular : [])
      .filter((k: any) => buAlan(k.icerik_alani))
      .slice(-10)
      .map((k: any) => `${k.alan}: ${k.baslik}`);
    // Arşive taşınmış kayıtlar da işlenmiş sayılır; yoksa eski kararlar yeniden "işlenmemiş" görünür.
    const kararlar = islenmemisKararlar(
      Array.isArray(onayListesi?.videolar) ? onayListesi.videolar : [],
      `${tercihMd}\n${tercihArsivi}`,
    );
    const retler = await this.sonRetNedenleri(is.id, kart.alan_id);
    const analizOnerileri = (Array.isArray(sonAnaliz?.konu_onerileri) ? sonAnaliz.konu_onerileri : [])
      .filter((o: any) => buAlan(o.icerik_alani))
      .slice(0, 6)
      .map((o: any) => `${o.alan}: ${o.oneri}`);

    const satirlar = [
      "--- Hazır Bağlam Özeti (çalıştırıcı tarafından 0 token ile üretildi) ---",
      `Ayar video_turu=${ayarVideoTuru}${animasyonKapali ? " (bu alanda Three.js kapalı: tür her zaman gercek)" : ""} | Bugünkü üretim (${kart.ad}): ${plan.bugunGercek} gerçek, ${plan.bugunAnimasyon} animasyon | Bu video için hedef tür: ${plan.hedefTur} (${plan.hedefTur === "gercek" ? "insanlı gerçekçi Wan+Görsel" : "3B Three.js animasyon"}).`,
      `Bugün bu içerik alanında kullanılmayan konu alanları (öncelikli seç): ${plan.kalanAlanlar.join(", ")}.`,
      `Aktif kullanıcı hedefleri: ${hedefler.gecerli.length ? hedefler.gecerli.join(" ; ") : "yok"}.`,
      ...(hedefler.suresiDolan.length ? [`Süresi dolmuş ama hâlâ aktif görünen hedefler (uygulama; hafiza becerisiyle kapat): ${hedefler.suresiDolan.join(" ; ")}.`] : []),
      `Aktif kullanıcı tercihleri: ${tercihler.aktif.length ? tercihler.aktif.join(" ; ") : "yok"}.`,
      ...(tercihler.celiskili.length ? [`Çelişkili tercihler (uygulama): ${tercihler.celiskili.join(" ; ")}.`] : []),
      ...(dogrulanmamis.length ? [`Doğrulanmamış kayıtlar (uygulama; kullanıcı sohbette doğrularsa geçerli olur): ${dogrulanmamis.join(" ; ")}.`] : []),
      `İşlenmemiş onay/ret kararı: ${kararlar.length}${kararlar.length ? ` → ${kararlar.slice(0, 10).join(" ; ")}` : " (hafiza becerisini çağırmana gerek yok)"}.`,
      `Son işlenen konular (tekrar etme): ${sonKonular.length ? sonKonular.join(" | ") : "yok"}.`,
      sonAnaliz
        ? `Son analiz raporu (veri/analiz/${sonAnalizAd}, dönem ${sonAnaliz.donem ?? "-"}): ${sonAnaliz.ozet ?? ""}`
        : analizKapali(kart) ? "Analiz bu alanda kapalı; konu seçiminde analiz raporu kullanılmaz." : "Son analiz raporu: henüz yok.",
      ...(analizOnerileri.length ? [`Analiz konu önerileri (konu ajanına ilet): ${analizOnerileri.join(" | ")}.`] : []),
      ...(retler.length ? [`Son senaryoların doğrulamada reddedilme nedenleri (senaryo ajanına ilet, aynı hata yinelenmesin): ${retler.join(" | ")}.`] : []),
    ];
    return satirlar.join("\n");
  }

  /** Son içerik çalıştırmalarında doğrulamanın ret gerekçeleri (yeniden eskiye, en fazla 5). */
  private async sonRetNedenleri(haricId: string, alanId: string = VARSAYILAN_ALAN): Promise<string[]> {
    const adlar = (await readdir(this.calistirmalarKlasoru).catch(() => []))
      .filter((a) => KIMLIK_DESENI.test(a) && a !== haricId)
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
      .slice(0, 12);
    const nedenler: string[] = [];
    for (const id of adlar) {
      const d = await jsonOku<CalistirmaDurumu>(join(this.klasor(id), "durum.json"), 1).catch(() => null);
      if ((d?.icerik_alani ?? VARSAYILAN_ALAN) !== alanId) continue;
      const raporlar = (await readdir(this.klasor(id)).catch(() => [])).filter((d) => /^dogrulama-\d+\.json$/.test(d)).sort();
      for (const dosya of raporlar) {
        const r = await jsonOku<any>(join(this.klasor(id), dosya), 1).catch(() => null);
        if (r?.sonuc !== "reddedildi" || !Array.isArray(r.gerekceler)) continue;
        for (const g of r.gerekceler) if (g?.sorun) nedenler.push(kisalt(String(g.sorun), 160));
      }
      if (nedenler.length >= 5) break;
    }
    return nedenler.slice(0, 5);
  }

  private sefIstemi(is: Is, ayarDosyasi: string, ozet?: string, kart?: AlanKarti): string {
    const { tur, video_id, not } = is.istek;
    const satirlar = [
      `Yeni çalıştırma: tur=${tur}, calistirma_id=${is.id}, çalıştırma klasörü=${relative(this.y.ajansKlasoru, is.klasor)}.`,
    ];
    if (video_id) satirlar.push(`video_id=${video_id}.`);
    satirlar.push(`Ayarlar dosyası: ${relative(this.y.ajansKlasoru, ayarDosyasi)}.`);
    if (is.ozelAyar) satirlar.push(`Kullanıcının yalnızca bu video için seçtiği ayarlar (ayarlar dosyasına işlendi): ${is.ozelAyar}.`);
    if (not) satirlar.push(`Kullanıcı notu: ${not}`);
    if (kart) satirlar.push(sefKartMetni(kart, is.kaynakSayisi));
    if (ozet) satirlar.push(ozet);
    satirlar.push(
      "durum.json çalıştırıcı tarafından oluşturuldu. CLAUDE.md'deki talimatlara göre bu çalıştırmayı baştan sona, " +
        "kimseye soru sormadan yürüt; gereksiz dosya okuma ve tekrar doğrulamadan kaçın (token tasarrufu); " +
        "durum.json'u adım adım güncelle ve bitirince çalıştırmanın durumunu (onay_bekliyor, tamamlandi veya hata) yaz.",
    );
    return satirlar.join("\n");
  }

  private sefArgumanlari(is: Is, ayarDosyasi: string, modelArgumanlari: string[], ozet?: string, kart?: AlanKarti): string[] {
    const azamiTur = this.y.sefAzamiTur ?? 90;
    const args = [
      "-p", this.sefIstemi(is, ayarDosyasi, ozet, kart),
      ...modelArgumanlari,
      "--permission-mode", this.y.izinModu,
      "--settings", this.y.izinDosyasi,
      "--output-format", "stream-json",
      "--verbose",
    ];
    if (azamiTur > 0) args.push("--max-turns", String(azamiTur));
    return args;
  }

  /**
   * Analiz çalıştırmasında yalnızca analiz ajanı çalışır: ajan tanımı (.claude/agents/analiz.md)
   * --agents ile verilir; proje ayarları ve şefin talimatı (CLAUDE.md) yüklenmez (--setting-sources user);
   * izin listesi yine --settings ile uygulanır. Model ve effort ayarlardan gelir (ajan-modelleri.ts).
   */
  private async analizArgumanlari(is: Is, secim: AjanSecimi, istatistikDosyasi: string, raporDosyasi: string): Promise<string[]> {
    const ajan = await ajanTanimi(join(this.y.ajansKlasoru, ".claude", "agents", "analiz.md"), secim);
    const istem = [
      `Analiz çalıştırması: calistirma_id=${is.id}, çalıştırma klasörü=${relative(this.y.ajansKlasoru, is.klasor)}.`,
      `İstatistik dosyası: ${istatistikDosyasi}. Onay listesi: veri/onay-listesi.json. Konu geçmişi: veri/hafiza/konu-gecmisi.json.`,
      `Çıktı yolu: ${raporDosyasi} (şema analiz-raporu).`,
      `İçerik alanları (konu geçmişi ve onay listesinde icerik_alani; yoksa bilim): ${(await this.alanYonetimi.acikAlanlar().catch(() => [])).map((k) => `${k.alan_id} (${k.ad}: ${k.konu_alanlari.map((a) => a.ad).join(", ")})`).join("; ") || "bilim"}.`,
      "Raporu yaz, doğrula ve tek satırla bitir; kimseye soru sorma.",
    ].join("\n");
    const azamiTur = this.y.analizAzamiTur ?? 25;
    const args = [
      "-p", istem,
      "--agent", "analiz",
      "--agents", JSON.stringify({ analiz: ajan }),
      "--effort", secim.effort,
      "--setting-sources", "user",
      "--permission-mode", this.y.izinModu,
      "--settings", this.y.izinDosyasi,
      "--output-format", "stream-json",
      "--verbose",
    ];
    if (azamiTur > 0) args.push("--max-turns", String(azamiTur));
    return args;
  }

  private async yurut(is: Is): Promise<void> {
    const durumDosyasi = join(is.klasor, "durum.json");
    const izleyici = new DurumIzleyici(durumDosyasi, is.olaylar, is.istek.tur === "icerik" ? "orkestrator" : "calistirici");
    const iptal = new AbortController();
    let sureAsildi = false;
    const aktif: Aktif = this.aktifBul(is.id) ?? { is };
    Object.assign(aktif, { izleyici, durdur: () => iptal.abort() });
    if (aktif.iptalEdildi) iptal.abort(); // yürütme kurulurken iptal edildi
    await izleyici.kontrol();

    // durum.json değişince hemen, ayrıca her saniye kontrol edilir (izleme olayı kaçarsa diye).
    const izle = setInterval(() => void izleyici.kontrol(), 1000);
    const dosyaIzleyici = watch(is.klasor, (_tur, ad) => {
      if (ad === "durum.json") void izleyici.kontrol();
    });
    const sure = setTimeout(() => {
      sureAsildi = true;
      iptal.abort();
    }, this.y.enUzunSureDk * 60_000);

    let sonuc: SurecSonu;
    try {
      sonuc = await this.turaGoreYurut(is, izleyici, iptal.signal);
    } catch (hata) {
      this.gunluk.error(`[${is.id}] yürütme hatası:`, hata);
      sonuc = { neden: `Çalıştırıcı hatası: ${(hata as Error).message}` };
    } finally {
      clearInterval(izle);
      dosyaIzleyici.close();
      clearTimeout(sure);
    }
    if (sureAsildi) sonuc.sureAsildi = true;
    if (aktif.iptalEdildi) sonuc.iptalEdildi = true;
    await izleyici.kontrol();
    await this.sonlandir(is, izleyici, sonuc);
  }

  private async turaGoreYurut(is: Is, izleyici: DurumIzleyici, iptal: AbortSignal): Promise<SurecSonu> {
    // Sabit işler yalnızca n8n'de: n8n'e ulaşılamazsa çalıştırma başlamadan (token harcanmadan) biter.
    if (!(await this.n8n.ulasilabilir())) {
      return {
        hata: {
          kod: "N8N_ULASILAMIYOR",
          mesaj: `n8n'e ulaşılamadı (${this.n8n.adres}); sabit işler n8n olmadan yapılmaz. Çalıştırma yürütülmedi.`,
        },
      };
    }
    const { tur, video_id } = is.istek;
    if (tur === "yayin") {
      await is.olaylar.yaz({ tur: "ajan_mesaji", ajan: "calistirici", mesaj: "Yayın çalıştırması n8n \"Yayın\" akışıyla yürütülüyor; Claude başlatılmadı." });
      return this.akisSonrasi(is, izleyici, await this.akisCalistir(is, "yayin", iptal, video_id));
    }
    if (tur === "analiz") return this.analizYurut(is, izleyici, iptal);

    if (is.istek.ayarlar) await this.ayarYonetimi.videoAyarlariniYaz(is.klasor, is.istek.ayarlar);
    const ayarDosyasi = await this.yardimci.ayarDosyasi(is.id);
    const kart = await this.icerikAlani(is, ayarDosyasi);
    const kaynaklar = await this.alanKaynaklari(is, kart);
    if (kaynakKullanimi(kart) === "kullanici" && !kaynaklar?.liste.length) {
      // Kaynaksız üretim kartın kuralına aykırı: Claude başlatılmadan (token harcanmadan) biter.
      return {
        hata: {
          kod: "KAYNAK_YOK",
          mesaj: `"${kart.ad}" alanı yalnızca kullanıcının verdiği kaynaklarla üretir, ama bu alanda kaynak yok. Ayarlar → İçerik alanları → Kaynaklar'dan metin, PDF veya bağlantı ekleyin ya da şefe bir bağlantı verin.`,
        },
      };
    }

    try {
      const h = await this.yardimci.hafizaHazirla();
      if (h.olusturulan.length || h.tasinan.length || h.arsivlenen.length || h.bilgiyeCevrilen) {
        const parcalar = [
          ...(h.olusturulan.length ? [`şablondan oluşturuldu: ${h.olusturulan.join(", ")}`] : []),
          ...(h.tasinan.length ? [`yeni biçime taşındı: ${h.tasinan.join(", ")} (öncesinin kopyası veri/hafiza/eski/)`] : []),
          ...(h.arsivlenen.length ? [`kapanmış eski kayıtlar arşive taşındı: ${h.arsivlenen.join(", ")}`] : []),
          ...(h.bilgiyeCevrilen ? [`notsuz onay satırları tercihten ayrıldı (bilgi): ${h.bilgiyeCevrilen}`] : []),
        ];
        await is.olaylar.yaz({ tur: "ajan_mesaji", ajan: "calistirici", mesaj: `Yaşayan hafıza hazırlandı; ${parcalar.join("; ")}.`, veri: { ...h } });
      }
    } catch (hata) {
      await is.olaylar.yaz({ tur: "uyari", ajan: "calistirici", mesaj: `Yaşayan hafıza hazırlanamadı: ${(hata as Error).message}` });
    }
    try {
      const t = await araDosyalariTemizle(this.yardimci.y);
      if (t?.dosya) {
        await is.olaylar.yaz({
          tur: "ajan_mesaji",
          ajan: "calistirici",
          mesaj: `Eski sahne klipleri silindi: ${t.video} video, ${t.dosya} dosya, ${boyutMetni(t.bayt)} (Ayarlar → Disk temizliği).`,
          veri: { ...t },
        });
      }
    } catch (hata) {
      await is.olaylar.yaz({ tur: "uyari", ajan: "calistirici", mesaj: `Eski sahne klipleri silinemedi: ${(hata as Error).message}` });
    }
    try {
      const n = await this.yardimci.hafizaEsitle();
      await is.olaylar.yaz({ tur: "ajan_mesaji", ajan: "calistirici", mesaj: `Ajans hafızası onay listesiyle eşitlendi (${n} kayıt güncellendi).` });
    } catch (hata) {
      await is.olaylar.yaz({ tur: "uyari", ajan: "calistirici", mesaj: `Hafıza eşitlenemedi: ${(hata as Error).message}` });
    }
    const once = await this.yardimci.hafizaOzeti().catch(() => undefined);
    const ozet = await this.calistirmaOzetiHazirla(is, kart).catch(() => undefined);
    const modelArgumanlari = await sefModelArgumanlari(this.y, await this.ajanModelleri(is), kart, kaynaklar);
    const sonuc = await this.claudeCalistir(is, this.sefArgumanlari(is, ayarDosyasi, modelArgumanlari, ozet, kart), new AkisCevirici(), iptal);
    // Hafızanın güncellendiğinin kanıtı şefin beyanına bırakılmaz: değişen dosyalar burada ölçülür.
    if (once) {
      try {
        const fark = hafizaFarki(once, await this.yardimci.hafizaOzeti());
        await is.olaylar.yaz({ tur: "ajan_mesaji", ajan: "calistirici", mesaj: fark.mesaj, veri: { degisen: fark.degisen } });
      } catch (hata) {
        await is.olaylar.yaz({ tur: "uyari", ajan: "calistirici", mesaj: `Hafıza farkı ölçülemedi: ${(hata as Error).message}` });
      }
    }
    return sonuc;
  }

  /**
   * İçerik çalıştırmasının alanı: ayar dosyasındaki `icerik_alani` (videoya özel veya genel). Alan artık açık değilse
   * Bilim'le üretilir ve olay akışına yazılır. Alan durum.json'a işlenir: onay kaydı ve konu geçmişi oradan okur.
   */
  private async icerikAlani(is: Is, ayarDosyasi: string): Promise<AlanKarti> {
    const ayar = await jsonOku<any>(ayarDosyasi).catch(() => ({}));
    const { kart, uyari } = await this.alanYonetimi.gecerli(ayar?.icerik_alani);
    if (uyari) await is.olaylar.yaz({ tur: "uyari", ajan: "calistirici", mesaj: uyari });
    await this.yardimci.icerikAlaniYaz(is.id, kart.alan_id);
    await is.olaylar.yaz({
      tur: "ajan_mesaji", ajan: "calistirici",
      mesaj: `İçerik alanı: ${kart.ad} (kart sürümü ${kart.surum}); ${ekipOzeti(kart)}.${kart.hesap ? "" : " Bu alanın bağlı Instagram hesabı yok: video onaya sunulur, paylaşılmaz."}`,
      veri: { icerik_alani: kart.alan_id, surum: kart.surum },
    });
    return kart;
  }

  /**
   * Kullanıcının bu alana verdiği kaynaklar ve kaç konuda kullanıldıkları. Kart kullanıcı kaynaklarını kullanmıyorsa
   * veya kayıt okunamazsa undefined (okunamayan kayıt olay akışına uyarı olarak yazılır; Bilim üretimi durmaz).
   */
  private async alanKaynaklari(is: Is, kart: AlanKarti): Promise<{ liste: KullaniciKaynagi[]; kullanim: Map<string, KaynakKullanimSayisi> } | undefined> {
    if (kaynakKullanimi(kart) === "ajanlar") return undefined;
    try {
      const [liste, kullanim] = await Promise.all([this.kaynakYonetimi.alanKaynaklari(kart.alan_id), this.kaynakYonetimi.kullanim()]);
      is.kaynakSayisi = liste.length;
      if (liste.length) {
        await is.olaylar.yaz({
          tur: "ajan_mesaji", ajan: "calistirici",
          mesaj: `Kullanıcının bu alana verdiği ${liste.length} kaynak konu ajanına verildi.`,
          veri: { kaynaklar: liste.map((k) => k.kaynak_id) },
        });
      }
      return { liste, kullanim };
    } catch (hata) {
      await is.olaylar.yaz({ tur: "uyari", ajan: "calistirici", mesaj: `Kullanıcının kaynakları okunamadı: ${(hata as Error).message}` });
      return undefined;
    }
  }

  /** Bu çalıştırmada geçerli ajan modellerini okur ve olay akışına yazar (`adlar`: çalışacak ajanlar; verilmezse hepsi). */
  private async ajanModelleri(is: Is, adlar?: string[]): Promise<AjanModelleri> {
    const m = await ajanModelleriOku({ ...this.y, ayarlarDosyasi: await this.yardimci.ayarDosyasi(is.id) }, this.dogrulayici);
    if (adlar) m.ajanlar = Object.fromEntries(adlar.map((a) => [a, m.ajanlar[a]]));
    if (m.uyari) await is.olaylar.yaz({ tur: "uyari", ajan: "calistirici", mesaj: `Ajan modelleri varsayılana döndü; ${m.uyari}` });
    await is.olaylar.yaz({ tur: "ajan_mesaji", ajan: "calistirici", mesaj: modelOzeti(m), veri: { mimari: m.mimari, ajan_modelleri: m.ajanlar } });
    return m;
  }

  private async analizYurut(is: Is, izleyici: DurumIzleyici, iptal: AbortSignal): Promise<SurecSonu> {
    const istatistik = await this.akisCalistir(is, "istatistik", iptal);
    if (istatistik.durum !== "tamamlandi" || istatistik.sonuc?.atlandi === true) {
      return this.akisSonrasi(is, izleyici, istatistik);
    }
    const istatistikDosyasi = String(istatistik.sonuc?.istatistik_dosyasi ?? "");
    const rapor = `veri/analiz/${yerelTarih()}.json`;
    await is.olaylar.yaz({ tur: "ajan_mesaji", ajan: "calistirici", mesaj: `İstatistik hazır (${istatistikDosyasi}); yorum için yalnızca analiz ajanı başlatılıyor.` });
    const { ajanlar } = await this.ajanModelleri(is, ["analiz"]);
    const sonuc = await this.claudeCalistir(is, await this.analizArgumanlari(is, ajanlar.analiz, istatistikDosyasi, rapor), new AkisCevirici("analiz"), iptal);
    if (sonuc.baslatmaHatasi || iptal.aborted || sonuc.claudeSiniri) return sonuc;

    const durum = await jsonOku<CalistirmaDurumu>(join(is.klasor, "durum.json"));
    if (durum.durum !== "calisiyor") return sonuc;
    let raporHatasi: string | null;
    try {
      raporHatasi = this.dogrulayici.dogrula("analiz-raporu", await jsonOku(join(this.y.ajansKlasoru, rapor)));
    } catch (hata) {
      raporHatasi = (hata as NodeJS.ErrnoException).code === "ENOENT" ? "dosya yazılmadı" : (hata as Error).message;
    }
    izleyici.kaynak("analiz", "analiz");
    if (raporHatasi) {
      const hata = { kod: "ANALIZ_RAPORU_YOK", mesaj: `Analiz raporu geçersiz (${rapor}): ${raporHatasi}` };
      await this.yardimci.adim(is.id, "analiz", "hata", { hata });
      await this.yardimci.durum(is.id, "hata", { hata });
    } else {
      await this.yardimci.adim(is.id, "analiz", "tamamlandi");
      await this.yardimci.durum(is.id, "tamamlandi");
    }
    return sonuc;
  }

  /** n8n akışını başlatır ve bitene kadar bekler; ulaşılamazsa veya akış hata verirse hata döner. */
  private async akisCalistir(is: Is, akis: string, iptal: AbortSignal, videoId?: string): Promise<Pick<AkisIsi, "durum" | "sonuc" | "hata">> {
    try {
      const orkestrator = await this.yardimci.servisAdresi("orkestrator");
      let d = await this.n8n.baslat(akis, is.id, orkestrator, videoId);
      while (d.durum === "calisiyor" && !iptal.aborted) d = await this.n8n.bekle(d.akis_is_id, 60, iptal);
      return d;
    } catch (hata) {
      if (hata instanceof N8nHatasi) return { durum: "hata", hata: { kod: hata.kod, mesaj: hata.message } };
      throw hata;
    }
  }

  /** Yalnızca akışla yürüyen çalıştırmada akışın sonucunu çalıştırmanın durumuna yazar (akış yazmadıysa). */
  private async akisSonrasi(is: Is, izleyici: DurumIzleyici, s: Pick<AkisIsi, "durum" | "sonuc" | "hata">): Promise<SurecSonu> {
    if (s.durum === "calisiyor") return {}; // durduruldu veya süre doldu; sonlandır kapatır
    const durum = await jsonOku<CalistirmaDurumu>(join(is.klasor, "durum.json"));
    if (durum.durum !== "calisiyor") return {};
    izleyici.kaynak(is.istek.tur === "yayin" ? "yayin" : "analiz", "calistirici");
    if (s.durum === "tamamlandi") await this.yardimci.durum(is.id, "tamamlandi");
    else await this.yardimci.durum(is.id, "hata", { hata: s.hata });
    return {};
  }

  private async claudeCalistir(is: Is, argumanlar: string[], cevirici: AkisCevirici, iptal: AbortSignal): Promise<SurecSonu> {
    const ham = createWriteStream(join(is.klasor, "claude-akisi.jsonl"), { flags: "a" });
    const env = claudeOrtam(this.y);
    const baslangic = new Date();
    is.claudeBaslangic = baslangic.getTime();

    const sonuc = await new Promise<SurecSonu>((coz) => {
      const surec = spawn(this.y.claudeKomutu, argumanlar, {
        cwd: this.y.ajansKlasoru,
        env,
        stdio: ["ignore", "pipe", "pipe"],
      });
      const yaz = (o: OlayGirdisi) => void is.olaylar.yaz(o);
      const kota = claudeKotasi(this.y.veriKlasoru);
      createInterface({ input: surec.stdout }).on("line", (satir) => {
        ham.write(satir + "\n");
        try {
          const o = JSON.parse(satir);
          void kota.gozle(o, new Date(), baslangic);
          cevirici.cevir(o).forEach(yaz);
        } catch {
          // JSON olmayan satırlar yalnızca ham kayıtta kalır
        }
      });
      surec.stderr.on("data", (parca) => ham.write(JSON.stringify({ type: "stderr", metin: String(parca) }) + "\n"));
      const durdur = () => {
        surec.kill("SIGTERM");
        setTimeout(() => surec.kill("SIGKILL"), 10_000).unref();
      };
      if (iptal.aborted) durdur();
      iptal.addEventListener("abort", durdur);
      let bitti = false;
      const bitir = (s: SurecSonu) => {
        if (bitti) return;
        bitti = true;
        iptal.removeEventListener("abort", durdur);
        coz(s);
      };
      surec.on("error", (hata) => bitir({ kod: null, sinyal: null, baslatmaHatasi: hata.message }));
      surec.on("close", (kod, sinyal) => bitir({ kod, sinyal }));
    });
    await new Promise<void>((r) => ham.end(r));
    return cevirici.claudeSiniri ? { ...sonuc, claudeSiniri: cevirici.claudeSiniri } : sonuc;
  }

  private async sonlandir(is: Is, izleyici: DurumIzleyici, s: SurecSonu): Promise<void> {
    const dosya = join(is.klasor, "durum.json");
    let durum: CalistirmaDurumu;
    try {
      durum = await jsonOku<CalistirmaDurumu>(dosya);
    } catch {
      durum = ilkDurum(is.id, is.istek.tur, is.istek.tur === "yayin" ? is.istek.video_id : undefined);
    }
    const bitis = simdi();

    // Claude sınırı: kullanıcı durdurmadıysa neden sade yazılır, şerit sınır açılana kadar bekler, iş bir kez yeniden denenir.
    const sinir = bitmedi(durum) && s.claudeSiniri && !s.iptalEdildi && !s.sureAsildi
      ? await this.claudeSiniriSonrasi(is, durum, s.claudeSiniri)
      : undefined;
    if (bitmedi(durum)) {
      const mesaj = sinir?.mesaj ?? s.neden
        ?? (s.iptalEdildi ? "Çalıştırma kullanıcı tarafından durduruldu."
        : s.sureAsildi ? `Çalıştırma ${this.y.enUzunSureDk} dakikalık süre sınırını aştı; durduruldu.`
        : s.hata ? s.hata.mesaj
        : s.baslatmaHatasi ? `Claude Code başlatılamadı: ${s.baslatmaHatasi}`
        : s.sinyal ? `Claude Code süreci sinyalle durdu (${s.sinyal}); çalıştırma yarım kaldı.`
        : s.kod !== undefined ? `Claude Code süreci çalıştırma bitmeden sonlandı (çıkış kodu ${s.kod}).`
        : "Çalıştırma durduruldu; yarım kaldı.");
      const kod = sinir ? "CLAUDE_SINIRI" : s.iptalEdildi ? "KULLANICI_IPTAL" : s.sureAsildi ? "SURE_ASIMI" : s.hata?.kod ?? "ORKESTRATOR_DURDU";
      const hata: Hata = { kod, mesaj };
      durum.durum = "hata";
      durum.hata = hata;
      durum.bitis = bitis;
      for (const a of durum.adimlar) {
        if (a.durum === "calisiyor") Object.assign(a, { durum: "hata", hata, bitis });
      }
      await jsonYaz(dosya, durum);
      await izleyici.kontrol();
      await is.olaylar.yaz({ tur: "hata", mesaj, veri: { ...hata } });
    } else {
      if (!durum.bitis) {
        durum.bitis = bitis;
        await jsonYaz(dosya, durum);
      }
      if (durum.durum === "hata") {
        await is.olaylar.yaz({
          tur: "hata",
          mesaj: durum.hata?.mesaj ?? "Çalıştırma hatayla bitti.",
          veri: durum.hata ? { ...durum.hata } : undefined,
        });
      }
    }

    const semaHatasi = this.dogrulayici.dogrula("calistirma-durumu", durum);
    if (semaHatasi) {
      await is.olaylar.yaz({ tur: "uyari", mesaj: `durum.json şemaya uymuyor: ${semaHatasi}` });
    }
    await is.olaylar.yaz({ tur: "bitis", mesaj: bitisMesaji(durum) });
  }

  /**
   * Claude kullanım sınırına takılan çalıştırmadan sonra: şerit sınır açılana kadar bekler (sıradaki işler de aynı
   * sınıra takılmasın) ve iş bir kez yeniden denenir. Yeniden deneme yeni bir çalıştırmadır ve sıranın başına girer.
   * Zaten yeniden deneme olan, video üretmiş veya yayın çalıştırması yeniden denenmez (aynı video iki kez üretilmez).
   */
  private async claudeSiniriSonrasi(is: Is, durum: CalistirmaDurumu, sinir: ClaudeSiniri): Promise<{ mesaj: string; yeni?: string }> {
    const serit = seritBul(is);
    const simdiMs = Date.now();
    const acilis = sinir.acilis ? Date.parse(sinir.acilis) : NaN;
    // Süreç başladıktan sonra hesap panelden değiştiyse sınır eski hesabındır: şerit beklemez, iş yeni hesapla hemen denenir.
    const eskiHesap = (is.claudeBaslangic ?? simdiMs) < this.hesapDegisimi;
    // Pay: saat farkı ve sınırın gecikmeli açılması için (CLAUDE_SINIR_PAYI_SN, varsayılan 2 dk).
    const baslama = eskiHesap
      ? simdiMs
      : Math.max(Number.isFinite(acilis) ? acilis : simdiMs + SINIR_VARSAYILAN_BEKLEME_MS, simdiMs) + (this.y.sinirPayiMs ?? 120_000);
    if (!eskiHesap) this.seritAcilisi.set(serit, Math.max(this.seritAcilisi.get(serit) ?? 0, baslama));
    const baslamaIso = simdi(new Date(baslama));
    const acilisMetni = eskiHesap
      ? " (eski hesabın sınırı; Claude hesabı bu sırada değiştirildi)"
      : Number.isFinite(acilis) ? `; ${saatte(sinir.acilis!)} açılıyor` : "; açılış saati okunamadı";
    const ne = durum.tur === "analiz" ? "İzlenme analizi" : "Bu video";
    const yenidenDenenir = !durum.yeniden_deneme && !is.yenidenDeneme && !durum.video_id && (durum.tur === "icerik" || durum.tur === "analiz");
    let yeni: string | undefined;
    if (yenidenDenenir) {
      try {
        yeni = await this.yenidenDenemeEkle(is, durum, eskiHesap ? undefined : baslamaIso);
      } catch (hata) {
        this.gunluk.error(`[${is.id}] yeniden deneme sıraya alınamadı:`, hata);
      }
    }
    const sonra = yeni
      ? eskiHesap ? ` ${ne} yeni hesapla hemen bir kez yeniden başlayacak.` : ` ${ne} ${saatte(baslamaIso)} kendiliğinden bir kez yeniden başlayacak.`
      : yenidenDenenir
        ? " Yeniden deneme sıraya alınamadı; sınır açılınca elle başlatın."
        : ` Bu iş zaten bir yeniden denemeydi; bir daha denenmeyecek.${eskiHesap ? "" : ` Sıradaki işler ${saatte(baslamaIso)} sürer.`}`;
    return { mesaj: `Claude kullanım sınırı doldu${acilisMetni}.${sonra}`, ...(yeni ? { yeni } : {}) };
  }

  /**
   * Sınıra takılan işin isteğiyle yeni bir çalıştırma açar ve sıranın başına koyar; en erken `baslama` anında başlar.
   * `baslama` yoksa (sınır, bu sırada değiştirilen eski hesabındı) beklemeden sırası gelince başlar.
   */
  private async yenidenDenemeEkle(eski: Is, eskiDurum: CalistirmaDurumu, baslama?: string): Promise<string> {
    const istek = eski.istek;
    const { id, klasor } = await yeniCalistirma(this.calistirmalarKlasoru);
    // Sıradaki yeri ilk isteğin zamanıyla tutulur: yeniden başlatmada da öndeki işlerin arkasına düşmez.
    const sirayaAlinma = eskiDurum.siraya_alinma ?? eskiDurum.baslangic;
    const yenidenDeneme: YenidenDeneme = { onceki: eski.id, neden: "claude_siniri" };
    const is: Is = {
      id, klasor, istek, olaylar: new OlayYazici(join(klasor, "olaylar.jsonl")), sirayaAlinma, bekledi: true,
      ...(baslama ? { enErken: baslama } : {}), yenidenDeneme, ...(eski.ozelAyar ? { ozelAyar: eski.ozelAyar } : {}),
    };
    await jsonYaz(join(klasor, ISTEK_DOSYASI), istek);
    await jsonYaz(join(klasor, "durum.json"), {
      ...ilkDurum(id, istek.tur), baslangic: simdi(), durum: "sirada", siraya_alinma: sirayaAlinma,
      ...(baslama ? { en_erken_baslama: baslama } : {}), yeniden_deneme: yenidenDeneme,
    });
    const { not } = istek;
    let mesaj = `${TUR_ADLARI[istek.tur]} çalıştırması yeniden deneme olarak sıraya alındı (${id}); önceki çalıştırma (${eski.id}) Claude kullanım sınırına takıldı.`;
    if (not) mesaj += ` Not: ${not}${/[.!?]$/.test(not) ? "" : "."}`;
    if (is.ozelAyar) mesaj += ` Bu videoya özel: ${is.ozelAyar}.`;
    await is.olaylar.yaz({ tur: "baslangic", mesaj, veri: { onceki_calistirma: eski.id, ...(not ? { not } : {}), ...(istek.ayarlar ? { ayarlar: istek.ayarlar } : {}) } });
    await is.olaylar.yaz(baslama
      ? { tur: "uyari", ajan: "calistirici", mesaj: `Claude kullanım sınırı doldu; sınır açılınca (${saatte(baslama)}) kendiliğinden başlar.`, veri: { sira: 0, en_erken_baslama: baslama } }
      : { tur: "uyari", ajan: "calistirici", mesaj: "Sınır, bu sırada değiştirilen eski Claude hesabınındı; iş yeni hesapla beklemeden başlar.", veri: { sira: 0 } });
    this.kuyruk.unshift(is);
    return id;
  }

  /**
   * Claude hesabı panelden değiştirildi (`PUT /claude-hesap`). Eski hesabın kullanım sınırı için bekleyen şerit ve
   * işler beklemez; yeni hesabın da sınırı doluysa (`yeniSinir`) üretim şeridi onun açılışına kadar bekler. Süren
   * Claude süreci durdurulmaz, eski hesapla biter.
   */
  async hesapDegisti(yeniSinir?: ClaudeSiniri): Promise<{ surenUretim: boolean; beklemeKaldirildi: boolean }> {
    const simdiMs = Date.now();
    this.hesapDegisimi = simdiMs;
    const surenUretim = this.aktifler.has("uretim");
    const bekliyordu = SERITLER.some((serit) => this.acilisAni(serit, this.kuyruk.find((is) => seritBul(is) === serit)) > simdiMs);
    this.seritAcilisi.clear();
    for (const { z } of this.acilisZamanlayicisi.values()) clearTimeout(z);
    this.acilisZamanlayicisi.clear();
    let yeniAcilis: string | undefined;
    if (yeniSinir) {
      const acilis = yeniSinir.acilis ? Date.parse(yeniSinir.acilis) : NaN;
      const an = Math.max(Number.isFinite(acilis) ? acilis : simdiMs + SINIR_VARSAYILAN_BEKLEME_MS, simdiMs) + (this.y.sinirPayiMs ?? 120_000);
      this.seritAcilisi.set("uretim", an);
      yeniAcilis = simdi(new Date(an));
    }
    for (const is of this.kuyruk.filter((k) => k.enErken)) {
      const sonra = seritBul(is) === "uretim" ? yeniAcilis : undefined;
      if (sonra) is.enErken = sonra;
      else delete is.enErken;
      const dosya = join(is.klasor, "durum.json");
      try {
        await is.hazir;
        const d = await jsonOku<CalistirmaDurumu>(dosya);
        if (d.durum === "sirada") {
          if (sonra) d.en_erken_baslama = sonra;
          else delete d.en_erken_baslama;
          await jsonYaz(dosya, d);
        }
      } catch (hata) {
        this.gunluk.warn(`[${is.id}] durum.json güncellenemedi: ${(hata as Error).message}`);
      }
      await is.olaylar.yaz(sonra
        ? { tur: "uyari", ajan: "calistirici", mesaj: `Claude hesabı değiştirildi; yeni hesabın da kullanım sınırı dolu, iş ${saatte(sonra)} başlar.`, veri: { en_erken_baslama: sonra } }
        : { tur: "ajan_mesaji", ajan: "calistirici", mesaj: "Claude hesabı değiştirildi; iş eski hesabın sınırını beklemeden sırası gelince başlar." });
    }
    for (const serit of SERITLER) void this.sonraki(serit);
    return { surenUretim, beklemeKaldirildi: bekliyordu && !yeniAcilis };
  }

  /**
   * Çalıştırıcı yeniden başladığında yarım kalmış (durum: calisiyor, olay akışı kapanmamış) çalıştırmaları
   * hata olarak kapatır; sırada bekleyenleri (durum: sirada) aynı sırayla kuyruğa geri alır. Geri alınan varsa
   * kuyruk n8n hazır olana kadar bekletilir (`geriAlinan`: kuyruğa dönenler).
   */
  async kurtar(geriAlinan: string[] = []): Promise<string[]> {
    const kapatilan: string[] = [];
    let adlar: string[] = [];
    try {
      adlar = await readdir(this.calistirmalarKlasoru);
    } catch {
      return kapatilan;
    }
    const siradakiler: { id: string; durum: CalistirmaDurumu }[] = [];
    for (const id of adlar.filter((a) => KIMLIK_DESENI.test(a))) {
      // Bu süreçte yürüyen veya sırada olan çalıştırmaya dokunulmaz.
      if (this.aktifBul(id) || this.kuyruk.some((is) => is.id === id)) continue;
      const klasor = this.klasor(id);
      let durum: CalistirmaDurumu;
      try {
        durum = await jsonOku<CalistirmaDurumu>(join(klasor, "durum.json"));
      } catch {
        continue;
      }
      if (durum.durum === "sirada") {
        siradakiler.push({ id, durum });
        continue;
      }
      if (durum.durum !== "calisiyor") continue;
      const olaylar = new OlayYazici(join(klasor, "olaylar.jsonl"));
      const son = (await readFile(olaylar.dosya, "utf8").catch(() => "")).trim().split("\n").pop() ?? "";
      if (son.includes('"tur":"bitis"')) continue;
      const is: Is = { id, klasor, istek: { tur: durum.tur, video_id: durum.video_id }, olaylar, sirayaAlinma: durum.baslangic };
      await this.sonlandir(is, new DurumIzleyici(join(klasor, "durum.json"), olaylar), {
        neden: "Çalıştırıcı yeniden başlatıldı; yarım kalan çalıştırma hata olarak kapatıldı.",
      });
      kapatilan.push(id);
    }
    const zaman = (d: CalistirmaDurumu) => d.siraya_alinma ?? d.baslangic;
    siradakiler.sort((a, b) => zaman(a.durum).localeCompare(zaman(b.durum)) || a.id.localeCompare(b.id, undefined, { numeric: true }));
    // Geri alınan işler eklenirken başlamasın: kuyruk n8n hazır olunca açılır.
    const ac = siradakiler.length > 0 && !this.bekletiliyor;
    if (ac) this.bekletiliyor = true;
    for (const { id, durum } of siradakiler) {
      if (await this.siraGeriAl(id, durum)) geriAlinan.push(id);
      else kapatilan.push(id);
    }
    if (ac) void this.n8nHazirOluncaAc();
    return kapatilan;
  }

  /** Sırada beklerken çalıştırıcı kapanan işi kaydedilmiş isteğiyle kuyruğa geri alır; alınamazsa hata olarak kapatır. */
  private async siraGeriAl(id: string, durum: CalistirmaDurumu): Promise<boolean> {
    const klasor = this.klasor(id);
    const olaylar = new OlayYazici(join(klasor, "olaylar.jsonl"));
    const istek = await jsonOku<CalistirIstegi>(join(klasor, ISTEK_DOSYASI), 1).catch(() => null);
    const kapat = async (hata: Hata) => {
      const is: Is = { id, klasor, istek: { tur: durum.tur, video_id: durum.video_id }, olaylar, sirayaAlinma: durum.siraya_alinma ?? durum.baslangic };
      await this.sonlandir(is, new DurumIzleyici(join(klasor, "durum.json"), olaylar), { hata, neden: hata.mesaj });
      return false;
    };
    if (!istek || this.dogrulayici.dogrula("calistir-istegi", istek) || istek.tur !== durum.tur) {
      return kapat({ kod: "SIRA_GERI_ALINAMADI", mesaj: "Çalıştırıcı yeniden başladı; sıradaki işin isteği okunamadı, iş sıradan çıkarıldı." });
    }
    let ozelAyar: string | undefined;
    try {
      if (istek.ayarlar) ozelAyar = secimMetni(await this.ayarYonetimi.videoSecimleri(istek.ayarlar));
    } catch (hata) {
      return kapat({ kod: (hata as AyarHatasi).kod ?? "GECERSIZ_ISTEK", mesaj: `Çalıştırıcı yeniden başladı; bu videoya özel seçim artık geçersiz, iş sıradan çıkarıldı: ${(hata as Error).message}` });
    }
    const is: Is = {
      id, klasor, istek, olaylar, sirayaAlinma: durum.siraya_alinma ?? durum.baslangic, ...(ozelAyar ? { ozelAyar } : {}),
      ...(durum.en_erken_baslama ? { enErken: durum.en_erken_baslama } : {}),
      ...(durum.yeniden_deneme ? { yenidenDeneme: durum.yeniden_deneme } : {}),
    };
    // Claude sınırını bekleyen iş geri alınınca şerit de o ana kadar bekler.
    const an = is.enErken ? Date.parse(is.enErken) : NaN;
    if (Number.isFinite(an) && an > Date.now()) {
      const serit = seritBul(is);
      this.seritAcilisi.set(serit, Math.max(this.seritAcilisi.get(serit) ?? 0, an));
    }
    await this.kuyrugaEkle(is, true);
    return true;
  }

  /** Yeniden başlatmadan sonra: n8n'e ulaşılana kadar (en çok `acilisBeklemesiMs`) bekler, sonra kuyruğu yürütür. */
  private async n8nHazirOluncaAc(): Promise<void> {
    const son = Date.now() + (this.y.acilisBeklemesiMs ?? 10 * 60_000);
    try {
      while (this.bekletiliyor && Date.now() < son && !(await this.n8n.ulasilabilir())) await uyu(5000);
    } finally {
      this.bekletiliyor = false;
      for (const serit of SERITLER) void this.sonraki(serit);
    }
  }

  /**
   * Yürüyen ve sıradaki işler, şerit şerit sırasıyla (GET /kuyruk). Tahmini başlama: yürüyenin kalan süresi ve
   * öndeki işlerin süresi, aynı türdeki son başarılı çalıştırmaların ortanca süresinden (yoksa verilmez).
   */
  async kuyrukDurumu(an = new Date()): Promise<KuyrukDurumu> {
    const sureler = this.kuyruk.length > 0 ? await this.tipikSureler(an) : {};
    const ogeler: KuyrukOgesi[] = [];
    for (const serit of SERITLER) {
      const aktif = this.aktifler.get(serit);
      const sirada = this.kuyruk.filter((is) => seritBul(is) === serit);
      const acilis = this.acilisAni(serit, sirada[0]);
      let saat: number | undefined = Math.max(an.getTime(), acilis);
      if (aktif) {
        const d = await this.durumOku(aktif.is.id);
        const bas = d?.durum === "calisiyor" ? d.baslangic : undefined;
        const tipik = sureler[aktif.is.istek.tur];
        // Ortanca süreyi aşmış iş için kalan süre bilinmez; en az beş dakika sayılır.
        saat = tipik && bas ? Math.max(Date.parse(bas) + tipik, an.getTime() + 5 * 60_000) : undefined;
        ogeler.push({ ...this.ogeTemeli(aktif.is, serit, 0, "calisiyor"), ...(bas ? { baslangic: bas } : {}), ...(saat && tipik ? { tahmini_bitis: simdi(new Date(saat)) } : {}) });
      }
      sirada.forEach((is, i) => {
        const tipik = sureler[is.istek.tur];
        const oge = this.ogeTemeli(is, serit, i + 1, "sirada");
        if (saat !== undefined && !this.bekletiliyor) oge.tahmini_baslama = simdi(new Date(saat));
        saat = saat !== undefined && tipik ? saat + tipik : undefined;
        ogeler.push(oge);
      });
    }
    const bekleme = SERITLER.map((serit) => ({ serit, an: this.acilisAni(serit, this.kuyruk.find((is) => seritBul(is) === serit)) }))
      .find((b) => b.an > an.getTime());
    return {
      ogeler,
      ...(this.bekletiliyor ? { bekletiliyor: true } : {}),
      ...(bekleme ? { bekleme: { neden: "claude_siniri" as const, serit: bekleme.serit, acilis: simdi(new Date(bekleme.an)) } } : {}),
      en_fazla_sirada: EN_FAZLA_SIRADA,
    };
  }

  private ogeTemeli(is: Is, serit: Serit, sira: number, durum: KuyrukOgesi["durum"]): KuyrukOgesi {
    const { tur, video_id, not } = is.istek;
    return {
      calistirma_id: is.id, tur, serit, durum, sira, siraya_alinma: is.sirayaAlinma,
      ...(video_id ? { video_id } : {}), ...(not ? { not } : {}), ...(is.ozelAyar ? { ozel_ayar: is.ozelAyar } : {}),
      ...(durum === "sirada" && is.enErken ? { en_erken_baslama: is.enErken } : {}),
      ...(is.yenidenDeneme ? { onceki_calistirma: is.yenidenDeneme.onceki } : {}),
    };
  }

  /** Türlere göre son başarılı çalıştırmaların ortanca süresi (ms); bir dakika önbellekte tutulur. */
  private async tipikSureler(an: Date): Promise<Partial<Record<CalistirmaTuru, number>>> {
    if (this.sureOnbellegi && an.getTime() - this.sureOnbellegi.zaman < 60_000) return this.sureOnbellegi.sureler;
    const ornekler: Record<CalistirmaTuru, number[]> = { icerik: [], analiz: [], yayin: [] };
    for (const d of await this.liste()) {
      if (!d.bitis || (d.durum !== "onay_bekliyor" && d.durum !== "tamamlandi")) continue;
      const ms = Date.parse(d.bitis) - Date.parse(d.baslangic);
      if (ms > 0 && ornekler[d.tur].length < TAHMIN_ORNEGI) ornekler[d.tur].push(ms);
    }
    const sureler: Partial<Record<CalistirmaTuru, number>> = {};
    for (const [tur, l] of Object.entries(ornekler) as [CalistirmaTuru, number[]][]) {
      const o = ortanca(l);
      if (o) sureler[tur] = o;
    }
    this.sureOnbellegi = { zaman: an.getTime(), sureler };
    return sureler;
  }

  /** Aktif veya sıradaki bir çalıştırmayı iptal eder; olay akışı bitis ile kapanır. */
  async iptalEt(id: string): Promise<CalistirmaDurumu> {
    if (!KIMLIK_DESENI.test(id)) throw new CalistirmaHatasi("CALISTIRMA_BULUNAMADI", `Çalıştırma bulunamadı: ${id}`, 404);
    const durum = await this.durumOku(id);
    if (!durum) throw new CalistirmaHatasi("CALISTIRMA_BULUNAMADI", `Çalıştırma bulunamadı: ${id}`, 404);

    const aktif = this.aktifBul(id);
    if (aktif) {
      aktif.iptalEdildi = true;
      aktif.durdur?.();
      for (let i = 0; i < 60 && this.aktifBul(id); i++) await new Promise((r) => setTimeout(r, 50));
      return (await this.durumOku(id)) ?? durum;
    }

    const siraIdx = this.kuyruk.findIndex((is) => is.id === id);
    if (siraIdx >= 0) {
      const [is] = this.kuyruk.splice(siraIdx, 1);
      await is.hazir;
      await this.sonlandir(is, new DurumIzleyici(join(is.klasor, "durum.json"), is.olaylar), {
        iptalEdildi: true,
        neden: "Çalıştırma sıradayken kullanıcı tarafından iptal edildi.",
      });
      return (await this.durumOku(id)) ?? durum;
    }

    if (!bitmedi(durum)) {
      throw new CalistirmaHatasi("CALISTIRMA_BITMIS", `Bu çalıştırma zaten bitmiş (${durum.durum}).`, 409);
    }

    const olaylar = new OlayYazici(join(this.klasor(id), "olaylar.jsonl"));
    const is: Is = { id, klasor: this.klasor(id), istek: { tur: durum.tur, video_id: durum.video_id }, olaylar, sirayaAlinma: durum.siraya_alinma ?? durum.baslangic };
    await this.sonlandir(is, new DurumIzleyici(join(is.klasor, "durum.json"), olaylar), {
      iptalEdildi: true,
      neden: "Çalıştırma kullanıcı tarafından iptal edildi.",
    });
    return (await this.durumOku(id)) ?? durum;
  }

  /**
   * Kapanırken yürüyen çalıştırmaları durdurur; olay akışları kapandıktan sonra döner. Sıradakiler diskte `sirada`
   * kalır ve çalıştırıcı yeniden açılınca (kurtar) aynı sırayla kuyruğa döner.
   */
  async durdur(): Promise<void> {
    this.bekletiliyor = true; // kapanırken sıradaki iş başlamasın
    this.kuyruk.length = 0;
    for (const { z } of this.acilisZamanlayicisi.values()) clearTimeout(z);
    this.acilisZamanlayicisi.clear();
    for (const aktif of this.aktifler.values()) aktif.durdur?.();
    for (let i = 0; i < 100 && this.aktifler.size > 0; i++) await new Promise((r) => setTimeout(r, 100));
  }

  async liste(): Promise<CalistirmaDurumu[]> {
    let adlar: string[] = [];
    try {
      adlar = await readdir(this.calistirmalarKlasoru);
    } catch {
      return [];
    }
    const liste: CalistirmaDurumu[] = [];
    for (const id of adlar.filter((a) => KIMLIK_DESENI.test(a))) {
      const d = await this.durumOku(id);
      if (d) liste.push(d);
    }
    return liste.sort((a, b) => b.baslangic.localeCompare(a.baslangic) || b.calistirma_id.localeCompare(a.calistirma_id, undefined, { numeric: true }));
  }

  async durumOku(id: string): Promise<CalistirmaDurumu | null> {
    if (!KIMLIK_DESENI.test(id)) return null;
    try {
      return await jsonOku<CalistirmaDurumu>(join(this.klasor(id), "durum.json"));
    } catch {
      return null;
    }
  }
}
