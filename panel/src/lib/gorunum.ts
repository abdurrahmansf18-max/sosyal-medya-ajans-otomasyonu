/**
 * Panelin görünümü: tasarım, renk paleti, mod ve ışıltı. Seçim tarayıcının çerezlerinde durur
 * (ayarlar.json'a yazılmaz): her cihaz kendi görünümünü seçer, sayfa daha sunucuda doğru renklerle basılır.
 */
export type Gorunum = "gozlemevi" | "sahne";
export type Tema = "dark" | "light";
/** "otomatik": cihazın koyu/aydınlık ayarını izler. */
export type Mod = Tema | "otomatik";
export type Isilti = "kapali" | "hafif" | "guclu";

export interface Palet {
  deger: string;
  ad: string;
  /** Telefonda tarayıcı çubuğunun rengi: [koyu, aydınlık]. paletler.css'teki --z ile aynıdır (test denetler). */
  zemin: [string, string];
}

/** Her tasarımın ilk paleti varsayılandır. Renkler src/app/paletler.css'tedir. */
export const GORUNUMLER: { deger: Gorunum; ad: string; aciklama: string; paletler: Palet[] }[] = [
  {
    deger: "gozlemevi",
    ad: "Gözlemevi",
    aciklama: "Üstte menü, ortada kapaklar, yıldızlı zemin",
    paletler: [
      { deger: "nebula", ad: "Nebula", zemin: ["#1c1124", "#f4edf9"] },
      { deger: "kutup", ad: "Kutup Işığı", zemin: ["#071c1e", "#e3f4ef"] },
      { deger: "gunes", ad: "Güneş", zemin: ["#210f0b", "#ffefdf"] },
      { deger: "neptun", ad: "Neptün", zemin: ["#04202b", "#def2fa"] },
    ],
  },
  {
    deger: "sahne",
    ad: "Sahne",
    aciklama: "Solda menü, sinema gibi büyük görüntü, cam kartlar",
    paletler: [
      { deger: "magma", ad: "Magma", zemin: ["#0e0709", "#fff0ea"] },
      { deger: "elektrik", ad: "Elektrik", zemin: ["#05080c", "#e7f4fb"] },
      { deger: "zumrut", ad: "Zümrüt", zemin: ["#040e09", "#e4f5ea"] },
      { deger: "altin", ad: "Altın", zemin: ["#0d0b08", "#f6efdd"] },
    ],
  },
];
export const MODLAR: { deger: Mod; ad: string }[] = [
  { deger: "dark", ad: "Koyu" },
  { deger: "light", ad: "Aydınlık" },
  { deger: "otomatik", ad: "Otomatik" },
];
export const ISILTILAR: { deger: Isilti; ad: string }[] = [
  { deger: "kapali", ad: "Kapalı" },
  { deger: "hafif", ad: "Hafif" },
  { deger: "guclu", ad: "Güçlü" },
];

export interface Secim {
  gorunum: Gorunum;
  /** Her tasarım kendi paletini hatırlar. */
  paletler: Record<Gorunum, string>;
  mod: Mod;
  isilti: Isilti;
}

const CEREZ = "bilim-ajansi";
const bul = <T extends { deger: string }>(liste: T[], deger: string | undefined): T | undefined => liste.find((x) => x.deger === deger);
export const tasarim = (g: Gorunum) => bul(GORUNUMLER, g)!;

/** Çerezleri doğrular; seçim yoksa veya tanınmıyorsa Gözlemevi · Nebula · koyu · güçlü ışıltı. */
export function secimCoz(cerez: (ad: string) => string | undefined): Secim {
  const palet = (g: Gorunum) => (bul(tasarim(g).paletler, cerez(`${CEREZ}-palet-${g}`)) ?? tasarim(g).paletler[0]).deger;
  return {
    gorunum: bul(GORUNUMLER, cerez(`${CEREZ}-gorunum`))?.deger ?? "gozlemevi",
    paletler: { gozlemevi: palet("gozlemevi"), sahne: palet("sahne") },
    mod: bul(MODLAR, cerez(`${CEREZ}-tema`))?.deger ?? "dark",
    isilti: bul(ISILTILAR, cerez(`${CEREZ}-isilti`))?.deger ?? "guclu",
  };
}

/** Seçimin çerez karşılığı: [ad, değer]. */
export const secimCerezleri = (s: Secim): [string, string][] => [
  [`${CEREZ}-gorunum`, s.gorunum],
  [`${CEREZ}-palet-gozlemevi`, s.paletler.gozlemevi],
  [`${CEREZ}-palet-sahne`, s.paletler.sahne],
  [`${CEREZ}-tema`, s.mod],
  [`${CEREZ}-isilti`, s.isilti],
];

/** Bir tasarım ve paletin sınıfları; <html>'de ve Ayarlar'daki önizlemelerde kullanılır. */
export const paletSinifi = (g: Gorunum, palet: string, tema: Tema) => `palet ${g} p-${palet}${tema === "dark" ? " dark" : ""}`;

/** <html> sınıfları. Otomatik modda koyu sınıfını sayfa çizilmeden OTOMATIK_MOD_KODU ekler. */
export const kokSinifi = (s: Secim, tema: Tema = s.mod === "dark" ? "dark" : "light") =>
  `${paletSinifi(s.gorunum, s.paletler[s.gorunum], tema)} isilti-${s.isilti}`;

export const OTOMATIK_MOD_KODU = `if(matchMedia("(prefers-color-scheme: dark)").matches)document.documentElement.classList.add("dark")`;

export function zeminRengi(s: Secim, tema: Tema): string {
  return bul(tasarim(s.gorunum).paletler, s.paletler[s.gorunum])!.zemin[tema === "dark" ? 0 : 1];
}
