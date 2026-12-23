import { join } from "node:path";
import { CalistirmaHatasi, type Calistirici } from "./calistirici.js";
import { jsonOku, jsonYaz, simdi, yerelTarih } from "./dosya.js";
import type { Dogrulayici } from "./sema.js";

/**
 * Otomatik üretim takvimi (sozlesme/README.md → "Üretim takvimi"). Zamanlama n8n'dedir: "Zamanlama"
 * akışı her dakika tetikler, hangi saatte ne üretileceğine burası karar verir.
 * - Bir günün saatleri: o tarihe özel liste > haftanın o gününe özel liste > her günün listesi.
 * - Her saat bir videodur; saate özel ayar (ses, model…) yalnızca o videoya uygulanır.
 * - Aynı saat iki kez işlenmez: saat, çalıştırma başlatılmadan önce işlendi diye yazılır.
 * - Bilgisayar kapalıyken kaçan saat 3 saat içinde açılırsa üretilir; birden çok kaçtıysa yalnızca sonuncusu.
 * - İlk tetiklemede geriye dönük üretim yapılmaz (eski akışın ürettiği saat tekrarlanmasın).
 */

/** Date.getDay() sırasıyla. */
export const HAFTA = ["pazar", "pazartesi", "sali", "carsamba", "persembe", "cuma", "cumartesi"] as const;

export interface UretimSaati {
  saat: string;
  ayarlar?: Record<string, string>;
  not?: string;
}

export interface UretimTakvimi {
  etkin: boolean;
  gunluk: UretimSaati[];
  /** "YYYY-AA-GG" veya haftanın günü ("pazartesi"); boş liste: o gün üretim yok. */
  gunler: Record<string, UretimSaati[]>;
  /** Yoksa otomatik analiz yapılmaz. */
  analiz?: { saat: string; gun_araligi: number };
  /** Dosya hiç yazılmadıysa yoktur. */
  guncelleme_zamani?: string;
}

/** Dosya yokken geçerli takvim: n8n "Zamanlama" akışının eski sabit saatleri. */
export const VARSAYILAN_URETIM_TAKVIMI: UretimTakvimi = {
  etkin: true,
  gunluk: [{ saat: "09:00" }, { saat: "14:30" }, { saat: "20:00" }],
  gunler: {},
  analiz: { saat: "09:30", gun_araligi: 2 },
};

export interface UretimDurumu {
  icerik?: string;
  analiz?: string;
  /** Son başlatılanlar (en çok 30): plan, hangi saatin hangi çalıştırma olduğunu buradan bilir. */
  baslatilanlar: { zaman: string; tur: "icerik" | "analiz"; calistirma_id?: string; hata?: string }[];
}

export interface UretimPlani {
  etkin: boolean;
  bugun: { saat: string; zaman: string; ayarlar?: Record<string, string>; not?: string; calistirma_id?: string; hata?: string; gecti: boolean }[];
  analiz?: { saat: string; gun_araligi: number; sonraki?: string };
  sonraki?: string;
  zamanlayici_calisiyor: boolean;
  son_tetikleme?: string;
  takvim_hatasi?: string;
}

const DK = 60_000;
const SAAT = 60 * DK;
const GUN = 24 * SAAT;
export const TOLERANS_MS = 3 * SAAT;
const TETIKLEME_SINIRI_MS = 5 * DK;
const EN_FAZLA_KAYIT = 30;

const anSaat = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const gunBasi = (d: Date, ekGun = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + ekGun);
const saatte = (gun: Date, saat: string) => {
  const [s, d] = saat.split(":").map(Number);
  return new Date(gun.getFullYear(), gun.getMonth(), gun.getDate(), s, d);
};

/** Bir günün üretim saatleri (öncelik: tarih > haftanın günü > her gün), saat sırasıyla. */
export function gununSaatleri(t: UretimTakvimi, gun: Date): UretimSaati[] {
  const liste = t.gunler[yerelTarih(gun)] ?? t.gunler[HAFTA[gun.getDay()]] ?? t.gunluk;
  return [...liste].sort((a, b) => a.saat.localeCompare(b.saat));
}

function* slotlar(t: UretimTakvimi, bas: Date, gunSayisi: number): Generator<{ zaman: Date; saat: UretimSaati }> {
  for (let g = 0; g < gunSayisi; g++) {
    const gun = gunBasi(bas, g);
    for (const saat of gununSaatleri(t, gun)) yield { zaman: saatte(gun, saat.saat), saat };
  }
}

const enErken = (t: UretimTakvimi, an: Date, son?: Date) =>
  Math.max(an.getTime() - TOLERANS_MS, t.guncelleme_zamani ? Date.parse(t.guncelleme_zamani) : 0, son ? son.getTime() + 1 : 0);

