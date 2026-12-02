import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { tunelAdresiBul, videoSunucusuBaslat } from "../src/tunel.js";

function ornekVideo(boyut = 1000): string {
  const yol = join(mkdtempSync(join(tmpdir(), "video-")), "son-video.mp4");
  writeFileSync(yol, Buffer.alloc(boyut, 7));
  return yol;
}

describe("Tünelin arkasındaki video sunucusu", () => {
  it("yalnızca rastgele yoldaki videoyu video/mp4 olarak sunar; aralık (Range) isteklerini destekler", async () => {
    const s = await videoSunucusuBaslat(ornekVideo(1000));
    const taban = `http://127.0.0.1:${s.port}`;
    try {
      expect(s.yol).toMatch(/^\/[0-9a-f]{32}\/video\.mp4$/);
      const tam = await fetch(taban + s.yol);
      expect(tam.status).toBe(200);
      expect(tam.headers.get("content-type")).toBe("video/mp4");
      expect((await tam.arrayBuffer()).byteLength).toBe(1000);

      const bas = await fetch(taban + s.yol, { method: "HEAD" });
      expect(bas.status).toBe(200);
      expect(bas.headers.get("content-length")).toBe("1000");

      const parca = await fetch(taban + s.yol, { headers: { range: "bytes=100-199" } });
      expect(parca.status).toBe(206);
      expect(parca.headers.get("content-range")).toBe("bytes 100-199/1000");
      expect((await parca.arrayBuffer()).byteLength).toBe(100);
    } finally {
      await s.kapat();
    }
  });

  it("API ve başka dosya yolları sunulmaz (404); yalnızca GET/HEAD", async () => {
    const s = await videoSunucusuBaslat(ornekVideo());
    const taban = `http://127.0.0.1:${s.port}`;
    try {
      for (const yol of ["/", "/saglik", "/isler", "/isler/is-1", "/video.mp4", "/onay-listesi.json", "/veri/onay-listesi.json",
        s.yol.replace("video.mp4", "../../ayarlar.json"), s.yol + "x", s.yol.split("/")[1]]) {
        const y = await fetch(taban + (yol.startsWith("/") ? yol : "/" + yol));
        expect(y.status, yol).toBe(404);
        expect(y.headers.get("content-type")).not.toBe("video/mp4");
      }
      expect((await fetch(taban + s.yol, { method: "POST", body: "x" })).status).toBe(404);
    } finally {
      await s.kapat();
    }
  });

  it("kapatıldıktan sonra video artık sunulmaz", async () => {
    const s = await videoSunucusuBaslat(ornekVideo());
    const url = `http://127.0.0.1:${s.port}${s.yol}`;
    expect((await fetch(url)).status).toBe(200);
    await s.kapat();
    await expect(fetch(url)).rejects.toThrow();
  });
});

describe("cloudflared çıktısından Quick Tunnel adresi", () => {
  it("adres bulunur; başka metinde null", () => {
    const cikti = `2026-12-02T15:00:00Z INF |  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |
2026-12-02T15:00:00Z INF |  https://ornek-kelime-dizisi-abc.trycloudflare.com                                          |`;
    expect(tunelAdresiBul(cikti)).toBe("https://ornek-kelime-dizisi-abc.trycloudflare.com");
    expect(tunelAdresiBul("INF Requesting new quick Tunnel on trycloudflare.com...")).toBeNull();
    // cloudflared'in kayıt adresi tünel adresi değildir
    expect(tunelAdresiBul('ERR Error unmarshaling QuickTunnel response url="https://api.trycloudflare.com/tunnel"')).toBeNull();
    expect(tunelAdresiBul("https://api.trycloudflare.com/tunnel ... " + cikti)).toBe("https://ornek-kelime-dizisi-abc.trycloudflare.com");
  });
});
