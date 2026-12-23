import { join } from "node:path";
import { CalistirmaHatasi, type Calistirici } from "./calistirici.js";
import { jsonOku, jsonYaz, simdi } from "./dosya.js";
import { hesapBagliMi } from "./alanlar.js";
import type { CalistirmaDurumu, Hata } from "./durum.js";
import type { Dogrulayici } from "./sema.js";

/**
 * Otomatik paylaşım takvimi ve yeniden deneme. Zamanlama n8n'dedir: "Yayın takvimi" akışı her dakika
 * tetikler, neyin paylaşılacağına burası karar verir. Kurallar (sozlesme/README.md → "Yayın takvimi"):
 * - Yalnızca durumu `onaylandi` olan ve içerik alanı bağlı hesaba giden videolar sıraya girer; önce onaylanan önce, her saatte bir video.
 * - Aynı saat iki kez işlenmez: saat, yayın başlatılmadan önce işlendi diye yazılır.
 * - Geçici hata alan yayın kendiliğinden yeniden denenir; ikinci gönderiyi instagram-yayinla önler.
 */

/** Date.getDay() sırasıyla. */
const GUNLER = ["pazar", "pazartesi", "sali", "carsamba", "persembe", "cuma", "cumartesi"] as const;
type Gun = (typeof GUNLER)[number];

export interface YayinTakvimi {
  etkin: boolean;
  gunler: Record<Gun, string[]>;
  guncelleme_zamani: string;
}

export interface YayinPlani {
  etkin: boolean;
  sonraki_saat?: string;
  sira: { video_id: string; baslik: string; zaman?: string }[];
  sorunlar: YayinSorunu[];
  zamanlayici_calisiyor: boolean;
  son_tetikleme?: string;
  takvim_hatasi?: string;
}

export interface YayinSorunu {
  video_id: string;
  baslik: string;
  calistirma_id: string;
  kod: string;
  mesaj: string;
  zaman: string;
  deneme: number;
  azami_deneme: number;
  sonraki_deneme?: string;
}

export interface Baslatilan {
  video_id: string;
  calistirma_id: string;
  neden: "takvim" | "yeniden_deneme";
}

const DK = 60_000;
const SAAT = 60 * DK;
const GUN = 24 * SAAT;

/** Bilgisayar kapalıyken kaçan saat, bu süre içinde açılırsa yine paylaşılır; sonrası bir sonraki saate kalır. */
export const TOLERANS_MS = 3 * SAAT;
/** n8n akışı bu süredir tetiklemediyse zamanlayıcı çalışmıyor sayılır. */
const TETIKLEME_SINIRI_MS = 5 * DK;
/** İlk hatadan sonraki otomatik denemelerin gecikmeleri. */
export const DENEME_GECIKMELERI_MS = [5 * DK, 20 * DK, 60 * DK];
export const AZAMI_DENEME = DENEME_GECIKMELERI_MS.length + 1;
const PAYLASIM_SINIRI_GECIKMESI_MS = 3 * SAAT;

/** Kendiliğinden düzelebilecek hatalar. Listede olmayan hata (anahtar, yetki, eksik dosya…) otomatik denenmez. */
const GECICI_HATALAR = new Set([
  "INSTAGRAM_HATASI", "INSTAGRAM_ZAMAN_ASIMI", "BAGLANTI_HATASI", "PAYLASIM_SINIRI", "TUNEL_ACILAMADI",
  "KILIT_ALINAMADI", "YAYIN_KAYDEDILEMEDI", "YAYIN_DOGRULANAMADI", "YAYIN_SURUYOR", "BEKLENMEYEN_HATA",
  "ARAC_ULASILAMIYOR", "ARAC_ZAMAN_ASIMI", "N8N_ULASILAMIYOR", "N8N_AKIS_HATASI", "AKIS_ZAMAN_ASIMI",
  "SURE_ASIMI", "ORKESTRATOR_DURDU",
]);

/** Takvimdeki saatler, `bas`ın gününden başlayarak zaman sırasıyla (yerel saat; saat dilimi TZ'den). */
function* saatler(t: YayinTakvimi, bas: Date, gunSayisi: number): Generator<Date> {
  for (let g = 0; g < gunSayisi; g++) {
    const gun = new Date(bas.getFullYear(), bas.getMonth(), bas.getDate() + g);
    for (const s of [...t.gunler[GUNLER[gun.getDay()]]].sort()) {
      const [ss, dd] = s.split(":").map(Number);
      yield new Date(gun.getFullYear(), gun.getMonth(), gun.getDate(), ss, dd);
    }
  }
}

/** İşlenmesi gereken en son saat: gelmiş, tolerans içinde, kayıttan sonra ve daha önce işlenmemiş. */
export function vadesiGelenSaat(t: YayinTakvimi, an: Date, sonIslenen?: Date): Date | undefined {
  if (!t.etkin) return undefined;
  const enErken = Math.max(an.getTime() - TOLERANS_MS, Date.parse(t.guncelleme_zamani), sonIslenen ? sonIslenen.getTime() + 1 : 0);
  return [...saatler(t, new Date(an.getTime() - TOLERANS_MS), 2)].filter((s) => s.getTime() >= enErken && s <= an).pop();
}

