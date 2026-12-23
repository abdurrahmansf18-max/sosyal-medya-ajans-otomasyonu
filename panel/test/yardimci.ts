import { type ChildProcess, spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const SOZLESME = process.env.SOZLESME_KLASORU || "/app/sozlesme";
export const PANEL = join(dirname(fileURLToPath(import.meta.url)), "..");
export const ornek = (ad: string) => JSON.parse(readFileSync(join(SOZLESME, "ornekler", ad), "utf8"));

/**
 * Geçici çalışma dizini: issue'daki test verisi (örnek onay listesi, 2026-12-04-1 ve panel/ornek-veri
 * çalıştırmaları, örnek ayarlar). Panel kütüphanesi ortam değişkenleriyle buraya yönlendirilir.
 */
export function ortamKur(orkestrator = "http://127.0.0.1:9") {
  const dizin = mkdtempSync(join(tmpdir(), "panel-"));
  mkdirSync(join(dizin, "veri/calistirmalar"), { recursive: true });
  cpSync(join(SOZLESME, "ornekler/onay-listesi.json"), join(dizin, "veri/onay-listesi.json"));
  cpSync(join(SOZLESME, "ornekler/calistirma/2026-12-04-1"), join(dizin, "veri/calistirmalar/2026-12-04-1"), { recursive: true });
  cpSync(join(PANEL, "ornek-veri/calistirmalar"), join(dizin, "veri/calistirmalar"), { recursive: true });
  const ayarlar = ornek("ayarlar.json");
  ayarlar.servisler.orkestrator = orkestrator;
  const ayarYolu = join(dizin, "veri/ayarlar.test.json");
  writeFileSync(ayarYolu, JSON.stringify(ayarlar, null, 2) + "\n");
  process.env.CALISMA_DIZINI = dizin;
  process.env.AYARLAR_DOSYASI = ayarYolu;
  process.env.SOZLESME_KLASORU = SOZLESME;
  process.env.CALISTIRICI_ZAMAN_ASIMI_MS = "1500";
  return {
    dizin,
    ayarYolu,
    listeYolu: join(dizin, "veri/onay-listesi.json"),
    liste: () => JSON.parse(readFileSync(join(dizin, "veri/onay-listesi.json"), "utf8")),
    ayarlariYonlendir(adres: string) {
      const a = JSON.parse(readFileSync(ayarYolu, "utf8"));
      a.servisler.orkestrator = adres;
      writeFileSync(ayarYolu, JSON.stringify(a, null, 2) + "\n");
    },
  };
}

/** Sahte çalıştırıcıyı ayrı süreçte, rastgele portta başlatır. */
export async function sahteCalistiriciBaslat(veri: string, ortam: Record<string, string> = {}): Promise<{ adres: string; kayit: string; durdur: () => void; surec: ChildProcess }> {
  const kayit = join(veri, "sahte-calistirici/istekler.jsonl");
  const surec = spawn(process.execPath, [join(PANEL, "sahte-calistirici/sunucu.ts")], {
    env: { ...process.env, SAHTE_PORT: "0", VERI_KLASORU: veri, SOZLESME_KLASORU: SOZLESME, ISTEK_KAYDI: kayit, SAHTE_OLAY_SN: "0.2", ...ortam },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const port = await new Promise<number>((tamam, hata) => {
    const t = setTimeout(() => hata(new Error("sahte çalıştırıcı başlamadı")), 10_000);
    surec.stdout!.on("data", (d: Buffer) => {
      const m = /dinliyor :(\d+)/.exec(d.toString());
      if (m) {
        clearTimeout(t);
        tamam(Number(m[1]));
      }
    });
  });
  return { adres: `http://127.0.0.1:${port}`, kayit, surec, durdur: () => surec.kill() };
}

/** SSE akışını bitene (veya süre dolana) kadar okur; olay JSON'larını döner. */
export async function sseOku(akis: ReadableStream<Uint8Array>, sureMs = 5000): Promise<any[]> {
  const olaylar: any[] = [];
  const okuyucu = akis.getReader();
  const coz = new TextDecoder();
  let artik = "";
  const bitis = Date.now() + sureMs;
  while (Date.now() < bitis) {
    const r = await Promise.race([okuyucu.read(), new Promise<{ done: true; value: undefined }>((t) => setTimeout(() => t({ done: true, value: undefined }), bitis - Date.now()))]);
    if (r.done) break;
    artik += coz.decode(r.value, { stream: true });
    let i: number;
    while ((i = artik.indexOf("\n\n")) >= 0) {
      const mesaj = artik.slice(0, i);
      artik = artik.slice(i + 2);
      if (mesaj.startsWith("data: ")) olaylar.push(JSON.parse(mesaj.slice(6)));
    }
  }
  await okuyucu.cancel().catch(() => {});
  return olaylar;
}
