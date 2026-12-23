import { yerelTarih } from "./dosya.js";
import { gununSaatleri, HAFTA, type UretimSaati, type UretimTakvimi } from "./uretim-takvimi.js";

/**
 * Şefin `ajans ayar-degistir` ile değiştirdiği takvim anahtarları (sozlesme/README.md → "Şefin ayar
 * değiştirmesi"). `uretim.*` veri/uretim-takvimi.json'u, `yayin.*` veri/yayin-takvimi.json'u değiştirir.
 *
 *   uretim.otomatik=acik|kapali                 uretim.her_gun=09:00,14:30,20:00 | yok
 *   uretim.<gün>=13:00,18:00 | yok | varsayilan  (<gün>: bugun, yarin, YYYY-AA-GG, pazartesi … pazar)
 *   uretim.<gün>.<SS:DD>.<ayar>=<değer> | varsayilan   uretim.<gün>.<SS:DD>.not=<metin> | yok
 *   uretim.analiz=09:30 | yok                   uretim.analiz_araligi=<1–14 gün>
 *   yayin.otomatik=acik|kapali                  yayin.<her_gun|hafta_ici|hafta_sonu|pazartesi …>=18:30 | yok
 */

export type Gun = (typeof HAFTA)[number];

export interface YayinTakvimi {
  etkin: boolean;
  gunler: Record<Gun, string[]>;
  guncelleme_zamani?: string;
}

export interface TakvimFarki {
  anahtar: string;
  ad: string;
  eski: string;
  yeni: string;
  /** Değişiklik yapıldı ama kullanıcının bilmesi gereken bir şey var (ör. saat bugün için geçti). */
  uyari?: string;
}

export class TakvimHatasi extends Error {}

export interface Adlar {
  ayar: (anahtar: string) => string;
  deger: (anahtar: string, deger: string) => string;
}

const TARIH = /^\d{4}-\d{2}-\d{2}$/;
const SIRALI_HAFTA: Gun[] = ["pazartesi", "sali", "carsamba", "persembe", "cuma", "cumartesi", "pazar"];
const GUN_ADI: Record<Gun, string> = {
  pazartesi: "Pazartesi", sali: "Salı", carsamba: "Çarşamba", persembe: "Perşembe", cuma: "Cuma", cumartesi: "Cumartesi", pazar: "Pazar",
};
const GUN_KUMELERI: Record<string, [string, Gun[]]> = {
  her_gun: ["her gün", SIRALI_HAFTA],
  hafta_ici: ["hafta içi", SIRALI_HAFTA.slice(0, 5)],
  hafta_sonu: ["hafta sonu", SIRALI_HAFTA.slice(5)],
};
/** Bir günde en fazla üretim ve paylaşım saati. */
const EN_FAZLA_SAAT = 10;
/** Tarihe özel üretim en fazla bu kadar gün ileriye yazılır. */
const EN_UZAK_GUN = 60;

export const takvimAnahtariMi = (anahtar: string) => anahtar.startsWith("uretim.") || anahtar.startsWith("yayin.");
export const bosYayinTakvimi = (): YayinTakvimi => ({ etkin: false, gunler: Object.fromEntries(SIRALI_HAFTA.map((g) => [g, []])) as any });

const iki = (n: number) => String(n).padStart(2, "0");
const anSaat = (d: Date) => `${iki(d.getHours())}:${iki(d.getMinutes())}`;
const acikKapali = (d: boolean) => (d ? "Açık" : "Kapalı");