/** `an`dan sonraki ilk `adet` paylaşım saati. */
export function sonrakiSaatler(t: YayinTakvimi, an: Date, adet: number): Date[] {
  const sonuc: Date[] = [];
  if (!t.etkin || !Object.values(t.gunler).some((g) => g.length)) return sonuc;
  for (const s of saatler(t, an, Math.max(1, adet) * 7 + 8)) {
    if (sonuc.length >= adet) break;
    if (s > an) sonuc.push(s);
  }
  return sonuc;
}

/** Bir videonun arka arkaya başarısız yayınları; son yayın hata almadıysa veya kullanıcı durdurduysa undefined. */
export function yayinSorunu(yayinlar: CalistirmaDurumu[]): { son: CalistirmaDurumu; hata: Hata; deneme: number; sonrakiDeneme?: Date } | undefined {
  const sirali = [...yayinlar].sort((a, b) => a.baslangic.localeCompare(b.baslangic) || a.calistirma_id.localeCompare(b.calistirma_id, undefined, { numeric: true }));
  const son = sirali.at(-1);
  const basarisiz = (d: CalistirmaDurumu) => d.durum === "hata" && d.hata?.kod !== "KULLANICI_IPTAL";
  if (!son || !basarisiz(son)) return undefined;
  const bitis = (d: CalistirmaDurumu) => Date.parse(d.bitis ?? d.baslangic);
  let deneme = 1;
  for (let i = sirali.length - 2; i >= 0 && basarisiz(sirali[i]); i--) {
    if (Date.parse(sirali[i + 1].baslangic) - bitis(sirali[i]) > GUN) break; // eski bir denemeler zinciri
    deneme++;
  }
  const hata = son.hata ?? { kod: "BEKLENMEYEN_HATA", mesaj: "Yayın hatayla bitti." };
  if (!GECICI_HATALAR.has(hata.kod) || deneme >= AZAMI_DENEME) return { son, hata, deneme };
  const gecikme = Math.max(DENEME_GECIKMELERI_MS[deneme - 1], hata.kod === "PAYLASIM_SINIRI" ? PAYLASIM_SINIRI_GECIKMESI_MS : 0);
  return { son, hata, deneme, sonrakiDeneme: new Date(bitis(son) + gecikme) };
}

export class YayinTakvimcisi {
  private readonly takvimDosyasi: string;
  private readonly durumDosyasi: string;
  private zincir: Promise<unknown> = Promise.resolve();
  private sonTetikleme?: Date;
  private readonly acilis: Date;

  constructor(
    private readonly c: Calistirici,
    private readonly veriKlasoru: string,
    private readonly dogrulayici: Dogrulayici,
    private readonly saat: () => Date = () => new Date(),
  ) {
    this.takvimDosyasi = join(veriKlasoru, "yayin-takvimi.json");
    this.durumDosyasi = join(veriKlasoru, "yayin-takvimi-durumu.json");
    this.acilis = saat();
  }

  /** Vadesi gelen yeniden denemeleri ve takvim saatini işler. Eş zamanlı tetiklemeler sırayla yürür. */
  tetikle(): Promise<Baslatilan[]> {
    const is = this.zincir.then(() => this.tetikleSirali());
    this.zincir = is.catch(() => undefined);
    return is;
  }

  private async tetikleSirali(): Promise<Baslatilan[]> {
    const an = this.saat();
    this.sonTetikleme = an;
    const baslatilan: Baslatilan[] = [];
    const { sira, sorunlar } = await this.videolar(an);

    for (const s of sorunlar) {
      if (!s.sonraki_deneme || Date.parse(s.sonraki_deneme) > an.getTime()) continue;
      await this.baslat(baslatilan, s.video_id, "yeniden_deneme", `Otomatik yeniden deneme (${s.deneme + 1}/${s.azami_deneme}).`);
    }

    const takvim = await this.takvimOku().catch(() => undefined); // nedeni plan'da gösterilir
    const vade = takvim && vadesiGelenSaat(takvim, an, await this.sonIslenen(an));
    if (vade) {
      // Önce yazılır: yayın başlatılırken bir şey ters giderse saat yeniden işlenmez (en çok bir kez).
      await jsonYaz(this.durumDosyasi, { son_islenen: simdi(vade) });
      const video = sira.find((v) => Date.parse(v.karar.zaman) <= vade.getTime());
      const saat = `${String(vade.getHours()).padStart(2, "0")}:${String(vade.getMinutes()).padStart(2, "0")}`;
      if (video) await this.baslat(baslatilan, video.video_id, "takvim", `Paylaşım takvimi (${saat}).`);
    }
    return baslatilan;
  }

  private async baslat(liste: Baslatilan[], videoId: string, neden: Baslatilan["neden"], not: string): Promise<void> {
    try {
      const { calistirma_id } = await this.c.baslat({ tur: "yayin", video_id: videoId, not });
      liste.push({ video_id: videoId, calistirma_id, neden });
    } catch (hata) {
      if (!(hata instanceof CalistirmaHatasi)) throw hata; // YAYIN_SURUYOR: kullanıcı o an elle başlattı
    }
  }

