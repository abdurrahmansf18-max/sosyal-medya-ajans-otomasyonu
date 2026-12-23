import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { araDosyalariTemizle, boyutMetni, silinebilecekler } from "../src/temizlik.js";

const AN = new Date("2027-02-01T09:00:00Z");
const ESKI = "2026-12-20T10:00:00Z"; // 43 gün önce
const YENI = "2027-01-20T10:00:00Z"; // 12 gün önce

/** Her video için bir çalıştırma klasörü: üç sahne dosyası, son video, sahne kodu ve sonucu. */
function kur(secim?: "sakla" | "sil") {
  const kok = mkdtempSync(join(tmpdir(), "temizlik-"));
  const veri = join(kok, "veri");
  const videolar = [
    { id: "2026-12-19-1", durum: "yayinlandi", karar: ESKI, yayin: ESKI },
    { id: "2026-12-19-2", durum: "reddedildi", karar: ESKI },
    { id: "2026-12-19-3", durum: "yayinlandi", karar: ESKI, yayin: YENI }, // yayını yeni
    { id: "2026-12-19-4", durum: "onaylandi", karar: ESKI }, // paylaşılmadı
    { id: "2026-12-19-5", durum: "yayin_hatasi", karar: ESKI },
    { id: "2026-12-19-6", durum: "bekliyor" },
  ];
  for (const v of videolar) {
    const k = join(veri, "calistirmalar", v.id);
    mkdirSync(join(k, "sahneler"), { recursive: true });
    writeFileSync(join(k, "sahneler", "sahne-1.mp4"), Buffer.alloc(1000));
    writeFileSync(join(k, "sahneler", "sahne-2.png"), Buffer.alloc(500));
    writeFileSync(join(k, "sahneler", "kapak.jpg"), Buffer.alloc(50));
    writeFileSync(join(k, "sahneler", "sahne-1.json"), "{}");
    writeFileSync(join(k, "sahneler", "sahne-3.js"), "//");
    writeFileSync(join(k, "son-video.mp4"), Buffer.alloc(2000));
  }
  writeFileSync(
    join(veri, "onay-listesi.json"),
    JSON.stringify({
      videolar: videolar.map((v) => ({
        video_id: `v-${v.id}`,
        calistirma_klasoru: `veri/calistirmalar/${v.id}`,
        video_dosyasi: "son-video.mp4",
        kapak_dosyasi: "sahneler/kapak.jpg",
        durum: v.durum,
        ...(v.karar ? { karar: { karar_veren: "kullanici", zaman: v.karar } } : {}),
        ...(v.yayin ? { yayin: { medya_id: "1", zaman: v.yayin } } : {}),
      })),
    }),
  );
  writeFileSync(join(kok, "ayarlar.json"), JSON.stringify(secim ? { temizlik: { ara_dosyalar: secim } } : {}));
  return { kok, veri, y: { kok, veri, ayarlar: join(kok, "ayarlar.json") } };
}

describe("Disk temizliği", () => {
  it("yalnızca paylaşılmış veya reddedilmiş, kararı 30 günden eski videoların sahne video ve görselleri silinebilir", async () => {
    const { y } = kur();
    const d = await silinebilecekler(y, AN);
    expect(d.map((x) => [x.video_id, x.yol.split("/").slice(-2).join("/"), x.bayt])).toEqual([
      ["v-2026-12-19-1", "sahneler/sahne-1.mp4", 1000],
      ["v-2026-12-19-1", "sahneler/sahne-2.png", 500],
      ["v-2026-12-19-2", "sahneler/sahne-1.mp4", 1000],
      ["v-2026-12-19-2", "sahneler/sahne-2.png", 500],
    ]);
  });

  it("seçim yoksa veya sakla ise hiçbir şey silinmez", async () => {
    for (const secim of [undefined, "sakla"] as const) {
      const { veri, y } = kur(secim);
      expect(await araDosyalariTemizle(y, AN)).toBeUndefined();
      expect(readdirSync(join(veri, "calistirmalar", "2026-12-19-1", "sahneler"))).toHaveLength(5);
    }
  });

  it("sil seçiliyse siler; son video, kapak, sahne kodu ve sonuç dosyası kalır", async () => {
    const { veri, y } = kur("sil");
    expect(await araDosyalariTemizle(y, AN)).toEqual({ video: 2, dosya: 4, bayt: 3000 });
    const k = join(veri, "calistirmalar", "2026-12-19-1");
    expect(readdirSync(join(k, "sahneler")).sort()).toEqual(["kapak.jpg", "sahne-1.json", "sahne-3.js"]);
    expect(existsSync(join(k, "son-video.mp4"))).toBe(true);
    for (const id of ["2026-12-19-3", "2026-12-19-4", "2026-12-19-5", "2026-12-19-6"]) {
      expect(readdirSync(join(veri, "calistirmalar", id, "sahneler"))).toHaveLength(5);
    }
    expect(await araDosyalariTemizle(y, AN)).toEqual({ video: 0, dosya: 0, bayt: 0 });
  });

  it("çalıştırma klasörünün dışını gösteren kayda dokunmaz; onay listesi yoksa boş", async () => {
    const { veri, y } = kur("sil");
    writeFileSync(
      join(veri, "onay-listesi.json"),
      JSON.stringify({ videolar: [{ video_id: "v-x", calistirma_klasoru: "veri/../veri/calistirmalar/../../", video_dosyasi: "a.mp4", durum: "reddedildi", karar: { karar_veren: "k", zaman: ESKI } }] }),
    );
    expect(await silinebilecekler(y, AN)).toEqual([]);
    expect(await silinebilecekler({ ...y, veri: join(y.kok, "yok") }, AN)).toEqual([]);
  });

  it("boyut metni", () => {
    expect(boyutMetni(512)).toBe("512 bayt");
    expect(boyutMetni(1536)).toBe("1,5 KB");
    expect(boyutMetni(3 * 1024 ** 3)).toBe("3 GB");
  });
});
