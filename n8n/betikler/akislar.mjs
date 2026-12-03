// n8n akış dosyaları için yardımcı (n8n konteynerinde çalışır; n8n/akis.sh çağırır).
//   node akislar.mjs duzenle <ham_klasor> <hedef_klasor>  dışa aktarılan akışları depo biçimine getirir
//   node akislar.mjs etkinler <klasor>                    "active": true olan akışların kimliklerini yazar
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Depoda tutulan alanlar; tarih, sürüm ve paylaşım bilgisi gibi her dışa aktarmada değişen alanlar atılır.
const ALANLAR = ["id", "name", "description", "active", "nodes", "connections", "settings"];

const jsonlar = (klasor) => readdirSync(klasor).filter((a) => a.endsWith(".json"));
const oku = (dosya) => JSON.parse(readFileSync(dosya, "utf8"));
// UretimVeKurgu -> uretim-ve-kurgu.json
const dosyaAdi = (id) => id.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase() + ".json";

const [komut, a, b] = process.argv.slice(2);
if (komut === "duzenle") {
  mkdirSync(b, { recursive: true });
  for (const ad of jsonlar(a)) {
    const akis = oku(join(a, ad));
    const temiz = Object.fromEntries(ALANLAR.filter((k) => k in akis).map((k) => [k, akis[k]]));
    temiz.active = Boolean(temiz.active);
    writeFileSync(join(b, dosyaAdi(akis.id)), JSON.stringify(temiz, null, 2) + "\n");
    console.log(`${dosyaAdi(akis.id)}  (${akis.name}${temiz.active ? ", etkin" : ""})`);
  }
} else if (komut === "etkinler") {
  for (const ad of jsonlar(a)) {
    const akis = oku(join(a, ad));
    if (akis.active) console.log(akis.id);
  }
} else {
  console.error("Kullanım: node akislar.mjs duzenle <ham> <hedef> | etkinler <klasor>");
  process.exit(1);
}
