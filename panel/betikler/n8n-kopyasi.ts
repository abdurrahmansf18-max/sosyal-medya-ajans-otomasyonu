/**
 * n8n/akislar/*.json → src/lib/n8n-akislari.json: Canlı Akış'ın n8n görünümü n8n'e ulaşamadığında
 * (anahtar yok, n8n kapalı, örnek akış) akışların depodaki kopyasını çizer. Akış değişince çalıştırın:
 *   node betikler/n8n-kopyasi.ts
 * test/n8n-canli.test.ts kopyanın depodaki akışlarla aynı olduğunu denetler.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cizimiKur } from "../src/lib/n8nCanli.ts";

const KLASOR = join(import.meta.dirname, "../../n8n/akislar");
const cizimler = readdirSync(KLASOR)
  .filter((d) => d.endsWith(".json"))
  .sort()
  .map((d) => cizimiKur(JSON.parse(readFileSync(join(KLASOR, d), "utf8"))))
  .filter((c) => c.akis);
writeFileSync(join(import.meta.dirname, "../src/lib/n8n-akislari.json"), JSON.stringify(cizimler) + "\n");
console.log(`${cizimler.length} akış yazıldı: ${cizimler.map((c) => c.akis).join(", ")}`);
