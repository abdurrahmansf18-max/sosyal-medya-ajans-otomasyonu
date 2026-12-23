import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { jsonOku, jsonYaz, kilitle, simdi, yerelTarih } from "./dosya.js";
import type { Dogrulayici } from "./sema.js";
import {
  bosYayinTakvimi, takvimAnahtariMi, takvimNormalize, TakvimHatasi, takvimOzeti, uretimUygula, yayinUygula, type YayinTakvimi,
} from "./takvim-ayarlari.js";
import { uretimTakviminiOku, type UretimTakvimi } from "./uretim-takvimi.js";
import type { Yapilandirma } from "./yapilandirma.js";

/**
 * Şefin ayar değişiklikleri (sozlesme/README.md → "Şefin ayar değiştirmesi"). Değişiklik düz bir
 * nesnedir: {"seslendir.varsayilan_ses": "ava"}. Aynı biçim üç yerde kullanılır: genel ayar
 * (ayarlar.json), yalnızca bir videoya özel ayar (<K>/ayarlar.json) ve şefin önerisi (veri/oneriler.json).
 * Hangi ayarın değişebileceğini burası belirler: servis adresleri, yayın modu, veri klasörü ve
 * `sahte` değerleri listede yoktur.
 */
export type AyarSecimleri = Record<string, string>;

export interface AyarFarki {
  anahtar: string;
  ad: string;
  /** Ekranda ve sohbette gösterilen değerler (ör. "Emma" → "Ava"). */
  eski: string;
  yeni: string;
  /** Yapıldı, ama kullanıcının bilmesi gereken bir durum var (ör. saat bugün için geçti). */
  uyari?: string;
}

export interface Oneri {
  oneri_id: string;
  zaman: string;
  kaynak: "calistirma" | "sohbet";
  gerekce: string;
  degisiklikler: AyarSecimleri;
  ozet: AyarFarki[];
  durum: "bekliyor" | "onaylandi" | "reddedildi";
  karar_zamani?: string;
}

export class AyarHatasi extends Error {
  constructor(readonly kod: string, mesaj: string, readonly http = 422) {
    super(mesaj);
  }
}

interface Tanim {
  ad: string;
  degerler?: string[];
  kalip?: string;
  varsayilan?: string;
  /** Seçenekleri şemadan değil, o anki açık içerik alanlarından gelir. */
  alan?: boolean;
}

/** Bilinen içerik alanları: kimlik → ad ve açık mı (alanlar.ts → AlanYonetimi.alanSecenekleri). Yalnızca açık olan seçilir. */
export type AlanAdlari = () => Promise<Map<string, { ad: string; acik: boolean }>>;
const acikOlanlar = (m: Map<string, { ad: string; acik: boolean }>) => new Map([...m].filter(([, a]) => a.acik).map(([id, a]) => [id, a.ad]));
const ICERIK_ALANI = "icerik_alani";

/** Şemada geçerli olup kullanıcıya sunulmayan değerler (panel/src/lib/ayarlar.ts → EKRANDA_YOK ile aynı). */
const SUNULMAYAN = ["sahte", "cevrimdisi"];
/** Kullanıcının kendi ücretli hesabını kullanan değerler: şef yalnızca kullanıcı isterse seçer, öneremez. */
const UCRETLI = ["higgsfield", "elevenlabs"];
const MIRAS = "miras";
/** Karara bağlanan önerilerden saklanan en fazla kayıt. */
const EN_FAZLA_KARARLI_ONERI = 50;
/** Reddedilen öneri bu süre içinde yeniden sunulmaz. */
const RET_SURESI_MS = 30 * 24 * 60 * 60_000;

const AYAR_ADLARI: Record<string, string> = {
  video_turu: "Video türü",
  [ICERIK_ALANI]: "İçerik alanı",
  "wan_uret.mod": "Video üretimi",
  "wan_uret.yerel_model": "Yerel video modeli",
  "wan_uret.higgsfield.model": "Higgsfield modeli",
  "gorsel_uret.mod": "Görsel üretimi",
  "seslendir.saglayici": "Seslendirme",
  "seslendir.varsayilan_ses": "Ses",
  "seslendir.elevenlabs.model": "ElevenLabs ses modeli",
  "seslendir.elevenlabs.emel_ses_id": "ElevenLabs kadın sesi",
  "seslendir.elevenlabs.ahmet_ses_id": "ElevenLabs erkek sesi",
  "kurgu.fon_muzigi": "Fon müziği",
  "kurgu.ses_efektleri": "Ses efektleri",
  "ajan_modelleri.mimari": "Ajan modelleri",
  "ajan_modelleri.opus_effort": "Opus effort",
  "ajan_modelleri.sonnet_effort": "Sonnet effort",
};