/** İşlenmesi gereken en son içerik saati: gelmiş, tolerans içinde, takvimin kaydından ve son işlenenden sonra. */
export function vadesiGelenUretim(t: UretimTakvimi, an: Date, sonIslenen?: Date): { zaman: Date; saat: UretimSaati } | undefined {
  if (!t.etkin) return undefined;
  const sinir = enErken(t, an, sonIslenen);
  return [...slotlar(t, new Date(an.getTime() - TOLERANS_MS), 2)].filter((s) => s.zaman.getTime() >= sinir && s.zaman <= an).pop();
}

/** Analiz saati: her gün aynı saat; son analizden bu yana `gun_araligi` gün geçtiyse. */
export function vadesiGelenAnaliz(t: UretimTakvimi, an: Date, sonIslenen?: Date): Date | undefined {
  if (!t.etkin || !t.analiz) return undefined;
  const sinir = enErken(t, an, sonIslenen);
  const adaylar = [gunBasi(an, -1), gunBasi(an)].map((g) => saatte(g, t.analiz!.saat)).filter((z) => z.getTime() >= sinir && z <= an);
  const zaman = adaylar.pop();
  if (!zaman || !sonIslenen) return zaman;
  const gecenGun = Math.round((gunBasi(zaman).getTime() - gunBasi(sonIslenen).getTime()) / GUN);
  return gecenGun >= t.analiz.gun_araligi ? zaman : undefined;
}

/** `an`dan sonraki ilk içerik saati (en çok 8 gün ileriye bakar). */
export function sonrakiUretim(t: UretimTakvimi, an: Date): Date | undefined {
  if (!t.etkin) return undefined;
  for (const s of slotlar(t, an, 8)) if (s.zaman > an) return s.zaman;
  return undefined;
}

/** Dosya yoksa varsayılan takvim; okunamaz veya şemaya uymazsa hata. */
export async function uretimTakviminiOku(dosya: string, dogrulayici: Dogrulayici): Promise<UretimTakvimi> {
  let t: UretimTakvimi;
  try {
    t = await jsonOku<UretimTakvimi>(dosya);
  } catch (hata) {
    if ((hata as NodeJS.ErrnoException).code === "ENOENT") return structuredClone(VARSAYILAN_URETIM_TAKVIMI);
    throw new Error(`Üretim takvimi okunamadı: ${(hata as Error).message}`);
  }
  const semaHatasi = dogrulayici.dogrula("uretim-takvimi", t);
  if (semaHatasi) throw new Error(`Üretim takvimi şemaya uymuyor: ${semaHatasi}`);
  return t;
}

export class UretimTakvimcisi {
  readonly takvimDosyasi: string;
  private readonly durumDosyasi: string;
  private zincir: Promise<unknown> = Promise.resolve();
  private sonTetikleme?: Date;
  private readonly acilis: Date;

  constructor(
    private readonly c: Calistirici,
    veriKlasoru: string,
    private readonly dogrulayici: Dogrulayici,
    private readonly saat: () => Date = () => new Date(),
  ) {
    this.takvimDosyasi = join(veriKlasoru, "uretim-takvimi.json");
    this.durumDosyasi = join(veriKlasoru, "uretim-takvimi-durumu.json");
    this.acilis = saat();
  }

  oku(): Promise<UretimTakvimi> {
    return uretimTakviminiOku(this.takvimDosyasi, this.dogrulayici);
  }

  /**
   * Kayıt yoksa (ilk kurulum) veya bozuksa `sifirla`: gelmiş saatler işlenmiş sayılır. Böylece eski
   * Zamanlama akışının o gün ürettiği saat yeniden üretilmez ve aynı saatte iki video riski alınmaz.
   */
  private async durumOku(an: Date): Promise<{ durum: UretimDurumu; sifirla: boolean }> {
    try {
      const d = await jsonOku<UretimDurumu>(this.durumDosyasi);
      if (!this.dogrulayici.dogrula("uretim-takvimi-durumu", d)) return { durum: d, sifirla: false };
    } catch (hata) {
      if ((hata as NodeJS.ErrnoException).code !== "ENOENT" && !(hata instanceof SyntaxError)) throw hata;
    }
    return { durum: { icerik: simdi(an), analiz: simdi(an), baslatilanlar: [] }, sifirla: true };
  }

  /** Vadesi gelen içerik ve analiz saatini işler. Eş zamanlı tetiklemeler sırayla yürür. */
  tetikle(): Promise<{ tur: "icerik" | "analiz"; saat: string; calistirma_id?: string; hata?: string }[]> {
    const is = this.zincir.then(() => this.tetikleSirali());
    this.zincir = is.catch(() => undefined);
    return is;
  }