  async plan(): Promise<YayinPlani> {
    const an = this.saat();
    let takvim: YayinTakvimi | undefined;
    let takvimHatasi: string | undefined;
    try {
      takvim = await this.takvimOku();
    } catch (hata) {
      takvimHatasi = (hata as Error).message;
    }
    const { sira, sorunlar } = await this.videolar(an);
    const zamanlar = takvim ? sonrakiSaatler(takvim, an, Math.max(1, sira.length)) : [];
    const sonCanlilik = Math.max(this.acilis.getTime(), this.sonTetikleme?.getTime() ?? 0);
    return {
      etkin: takvim?.etkin ?? false,
      ...(zamanlar[0] ? { sonraki_saat: simdi(zamanlar[0]) } : {}),
      sira: sira.map((v, i) => ({ video_id: v.video_id, baslik: v.baslik, ...(zamanlar[i] ? { zaman: simdi(zamanlar[i]) } : {}) })),
      sorunlar,
      zamanlayici_calisiyor: an.getTime() - sonCanlilik < TETIKLEME_SINIRI_MS,
      ...(this.sonTetikleme ? { son_tetikleme: simdi(this.sonTetikleme) } : {}),
      ...(takvimHatasi ? { takvim_hatasi: takvimHatasi } : {}),
    };
  }

  /** Onaylı videolar: hiç yayınlanmaya çalışılmamış olanlar takvim sırasında, hata alanlar sorunlarda. */
  private async videolar(an: Date): Promise<{ sira: any[]; sorunlar: YayinSorunu[] }> {
    // Bağlı hesabı olmayan içerik alanının videosu paylaşılmaz; sıraya da sorunlara da girmez.
    const onayli = (await this.onayListesi()).filter((v) => (v.durum === "onaylandi" || v.durum === "yayin_hatasi") && hesapBagliMi(v));
    if (!onayli.length) return { sira: [], sorunlar: [] };
    const yayinlar = new Map<string, CalistirmaDurumu[]>();
    for (const d of await this.c.liste()) {
      if (d.tur === "yayin" && d.video_id) yayinlar.set(d.video_id, [...(yayinlar.get(d.video_id) ?? []), d]);
    }
    const sorunlar: YayinSorunu[] = [];
    for (const v of onayli) {
      const s = yayinSorunu(yayinlar.get(v.video_id) ?? []);
      if (!s || this.c.yayinAktifVeyaSirada(v.video_id)) continue;
      const zaman = s.son.bitis ?? s.son.baslangic;
      // Bilgisayar uzun süre kapalı kaldıysa eski bir hata kendiliğinden denenmez; karar kullanıcınındır.
      const otomatik = s.sonrakiDeneme && an.getTime() - Date.parse(zaman) <= GUN;
      sorunlar.push({
        video_id: v.video_id, baslik: v.baslik, calistirma_id: s.son.calistirma_id,
        kod: s.hata.kod, mesaj: s.hata.mesaj, zaman, deneme: s.deneme, azami_deneme: AZAMI_DENEME,
        ...(otomatik ? { sonraki_deneme: simdi(s.sonrakiDeneme) } : {}),
      });
    }
    const sira = onayli
      .filter((v) => v.durum === "onaylandi" && !yayinlar.has(v.video_id) && !this.c.yayinAktifVeyaSirada(v.video_id))
      .sort((a, b) => Date.parse(a.karar.zaman) - Date.parse(b.karar.zaman));
    return { sira, sorunlar };
  }

  private async onayListesi(): Promise<any[]> {
    try {
      return (await jsonOku<{ videolar: any[] }>(join(this.veriKlasoru, "onay-listesi.json"))).videolar;
    } catch (hata) {
      if ((hata as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw hata;
    }
  }

  /** Dosya yoksa takvim hiç kurulmamıştır (kapalı). */
  private async takvimOku(): Promise<YayinTakvimi | undefined> {
    let takvim: YayinTakvimi;
    try {
      takvim = await jsonOku<YayinTakvimi>(this.takvimDosyasi);
    } catch (hata) {
      if ((hata as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw new Error(`Paylaşım takvimi okunamadı: ${(hata as Error).message}`);
    }
    const semaHatasi = this.dogrulayici.dogrula("yayin-takvimi", takvim);
    if (semaHatasi) throw new Error(`Paylaşım takvimi şemaya uymuyor: ${semaHatasi}`);
    return takvim;
  }

  private async sonIslenen(an: Date): Promise<Date | undefined> {
    let kayit: { son_islenen: string };
    try {
      kayit = await jsonOku(this.durumDosyasi);
    } catch (hata) {
      if ((hata as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      return an; // bozuk kayıt: gelmiş saat işlenmiş sayılır, çift paylaşım riski alınmaz
    }
    return this.dogrulayici.dogrula("yayin-takvimi-durumu", kayit) ? an : new Date(kayit.son_islenen);
  }
}
