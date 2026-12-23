import { spawn } from "node:child_process";
import { createWriteStream, watch } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { createInterface } from "node:readline";
import { ajanModelleriOku, ajanTanimi, modelOzeti, sefModelArgumanlari, type AjanModelleri, type AjanSecimi } from "./ajan-modelleri.js";
import { AkisCevirici } from "./akis.js";
import {
  AlanYonetimi, VARSAYILAN_ALAN, alanaUygun, analizKapali, ekipOzeti, hesapBagliMi, sefKartMetni, threejsKapali, type AlanKarti,
} from "./alanlar.js";
import { AyarHatasi, AyarYonetimi, secimMetni, type AyarSecimleri } from "./ayar-yonetimi.js";
import { acikSorular, hedefleriOku, islenmemisKararlar, tercihleriOku } from "./baglam-ozeti.js";
import { jsonOku, jsonYaz, simdi, yerelTarih } from "./dosya.js";
import {
  ADIM_ADLARI, TUR_ADLARI, ilkDurum,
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
  /** İçerik çalıştırmasında kullanıcının bu alana verdiği kaynak sayısı (şefin istemi için). */
  kaynakSayisi?: number;
}

/**
 * Çalıştırma şeridi. Abonelik limiti ve tek ekran kartı nedeniyle içerik ve analiz sırayla yürür;
 * yayın ikisini de kullanmaz, bu yüzden saatler süren bir üretimi beklemeden kendi şeridinde yürür.
 */
