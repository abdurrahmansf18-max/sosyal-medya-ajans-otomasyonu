// Panelin test verisini kurar (issue #7 → "Kabul ölçütleri ve testler"). Panel konteynerinde çalışır:
//   docker compose run --rm --no-deps panel npm run --prefix /opt/panel test-verisi
// - sozlesme/ornekler/onay-listesi.json        → veri/onay-listesi.json
// - sozlesme/ornekler/calistirma/2026-12-04-1/ → veri/calistirmalar/2026-12-04-1/
// - panel/ornek-veri/calistirmalar/*           → veri/calistirmalar/ (calisiyor, hata, yayin, analiz)
// - sozlesme/ornekler/ayarlar.json (+ servisler.orkestrator = sahte çalıştırıcı) → veri/ayarlar.test.json
// Var olan veri/calistirmalar ve veri/onay-listesi.json silinmez; veri/yedek/<zaman>/ altına taşınır.
import { cp, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const VERI = process.env.VERI_KLASORU || "/app/veri";
const SOZLESME = process.env.SOZLESME_KLASORU || "/app/sozlesme";
const ORNEK = join(dirname(fileURLToPath(import.meta.url)), "..", "ornek-veri");
const SAHTE = process.env.SAHTE_CALISTIRICI || "http://sahte-calistirici:8000";
const var_mi = (y) => stat(y).then(() => true, () => false);

const yedek = join(VERI, "yedek", new Date().toISOString().replace(/[:.]/g, "-"));
for (const ad of ["calistirmalar", "onay-listesi.json", "sahte-calistirici"]) {
  if (await var_mi(join(VERI, ad))) {
    await mkdir(yedek, { recursive: true });
    await rename(join(VERI, ad), join(yedek, ad));
    console.log(`yedeklendi: veri/${ad} → ${yedek.replace(VERI, "veri")}/${ad}`);
  }
}
await rm(join(VERI, "onay-listesi.kilit"), { recursive: true, force: true });
await mkdir(join(VERI, "calistirmalar"), { recursive: true });
await cp(join(SOZLESME, "ornekler/onay-listesi.json"), join(VERI, "onay-listesi.json"));
await cp(join(SOZLESME, "ornekler/calistirma/2026-12-04-1"), join(VERI, "calistirmalar/2026-12-04-1"), { recursive: true });
await cp(join(ORNEK, "calistirmalar"), join(VERI, "calistirmalar"), { recursive: true });
const ayarlar = JSON.parse(await readFile(join(SOZLESME, "ornekler/ayarlar.json"), "utf8"));
ayarlar.servisler.orkestrator = SAHTE;
await writeFile(join(VERI, "ayarlar.test.json"), JSON.stringify(ayarlar, null, 2) + "\n");
console.log("test verisi kuruldu: veri/onay-listesi.json, veri/calistirmalar/ (5 çalıştırma), veri/ayarlar.test.json (orkestrator → " + SAHTE + ")");