  private async tetikleSirali() {
    const an = this.saat();
    this.sonTetikleme = an;
    const t = await this.oku();
    const { durum, sifirla } = await this.durumOku(an);
    if (sifirla) {
      await this.durumYaz(durum);
      return [];
    }
    const uretim = vadesiGelenUretim(t, an, durum.icerik ? new Date(durum.icerik) : undefined);
    const analiz = vadesiGelenAnaliz(t, an, durum.analiz ? new Date(durum.analiz) : undefined);
    if (!uretim && !analiz) return [];

    // Önce yazılır: başlatırken bir şey ters giderse saat yeniden işlenmez (en çok bir kez).
    if (uretim) durum.icerik = simdi(uretim.zaman);
    if (analiz) durum.analiz = simdi(analiz);
    await this.durumYaz(durum);

    const sonuc: { tur: "icerik" | "analiz"; saat: string; calistirma_id?: string; hata?: string }[] = [];
    const baslat = async (tur: "icerik" | "analiz", zaman: Date, not: string, ayarlar?: Record<string, string>) => {
      const kayit: UretimDurumu["baslatilanlar"][number] = { zaman: simdi(zaman), tur };
      try {
        kayit.calistirma_id = (await this.c.baslat({ tur, not, ...(ayarlar ? { ayarlar } : {}) })).calistirma_id;
      } catch (hata) {
        if (!(hata instanceof CalistirmaHatasi)) throw hata;
        kayit.hata = hata.message; // ör. saate özel ayar artık geçersiz; plan gösterir
      }
      durum.baslatilanlar = [...durum.baslatilanlar, kayit].slice(-EN_FAZLA_KAYIT);
      sonuc.push({ tur, saat: anSaat(zaman), ...(kayit.calistirma_id ? { calistirma_id: kayit.calistirma_id } : {}), ...(kayit.hata ? { hata: kayit.hata } : {}) });
    };
    if (uretim) {
      const s = uretim.saat;
      await baslat("icerik", uretim.zaman, `Üretim takvimi (${s.saat}).${s.not ? ` ${s.not}` : ""}`, s.ayarlar);
    }
    // Analiz sürüyor veya sıradaysa ikincisi başlatılmaz (eski Zamanlama akışındaki kural).
    if (analiz && !this.c.aktifVeyaSirada("analiz")) await baslat("analiz", analiz, `Üretim takvimi (${anSaat(analiz)}).`);
    await this.durumYaz(durum);
    return sonuc;
  }

  private async durumYaz(d: UretimDurumu): Promise<void> {
    await jsonYaz(this.durumDosyasi, d);
  }

  /** Bugünün saatleri (başlatılanlarıyla), sıradaki saat ve zamanlayıcının durumu. */
  async plan(): Promise<UretimPlani> {
    const an = this.saat();
    let t: UretimTakvimi | undefined;
    let takvimHatasi: string | undefined;
    try {
      t = await this.oku();
    } catch (hata) {
      takvimHatasi = (hata as Error).message;
    }
    const { durum } = await this.durumOku(an);
    const sonCanlilik = Math.max(this.acilis.getTime(), this.sonTetikleme?.getTime() ?? 0);
    const bugun = t
      ? gununSaatleri(t, an).map((s) => {
          const zaman = simdi(saatte(an, s.saat));
          const b = durum.baslatilanlar.findLast((k) => k.tur === "icerik" && k.zaman === zaman);
          return {
            saat: s.saat, zaman,
            ...(s.ayarlar ? { ayarlar: s.ayarlar } : {}), ...(s.not ? { not: s.not } : {}),
            ...(b?.calistirma_id ? { calistirma_id: b.calistirma_id } : {}), ...(b?.hata ? { hata: b.hata } : {}),
            gecti: saatte(an, s.saat) <= an,
          };
        })
      : [];
    const sonraki = t && sonrakiUretim(t, an);
    let analiz: UretimPlani["analiz"];
    if (t?.analiz) {
      const son = durum.analiz ? new Date(durum.analiz) : undefined;
      // Sıradaki analiz: son analizin gününe aralık eklenir; daha önce hiç yoksa bugün veya yarın.
      let gun = son ? gunBasi(son, t.analiz.gun_araligi) : gunBasi(an);
      if (saatte(gun, t.analiz.saat) <= an) gun = gunBasi(an, saatte(an, t.analiz.saat) <= an ? 1 : 0);
      analiz = { ...t.analiz, ...(t.etkin ? { sonraki: simdi(saatte(gun, t.analiz.saat)) } : {}) };
    }
    return {
      etkin: t?.etkin ?? false,
      bugun,
      ...(analiz ? { analiz } : {}),
      ...(sonraki ? { sonraki: simdi(sonraki) } : {}),
      zamanlayici_calisiyor: an.getTime() - sonCanlilik < TETIKLEME_SINIRI_MS,
      ...(this.sonTetikleme ? { son_tetikleme: simdi(this.sonTetikleme) } : {}),
      ...(takvimHatasi ? { takvim_hatasi: takvimHatasi } : {}),
    };
  }
}
