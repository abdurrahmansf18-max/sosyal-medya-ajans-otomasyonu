/**
 * Panelin görünümü ve teması. Seçim tarayıcının çerezinde durur (ayarlar.json'a yazılmaz): her cihaz
 * kendi görünümünü seçer, sayfa da daha sunucuda doğru renklerle basılır.
 */
export type Gorunum = "gozlemevi" | "klasik";
export type Tema = "dark" | "light";

export const GORUNUM_CEREZI = "bilim-ajansi-gorunum";
export const TEMA_CEREZI = "bilim-ajansi-tema";

export const GORUNUMLER: { deger: Gorunum; ad: string; aciklama: string }[] = [
  { deger: "gozlemevi", ad: "Gözlemevi", aciklama: "Mor ve şeftali renkler, üst menü" },
  { deger: "klasik", ad: "Klasik", aciklama: "Lacivert ve sarı renkler, sol menü" },
];

/** Çerez değerini doğrular; seçim yoksa veya tanınmıyorsa Gözlemevi · koyu. */
export function gorunumCoz(gorunum?: string, tema?: string): { gorunum: Gorunum; tema: Tema } {
  return {
    gorunum: gorunum === "klasik" ? "klasik" : "gozlemevi",
    tema: tema === "light" ? "light" : "dark",
  };
}

/** <html> sınıfları (globals.css bu sınıflara göre renk verir). */
export function kokSinifi({ gorunum, tema }: { gorunum: Gorunum; tema: Tema }): string {
  return tema === "dark" ? `${gorunum} dark` : gorunum;
}

/** Telefonda tarayıcı çubuğunun rengi; globals.css'teki --bg-app ile aynı olmalı. */
export function zeminRengi({ gorunum, tema }: { gorunum: Gorunum; tema: Tema }): string {
  if (gorunum === "klasik") return tema === "dark" ? "#090d16" : "#f4f6fa";
  return tema === "dark" ? "#1c1124" : "#f4edf9";
}
