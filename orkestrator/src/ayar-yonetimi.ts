import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { jsonOku, jsonYaz, kilitle, simdi, yerelTarih } from "./dosya.js";
import type { Dogrulayici } from "./sema.js";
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
}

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
  emma: "Emma", ava: "Ava", emel: "Emel", ahmet: "Ahmet",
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

  constructor(private readonly y: Kaynak, private readonly dogrulayici: Dogrulayici) {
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
    return [...this.tanimlar].map(([anahtar, t]) => ({
      anahtar,
      ad: t.ad,
      deger: this.gecerli(ayar, anahtar),
      ...(t.degerler ? { secenekler: Object.fromEntries(t.degerler.map((d) => [d, degerAdi(d)])) } : { kalip: t.kalip }),
    }));
  }

  /** Seçimleri `ayar`a uygular; geçersiz anahtar veya değerde AyarHatasi. Girdiyi değiştirmez. */
  private uygula(ayar: any, secimler: AyarSecimleri): { ayar: any; fark: AyarFarki[] } {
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
      const eski = this.gecerli(ayar, anahtar);
      if (anahtar.startsWith("ajan_modelleri.")) yeni.ajan_modelleri ??= structuredClone(this.varsayilanModeller);
      if (anahtar === "ajan_modelleri.mimari") delete yeni.ajan_modelleri.elle;
      if (anahtar.startsWith("ajan_modelleri.elle.") && deger === MIRAS) elleSil(yeni, anahtar);
      else degerYaz(yeni, anahtar, deger);
      if (eski !== deger) fark.push({ anahtar, ad: t.ad, eski: degerAdi(eski), yeni: degerAdi(deger) });
    }
    const hata = this.dogrulayici.dogrula("ayarlar", yeni);
    if (hata) throw new AyarHatasi("GECERSIZ_DEGER", `Ayar geçersiz: ${hata}`);
    return { ayar: yeni, fark };
  }

  /** Genel ayarı değiştirir. Panel de aynı dosyayı yazar; ikisi de veri/ayarlar.kilit kilidini kullanır. */
  async degistir(secimler: AyarSecimleri): Promise<AyarFarki[]> {
    return kilitle(this.y.veriKlasoru, "ayarlar", "Ayarlar", async () => {
      const { ayar, fark } = this.uygula(await this.oku(), secimler);
      if (!fark.length) return fark;
      try {
        // Tek dosya olarak bağlandığı için yeniden adlandırılamaz (sözleşme → "Ortak kurallar").
        await writeFile(this.y.ayarlarDosyasi, JSON.stringify(ayar, null, 2) + "\n", "utf8");
      } catch (hata) {
        throw new AyarHatasi("AYARLAR_YAZILAMADI", `Ayarlar dosyası yazılamadı: ${(hata as NodeJS.ErrnoException).code ?? hata}`, 500);
      }
      return fark;
    });
  }

  /** Videoya özel seçimleri denetler; gösterim için adlarını döner (geçerli genel ayarla aynı olanlar dahil). */
  async videoSecimleri(secimler: AyarSecimleri): Promise<{ ad: string; deger: string }[]> {
    this.uygula(await this.oku(), secimler);
    return Object.entries(secimler).map(([anahtar, d]) => ({ ad: this.tanimlar.get(anahtar)!.ad, deger: degerAdi(d) }));
  }

  /** Genel ayar + videoya özel seçimler; çalıştırma klasörüne ayarlar.json olarak yazılır. */
  async videoAyarlariniYaz(klasor: string, secimler: AyarSecimleri): Promise<void> {
    await jsonYaz(join(klasor, "ayarlar.json"), this.uygula(await this.oku(), secimler).ayar);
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
    return this.oneriSirala(async () => {
      const { fark } = this.uygula(await this.oku(), secimler);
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
  async oneriKarari(id: string, karar: "onay" | "ret"): Promise<Oneri> {
    return this.oneriSirala(async () => {
      const liste = await this.oneriler();
      const oneri = liste.find((o) => o.oneri_id === id);
      if (!oneri) throw new AyarHatasi("ONERI_BULUNAMADI", `Öneri bulunamadı: ${id}`, 404);
      if (oneri.durum !== "bekliyor") throw new AyarHatasi("ONERI_KARARLI", "Bu öneri için karar zaten verilmiş.", 409);
      if (karar === "onay") await this.degistir(oneri.degisiklikler);
      oneri.durum = karar === "onay" ? "onaylandi" : "reddedildi";
      oneri.karar_zamani = simdi();
      await this.onerileriYaz(liste);
      return oneri;
    });
  }
}

/** Sohbette ve olay akışında tek satır: "Ses: Emma → Ava · Fon müziği: Orta → Az". */
export const farkMetni = (fark: AyarFarki[]) => fark.map((f) => `${f.ad}: ${f.eski} → ${f.yeni}`).join(" · ");
export const secimMetni = (secimler: { ad: string; deger: string }[]) => secimler.map((s) => `${s.ad}: ${s.deger}`).join(" · ");