const AJAN_ADLARI: Record<string, string> = {
  sef: "Şef", konu: "Konu ajanı", senaryo: "Senaryo ajanı", dogrulama: "Doğrulama ajanı",
  "video-yonetmeni": "Video yönetmeni", threejs: "Three.js ajanı", yayin: "Yayın ajanı", analiz: "Analiz ajanı",
};

const DEGER_ADLARI: Record<string, string> = {
  otomatik: "Otomatik", gercek: "Gerçek (insanlı)", animasyon: "Animasyon (3B)",
  yerel: "Bu bilgisayar", uzak: "Bulut yedeği", higgsfield: "Higgsfield",
  "edge-tts": "Ücretsiz Türkçe ses", elevenlabs: "ElevenLabs", azure: "Azure yedeği",
  yazgi: "Yazgı", emma: "Emma", ava: "Ava", emel: "Emel", ahmet: "Ahmet",
  kapali: "Kapalı", acik: "Açık", az: "Az", orta: "Orta", cok: "Çok",
  karma: "Karma", tam_opus: "Tam Opus", opus: "Opus", sonnet: "Sonnet", [MIRAS]: "Mirası izler",
  low: "Düşük", medium: "Orta", high: "Yüksek", xhigh: "Çok yüksek", max: "En yüksek",
};
const degerAdi = (d: string | undefined) => (d === undefined ? "seçilmemiş" : DEGER_ADLARI[d] ?? d);

const parcala = (anahtar: string) => anahtar.split(".");

function degerOku(nesne: any, anahtar: string): string | undefined {
  return parcala(anahtar).reduce((n, p) => n?.[p], nesne);
}

function degerYaz(nesne: any, anahtar: string, deger: string): void {
  const yol = parcala(anahtar);
  const son = yol.pop()!;
  let n = nesne;
  for (const p of yol) n = n[p] ??= {};
  n[son] = deger;
}

/** Ajanın elle ayarını kaldırır; boş kalan `ajan` ve `elle` nesneleri de silinir (şema boş nesneye izin vermez). */
function elleSil(ayar: any, anahtar: string): void {
  const [, , ajan, alan] = parcala(anahtar);
  const elle = ayar.ajan_modelleri?.elle;
  if (!elle?.[ajan]) return;
  delete elle[ajan][alan];
  if (Object.keys(elle[ajan]).length === 0) delete elle[ajan];
  if (Object.keys(elle).length === 0) delete ayar.ajan_modelleri.elle;
}

type Kaynak = Pick<Yapilandirma, "veriKlasoru" | "ayarlarDosyasi" | "sozlesmeKlasoru">;

