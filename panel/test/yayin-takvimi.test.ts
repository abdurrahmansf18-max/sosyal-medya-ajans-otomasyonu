import { createServer, type Server } from "node:http";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET, PUT } from "../src/app/api/yayin-takvimi/route";
import { kararVerVeYayinla } from "../src/lib/onay";
import { dogrula } from "../src/lib/sema";
import { takvimKaydet, takvimOku } from "../src/lib/yayin-takvimi";
import { ornek, ortamKur } from "./yardimci";

let o: ReturnType<typeof ortamKur>;
let sunucu: Server | undefined;
const dosya = () => join(o.dizin, "veri/yayin-takvimi.json");
const put = (govde: unknown) => PUT(new Request("http://panel/api/yayin-takvimi", { method: "PUT", body: typeof govde === "string" ? govde : JSON.stringify(govde) }));
const ONAY = { video_id: "v-2026-12-04-1", karar: "onaylandi", karar_veren: "kullanici" } as const;

/** Çalıştırıcının yerine: /yayin-plani verilen planı döner, /calistir çağrıları kaydedilir. */
async function calistirici(plan: unknown | null) {
  const baslatilan: any[] = [];
  sunucu = createServer(async (istek, yanit) => {
    let govde = "";
    for await (const p of istek) govde += p;
    const [kod, cevap] = istek.url === "/yayin-plani" && plan ? [200, plan]
      : istek.url === "/calistir" ? [202, (baslatilan.push(JSON.parse(govde)), { calistirma_id: "2026-12-04-9", calistirma_klasoru: "veri/calistirmalar/2026-12-04-9" })]
      : [404, { mesaj: "yok" }];
    yanit.writeHead(kod as number, { "content-type": "application/json" }).end(JSON.stringify(cevap));
  });
  await new Promise<void>((t) => sunucu!.listen(0, "127.0.0.1", t));
  o.ayarlariYonlendir(`http://127.0.0.1:${(sunucu.address() as any).port}`);
  return baslatilan;
}

beforeEach(() => {
  o = ortamKur();
});
afterEach(() => {
  sunucu?.close();
  sunucu = undefined;
});

describe("Paylaşım takvimi (veri/yayin-takvimi.json)", () => {
  it("dosya yokken kapalı ve boş döner; çalıştırıcıya ulaşılamasa da takvim okunur", async () => {
    const y = await (await GET()).json();
    expect(y.takvim).toMatchObject({ etkin: false, gunler: { pazartesi: [], pazar: [] } });
    expect(y.plan).toBeNull();
    expect(y.plan_hatasi).toContain("ulaşılamıyor");
  });

  it("kaydeder: saatler sıralı ve tekil, UTC kayıt zamanı, şemaya uygun; plan yanıtta gelir", async () => {
    await calistirici(ornek("yayin-plani.json"));
    const y = await put({ etkin: true, gunler: { cuma: ["18:30", "09:00", "18:30"] } });
    expect(y.status).toBe(200);
    expect((await y.json()).plan.sira).toHaveLength(1);
    const d = JSON.parse(readFileSync(dosya(), "utf8"));
    expect(dogrula("yayin-takvimi", d)).toBeNull();
    expect(d).toMatchObject({ etkin: true, gunler: { cuma: ["09:00", "18:30"], sali: [] } });
    expect(await takvimOku()).toEqual(d);
  });

  it("geçersiz takvim 422 ile reddedilir, dosya yazılmaz", async () => {
    for (const g of [{ etkin: true, gunler: {} }, { etkin: true, gunler: { cuma: ["25:00"] } }, { etkin: true, gunler: { cuma: "18:30" } }, { gunler: { cuma: ["18:30"] } }, null, "{"]) {
      const y = await put(g);
      expect(y.status).toBe(422);
      expect((await y.json()).kod).toBe("GECERSIZ_TAKVIM");
    }
    expect(existsSync(dosya())).toBe(false);
  });
});

describe("Onay ve paylaşım takvimi", () => {
  it("takvim kapalıyken onaylanan video hemen yayınlanır", async () => {
    const baslatilan = await calistirici(null);
    await takvimKaydet({ etkin: false, gunler: { cuma: ["18:30"] } });
    expect((await kararVerVeYayinla(ONAY)).yayin_calistirmasi?.calistirma_id).toBe("2026-12-04-9");
    expect(baslatilan).toEqual([{ tur: "yayin", video_id: "v-2026-12-04-1" }]);
  });

  it("takvim açıkken yayın başlatılmaz; planlanan zaman döner", async () => {
    const baslatilan = await calistirici(ornek("yayin-plani.json"));
    await takvimKaydet({ etkin: true, gunler: { cuma: ["18:30"] } });
    const s = await kararVerVeYayinla(ONAY);
    expect(s.durum).toBe("onaylandi");
    expect(s.takvimde).toEqual({ zaman: ornek("yayin-plani.json").sira[0].zaman });
    expect(s.yayin_calistirmasi).toBeUndefined();
    expect(baslatilan).toEqual([]);
  });

  it("takvim açıkken çalıştırıcıya ulaşılamazsa video yine sırada kalır (zaman bilinmez)", async () => {
    await takvimKaydet({ etkin: true, gunler: { cuma: ["18:30"] } });
    const s = await kararVerVeYayinla(ONAY);
    expect(s.takvimde).toEqual({});
    expect(s.yayin_hatasi).toBeUndefined();
  });

  it("takvim okunamıyorsa onay korunur, video yayınlanmaz ve neden bildirilir", async () => {
    const baslatilan = await calistirici(null);
    writeFileSync(dosya(), "{bozuk");
    const s = await kararVerVeYayinla(ONAY);
    expect(o.liste().videolar[0].durum).toBe("onaylandi");
    expect(s.yayin_hatasi).toContain("takvimi okunamadı");
    expect(baslatilan).toEqual([]);
  });
});
