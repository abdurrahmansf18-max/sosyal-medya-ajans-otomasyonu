import { readFileSync } from "node:fs";

export type Mod = "gercek" | "sahte";

/**
 * Mod ayarlar.json → instagram.yayin_modu değerinden gelir. Dosya önbelleğe alınmaz:
 * her işte ve her /saglik isteğinde yeniden okunur. Okunamazsa güvenli varsayılan: sahte.
 */
export function modOku(ayarlarDosyasi: string): Mod {
  try {
    const deger = JSON.parse(readFileSync(ayarlarDosyasi, "utf8"))?.instagram?.yayin_modu;
    return deger === "gercek" ? "gercek" : "sahte";
  } catch {
    return "sahte";
  }
}