type Serit = "uretim" | "yayin";
const seritBul = (is: Is): Serit => (is.istek.tur === "yayin" ? "yayin" : "uretim");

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

  constructor(
    private readonly y: Yapilandirma,
    private readonly dogrulayici: Dogrulayici,
    private readonly gunluk: Pick<Console, "log" | "warn" | "error"> = console,
  ) {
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

  async baslat(istek: CalistirIstegi): Promise<{ calistirma_id: string; calistirma_klasoru: string }> {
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

  private async siraya(istek: CalistirIstegi, videoId?: string): Promise<{ calistirma_id: string; calistirma_klasoru: string }> {
    // Geçersiz seçim klasör açılmadan reddedilir.
    if (istek.ayarlar && istek.tur !== "icerik") throw new CalistirmaHatasi("GECERSIZ_ISTEK", "Videoya özel ayar yalnızca içerik çalıştırmasında kullanılır.", 422);
    const ozelAyar = istek.ayarlar ? secimMetni(await this.ayarYonetimi.videoSecimleri(istek.ayarlar).catch(ayarHatasi)) : undefined;
    const { id, klasor } = await yeniCalistirma(this.calistirmalarKlasoru);
    await jsonYaz(join(klasor, "durum.json"), ilkDurum(id, istek.tur, videoId));
    const olaylar = new OlayYazici(join(klasor, "olaylar.jsonl"));
    let mesaj = `${TUR_ADLARI[istek.tur]} çalıştırması başladı (${id}).`;
    if (videoId) mesaj += ` Video: ${videoId}.`;
    if (istek.not) mesaj += ` Not: ${istek.not}${/[.!?]$/.test(istek.not) ? "" : "."}`;
    if (ozelAyar) mesaj += ` Bu videoya özel: ${ozelAyar}.`;
    const veri = { ...(istek.not ? { not: istek.not } : {}), ...(istek.ayarlar ? { ayarlar: istek.ayarlar } : {}) };
    await olaylar.yaz({ tur: "baslangic", mesaj, veri: Object.keys(veri).length ? veri : undefined });
    const is: Is = { id, klasor, istek, olaylar, ...(ozelAyar ? { ozelAyar } : {}) };
    const serit = seritBul(is);
    if (this.bekleyenler().some((i) => seritBul(i) === serit)) {
      await olaylar.yaz({ tur: "uyari", mesaj: "Önceki çalıştırma bitene kadar sırada bekliyor." });
    }
    this.kuyruk.push(is);
    void this.sonraki(serit);
    return { calistirma_id: id, calistirma_klasoru: relative(this.y.ajansKlasoru, klasor) };
  }

  private async sonraki(serit: Serit): Promise<void> {
    if (this.aktifler.has(serit)) return;
    const i = this.kuyruk.findIndex((k) => seritBul(k) === serit);
    if (i < 0) return;
    const [is] = this.kuyruk.splice(i, 1);
    this.aktifler.set(serit, { is });
    try {
      await this.yurut(is);
    } catch (hata) {
      this.gunluk.error(`[${is.id}] çalıştırıcı hatası:`, hata);
    } finally {
      this.aktifler.delete(serit);
      void this.sonraki(serit);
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
    if (sonuc.baslatmaHatasi || iptal.aborted) return sonuc;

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

    const sonuc = await new Promise<SurecSonu>((coz) => {
      const surec = spawn(this.y.claudeKomutu, argumanlar, {
        cwd: this.y.ajansKlasoru,
        env,
        stdio: ["ignore", "pipe", "pipe"],
      });
      const yaz = (o: OlayGirdisi) => void is.olaylar.yaz(o);
      createInterface({ input: surec.stdout }).on("line", (satir) => {
        ham.write(satir + "\n");
        try {
          cevirici.cevir(JSON.parse(satir)).forEach(yaz);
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
    return sonuc;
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

    if (durum.durum === "calisiyor") {
      const mesaj = s.neden
        ?? (s.iptalEdildi ? "Çalıştırma kullanıcı tarafından durduruldu."
        : s.sureAsildi ? `Çalıştırma ${this.y.enUzunSureDk} dakikalık süre sınırını aştı; durduruldu.`
        : s.hata ? s.hata.mesaj
        : s.baslatmaHatasi ? `Claude Code başlatılamadı: ${s.baslatmaHatasi}`
        : s.sinyal ? `Claude Code süreci sinyalle durdu (${s.sinyal}); çalıştırma yarım kaldı.`
        : s.kod !== undefined ? `Claude Code süreci çalıştırma bitmeden sonlandı (çıkış kodu ${s.kod}).`
        : "Çalıştırma durduruldu; yarım kaldı.");
      const kod = s.iptalEdildi ? "KULLANICI_IPTAL" : s.sureAsildi ? "SURE_ASIMI" : s.hata?.kod ?? "ORKESTRATOR_DURDU";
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
   * Çalıştırıcı yeniden başladığında yarım kalmış (durum: calisiyor, olay akışı
   * kapanmamış) çalıştırmaları hata olarak kapatır.
   */
  async kurtar(): Promise<string[]> {
    const kapatilan: string[] = [];
    let adlar: string[] = [];
    try {
      adlar = await readdir(this.calistirmalarKlasoru);
    } catch {
      return kapatilan;
    }
    for (const id of adlar.filter((a) => KIMLIK_DESENI.test(a))) {
      const klasor = this.klasor(id);
      let durum: CalistirmaDurumu;
      try {
        durum = await jsonOku<CalistirmaDurumu>(join(klasor, "durum.json"));
      } catch {
        continue;
      }
      if (durum.durum !== "calisiyor") continue;
      const olaylar = new OlayYazici(join(klasor, "olaylar.jsonl"));
      const son = (await readFile(olaylar.dosya, "utf8").catch(() => "")).trim().split("\n").pop() ?? "";
      if (son.includes('"tur":"bitis"')) continue;
      const is: Is = { id, klasor, istek: { tur: durum.tur, video_id: durum.video_id }, olaylar };
      await this.sonlandir(is, new DurumIzleyici(join(klasor, "durum.json"), olaylar), {
        neden: "Çalıştırıcı yeniden başlatıldı; yarım kalan çalıştırma hata olarak kapatıldı.",
      });
      kapatilan.push(id);
    }
    return kapatilan;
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
      await this.sonlandir(is, new DurumIzleyici(join(is.klasor, "durum.json"), is.olaylar), {
        iptalEdildi: true,
        neden: "Çalıştırma sıradayken kullanıcı tarafından iptal edildi.",
      });
      return (await this.durumOku(id)) ?? durum;
    }

    if (durum.durum !== "calisiyor") {
      throw new CalistirmaHatasi("CALISTIRMA_BITMIS", `Bu çalıştırma zaten bitmiş (${durum.durum}).`, 409);
    }

    const olaylar = new OlayYazici(join(this.klasor(id), "olaylar.jsonl"));
    const is: Is = { id, klasor: this.klasor(id), istek: { tur: durum.tur, video_id: durum.video_id }, olaylar };
    await this.sonlandir(is, new DurumIzleyici(join(is.klasor, "durum.json"), olaylar), {
      iptalEdildi: true,
      neden: "Çalıştırma kullanıcı tarafından iptal edildi.",
    });
    return (await this.durumOku(id)) ?? durum;
  }

  /** Kapanırken yürüyen çalıştırmaları durdurur; olay akışları kapandıktan sonra döner. */
  async durdur(): Promise<void> {
    this.kuyruk.length = 0;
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
