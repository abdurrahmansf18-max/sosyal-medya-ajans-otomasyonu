import { createServer, type Server } from "node:http";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET, PUT } from "../src/app/api/uretim-takvimi/route";
import { ayarOzeti } from "../src/lib/ayar-adlari";
import { dogrula } from "../src/lib/sema";
import { uretimTakvimiKaydet, uretimTakvimiOku, VARSAYILAN_URETIM_TAKVIMI } from "../src/lib/uretim-takvimi";
import { takvimKaydet } from "../src/lib/yayin-takvimi";
import { ornek, ortamKur } from "./yardimci";

let o: ReturnType<typeof ortamKur>;
let sunucu: Server | undefined;
const dosya = () => join(o.dizin, "veri/uretim-takvimi.json");
const put = (govde: unknown) => PUT(new Request("http://panel/api/uretim-takvimi", { method: "PUT", body: typeof govde === "string" ? govde : JSON.stringify(govde) }));
const simdi = new Date("2026-12-23T09:00:00Z"); // İstanbul 12:00

beforeEach(() => {
  o = ortamKur();
});
afterEach(() => {
  sunucu?.close();
  sunucu = undefined;
});

describe("Üretim takvimi (veri/uretim-takvimi.json)", () => {
  it("dosya yokken varsayılan saatler; plan çalıştırıcıdan gelir", async () => {
    sunucu = createServer((istek, yanit) => {
      const [kod, cevap] = istek.url === "/uretim-plani" ? [200, ornek("uretim-plani.json")] : [404, {}];
      yanit.writeHead(kod, { "content-type": "application/json" }).end(JSON.stringify(cevap));
    });
    await new Promise<void>((t) => sunucu!.listen(0, "127.0.0.1", t));
    o.ayarlariYonlendir(`http://127.0.0.1:${(sunucu.address() as any).port}`);
    const y = await (await GET()).json();
    expect(y.takvim).toEqual(VARSAYILAN_URETIM_TAKVIMI);
    expect(y.plan.bugun).toHaveLength(3);
  });

  it("kaydeder: saatler sıralı ve tekil, geçmiş günler atılır, şemaya uygun; çalıştırıcıya ulaşılamasa da takvim döner", async () => {
    const y = await put({
      takvim: { etkin: true, gunluk: [{ saat: "20:00" }, { saat: "09:00" }, { saat: "20:00" }], gunler: { "2026-12-01": [{ saat: "10:00" }], pazar: [] }, analiz: { saat: "09:30", gun_araligi: 3 } },
    });
    expect(y.status).toBe(200);
    const g = await y.json();
    expect(g.plan).toBeNull();
    const d = JSON.parse(readFileSync(dosya(), "utf8"));
    expect(dogrula("uretim-takvimi", d)).toBeNull();
    expect(d).toMatchObject({ gunluk: [{ saat: "09:00" }, { saat: "20:00" }], gunler: { pazar: [] }, analiz: { gun_araligi: 3 } });
    expect(await uretimTakvimiOku()).toEqual(d);
  });

  it("ekran açıkken şefe söylenen gün korunur; yalnızca ekranda değişen yazılır", async () => {
    const temel = structuredClone(VARSAYILAN_URETIM_TAKVIMI);
    // Bu arada şef yarına 4 video yazdı (çalıştırıcı aynı dosyayı yazar).
    mkdirSync(join(o.dizin, "veri"), { recursive: true });
    const sef = { ...temel, gunler: { "2026-12-24": [{ saat: "10:00" }, { saat: "13:00", ayarlar: { "seslendir.varsayilan_ses": "ava" } }] }, guncelleme_zamani: "2026-12-23T08:00:00Z" };
    writeFileSync(dosya(), JSON.stringify(sef));
    const yeni = { ...temel, gunluk: [{ saat: "09:00" }, { saat: "20:00" }], analiz: undefined };
    const t = await uretimTakvimiKaydet(yeni, temel, simdi);
    expect(t.gunluk).toEqual([{ saat: "09:00" }, { saat: "20:00" }]);
    expect(t.gunler).toEqual(sef.gunler);
    expect(t.analiz).toBeUndefined();
    expect(ayarOzeti(t.gunler["2026-12-24"][1].ayarlar)).toBe("Ses: Ava");
    // Ekranda kaldırılan gün, şefin yazdığı olsa da kaldırılır.
    const ikinci = await uretimTakvimiKaydet({ ...t, gunler: {} }, t, simdi);
    expect(ikinci.gunler).toEqual({});
  });

  it("geçersiz takvim 422 ile reddedilir, dosya yazılmaz", async () => {
    for (const takvim of [{ etkin: true, gunluk: [{ saat: "25:00" }], gunler: {} }, { etkin: true, gunluk: [], gunler: { yarin: [] } }, { gunluk: [], gunler: {} }, { etkin: true, gunluk: Array.from({ length: 11 }, (_, i) => ({ saat: `1${i % 10}:0${i % 6}` })), gunler: {} }]) {
      const y = await put({ takvim });
      expect(y.status).toBe(422);
      expect((await y.json()).kod).toBe("GECERSIZ_TAKVIM");
    }
    expect((await put("{")).status).toBe(422);
    expect(existsSync(dosya())).toBe(false);
  });
});

describe("Paylaşım takvimi: şefin değişikliği korunur", () => {
  it("ekran açıkken şefe söylenen gün korunur", async () => {
    const bos = { pazartesi: [], sali: [], carsamba: [], persembe: [], cuma: [], cumartesi: [], pazar: [] };
    const temel = await takvimKaydet({ etkin: false, gunler: bos });
    const sef = { ...temel, gunler: { ...bos, cumartesi: ["12:00"] } };
    writeFileSync(join(o.dizin, "veri/yayin-takvimi.json"), JSON.stringify(sef));
    const t = await takvimKaydet({ etkin: true, gunler: { ...bos, cuma: ["18:30"] }, temel: { etkin: false, gunler: bos } });
    expect(t).toMatchObject({ etkin: true, gunler: { cuma: ["18:30"], cumartesi: ["12:00"] } });
  });
});