export class AyarYonetimi {
  private readonly tanimlar = new Map<string, Tanim>();
  private readonly varsayilanModeller: any;
  private readonly oneriDosyasi: string;
  private oneriSirasi: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly y: Kaynak,
    private readonly dogrulayici: Dogrulayici,
    private readonly alanAdlari: AlanAdlari = async () => new Map([["bilim", { ad: "Bilim", acik: true }]]),
  ) {
    this.oneriDosyasi = join(y.veriKlasoru, "oneriler.json");
    this.varsayilanModeller = JSON.parse(readFileSync(join(y.sozlesmeKlasoru, "ajan-mimarileri.json"), "utf8")).varsayilan;
    const sema = JSON.parse(readFileSync(join(y.sozlesmeKlasoru, "semalar", "ayarlar.schema.json"), "utf8"));
    // Seçenekler şemadan gelir; burada yalnızca hangi ayarın değişebileceği ve ekrandaki adı yazılıdır.
    const alan = (anahtar: string) => parcala(anahtar).reduce((s: any, p) => s.properties[p], sema);
    for (const [anahtar, ad] of Object.entries(AYAR_ADLARI)) {
      const s = alan(anahtar);
      this.tanimlar.set(anahtar, {
        ad,
        ...(s.enum ? { degerler: s.enum.filter((d: string) => !SUNULMAYAN.includes(d)) } : {}),
        ...(s.pattern ? { kalip: s.pattern } : {}),
        varsayilan: s.default,
        ...(anahtar === ICERIK_ALANI ? { alan: true } : {}),
      });
    }
    for (const ajan of Object.keys(alan("ajan_modelleri.elle").properties)) {
      for (const [ad, s] of Object.entries<any>(sema.$defs.ajan_secimi.properties)) {
        this.tanimlar.set(`ajan_modelleri.elle.${ajan}.${ad}`, {
          ad: `${AJAN_ADLARI[ajan] ?? ajan} ${ad === "model" ? "modeli" : "effort'u"}`,
          degerler: [MIRAS, ...s.enum],
          varsayilan: MIRAS,
        });
      }
    }
  }

  private async oku(): Promise<any> {
    const ayar = await jsonOku<any>(this.y.ayarlarDosyasi).catch((hata) => {
      throw new AyarHatasi("AYARLAR_OKUNAMADI", `Ayarlar okunamadı: ${(hata as Error).message}`, 500);
    });
    const hata = this.dogrulayici.dogrula("ayarlar", ayar);
    if (hata) throw new AyarHatasi("AYARLAR_OKUNAMADI", `Ayarlar şemaya uymuyor: ${hata}`, 500);
    return ayar;
  }

  private gecerli(ayar: any, anahtar: string): string | undefined {
    const kaynak = ayar.ajan_modelleri ? ayar : { ...ayar, ajan_modelleri: this.varsayilanModeller };
    return degerOku(kaynak, anahtar) ?? this.tanimlar.get(anahtar)?.varsayilan;
  }

  /** Değiştirilebilen her ayar: adı, geçerli değeri ve seçenekleri (`ajans ayarlar`). */
  async liste(): Promise<{ anahtar: string; ad: string; deger?: string; secenekler?: Record<string, string>; kalip?: string }[]> {
    const ayar = await this.oku();
    const alanlar = await this.alanAdlari();
    return [...this.tanimlar].map(([anahtar, t]) => ({
      anahtar,
      ad: t.ad,
      deger: this.gecerli(ayar, anahtar),
      ...(t.alan
        ? { secenekler: Object.fromEntries(acikOlanlar(alanlar)) }
        : t.degerler ? { secenekler: Object.fromEntries(t.degerler.map((d) => [d, degerAdi(d)])) } : { kalip: t.kalip }),
    }));
  }

  /** Seçimleri `ayar`a uygular; geçersiz anahtar veya değerde AyarHatasi. Girdiyi değiştirmez. */
  private uygula(ayar: any, secimler: AyarSecimleri, alanlar?: Map<string, { ad: string; acik: boolean }>): { ayar: any; fark: AyarFarki[] } {
    const anahtarlar = Object.keys(secimler);
    if (!anahtarlar.length) throw new AyarHatasi("GECERSIZ_ISTEK", "Değiştirilecek ayar yazılmadı.");
    const yeni = structuredClone(ayar);
    // Mimari önce: seçmek elle ayarları kaldırır (paneldeki gibi), aynı istekteki elle ayar korunur.
    anahtarlar.sort((a, b) => Number(b === "ajan_modelleri.mimari") - Number(a === "ajan_modelleri.mimari"));
    const fark: AyarFarki[] = [];
    for (const anahtar of anahtarlar) {
      const deger = secimler[anahtar];
      const t = this.tanimlar.get(anahtar);
      if (!t) throw new AyarHatasi("BILINMEYEN_AYAR", `"${anahtar}" değiştirilebilen bir ayar değil. Liste: ajans ayarlar`);
      if (t.degerler && !t.degerler.includes(deger)) {
        throw new AyarHatasi("GECERSIZ_DEGER", `${t.ad} için "${deger}" seçilemez (seçenekler: ${t.degerler.join(", ")}).`);
      }
      if (t.alan && alanlar && !alanlar.get(deger)?.acik) {
        throw new AyarHatasi("GECERSIZ_DEGER", `"${deger}" açık bir içerik alanı değil (açık alanlar: ${[...acikOlanlar(alanlar).keys()].join(", ")}). Yeni alan için önce kartı panelde onaylatmak gerekir.`);
      }
      const eski = this.gecerli(ayar, anahtar);
      if (anahtar.startsWith("ajan_modelleri.")) yeni.ajan_modelleri ??= structuredClone(this.varsayilanModeller);
      if (anahtar === "ajan_modelleri.mimari") delete yeni.ajan_modelleri.elle;
      if (anahtar.startsWith("ajan_modelleri.elle.") && deger === MIRAS) elleSil(yeni, anahtar);
      else degerYaz(yeni, anahtar, deger);
      const ad = (d: string | undefined) => (t.alan && d ? alanlar?.get(d)?.ad ?? d : degerAdi(d));
      if (eski !== deger) fark.push({ anahtar, ad: t.ad, eski: ad(eski), yeni: ad(deger) });
    }
    const hata = this.dogrulayici.dogrula("ayarlar", yeni);
    if (hata) throw new AyarHatasi("GECERSIZ_DEGER", `Ayar geçersiz: ${hata}`);
    return { ayar: yeni, fark };
  }

  private readonly adlar = {
    ayar: (anahtar: string) => this.tanimlar.get(anahtar)?.ad ?? anahtar,
    deger: (_anahtar: string, d: string) => degerAdi(d),
  };

  /** Takvim anahtarlarında bugün/yarın tarihe, saatler SS:DD'ye çevrilir. */
  normalize(secimler: AyarSecimleri, an = new Date()): AyarSecimleri {
    return Object.fromEntries(Object.entries(secimler).map(([k, d]) => (takvimAnahtariMi(k) ? takvimNormalize(k, d, an) : [k, d])));
  }

  private async yayinTakvimi(): Promise<YayinTakvimi> {
    try {
      return await jsonOku<YayinTakvimi>(join(this.y.veriKlasoru, "yayin-takvimi.json"));
    } catch (hata) {
      if ((hata as NodeJS.ErrnoException).code === "ENOENT") return bosYayinTakvimi();
      throw new AyarHatasi("AYARLAR_OKUNAMADI", `Paylaşım takvimi okunamadı: ${(hata as Error).message}`, 500);
    }
  }

  private async uretimTakvimi(): Promise<UretimTakvimi> {
    return uretimTakviminiOku(join(this.y.veriKlasoru, "uretim-takvimi.json"), this.dogrulayici).catch((hata) => {
      throw new AyarHatasi("AYARLAR_OKUNAMADI", (hata as Error).message, 500);
    });
  }

  /** Değişikliği dosyalara yazmadan hesaplar: genel ayar, üretim ve paylaşım takvimi. */
  private async hesapla(secimler: AyarSecimleri, an: Date): Promise<{ ayar?: any; uretim?: UretimTakvimi; yayin?: YayinTakvimi; fark: AyarFarki[] }> {
    const ciftler = Object.entries(secimler);
    if (!ciftler.length) throw new AyarHatasi("GECERSIZ_ISTEK", "Değiştirilecek ayar yazılmadı.");
    const ayarlar = ciftler.filter(([k]) => !takvimAnahtariMi(k));
    const uretim = ciftler.filter(([k]) => k.startsWith("uretim."));
    const yayin = ciftler.filter(([k]) => k.startsWith("yayin."));
    const guncel = await this.oku();
    const alanlar = await this.alanAdlari();
    const guncelUretim = uretim.length ? await this.uretimTakvimi() : undefined;
    const guncelYayin = yayin.length ? await this.yayinTakvimi() : undefined;
    const sonuc: { ayar?: any; uretim?: UretimTakvimi; yayin?: YayinTakvimi; fark: AyarFarki[] } = { fark: [] };
    const takvimde = <T>(is: () => T): T => {
      try {
        return is();
      } catch (hata) {
        if (hata instanceof TakvimHatasi) throw new AyarHatasi("GECERSIZ_DEGER", hata.message);
        throw hata;
      }
    };
    if (ayarlar.length) {
      const { ayar, fark } = this.uygula(guncel, Object.fromEntries(ayarlar), alanlar);
      Object.assign(sonuc, { ayar, fark: [...sonuc.fark, ...fark] });
    }
    if (uretim.length) {
      const r = takvimde(() => uretimUygula(guncelUretim!, uretim, an, this.adlar, (s) => void this.uygula(guncel, s, alanlar)));
      const hata = this.dogrulayici.dogrula("uretim-takvimi", { ...r.takvim, guncelleme_zamani: simdi(an) });
      if (hata) throw new AyarHatasi("GECERSIZ_DEGER", `Üretim takvimi geçersiz: ${hata}`);
      Object.assign(sonuc, { uretim: r.takvim, fark: [...sonuc.fark, ...r.fark] });
    }
    if (yayin.length) {
      const r = takvimde(() => yayinUygula(guncelYayin!, yayin));
      const hata = this.dogrulayici.dogrula("yayin-takvimi", { ...r.takvim, guncelleme_zamani: simdi(an) });
      if (hata) throw new AyarHatasi("GECERSIZ_DEGER", `Paylaşım takvimi geçersiz: ${hata}`);
      Object.assign(sonuc, { yayin: r.takvim, fark: [...sonuc.fark, ...r.fark] });
    }
    return sonuc;
  }

  /**
   * Değiştirir. Genel ayarı panel de yazar (veri/ayarlar.kilit), takvimleri de panel yazar
   * (veri/uretim-takvimi.kilit, veri/yayin-takvimi.kilit); kilitler her zaman bu sırayla alınır.
   */
  async degistir(girdi: AyarSecimleri, an = new Date()): Promise<AyarFarki[]> {
    const secimler = this.normalize(girdi, an);
    const k = this.y.veriKlasoru;
    return kilitle(k, "ayarlar", "Ayarlar", () => kilitle(k, "uretim-takvimi", "Üretim takvimi", () => kilitle(k, "yayin-takvimi", "Paylaşım takvimi", async () => {
      const r = await this.hesapla(secimler, an);
      if (!r.fark.length) return r.fark;
      const neyde = (on: string) => r.fark.some((f) => (on ? f.anahtar.startsWith(on) : !takvimAnahtariMi(f.anahtar)));
      if (r.ayar && neyde("")) {
        try {
          // Tek dosya olarak bağlandığı için yeniden adlandırılamaz (sözleşme → "Ortak kurallar").
          await writeFile(this.y.ayarlarDosyasi, JSON.stringify(r.ayar, null, 2) + "\n", "utf8");
        } catch (hata) {
          throw new AyarHatasi("AYARLAR_YAZILAMADI", `Ayarlar dosyası yazılamadı: ${(hata as NodeJS.ErrnoException).code ?? hata}`, 500);
        }
      }
      if (r.uretim && neyde("uretim.")) await jsonYaz(join(k, "uretim-takvimi.json"), { ...r.uretim, guncelleme_zamani: simdi(an) });
      if (r.yayin && neyde("yayin.")) await jsonYaz(join(k, "yayin-takvimi.json"), { ...r.yayin, guncelleme_zamani: simdi(an) });
      return r.fark;
    })));
  }

  /** `ajans ayarlar`: takvimlerin okunur hâli ve takvim anahtarları. */
  async takvim(an = new Date()) {
    return takvimOzeti(await this.uretimTakvimi(), await this.yayinTakvimi(), an);
  }

  /** Videoya özel seçimleri denetler; gösterim için adlarını döner (geçerli genel ayarla aynı olanlar dahil). */
  async videoSecimleri(secimler: AyarSecimleri): Promise<{ ad: string; deger: string }[]> {
    const alanlar = await this.alanAdlari();
    this.uygula(await this.oku(), secimler, alanlar);
    return Object.entries(secimler).map(([anahtar, d]) => ({
      ad: this.tanimlar.get(anahtar)!.ad,
      deger: this.tanimlar.get(anahtar)!.alan ? alanlar.get(d)?.ad ?? d : degerAdi(d),
    }));
  }

  /** Genel ayar + videoya özel seçimler; çalıştırma klasörüne ayarlar.json olarak yazılır. */
  async videoAyarlariniYaz(klasor: string, secimler: AyarSecimleri): Promise<void> {
    await jsonYaz(join(klasor, "ayarlar.json"), this.uygula(await this.oku(), secimler, await this.alanAdlari()).ayar);
  }

  // --- Şefin önerileri (kendi fikri): yalnızca kullanıcı panelde onaylarsa uygulanır ---

  async oneriler(): Promise<Oneri[]> {
    try {
      return (await jsonOku<{ oneriler: Oneri[] }>(this.oneriDosyasi)).oneriler;
    } catch (hata) {
      if ((hata as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw hata;
    }
  }

  /** Öneri dosyasının tek yazıcısı çalıştırıcıdır; istekler sırayla işlenir. */
  private oneriSirala<T>(is: () => Promise<T>): Promise<T> {
    const sonuc = this.oneriSirasi.then(is);
    this.oneriSirasi = sonuc.catch(() => undefined);
    return sonuc;
  }

  private async onerileriYaz(liste: Oneri[]): Promise<void> {
    const kararli = liste.filter((o) => o.durum !== "bekliyor").slice(-EN_FAZLA_KARARLI_ONERI);
    const kayit = { oneriler: liste.filter((o) => o.durum === "bekliyor" || kararli.includes(o)) };
    const hata = this.dogrulayici.dogrula("oneriler", kayit);
    if (hata) throw new AyarHatasi("SEMA_HATASI", `oneriler.json şemaya uymuyor: ${hata}`, 500);
    await jsonYaz(this.oneriDosyasi, kayit);
  }

  async oner(secimler: AyarSecimleri, gerekce: string, kaynak: Oneri["kaynak"], an = new Date()): Promise<Oneri> {
    if (!gerekce.trim()) throw new AyarHatasi("GECERSIZ_ISTEK", "Önerinin gerekçesi yazılmadı.");
    const ucretli = Object.values(secimler).find((d) => UCRETLI.includes(d));
    if (ucretli) throw new AyarHatasi("ONERILEMEZ", `${degerAdi(ucretli)} ücretli hesap kullanır; yalnızca kullanıcı isterse seçilir, önerilemez.`);
    secimler = this.normalize(secimler, an);
    return this.oneriSirala(async () => {
      const fark = (await this.hesapla(secimler, an)).fark.map(({ uyari: _, ...f }) => f);
      if (!fark.length) throw new AyarHatasi("DEGISIKLIK_YOK", "Ayarlar zaten böyle; öneri oluşturulmadı.");
      const liste = await this.oneriler();
      const ayni = (o: Oneri) => JSON.stringify(Object.entries(o.degisiklikler).sort()) === JSON.stringify(Object.entries(secimler).sort());
      const bekleyen = liste.find((o) => o.durum === "bekliyor" && ayni(o));
      if (bekleyen) return bekleyen;
      const ret = liste.findLast((o) => o.durum === "reddedildi" && ayni(o));
      if (ret && an.getTime() - Date.parse(ret.karar_zamani ?? ret.zaman) < RET_SURESI_MS) {
        throw new AyarHatasi("ONERI_REDDEDILMIS", `Kullanıcı bu öneriyi reddetti (${(ret.karar_zamani ?? ret.zaman).slice(0, 10)}); yeniden önerilmez.`);
      }
      const on = `o-${yerelTarih(an)}-`;
      const sira = liste.filter((o) => o.oneri_id.startsWith(on)).reduce((n, o) => Math.max(n, Number(o.oneri_id.slice(on.length))), 0) + 1;
      const oneri: Oneri = { oneri_id: on + sira, zaman: simdi(an), kaynak, gerekce: gerekce.trim(), degisiklikler: secimler, ozet: fark, durum: "bekliyor" };
      await this.onerileriYaz([...liste, oneri]);
      return oneri;
    });
  }

  /** Kullanıcının paneldeki kararı. Onaylanan öneri o anki ayarlara uygulanır. */
  async oneriKarari(id: string, karar: "onay" | "ret", an = new Date()): Promise<Oneri> {
    return this.oneriSirala(async () => {
      const liste = await this.oneriler();
      const oneri = liste.find((o) => o.oneri_id === id);
      if (!oneri) throw new AyarHatasi("ONERI_BULUNAMADI", `Öneri bulunamadı: ${id}`, 404);
      if (oneri.durum !== "bekliyor") throw new AyarHatasi("ONERI_KARARLI", "Bu öneri için karar zaten verilmiş.", 409);
      if (karar === "onay") await this.degistir(oneri.degisiklikler, an);
      oneri.durum = karar === "onay" ? "onaylandi" : "reddedildi";
      oneri.karar_zamani = simdi(an);
      await this.onerileriYaz(liste);
      return oneri;
    });
  }
}

/** Sohbette ve olay akışında tek satır: "Ses: Emma → Ava · Fon müziği: Orta → Az". */
export const farkMetni = (fark: AyarFarki[]) => fark.map((f) => `${f.ad}: ${f.eski} → ${f.yeni}${f.uyari ? ` (${f.uyari})` : ""}`).join(" · ");
export const secimMetni = (secimler: { ad: string; deger: string }[]) => secimler.map((s) => `${s.ad}: ${s.deger}`).join(" · ");
