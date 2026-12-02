import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { videoYaniti } from "../src/lib/medya";
import { dogrula } from "../src/lib/sema";
import { ortamKur, PANEL } from "./yardimci";

let o: ReturnType<typeof ortamKur>;
beforeEach(() => {
  o = ortamKur();
});

describe("Video oynatıcı kaynağı", () => {
  it("bekleyen videonun dosyası video/mp4 olarak sunulur; aralık isteği 206", async () => {
    const tam = await videoYaniti("v-2026-12-04-1", null);
    expect(tam.status).toBe(200);
    expect(tam.headers.get("content-type")).toBe("video/mp4");
    expect(Number(tam.headers.get("content-length"))).toBe(2514377);
    const parca = await videoYaniti("v-2026-12-04-1", "bytes=0-99");
    expect(parca.status).toBe(206);
    expect((await parca.arrayBuffer()).byteLength).toBe(100);
  });

  it("klasörü olmayan çalıştırmanın videosu: VIDEO_DOSYASI_YOK (çökmez); veri/ dışı yol sunulmaz", async () => {
    await expect(videoYaniti("v-2026-11-29-1", null)).rejects.toMatchObject({ kod: "VIDEO_DOSYASI_YOK", http: 404 });
    const l = o.liste();
    l.videolar[1].calistirma_klasoru = "veri/../../etc";
    l.videolar[1].video_dosyasi = "passwd";
    writeFileSync(o.listeYolu, JSON.stringify(l));
    await expect(videoYaniti("v-2026-11-30-1", null)).rejects.toMatchObject({ kod: "VIDEO_DOSYASI_YOK" });
  });
});

describe("panel/ornek-veri test çalıştırmaları", () => {
  const kok = join(PANEL, "ornek-veri/calistirmalar");
  const idler = readdirSync(kok);
  it("en az bir 'calisiyor' ve bir 'hata' çalıştırması var", () => {
    const durumlar = idler.map((id) => JSON.parse(readFileSync(join(kok, id, "durum.json"), "utf8")).durum);
    expect(durumlar).toContain("calisiyor");
    expect(durumlar).toContain("hata");
  });
  it.each(idler)("%s: durum.json calistirma-durumu, her olaylar.jsonl satırı olay şemasına uygun", (id) => {
    const d = JSON.parse(readFileSync(join(kok, id, "durum.json"), "utf8"));
    expect(dogrula("calistirma-durumu", d)).toBeNull();
    expect(d.calistirma_id).toBe(id);
    const satirlar = readFileSync(join(kok, id, "olaylar.jsonl"), "utf8").trim().split("\n");
    for (const s of satirlar) expect(dogrula("olay", JSON.parse(s))).toBeNull();
  });
});
