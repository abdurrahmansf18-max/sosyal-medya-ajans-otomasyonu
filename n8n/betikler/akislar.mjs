// n8n akış dosyaları için yardımcı (n8n konteynerinde çalışır; n8n/akis.sh çağırır).
//   node akislar.mjs duzenle <ham_klasor> <hedef_klasor>  dışa aktarılan akışları depo biçimine getirir
//   node akislar.mjs etkinler <klasor>                    "active": true olan akışların kimliklerini yazar
//   node akislar.mjs denetle <klasor>                     HTTP kutularının yanıtı JSON olarak okuduğunu denetler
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
    if (akis.isArchived) continue; // arşivlenmiş (silinmiş sayılan) akışlar depoya yazılmaz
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
} else if (komut === "denetle") {
  // HTTP kutusu varsayılan "otomatik algıla" biçiminde JSON yanıtın kodlamasını tahmin eder ve Türkçe
  // UTF-8 metni bozabilir (ör. "dişli" -> "di艧li"); bu yüzden her HTTP kutusunda yanıt biçimi "json" olmalı.
  const hatalar = [];
  for (const ad of jsonlar(a)) {
    for (const k of oku(join(a, ad)).nodes ?? []) {
      if (k.type === "n8n-nodes-base.httpRequest" && k.parameters?.options?.response?.response?.responseFormat !== "json") {
        hatalar.push(`${ad}: "${k.name}" kutusunda Options → Response → Response Format "JSON" değil`);
      }
    }
  }
  for (const h of hatalar) console.error(h);
  if (hatalar.length) process.exit(1);
  console.log("HTTP kutuları tamam (yanıt biçimi JSON).");
} else {
  console.error("Kullanım: node akislar.mjs duzenle <ham> <hedef> | etkinler <klasor> | denetle <klasor>");
  process.exit(1);
}
