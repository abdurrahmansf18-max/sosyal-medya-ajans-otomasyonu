import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GET } from "../src/app/api/ayarlar/route";
import { temizlikOzeti } from "../src/lib/temizlik";
import { ortamKur } from "./yardimci";

const AN = new Date("2027-02-01T09:00:00Z");

describe("Disk temizliği özeti", () => {
  it("paylaşılmış veya reddedilmiş, kararı 30 günden eski videoların sahne klipleri sayılır; son video ve kapak sayılmaz", async () => {
    const o = ortamKur();
    const kayitlar = [
      { id: "2026-12-19-1", durum: "yayinlandi", karar: "2026-12-20T10:00:00Z", yayin: "2026-12-20T11:00:00Z" },
      { id: "2026-12-19-2", durum: "reddedildi", karar: "2026-12-20T10:00:00Z" },
      { id: "2026-12-19-3", durum: "yayinlandi", karar: "2026-12-20T10:00:00Z", yayin: "2027-01-25T10:00:00Z" },
      { id: "2026-12-19-4", durum: "onaylandi", karar: "2026-12-20T10:00:00Z" },
    ];
    for (const k of kayitlar) {
      const klasor = join(o.dizin, "veri/calistirmalar", k.id);
      mkdirSync(join(klasor, "sahneler"), { recursive: true });
      writeFileSync(join(klasor, "sahneler/sahne-1.mp4"), Buffer.alloc(1000));
      writeFileSync(join(klasor, "sahneler/kapak.jpg"), Buffer.alloc(100));
      writeFileSync(join(klasor, "sahneler/sahne-1.json"), "{}");
      writeFileSync(join(klasor, "son-video.mp4"), Buffer.alloc(5000));
    }
    writeFileSync(
      o.listeYolu,
      JSON.stringify({
        videolar: kayitlar.map((k) => ({
          video_id: `v-${k.id}`,
          calistirma_klasoru: `veri/calistirmalar/${k.id}`,
          video_dosyasi: "son-video.mp4",
          kapak_dosyasi: "sahneler/kapak.jpg",
          baslik: "B",
          aciklama_metni: "A",
          etiketler: [],
          durum: k.durum,
          olusturma_zamani: "2026-12-19T10:00:00Z",
          karar: { karar_veren: "kullanici", zaman: k.karar },
          ...(k.yayin ? { yayin: { medya_id: "1", zaman: k.yayin } } : {}),
        })),
      }),
    );
    expect(await temizlikOzeti(AN)).toEqual({ gun: 30, video: 2, bayt: 2000 });
  });

  it("GET /api/ayarlar seçenekleri ve özeti verir; varsayılan seçim yok (saklanır)", async () => {
    ortamKur();
    const g = (await (await GET()).json()) as any;
    expect(g.secenekler.temizlik_ara_dosyalar).toEqual(["sakla", "sil"]);
    expect(g.temizlik).toMatchObject({ gun: 30 });
    expect(g.ayarlar.temizlik).toBeUndefined();
  });
});