/** "9:00", "9.00" → "09:00"; geçersizse undefined. */
function saatNormalize(s: string): string | undefined {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(s.trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return undefined;
  return `${iki(Number(m[1]))}:${m[2]}`;
}

function saatListesi(deger: string, neyin: string): string[] {
  if (["yok", ""].includes(deger.trim())) return [];
  const saatler = deger.split(/[,\s]+/).filter(Boolean).map((s) => {
    const n = saatNormalize(s);
    if (!n) throw new TakvimHatasi(`"${s}" saat değil; ${neyin} SS:DD biçiminde, virgülle ayrılarak yazılır (ör. 09:00,14:30).`);
    return n;
  });
  const tekil = [...new Set(saatler)].sort();
  if (tekil.length > EN_FAZLA_SAAT) throw new TakvimHatasi(`Bir güne en fazla ${EN_FAZLA_SAAT} saat yazılabilir.`);
  return tekil;
}

function acikMi(deger: string, ad: string): boolean {
  if (deger === "acik") return true;
  if (deger === "kapali") return false;
  throw new TakvimHatasi(`${ad} için "acik" veya "kapali" yazılır.`);
}

/** Bugün, yarın ve saatleri sabit biçime çevirir; öneri olarak saklanırken de tarih değişmesin diye. */
export function takvimNormalize(anahtar: string, deger: string, an: Date): [string, string] {
  const p = anahtar.split(".");
  if (p[0] === "uretim" && (p[1] === "bugun" || p[1] === "yarin")) {
    p[1] = yerelTarih(new Date(an.getFullYear(), an.getMonth(), an.getDate() + (p[1] === "yarin" ? 1 : 0)));
  }
  if (p[0] === "uretim" && p.length >= 4) p[2] = saatNormalize(p[2]) ?? p[2];
  const listeMi = p.length === 2 && !["otomatik", "analiz_araligi"].includes(p[1]) && !["varsayilan", "yok"].includes(deger);
  return [p.join("."), listeMi ? deger.split(/[,\s]+/).filter(Boolean).map((s) => saatNormalize(s) ?? s).join(",") : deger];
}

/** "24 Aralık Perşembe" ya da "Pazartesi günleri". */
export function gunAdi(gun: string): string {
  if (!TARIH.test(gun)) return `${GUN_ADI[gun as Gun] ?? gun} günleri`;
  const [y, a, g] = gun.split("-").map(Number);
  return new Date(y, a - 1, g).toLocaleDateString("tr-TR", { day: "numeric", month: "long", weekday: "long" });
}

const listeMetni = (l: { saat: string }[] | string[]) => (l.length ? l.map((s) => (typeof s === "string" ? s : s.saat)).join(", ") : "yok");
const analizMetni = (a?: UretimTakvimi["analiz"]) => (a ? `${a.saat}, ${a.gun_araligi === 1 ? "her gün" : `${a.gun_araligi} günde bir`}` : "Kapalı");

/** Yeni liste: aynı saatteki eski kaydın ayarları ve notu korunur. */
const saatlerle = (saatler: string[], eski: UretimSaati[]) => saatler.map((s) => structuredClone(eski.find((x) => x.saat === s) ?? { saat: s }));

/**
 * Üretim takvimine uygular; girdiyi değiştirmez. `saatAyariDenetle`, saate özel ayarları genel ayarlarla
 * birleştirip şemaya göre denetler (geçersizse hata fırlatır).
 */
export function uretimUygula(
  takvim: UretimTakvimi, secimler: [string, string][], an: Date, adlar: Adlar, saatAyariDenetle: (ayarlar: Record<string, string>) => void,
): { takvim: UretimTakvimi; fark: TakvimFarki[] } {
  const t = structuredClone(takvim);
  const bugun = yerelTarih(an);
  const fark: TakvimFarki[] = [];
  const gunGecerli = (gun: string) => {
    if (SIRALI_HAFTA.includes(gun as Gun)) return;
    if (!TARIH.test(gun)) throw new TakvimHatasi(`"${gun}" gün değil; bugun, yarin, YYYY-AA-GG veya haftanın günü (pazartesi … pazar) yazılır.`);
    if (gun < bugun) throw new TakvimHatasi(`${gunAdi(gun)} geçti.`);
    const [y, a, g] = gun.split("-").map(Number);
    if (new Date(y, a - 1, g).getTime() - an.getTime() > EN_UZAK_GUN * 24 * 3600_000) throw new TakvimHatasi(`En fazla ${EN_UZAK_GUN} gün sonrası için saat yazılabilir.`);
  };
  /** O günün kendi listesi; yoksa şu an geçerli saatlerden kopyalanır. */
  const gununListesi = (gun: string): UretimSaati[] => {
    if (!t.gunler[gun]) {
      const [y, a, g] = TARIH.test(gun) ? gun.split("-").map(Number) : [];
      t.gunler[gun] = structuredClone(TARIH.test(gun) ? gununSaatleri(t, new Date(y, a - 1, g)) : t.gunluk);
    }
    return t.gunler[gun];
  };

  // Önce günlerin saat listeleri, sonra saatlere özel ayarlar (yeni eklenen saate ayar yazılabilsin).
  const saateOzel = (k: string) => Number(k.split(".").length > 2);
  const sirali = [...secimler].sort((x, y) => saateOzel(x[0]) - saateOzel(y[0]));
  for (const [anahtar, deger] of sirali) {
    const p = anahtar.split(".");
    const alan = p[1];
    if (p.length === 2 && alan === "otomatik") {
      const yeni = acikMi(deger, "Otomatik üretim");
      if (yeni !== t.etkin) fark.push({ anahtar, ad: "Otomatik üretim", eski: acikKapali(t.etkin), yeni: acikKapali(yeni) });
      t.etkin = yeni;
    } else if (p.length === 2 && alan === "her_gun") {
      const eski = listeMetni(t.gunluk);
      t.gunluk = saatlerle(saatListesi(deger, "Üretim saatleri"), t.gunluk);
      if (eski !== listeMetni(t.gunluk)) fark.push({ anahtar, ad: "Üretim saatleri (her gün)", eski, yeni: listeMetni(t.gunluk) });
    } else if (p.length === 2 && alan === "analiz") {
      const eski = analizMetni(t.analiz);
      if (deger === "yok") delete t.analiz;
      else {
        const saat = saatNormalize(deger);
        if (!saat) throw new TakvimHatasi(`Analiz saati SS:DD biçiminde yazılır ya da "yok" (kapalı).`);
        t.analiz = { saat, gun_araligi: t.analiz?.gun_araligi ?? 2 };
      }
      if (eski !== analizMetni(t.analiz)) fark.push({ anahtar, ad: "Otomatik analiz", eski, yeni: analizMetni(t.analiz) });
    } else if (p.length === 2 && alan === "analiz_araligi") {
      const n = Number(deger);
      if (!Number.isInteger(n) || n < 1 || n > 14) throw new TakvimHatasi("Analiz aralığı 1 ile 14 gün arasında bir sayıdır.");
      const eski = analizMetni(t.analiz);
      t.analiz = { saat: t.analiz?.saat ?? "09:30", gun_araligi: n };
      if (eski !== analizMetni(t.analiz)) fark.push({ anahtar, ad: "Otomatik analiz", eski, yeni: analizMetni(t.analiz) });
    } else if (p.length === 2) {
      gunGecerli(alan);
      const ad = `Üretim saatleri (${gunAdi(alan)})`;
      const eski = t.gunler[alan] ? listeMetni(t.gunler[alan]) : `her zamanki (${listeMetni(TARIH.test(alan) ? gununListesiOku(t, alan) : t.gunluk)})`;
      const onceki = t.gunler[alan];
      if (deger === "varsayilan") delete t.gunler[alan];
      else t.gunler[alan] = saatlerle(saatListesi(deger, "Üretim saatleri"), onceki ?? (TARIH.test(alan) ? gununListesiOku(t, alan) : t.gunluk));
      const yeni = t.gunler[alan] ? listeMetni(t.gunler[alan]) : `her zamanki (${listeMetni(TARIH.test(alan) ? gununListesiOku(t, alan) : t.gunluk)})`;
      if (eski === yeni) continue;
      const f: TakvimFarki = { anahtar, ad, eski, yeni };
      if (alan === bugun && t.gunler[alan]) {
        const gecen = t.gunler[alan].filter((s) => s.saat <= anSaat(an) && !onceki?.some((o) => o.saat === s.saat)).map((s) => s.saat);
        if (gecen.length) f.uyari = `Bugün ${gecen.join(", ")} geçti; o saatte üretim yapılmaz.`;
      }
      fark.push(f);
    } else if (p.length >= 4) {
      gunGecerli(alan);
      const saat = p[2];
      const ozellik = p.slice(3).join(".");
      const s = gununListesi(alan).find((x) => x.saat === saat);
      if (!s) throw new TakvimHatasi(`${gunAdi(alan)} ${saat}'te üretim yok; önce saati ekleyin (uretim.${alan}=...).`);
      const ad = `${gunAdi(alan)} ${saat} videosu: ${ozellik === "not" ? "Not" : adlar.ayar(ozellik)}`;
      if (ozellik === "not") {
        const eski = s.not ?? "—";
        if (["yok", ""].includes(deger.trim())) delete s.not;
        else s.not = deger.trim().slice(0, 300);
        if (eski !== (s.not ?? "—")) fark.push({ anahtar, ad, eski, yeni: s.not ?? "—" });
        continue;
      }
      const eski = s.ayarlar?.[ozellik] !== undefined ? adlar.deger(ozellik, s.ayarlar[ozellik]) : "genel ayar";
      if (deger === "varsayilan") {
        if (s.ayarlar) delete s.ayarlar[ozellik];
        if (s.ayarlar && !Object.keys(s.ayarlar).length) delete s.ayarlar;
      } else {
        s.ayarlar = { ...s.ayarlar, [ozellik]: deger };
        saatAyariDenetle(s.ayarlar);
      }
      const yeni = s.ayarlar?.[ozellik] !== undefined ? adlar.deger(ozellik, s.ayarlar[ozellik]) : "genel ayar";
      if (eski !== yeni) fark.push({ anahtar, ad, eski, yeni });
    } else {
      throw new TakvimHatasi(`"${anahtar}" anlaşılamadı; örnekler: uretim.bugun=13:00,18:00 · uretim.bugun.13:00.seslendir.varsayilan_ses=ava`);
    }
  }
  // Geçmiş tarihler takvimde tutulmaz.
  for (const gun of Object.keys(t.gunler)) if (TARIH.test(gun) && gun < bugun) delete t.gunler[gun];
  if (fark.length && !t.etkin && !fark.some((f) => f.anahtar === "uretim.otomatik")) {
    fark[fark.length - 1].uyari = [fark.at(-1)!.uyari, "Otomatik üretim kapalı; açılmadıkça bu saatlerde üretim yapılmaz."].filter(Boolean).join(" ");
  }
  return { takvim: t, fark };
}

/** Bir tarihin şu an geçerli saatleri (o tarihin kendi listesi hariç). */
function gununListesiOku(t: UretimTakvimi, gun: string): UretimSaati[] {
  const [y, a, g] = gun.split("-").map(Number);
  const { [gun]: _, ...digerleri } = t.gunler;
  return gununSaatleri({ ...t, gunler: digerleri }, new Date(y, a - 1, g));
}

/** Paylaşım takvimine uygular; girdiyi değiştirmez. */
export function yayinUygula(takvim: YayinTakvimi, secimler: [string, string][]): { takvim: YayinTakvimi; fark: TakvimFarki[] } {
  const t = structuredClone(takvim);
  const fark: TakvimFarki[] = [];
  for (const [anahtar, deger] of secimler) {
    const p = anahtar.split(".");
    if (p.length !== 2) throw new TakvimHatasi(`"${anahtar}" anlaşılamadı; örnek: yayin.her_gun=18:30 · yayin.cumartesi=12:00,20:00`);
    if (p[1] === "otomatik") {
      const yeni = acikMi(deger, "Otomatik paylaşım");
      if (yeni !== t.etkin) {
        fark.push({
          anahtar, ad: "Otomatik paylaşım", eski: acikKapali(t.etkin), yeni: acikKapali(yeni),
          uyari: yeni ? "Onaylanan video hemen değil, sıradaki paylaşım saatinde paylaşılır." : "Onaylanan video hemen paylaşılır.",
        });
      }
      t.etkin = yeni;
      continue;
    }
    const [ad, gunler] = GUN_KUMELERI[p[1]] ?? (SIRALI_HAFTA.includes(p[1] as Gun) ? [GUN_ADI[p[1] as Gun], [p[1] as Gun]] : []);
    if (!gunler) throw new TakvimHatasi(`"${p[1]}" gün değil; her_gun, hafta_ici, hafta_sonu veya pazartesi … pazar yazılır.`);
    const saatler = saatListesi(deger, "Paylaşım saatleri");
    const eskiler = new Set(gunler.map((g) => listeMetni(t.gunler[g])));
    const eski = eskiler.size === 1 ? [...eskiler][0] : "güne göre farklı";
    for (const g of gunler) t.gunler[g] = [...saatler];
    if (eski !== listeMetni(saatler)) fark.push({ anahtar, ad: `Paylaşım saatleri (${ad})`, eski, yeni: listeMetni(saatler) });
  }
  if (t.etkin && !SIRALI_HAFTA.some((g) => t.gunler[g].length)) {
    throw new TakvimHatasi("Otomatik paylaşımı açmak için en az bir gün ve saat gerekir.");
  }
  return { takvim: t, fark };
}

/** `ajans ayarlar` için takvimlerin okunur hâli. */
export function takvimOzeti(u: UretimTakvimi, y: YayinTakvimi, an: Date) {
  const bugun = yerelTarih(an);
  return {
    uretim: {
      otomatik: acikKapali(u.etkin),
      her_gun: listeMetni(u.gunluk),
      bugun: listeMetni(gununSaatleri(u, an)),
      ozel_gunler: Object.fromEntries(
        Object.entries(u.gunler)
          .filter(([g]) => !TARIH.test(g) || g >= bugun)
          .map(([g, l]) => [g, l.map((s) => [s.saat, s.ayarlar && Object.entries(s.ayarlar).map(([k, v]) => `${k}=${v}`).join(" "), s.not && `not: ${s.not}`].filter(Boolean).join(" · "))]),
      ),
      analiz: analizMetni(u.analiz),
    },
    yayin: { otomatik: acikKapali(y.etkin), gunler: Object.fromEntries(SIRALI_HAFTA.map((g) => [g, listeMetni(y.gunler[g])])) },
    anahtarlar: [
      "uretim.otomatik=acik|kapali",
      "uretim.her_gun=09:00,14:30,20:00 | yok",
      "uretim.<bugun|yarin|YYYY-AA-GG|pazartesi…pazar>=10:00,13:00 | yok | varsayilan",
      "uretim.<gün>.<SS:DD>.<ayar>=<değer> | varsayilan   (yalnızca o saatteki videoya; <ayar> yukarıdaki listeden)",
      "uretim.<gün>.<SS:DD>.not=<metin> | yok",
      "uretim.analiz=09:30 | yok", "uretim.analiz_araligi=2",
      "yayin.otomatik=acik|kapali", "yayin.<her_gun|hafta_ici|hafta_sonu|pazartesi…pazar>=18:30,21:00 | yok",
    ],
  };
}
