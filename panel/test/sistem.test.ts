import { mkdirSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET } from "../src/app/api/sistem/route";
import { markdownTabloOku, sistemOzeti } from "../src/lib/sistem";
import { ortamKur } from "./yardimci";

let sunucu: Server;
let adres = "";

beforeAll(async () => {
  sunucu = createServer((istek, yanit) => {
    yanit.writeHead(200, { "content-type": "application/json" });
    if (istek.url === "/healthz") return yanit.end(JSON.stringify({ status: "ok" }));
    if (istek.url === "/saglik") return yanit.end(JSON.stringify({ durum: "ok", mod: "yerel" }));
    if (istek.url === "/calistirmalar") return yanit.end(JSON.stringify([]));
    yanit.end(JSON.stringify({}));
  });
  await new Promise<void>((r) => sunucu.listen(0, "127.0.0.1", r));
  adres = `http://127.0.0.1:${(sunucu.address() as { port: number }).port}`;
});

afterAll(() => sunucu.close());

describe("Sistem özeti (/api/sistem)", () => {
  it("markdown tablolarından başlık ve ayırıcı hariç satırları okur", () => {
    const tablo = [
      "| Tarih | Tercih | Dayanak | Durum |",
      "|---|---|---|---|",
      "| 2026-12-06 | İlk 3 saniye dinamik olsun | Sohbet | aktif |",
      "| 2026-12-05 | Eski kural | Onay | değiştirildi |",
    ].join("\n");
    expect(markdownTabloOku(tablo)).toEqual([
      ["2026-12-06", "İlk 3 saniye dinamik olsun", "Sohbet", "aktif"],
      ["2026-12-05", "Eski kural", "Onay", "değiştirildi"],
    ]);
  });

  it("servis sağlığı, video sayıları ve yaşayan hafıza özetini güvenli biçimde döner", async () => {
    const o = ortamKur(adres);
    process.env.N8N_ADRESI = adres;
    const hafiza = join(o.dizin, "veri/hafiza");
    mkdirSync(hafiza, { recursive: true });
    writeFileSync(
      join(hafiza, "kullanici-tercihleri.md"),
      "| Tarih | Tercih | Dayanak | Durum |\n|---|---|---|---|\n| 2026-12-06 | Kısa giriş | Sohbet | aktif |\n",
    );
    writeFileSync(
      join(hafiza, "konu-gecmisi.json"),
      JSON.stringify({ konular: [{ baslik: "Dişli oranı", alan: "robotik", durum: "bekliyor" }] }),
    );

    const ozet = await sistemOzeti(1000);
    expect(ozet.sayilar.onay_bekleyen).toBe(1);
    expect(ozet.sayilar.yayina_hazir).toBe(2); // onaylandi + yayin_hatasi
    expect(ozet.ayarlar_ozeti.instagram_mod).toBe("sahte");
    expect(ozet.servisler.find((s) => s.anahtar === "orkestrator")?.durum).toBe("ok");
    expect(ozet.servisler.find((s) => s.anahtar === "n8n")?.durum).toBe("ok");
    expect(ozet.hafiza.mevcut).toBe(true);
    expect(ozet.hafiza.konu_sayisi).toBe(1);
    expect(ozet.hafiza.tercihler[0]).toMatchObject({ metin: "Kısa giriş", durum: "aktif" });
    // "Video hazır" bildirimi için onay bekleyen video; 2026-12-03-1'in hatası 24 saatten eski olduğu için bildirilmez.
    expect(ozet.bildirim.hazir).toEqual([{ video_id: "v-2026-12-04-1", baslik: expect.any(String), calistirma_id: "2026-12-04-1", zaman: "2026-12-04T07:40:00Z" }]);
    expect(ozet.bildirim.duran).toEqual([]);

    const yanit = await GET();
    expect(yanit.status).toBe(200);
    expect((await yanit.json()).sayilar.toplam_video).toBe(5);
  });
});
