import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { Calistirici } from "./calistirici.js";
import { Dogrulayici } from "./sema.js";
import { Sohbetler } from "./sohbet.js";
import { sunucuKur } from "./sunucu.js";
import { yapilandirmaOku } from "./yapilandirma.js";

const y = yapilandirmaOku();
const dogrulayici = new Dogrulayici(join(y.sozlesmeKlasoru, "semalar"));
const calistirici = new Calistirici(y, dogrulayici);

await mkdir(calistirici.calistirmalarKlasoru, { recursive: true });
const kapatilan = await calistirici.kurtar();
if (kapatilan.length > 0) console.warn(`Yarım kalan çalıştırmalar hata olarak kapatıldı: ${kapatilan.join(", ")}`);

// Sohbet, içerik çalıştırmasından önce de açılabilir; hafıza dosyaları o ana kadar hazır olmalıdır.
try {
  const { tasinan, arsivlenen } = await calistirici.yardimci.hafizaHazirla();
  if (tasinan.length > 0) console.log(`Yaşayan hafıza taşındı: ${tasinan.join(", ")} (öncesinin kopyası veri/hafiza/eski/)`);
  if (arsivlenen.length > 0) console.log(`Kapanmış eski hafıza kayıtları arşive taşındı: ${arsivlenen.join(", ")} (veri/hafiza/arsiv/)`);
} catch (hata) {
  console.warn(`Yaşayan hafıza hazırlanamadı: ${(hata as Error).message}`);
}

const sohbetler = new Sohbetler(y, dogrulayici);
const kesilen = await sohbetler.kurtar();
if (kesilen.length > 0) console.warn(`Yarım kalan sohbet yanıtları kapatıldı: ${kesilen.join(", ")}`);

const app = sunucuKur(calistirici, dogrulayici, sohbetler);
await app.listen({ host: "0.0.0.0", port: y.port });
console.log(`Çalıştırıcı hazır: port ${y.port}, model ${y.claudeModeli}, izin modu ${y.izinModu}, izin dosyası ${y.izinDosyasi}`);

let kapaniyor = false;
for (const sinyal of ["SIGTERM", "SIGINT"] as const) {
  process.on(sinyal, async () => {
    if (kapaniyor) return;
    kapaniyor = true;
    sohbetler.durdur();
    await calistirici.durdur();
    await app.close();
    process.exit(0);
  });
}
